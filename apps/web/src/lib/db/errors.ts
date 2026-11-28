const SCHEMA_ERROR_CODES = new Set(['42703', '42P01'])

interface ErrorMetadata {
  code?: unknown
  message?: unknown
  cause?: unknown
}

function errorMetadata(error: unknown): ErrorMetadata | null {
  return error && typeof error === 'object' ? error as ErrorMetadata : null
}

export function getDatabaseErrorCode(error: unknown): string | undefined {
  let current: unknown = error
  const visited = new Set<unknown>()

  while (current && !visited.has(current)) {
    visited.add(current)
    const metadata = errorMetadata(current)
    if (!metadata) return undefined
    if (typeof metadata.code === 'string') return metadata.code
    current = metadata.cause
  }

  return undefined
}

export function isDatabaseSchemaError(error: unknown): boolean {
  const code = getDatabaseErrorCode(error)
  return Boolean(code && SCHEMA_ERROR_CODES.has(code))
}

export function getDatabaseErrorMessage(error: unknown): string {
  if (isDatabaseSchemaError(error)) {
    return 'Database schema is out of date. Apply the latest Drizzle schema update before syncing.'
  }

  const metadata = errorMetadata(error)
  return typeof metadata?.message === 'string' ? metadata.message : String(error)
}
