export interface LocalOllamaModel {
  id: string
  name: string
  label: string
  parameterSize?: string
}

const DEFAULT_OLLAMA_ORIGINS = [
  'http://localhost:11434',
  'http://host.docker.internal:11434',
]

function normalizeOrigin(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '').replace(/\/v1$/i, '')
}

function getCandidateOrigins(): string[] {
  const configured = process.env.OLLAMA_BASE_URL?.trim()
  if (configured) {
    return [normalizeOrigin(configured)]
  }
  return DEFAULT_OLLAMA_ORIGINS
}

export function isLocalOllamaEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' || Boolean(process.env.OLLAMA_BASE_URL)
}

/**
 * Resolves the reachable Ollama origin (trying `OLLAMA_BASE_URL`, then `localhost:11434`,
 * then `host.docker.internal:11434` so Docker dev containers reach the host Mac Ollama daemon
 * without requiring manual container recreation).
 */
export async function resolveOllamaOrigin(): Promise<string | null> {
  if (!isLocalOllamaEnabled()) return null

  for (const origin of getCandidateOrigins()) {
    try {
      const res = await fetch(`${origin}/api/tags`, {
        signal: AbortSignal.timeout(1200),
      })
      if (res.ok) return origin
    } catch {
      // Try next candidate origin
    }
  }
  return null
}

function formatOllamaLabel(name: string): string {
  const clean = name.replace(/:latest$/i, '')
  return clean
    .split(/[-_]/)
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(' ')
}

/**
 * Queries the local Ollama daemon for installed models and returns them with `ollama:` prefixes.
 * Returns an empty list in production (unless OLLAMA_BASE_URL is explicitly configured) or
 * whenever Ollama is not running.
 */
export async function listLocalOllamaModels(): Promise<LocalOllamaModel[]> {
  if (!isLocalOllamaEnabled()) return []

  for (const origin of getCandidateOrigins()) {
    try {
      const res = await fetch(`${origin}/api/tags`, {
        signal: AbortSignal.timeout(1500),
      })
      if (!res.ok) continue
      const data = (await res.json()) as {
        models?: Array<{
          name?: string
          details?: { parameter_size?: string }
        }>
      }
      const models = Array.isArray(data.models) ? data.models : []
      return models
        .filter((m): m is { name: string; details?: { parameter_size?: string } } => typeof m?.name === 'string' && m.name.length > 0)
        .map((m) => ({
          id: `ollama:${m.name}`,
          name: m.name,
          label: formatOllamaLabel(m.name),
          parameterSize: m.details?.parameter_size,
        }))
    } catch {
      // Try next candidate origin
    }
  }

  return []
}
