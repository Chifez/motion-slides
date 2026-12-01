const SCHEMA_ERROR_CODES = new Set(['42703', '42P01'])
const TRANSIENT_CONNECTION_CODES = new Set([
  'CONNECTION_CLOSED',
  'CONNECTION_DESTROYED',
  'CONNECTION_ENDED',
  'CONNECT_TIMEOUT',
  'ECONNREFUSED',
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  '57P01', // admin shutdown
  '57P02', // crash shutdown
  '57P03', // cannot connect now
])
const TRANSIENT_CONNECTION_MESSAGES = [
  'connection closed',
  'connection terminated',
  'connection timeout',
  'connect timeout',
  'cannot perform i/o',
  'broken pipe',
  'unexpected eof',
  'network error',
  'socket',
]

interface ErrorMetadata {
  name?: unknown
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

export function isTransientDatabaseError(error: unknown): boolean {
  let current: unknown = error
  const visited = new Set<unknown>()

  while (current && !visited.has(current)) {
    visited.add(current)
    const metadata = errorMetadata(current)
    if (!metadata) return false
    if (typeof metadata.code === 'string' && TRANSIENT_CONNECTION_CODES.has(metadata.code)) return true
    const message = typeof metadata.message === 'string' ? metadata.message.toLowerCase() : ''
    if (TRANSIENT_CONNECTION_MESSAGES.some(fragment => message.includes(fragment))) return true
    current = metadata.cause
  }

  return false
}

export function isDatabaseError(error: unknown): boolean {
  if (isTransientDatabaseError(error)) return true
  if (getDatabaseErrorCode(error)) return true

  let current: unknown = error
  const visited = new Set<unknown>()
  while (current && !visited.has(current)) {
    visited.add(current)
    const metadata = errorMetadata(current)
    if (!metadata) return false
    if (metadata.name === 'PostgresError' || metadata.name === 'DrizzleQueryError') return true
    if (typeof metadata.message === 'string' && metadata.message.startsWith('Failed query:')) return true
    current = metadata.cause
  }

  return false
}

export function getDatabaseErrorMessage(error: unknown): string {
  if (isDatabaseSchemaError(error)) {
    return 'Database schema is out of date. Apply the latest Drizzle schema update before syncing.'
  }

  const metadata = errorMetadata(error)
  return typeof metadata?.message === 'string' ? metadata.message : String(error)
}
