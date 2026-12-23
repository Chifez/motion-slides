import crypto, { timingSafeEqual } from 'node:crypto'
import type Redis from 'ioredis'

/**
 * Builds the CORS origin allowlist from FRONTEND_URL (including its www/apex sibling)
 * plus any comma-separated ALLOWED_ORIGINS overrides.
 */
export function buildAllowedOrigins(): Set<string> {
  const origins = new Set<string>()
  const primary = process.env.FRONTEND_URL ?? 'http://localhost:3000'

  const addWithSibling = (raw: string) => {
    const trimmed = raw.trim()
    if (!trimmed) return
    try {
      const parsed = new URL(trimmed)
      origins.add(parsed.origin)
      if (parsed.hostname !== 'localhost' && !/^\d+\.\d+\.\d+\.\d+$/.test(parsed.hostname)) {
        const siblingHost = parsed.hostname.startsWith('www.')
          ? parsed.hostname.slice(4)
          : `www.${parsed.hostname}`
        origins.add(`${parsed.protocol}//${siblingHost}${parsed.port ? `:${parsed.port}` : ''}`)
      }
    } catch {
      // Ignore malformed origin strings
    }
  }

  addWithSibling(primary)

  if (process.env.ALLOWED_ORIGINS) {
    for (const entry of process.env.ALLOWED_ORIGINS.split(',')) {
      addWithSibling(entry)
    }
  }

  return origins
}

function getSigningSecret(): string {
  const secret = process.env.EXPORT_INTERNAL_SECRET || process.env.ADMIN_PASS || ''
  if (!secret) {
    throw new Error('Export server signing secret is not configured.')
  }
  return secret
}

export function safeEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8')
  const bBuf = Buffer.from(b, 'utf8')
  if (aBuf.byteLength !== bBuf.byteLength) return false
  return timingSafeEqual(aBuf, bBuf)
}

/**
 * Issues a short-lived HMAC-SHA256 token scoped to a specific export jobId.
 * Format: `<expiresAtSec>.<hexSignature>`
 */
export function signDownloadToken(jobId: string, ttlSeconds = 7200): string {
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds
  const payload = `${jobId}.${expiresAt}`
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('hex')
  return `${expiresAt}.${sig}`
}

export function verifyDownloadToken(jobId: string, token: string | undefined): boolean {
  if (!token) return false
  const dot = token.indexOf('.')
  if (dot <= 0) return false
  const expiresAtStr = token.slice(0, dot)
  const suppliedSig = token.slice(dot + 1)
  const expiresAt = Number(expiresAtStr)
  if (!Number.isInteger(expiresAt) || expiresAt < Math.floor(Date.now() / 1000)) {
    return false
  }
  try {
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(`${jobId}.${expiresAt}`)
      .digest('hex')
    return safeEqual(expectedSig, suppliedSig)
  } catch {
    return false
  }
}

export function buildSignedLocalDownloadUrl(jobId: string): string {
  const token = signDownloadToken(jobId)
  return `/api/download/${jobId}?token=${encodeURIComponent(token)}`
}

const EXPORT_TOKEN_AUDIENCE = 'motionslides-export'
const EXPORT_KEY_DOMAIN = 'motionslides:export-session:v1'

function deriveExportSigningKey(secret: string): Buffer {
  return crypto.createHmac('sha256', secret).update(EXPORT_KEY_DOMAIN).digest()
}

/**
 * Verifies a short-lived HMAC-SHA256 bearer token minted by the web app
 * (`/api/export/token`) using a domain-separated subkey derived from `EXPORT_INTERNAL_SECRET`.
 * Format: `Bearer <base64url({ sub, aud, exp })>.<hexHmacSha256>`
 */
export function verifyExportSessionToken(
  authHeader: string | undefined,
): { id: string } | null {
  const secret = process.env.EXPORT_INTERNAL_SECRET?.trim()
  if (!secret || !authHeader || !authHeader.startsWith('Bearer ')) {
    return null
  }

  const token = authHeader.slice(7).trim()
  const dot = token.indexOf('.')
  if (dot <= 0) return null

  const payloadB64 = token.slice(0, dot)
  const suppliedSig = token.slice(dot + 1)

  const key = deriveExportSigningKey(secret)
  const expectedSig = crypto
    .createHmac('sha256', key)
    .update(payloadB64)
    .digest('hex')

  if (!safeEqual(expectedSig, suppliedSig)) {
    return null
  }

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub?: unknown
      aud?: unknown
      exp?: unknown
    }
    if (
      typeof decoded.sub !== 'string' ||
      !decoded.sub ||
      decoded.aud !== EXPORT_TOKEN_AUDIENCE ||
      typeof decoded.exp !== 'number' ||
      !Number.isInteger(decoded.exp) ||
      decoded.exp < Math.floor(Date.now() / 1000)
    ) {
      return null
    }
    return { id: decoded.sub }
  } catch {
    return null
  }
}

export async function checkExportRateLimit(
  redis: Redis,
  userId: string,
  maxRequests = Number(process.env.EXPORT_RATE_LIMIT_MAX || 10),
  windowSeconds = Number(process.env.EXPORT_RATE_LIMIT_WINDOW_SEC || 3600),
): Promise<{ allowed: boolean; remaining: number; retryAfterSec: number }> {
  const key = `export:ratelimit:${userId}`
  try {
    const count = await redis.incr(key)
    if (count === 1) {
      await redis.expire(key, windowSeconds)
    }
    const ttl = await redis.ttl(key)
    const retryAfterSec = ttl > 0 ? ttl : windowSeconds
    return {
      allowed: count <= maxRequests,
      remaining: Math.max(0, maxRequests - count),
      retryAfterSec,
    }
  } catch (err) {
    console.warn('[ExportRateLimit] Redis check failed, failing open:', err)
    return { allowed: true, remaining: maxRequests, retryAfterSec: 0 }
  }
}
