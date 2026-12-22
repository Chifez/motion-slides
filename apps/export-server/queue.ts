/**
 * queue.ts
 *
 * Configures Redis connections, the BullMQ Export Queue,
 * the Background Worker, Pub/Sub helpers, and Export caching.
 */

import { Queue, Worker, Job } from 'bullmq'
import Redis from 'ioredis'
import crypto from 'crypto'
import path from 'path'
import fs from 'fs'
import { HeadlessRenderer, ExportCancelledError } from './renderer/HeadlessRenderer.js'
import type { ExportProgressEvent } from '@motionslides/shared'
import { getStorageDir, getStorageProvider } from './storage.js'
import { buildSignedLocalDownloadUrl } from './security.js'

const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379'
const OUTPUT_DIR = process.env.OUTPUT_DIR || path.join(getStorageDir(), 'exports')
const FRONTEND_URL = process.env.INTERNAL_FRONTEND_URL || process.env.AUTH_SERVICE_URL || process.env.FRONTEND_URL || 'http://localhost:3000'
const CHROME_EXECUTABLE = process.env.CHROME_EXECUTABLE
const MAX_CONCURRENT = parseInt(process.env.MAX_CONCURRENT_EXPORTS ?? '2')

fs.mkdirSync(OUTPUT_DIR, { recursive: true })

// ─── Redis Connections ────────────────────────────────────────────────────────
const isSecure = REDIS_URL.startsWith('rediss://')
const rejectUnauthorized = process.env.REDIS_REJECT_UNAUTHORIZED === 'false' ? false : true
const redisOptions = {
  maxRetriesPerRequest: null,
  tls: isSecure ? { rejectUnauthorized } : undefined,
}

// BullMQ requires maxRetriesPerRequest: null
export const redisConnection = new Redis(REDIS_URL, redisOptions)
redisConnection.on('error', (err) => {
  console.error('[Redis Connection Error]:', err)
})

const pubOptions = isSecure ? { tls: { rejectUnauthorized } } : {}
export const redisPubClient = new Redis(REDIS_URL, pubOptions)
redisPubClient.on('error', (err) => {
  console.error('[Redis Pub Client Error]:', err)
})

// ─── Disk Garbage Collection ──────────────────────────────────────────────────
/**
 * Periodically deletes exported files older than maxAgeMs from disk.
 * Default: Scans every 1 hour, deletes files older than 24 hours.
 */
export function startDiskCleanupTimer(intervalMs = 3600000, maxAgeMs = 86400000): void {
  console.log(`[DiskCleanup] Initialized. Scanning folder: ${OUTPUT_DIR}`)
  
  // Run an initial cleanup run 5 seconds after startup
  setTimeout(runGC, 5000)

  // Schedule recurring scans
  setInterval(runGC, intervalMs)

  function runGC() {
    fs.readdir(OUTPUT_DIR, (err, files) => {
      if (err) {
        console.error('[DiskCleanup] Failed to read exports directory:', err)
        return
      }

      const now = Date.now()
      let deletedCount = 0

      files.forEach(file => {
        if (file.startsWith('.')) return // Skip dotfiles

        const filePath = path.join(OUTPUT_DIR, file)
        fs.stat(filePath, (err, stats) => {
          if (err) return

          if (stats.isFile() && (now - stats.mtimeMs) > maxAgeMs) {
            fs.unlink(filePath, (unlinkErr) => {
              if (!unlinkErr) {
                deletedCount++
              }
            })
          }
        })
      })
    })
  }
}

// ─── BullMQ Queue ─────────────────────────────────────────────────────────────
export const queueName = 'export-jobs'
export const exportQueue = new Queue(queueName, {
  connection: redisConnection as any,
})

// ─── Caching Helpers ──────────────────────────────────────────────────────────
/**
 * Calculates SHA-256 hash of a sceneGraph and export format.
 */
export function getExportHash(sceneGraph: any, format: string): string {
  const data = JSON.stringify({ sceneGraph, format })
  return crypto.createHash('sha256').update(data).digest('hex')
}

export interface CachedExportResult {
  jobId: string
  url: string
}

interface StoredCacheEntry {
  jobId: string
  storageKey?: string
}

/**
 * Checks if an export exists in the per-user Redis cache.
 * Supports both R2/S3 storage keys (issuing fresh signed URLs) and local disk files.
 */
export async function getCachedExport(userId: string, hash: string): Promise<CachedExportResult | null> {
  const cacheKey = `export:cache:${userId}:${hash}`
  const raw = await redisConnection.get(cacheKey)
  if (!raw) return null

  let entry: StoredCacheEntry
  try {
    entry = JSON.parse(raw) as StoredCacheEntry
  } catch {
    // Legacy plain jobId entry
    entry = { jobId: raw }
  }

  if (!entry.jobId) return null

  if (entry.storageKey) {
    try {
      const url = await getStorageProvider().getDownloadUrl(entry.storageKey)
      return { jobId: entry.jobId, url }
    } catch {
      await redisConnection.del(cacheKey)
      return null
    }
  }

  const extensions = ['mp4', 'webm', 'gif', 'pdf']
  const filePath = extensions
    .map(ext => path.join(OUTPUT_DIR, `${entry.jobId}.${ext}`))
    .find(p => fs.existsSync(p))

  if (!filePath) {
    await redisConnection.del(cacheKey)
    return null
  }

  return { jobId: entry.jobId, url: buildSignedLocalDownloadUrl(entry.jobId) }
}

/**
 * Caches a completed export in Redis scoped to the owning user.
 * Default TTL: 24 hours.
 */
export async function setCachedExport(
  userId: string,
  hash: string,
  entry: StoredCacheEntry,
  ttlSeconds = 86400,
): Promise<void> {
  const cacheKey = `export:cache:${userId}:${hash}`
  await redisConnection.setex(cacheKey, ttlSeconds, JSON.stringify(entry))
}

// ─── Job Cancellation Tracking ────────────────────────────────────────────────
const cancelledJobs = new Set<string>()

export function isJobCancelledLocally(jobId: string): boolean {
  return cancelledJobs.has(jobId)
}

export async function cancelExportJob(jobId: string): Promise<void> {
  cancelledJobs.add(jobId)
  // Auto-clean local cancellation flag after 10 minutes
  setTimeout(() => cancelledJobs.delete(jobId), 10 * 60 * 1000)

  await redisConnection.setex(`export:cancelled:${jobId}`, 600, '1').catch(() => {})

  try {
    const job = await exportQueue.getJob(jobId)
    if (job) {
      const state = await job.getState()
      if (state === 'waiting' || state === 'delayed') {
        await job.remove()
      }
    }
  } catch (err) {
    console.warn(`[ExportServer] Failed to remove queued job ${jobId} on cancel:`, err)
  }

  publishJobProgress(jobId, {
    stage: 'error',
    percent: 0,
    message: 'Export cancelled.',
  })
}

// ─── Pub/Sub Progress Helper ──────────────────────────────────────────────────
export function publishJobProgress(jobId: string, progressEvent: ExportProgressEvent): void {
  const channel = `job:progress:${jobId}`
  redisPubClient.publish(channel, JSON.stringify(progressEvent))
}

// ─── Background Worker ────────────────────────────────────────────────────────
export interface ExportJobData {
  jobId: string
  userId: string
  sceneGraph: any
  format: string
  outPath: string
  hash: string
}

export interface ExportJobReturnValue {
  url: string
  storageKey?: string
}

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.webm': 'video/webm',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
}

export let exportWorker: Worker<ExportJobData, ExportJobReturnValue> | null = null

export function initExportWorker(): void {
  if (exportWorker) return

  exportWorker = new Worker<ExportJobData, ExportJobReturnValue>(
    queueName,
    async (job: Job<ExportJobData, ExportJobReturnValue>) => {
      const { jobId, userId, sceneGraph, format, outPath, hash } = job.data

      console.log(`[Worker] Started processing job ${jobId} (${format})`)

      // Path traversal validation (defensive check)
      const resolvedPath = path.resolve(outPath)
      const resolvedOutputDir = path.resolve(OUTPUT_DIR)
      if (!resolvedPath.startsWith(resolvedOutputDir + path.sep)) {
        throw new Error('Security Error: Invalid output path traversal detected')
      }

      const sendProgress = (event: ExportProgressEvent) => {
        job.updateProgress(event.percent)
        
        publishJobProgress(jobId, event)
      }

      let cancelled = isJobCancelledLocally(jobId) || Boolean(await redisConnection.get(`export:cancelled:${jobId}`).catch(() => null))
      if (cancelled) {
        console.log(`[Worker] Skipping already-cancelled job ${jobId}`)
        return { url: '' }
      }

      const cancelPoll = setInterval(async () => {
        if (isJobCancelledLocally(jobId)) {
          cancelled = true
          return
        }
        const flag = await redisConnection.get(`export:cancelled:${jobId}`).catch(() => null)
        if (flag) cancelled = true
      }, 750)

      const renderer = new HeadlessRenderer({
        frontendUrl: FRONTEND_URL,
        chromeExecutable: CHROME_EXECUTABLE,
        outputPath: outPath,
        format,
        onProgress: sendProgress,
        isCancelled: () => cancelled || isJobCancelledLocally(jobId),
      })

      try {
        await renderer.render(sceneGraph)

        let finalUrl = buildSignedLocalDownloadUrl(jobId)
        let storageKey: string | undefined
        const storage = getStorageProvider()

        if (process.env.STORAGE_PROVIDER === 's3' || process.env.STORAGE_PROVIDER === 'r2') {
          const fileData = await fs.promises.readFile(outPath)
          const ext = path.extname(outPath).toLowerCase()
          const mimeType = MIME_BY_EXT[ext] ?? 'video/mp4'
          const filename = path.basename(outPath)
          const uploadRes = await storage.uploadFile(fileData, filename, mimeType)
          finalUrl = uploadRes.url
          storageKey = uploadRes.key
          if (fs.existsSync(outPath)) {
            await fs.promises.unlink(outPath)
          }
        }

        await setCachedExport(userId, hash, { jobId, storageKey })

        sendProgress({
          stage: 'done',
          percent: 100,
          message: 'Export complete!',
          url: finalUrl,
        })

        return { url: finalUrl, storageKey }
      } catch (err: any) {
        if (err instanceof ExportCancelledError || cancelled || isJobCancelledLocally(jobId)) {
          console.log(`[Worker] Job ${jobId} cancelled by user`)
          return { url: '' }
        }
        console.error(`[Worker] Failed job ${jobId}: ${err?.message || err}`)
        sendProgress({
          stage: 'error',
          percent: 0,
          message: err?.message ?? 'Render failed.',
        })
        throw err
      } finally {
        clearInterval(cancelPoll)
        cancelledJobs.delete(jobId)
      }
    },
    {
      connection: redisConnection as any,
      concurrency: MAX_CONCURRENT,
    }
  )

  exportWorker.on('completed', (job) => {
    console.log(`[Worker] Job ${job.id} completed successfully`)
  })

  exportWorker.on('failed', (job, err) => {
    console.error(`[Worker] Job ${job?.id} failed:`, err.message)
  })
}
