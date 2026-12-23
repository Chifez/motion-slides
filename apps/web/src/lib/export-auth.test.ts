import { describe, expect, it } from 'vitest'
import crypto from 'node:crypto'
import {
  EXPORT_SESSION_TOKEN_TTL_SEC,
  EXPORT_TOKEN_AUDIENCE,
  signExportSessionToken,
  verifyExportSessionToken,
} from './export-auth'

describe('export-auth', () => {
  it('signs and verifies a valid domain-separated export bearer token with 3-min default TTL', () => {
    const secret = 'shared-export-secret-123'
    expect(EXPORT_SESSION_TOKEN_TTL_SEC).toBe(180)
    const token = signExportSessionToken('user-42', secret)
    expect(verifyExportSessionToken(token, secret)).toEqual({ userId: 'user-42' })

    const [payloadB64] = token.split('.')
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub: string
      aud: string
      exp: number
    }
    expect(decoded.aud).toBe(EXPORT_TOKEN_AUDIENCE)
  })

  it('rejects tampered, wrong-secret, wrong-audience, raw-key, expired, or malformed tokens', () => {
    const secret = 'shared-export-secret-123'
    const token = signExportSessionToken('user-42', secret, 300)
    const [payload] = token.split('.')

    expect(verifyExportSessionToken(`${payload}.deadbeef`, secret)).toBeNull()
    expect(verifyExportSessionToken(token, 'wrong-secret')).toBeNull()
    expect(verifyExportSessionToken(signExportSessionToken('user-42', secret, -10), secret)).toBeNull()
    expect(verifyExportSessionToken('not-a-token', secret)).toBeNull()

    // Token signed with raw secret (without domain derivation) must be rejected
    const rawSig = crypto.createHmac('sha256', secret).update(payload).digest('hex')
    expect(verifyExportSessionToken(`${payload}.${rawSig}`, secret)).toBeNull()

    // Token with wrong audience must be rejected
    const wrongAudPayload = Buffer.from(
      JSON.stringify({ sub: 'user-42', aud: 'other-service', exp: Math.floor(Date.now() / 1000) + 60 }),
      'utf8',
    ).toString('base64url')
    const derivedKey = crypto.createHmac('sha256', secret).update('motionslides:export-session:v1').digest()
    const wrongAudSig = crypto.createHmac('sha256', derivedKey).update(wrongAudPayload).digest('hex')
    expect(verifyExportSessionToken(`${wrongAudPayload}.${wrongAudSig}`, secret)).toBeNull()
  })
})
