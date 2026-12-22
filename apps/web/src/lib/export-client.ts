/**
 * exportClient.ts
 *
 * Sends the ExportProject to the backend and reads progress via SSE.
 * Supports AbortSignal cancellation and server-side job cancellation.
 */

import { generateSceneGraph } from './scene-graph'
import type { ExportFormat, ExportProgressEvent } from '@motionslides/shared'

export type { ExportProgressEvent }

type ProgressCallback = (event: ExportProgressEvent) => void

export interface StartExportOptions {
  signal?: AbortSignal
  onJobStarted?: (jobId: string, authToken: string | null) => void
}

function getExportServerUrl(): string {
  return (
    import.meta.env.VITE_EXPORT_SERVER_URL ??
    (import.meta.env.PROD ? 'https://motionslides-export.fly.dev' : 'http://localhost:3001')
  )
}

export async function cancelRemoteExport(
  jobId: string,
  authToken: string | null,
): Promise<void> {
  const serverUrl = getExportServerUrl()
  const headers: Record<string, string> = authToken
    ? { Authorization: `Bearer ${authToken}` }
    : {}
  try {
    await fetch(`${serverUrl}/api/export/cancel/${encodeURIComponent(jobId)}`, {
      method: 'POST',
      headers,
      credentials: 'include',
    })
  } catch {
    // Best-effort cancellation on server
  }
}

// ─── Main entry-point ─────────────────────────────────────────────────────────

/**
 * Start a backend export job. Streams SSE progress events until done or error.
 * On completion, automatically triggers a file download in the browser.
 *
 * @param format     Output format: 'mp4' | 'webm' | 'gif' | 'pdf'
 * @param onProgress Callback for progress events (use to update UI)
 * @param options    Optional AbortSignal and job lifecycle callbacks
 * @returns          The final download URL, or null on error / cancellation
 */
export async function startExport(
  format: ExportFormat,
  onProgress: ProgressCallback,
  options?: StartExportOptions,
): Promise<string | null> {
  const serverUrl = getExportServerUrl()
  const signal = options?.signal

  // ── Serialize the project ────────────────────────────────────────────────
  onProgress({ stage: 'preparing', percent: 0, message: 'Serializing project…' })

  let sceneGraph
  try {
    sceneGraph = await generateSceneGraph()
  } catch (err: any) {
    onProgress({ stage: 'error', percent: 0, message: err?.message ?? 'Failed to serialize project' })
    return null
  }

  if (signal?.aborted) return null

  // ── Mint short-lived bearer token on same origin for cross-domain export auth ──
  let authToken: string | null = null
  try {
    const tokenRes = await fetch('/api/export/token', {
      method: 'POST',
      credentials: 'include',
      signal,
    })
    const tokenBody = (await tokenRes.json().catch(() => ({}))) as {
      token?: string | null
      error?: string
    }
    if (!tokenRes.ok) {
      onProgress({
        stage: 'error',
        percent: 0,
        message: tokenBody.error || `Export auth failed (${tokenRes.status})`,
      })
      return null
    }
    authToken = typeof tokenBody.token === 'string' && tokenBody.token ? tokenBody.token : null
  } catch (err: any) {
    if (signal?.aborted || err?.name === 'AbortError') return null
    onProgress({ stage: 'error', percent: 0, message: 'Failed to authenticate export session.' })
    return null
  }

  if (signal?.aborted) return null

  const authHeaders: Record<string, string> = authToken
    ? { Authorization: `Bearer ${authToken}` }
    : {}

  // ── POST to backend to enqueue job (or get cache hit) ────────────────────
  let response: Response
  try {
    response = await fetch(`${serverUrl}/api/export`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify({ sceneGraph, format }),
      credentials: 'include',
      signal,
    })
  } catch (err: any) {
    if (signal?.aborted || err?.name === 'AbortError') return null
    onProgress({ stage: 'error', percent: 0, message: 'Could not reach export server. Is it running?' })
    return null
  }

  if (!response.ok) {
    let errorMessage = `Server error: ${response.status}`
    try {
      const errBody = (await response.json()) as { error?: string }
      if (typeof errBody?.error === 'string' && errBody.error) {
        errorMessage = errBody.error
      }
    } catch {}
    onProgress({ stage: 'error', percent: 0, message: errorMessage })
    return null
  }

  let data: { status: string; jobId: string; cached: boolean; url?: string }
  try {
    data = await response.json()
  } catch {
    onProgress({ stage: 'error', percent: 0, message: 'Invalid response from server' })
    return null
  }

  const projectName = sceneGraph.project.name || 'motionslides-export'
  const safeName = projectName.replace(/[^a-z0-9_-]/gi, '_').toLowerCase()

  // ── Handle Cache Hit ─────────────────────────────────────────────────────
  if (data.status === 'done' && data.url) {
    onProgress({ stage: 'done', percent: 100, message: 'Export complete (cached)!' })
    const downloadUrl = resolveDownloadUrl(serverUrl, data.url, safeName)
    triggerDownload(downloadUrl, `${safeName}.${format}`)
    return downloadUrl
  }

  const jobId = data.jobId
  if (!jobId) {
    onProgress({ stage: 'error', percent: 0, message: 'Server did not return a Job ID' })
    return null
  }

  options?.onJobStarted?.(jobId, authToken)

  if (signal?.aborted) {
    void cancelRemoteExport(jobId, authToken)
    return null
  }

  // ── Establish SSE connection to stream status ────────────────────────────
  onProgress({ stage: 'preparing', percent: 5, message: 'Job enqueued. Connecting to progress stream…' })

  let sseResponse: Response
  try {
    sseResponse = await fetch(`${serverUrl}/api/export/status/${jobId}/stream`, {
      headers: authHeaders,
      credentials: 'include',
      signal,
    })
  } catch (err: any) {
    if (signal?.aborted || err?.name === 'AbortError') return null
    onProgress({ stage: 'error', percent: 0, message: 'Failed to connect to export status stream.' })
    return null
  }

  if (!sseResponse.ok) {
    onProgress({ stage: 'error', percent: 0, message: `Status connection error: ${sseResponse.status}` })
    return null
  }

  if (!sseResponse.body) {
    onProgress({ stage: 'error', percent: 0, message: 'Server returned empty status body' })
    return null
  }

  // ── Read SSE progress events ─────────────────────────────────────────────
  const reader = sseResponse.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let downloadUrl: string | null = null

  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {})
        return null
      }
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        try {
          const event = JSON.parse(line.slice(6)) as ExportProgressEvent
          if (signal?.aborted) return null
          onProgress(event)

          if (event.stage === 'done' && event.url) {
            downloadUrl = resolveDownloadUrl(serverUrl, event.url, safeName)
            triggerDownload(downloadUrl, `${safeName}.${format}`)
          }

          if (event.stage === 'error') {
            return null
          }
        } catch {}
      }
    }
  } catch (err: any) {
    if (signal?.aborted || err?.name === 'AbortError') return null
    onProgress({ stage: 'error', percent: 0, message: 'Export stream interrupted.' })
    return null
  }

  return downloadUrl
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function resolveDownloadUrl(serverUrl: string, rawUrl: string, safeName: string): string {
  if (rawUrl.startsWith('http')) {
    return rawUrl
  }
  const separator = rawUrl.includes('?') ? '&' : '?'
  return `${serverUrl}${rawUrl}${separator}filename=${encodeURIComponent(safeName)}`
}

function triggerDownload(url: string, filename: string): void {
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}
