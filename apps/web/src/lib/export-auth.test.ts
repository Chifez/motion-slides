import { describe, expect, it } from 'vitest'
import { signExportSessionToken, verifyExportSessionToken } from './export-auth'

describe('export-auth', () => {
  it('signs and verifies a valid export bearer token', () => {
    const secret = 'shared-export-secret-123'
    const token = signExportSessionToken('user-42', secret, 300)
    expect(verifyExportSessionToken(token, secret)).toEqual({ userId: 'user-42' })
  })

  it('rejects tampered, wrong-secret, expired, or malformed tokens', () => {
    const secret = 'shared-export-secret-123'
    const token = signExportSessionToken('user-42', secret, 300)
    const [payload] = token.split('.')

    expect(verifyExportSessionToken(`${payload}.deadbeef`, secret)).toBeNull()
    expect(verifyExportSessionToken(token, 'wrong-secret')).toBeNull()
    expect(verifyExportSessionToken(signExportSessionToken('user-42', secret, -10), secret)).toBeNull()
    expect(verifyExportSessionToken('not-a-token', secret)).toBeNull()
  })
})
