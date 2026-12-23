import crypto, { timingSafeEqual } from 'node:crypto'

export const EXPORT_SESSION_TOKEN_TTL_SEC = 3 * 60
export const EXPORT_TOKEN_AUDIENCE = 'motionslides-export'
const EXPORT_KEY_DOMAIN = 'motionslides:export-session:v1'

/**
 * Derives a purpose-scoped HMAC subkey so raw auth/encryption secrets are never
 * reused directly as signing keys across subsystems.
 */
function deriveExportSigningKey(secret: string): Buffer {
  return crypto.createHmac('sha256', secret).update(EXPORT_KEY_DOMAIN).digest()
}

/**
 * Resolves the base secret used to derive the export bearer signing key.
 * Prefers `EXPORT_INTERNAL_SECRET` (enabling zero-hop local verification on
 * the export server when shared), and falls back to `BETTER_AUTH_SECRET` or
 * `ENCRYPTION_KEY` (verified via `/api/export/verify`).
 */
export function getExportAuthSecret(): string {
  return (
    process.env.EXPORT_INTERNAL_SECRET?.trim() ||
    process.env.BETTER_AUTH_SECRET?.trim() ||
    process.env.ENCRYPTION_KEY?.trim() ||
    ''
  )
}

/**
 * Signs a short-lived HMAC-SHA256 bearer token for authenticating browser
 * requests from motionslides.app to the Fly.io export server across domains.
 * Format: `<base64url({ sub, aud, exp })>.<hexHmacSha256>`
 */
export function signExportSessionToken(
  userId: string,
  secret: string,
  ttlSeconds = EXPORT_SESSION_TOKEN_TTL_SEC,
): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, aud: EXPORT_TOKEN_AUDIENCE, exp }),
    'utf8',
  ).toString('base64url')
  const key = deriveExportSigningKey(secret)
  const sig = crypto.createHmac('sha256', key).update(payload).digest('hex')
  return `${payload}.${sig}`
}

export function verifyExportSessionToken(
  token: string,
  secret: string,
): { userId: string } | null {
  if (!token || !secret) return null
  const dot = token.indexOf('.')
  if (dot <= 0) return null

  const payloadB64 = token.slice(0, dot)
  const suppliedSig = token.slice(dot + 1)
  const key = deriveExportSigningKey(secret)
  const expectedSig = crypto.createHmac('sha256', key).update(payloadB64).digest('hex')

  const suppliedBuf = Buffer.from(suppliedSig, 'utf8')
  const expectedBuf = Buffer.from(expectedSig, 'utf8')
  if (suppliedBuf.byteLength !== expectedBuf.byteLength || !timingSafeEqual(suppliedBuf, expectedBuf)) {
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
    return { userId: decoded.sub }
  } catch {
    return null
  }
}
