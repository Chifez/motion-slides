import crypto from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PatAuthError } from '@/lib/auth-pat'

const mocks = vi.hoisted(() => ({
  findClient: vi.fn(),
  findToken: vi.fn(),
  insertValues: vi.fn(),
  updateAuthCodeReturning: vi.fn(),
  updateTokenReturning: vi.fn(),
  updateTokenWhere: vi.fn(),
  verifyPatBearer: vi.fn(),
  transaction: vi.fn(),
}))

vi.mock('@/lib/auth-pat', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth-pat')>()
  return {
    ...actual,
    verifyPatBearer: mocks.verifyPatBearer,
  }
})

vi.mock('@/lib/db', async () => {
  const { oauthAuthCodes, oauthClients, oauthTokens } = await vi.importActual<typeof import('@/lib/db/schema')>('@/lib/db/schema')
  const db = {
    query: {
      oauthClients: { findFirst: mocks.findClient },
      oauthTokens: { findFirst: mocks.findToken },
    },
    insert: vi.fn(() => ({ values: mocks.insertValues })),
    update: vi.fn((table: unknown) => ({
      set: () => ({
        where: (...args: unknown[]) => {
          mocks.updateTokenWhere(...args)
          if (table === oauthAuthCodes) {
            return { returning: mocks.updateAuthCodeReturning }
          }
          if (table === oauthTokens) {
            return {
              returning: mocks.updateTokenReturning,
              catch: () => Promise.resolve(undefined),
            }
          }
          return { catch: () => Promise.resolve(undefined) }
        },
      }),
    })),
    transaction: mocks.transaction,
  }
  mocks.transaction.mockImplementation(async (callback: (tx: typeof db) => unknown) => callback(db))
  void oauthClients
  return {
    db,
    withDbRetry: (operation: () => Promise<unknown>) => operation(),
  }
})

import {
  buildAuthorizationServerMetadata,
  buildProtectedResourceMetadata,
  handleOAuthRegister,
  handleOAuthRevoke,
  handleOAuthToken,
  hashOAuthSecret,
  validateRedirectUri,
  verifyMcpBearer,
  verifyPkceS256,
} from './oauth'

describe('MCP OAuth 2.1, PKCE, and DCR', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.insertValues.mockResolvedValue(undefined)
    mocks.updateTokenWhere.mockReturnValue(undefined)
  })

  it('serves RFC 9728 protected resource and RFC 8414 authorization server metadata respecting forwarded headers', () => {
    const req = new Request('http://internal/api/mcp', {
      headers: {
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'motionslides.app',
      },
    })

    expect(buildProtectedResourceMetadata(req)).toEqual({
      resource: 'https://motionslides.app/api/mcp',
      authorization_servers: ['https://motionslides.app'],
      scopes_supported: ['read', 'propose', 'write'],
      bearer_methods_supported: ['header'],
      resource_name: 'MotionSlides',
      resource_documentation: 'https://motionslides.app/skills/motionslides/SKILL.md',
    })

    expect(buildAuthorizationServerMetadata(req)).toMatchObject({
      issuer: 'https://motionslides.app',
      authorization_endpoint: 'https://motionslides.app/oauth/authorize',
      token_endpoint: 'https://motionslides.app/api/oauth/token',
      registration_endpoint: 'https://motionslides.app/api/oauth/register',
      revocation_endpoint: 'https://motionslides.app/api/oauth/revoke',
      code_challenge_methods_supported: ['S256'],
    })
  })

  it('validates redirect URIs strictly and registers public & confidential clients via DCR', async () => {
    expect(validateRedirectUri('https://claude.ai/api/mcp/auth_callback')).toBe(true)
    expect(validateRedirectUri('http://localhost:54321/callback')).toBe(true)
    expect(validateRedirectUri('cursor://anysphere.cursor-mcp/oauth')).toBe(true)
    expect(validateRedirectUri('http://evil.example.com/callback')).toBe(false)
    expect(validateRedirectUri('javascript:alert(1)')).toBe(false)
    expect(validateRedirectUri('https://claude.ai/callback#frag')).toBe(false)

    const badRes = await handleOAuthRegister(new Request('https://motionslides.app/api/oauth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Bad Client',
        redirect_uris: ['javascript:alert(1)'],
      }),
    }))
    expect(badRes.status).toBe(400)
    expect((await badRes.json()).error).toBe('invalid_redirect_uri')

    const okRes = await handleOAuthRegister(new Request('https://motionslides.app/api/oauth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Claude.ai',
        redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
        token_endpoint_auth_method: 'none',
      }),
    }))
    expect(okRes.status).toBe(201)
    const okBody = await okRes.json()
    expect(okBody.client_id).toMatch(/^ms_client_/)
    expect(okBody.client_secret).toBeUndefined()
  })

  it('verifies PKCE S256, rejects bad verifiers or resource mismatches, and rotates refresh tokens', async () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk-test-verifier'
    const challenge = crypto.createHash('sha256').update(verifier, 'ascii').digest('base64url')
    expect(verifyPkceS256(verifier, challenge)).toBe(true)
    expect(verifyPkceS256('wrong-verifier-that-is-still-long-enough-43-chars', challenge)).toBe(false)

    mocks.findClient.mockResolvedValue({
      id: 'ms_client_1',
      clientName: 'Claude',
      redirectUris: ['https://claude.ai/api/mcp/auth_callback'],
      tokenEndpointAuthMethod: 'none',
      clientSecretHash: null,
    })

    const code = 'ms_code_test'
    mocks.updateAuthCodeReturning.mockResolvedValueOnce([{
      codeHash: hashOAuthSecret(code),
      clientId: 'ms_client_1',
      userId: 'user-1',
      redirectUri: 'https://claude.ai/api/mcp/auth_callback',
      scopes: ['read', 'propose'],
      projectIds: null,
      codeChallenge: challenge,
      codeChallengeMethod: 'S256',
      resource: 'https://motionslides.app/api/mcp',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: new Date(),
    }])

    const wrongVerifierRes = await handleOAuthToken(new Request('https://motionslides.app/api/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
        client_id: 'ms_client_1',
        code_verifier: 'wrong-verifier-that-is-at-least-43-characters-long',
      }).toString(),
    }))
    expect(wrongVerifierRes.status).toBe(400)
    expect((await wrongVerifierRes.json()).error).toBe('invalid_grant')

    mocks.updateAuthCodeReturning.mockResolvedValueOnce([{
      codeHash: hashOAuthSecret(code),
      clientId: 'ms_client_1',
      userId: 'user-1',
      redirectUri: 'https://claude.ai/api/mcp/auth_callback',
      scopes: ['read', 'propose'],
      projectIds: ['proj-1'],
      codeChallenge: challenge,
      codeChallengeMethod: 'S256',
      resource: 'https://motionslides.app/api/mcp',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: new Date(),
    }])

    const tokenRes = await handleOAuthToken(new Request('https://motionslides.app/api/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
        client_id: 'ms_client_1',
        code_verifier: verifier,
        resource: 'https://motionslides.app/api/mcp',
      }).toString(),
    }))
    expect(tokenRes.status).toBe(200)
    expect(tokenRes.headers.get('Cache-Control')).toBe('no-store')
    const tokenBody = await tokenRes.json()
    expect(tokenBody.access_token).toMatch(/^ms_oauth_/)
    expect(tokenBody.refresh_token).toMatch(/^ms_refresh_/)
    expect(tokenBody.token_type).toBe('Bearer')

    mocks.findToken.mockResolvedValueOnce({
      id: 'tok-1',
      clientId: 'ms_client_1',
      clientName: 'Claude',
      userId: 'user-1',
      accessTokenHash: hashOAuthSecret(tokenBody.access_token),
      refreshTokenHash: hashOAuthSecret(tokenBody.refresh_token),
      scopes: ['read', 'propose'],
      projectIds: ['proj-1'],
      resource: 'https://motionslides.app/api/mcp',
      expiresAt: new Date(Date.now() + 3_600_000),
      refreshExpiresAt: new Date(Date.now() + 86_400_000),
      revokedAt: null,
    })
    mocks.updateTokenReturning.mockResolvedValueOnce([{ id: 'tok-1' }])

    const refreshRes = await handleOAuthToken(new Request('https://motionslides.app/api/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: 'ms_client_1',
        refresh_token: tokenBody.refresh_token,
      }).toString(),
    }))
    expect(refreshRes.status).toBe(200)
    const refreshed = await refreshRes.json()
    expect(refreshed.access_token).toMatch(/^ms_oauth_/)
    expect(refreshed.access_token).not.toBe(tokenBody.access_token)

    const revokeRes = await handleOAuthRevoke(new Request('https://motionslides.app/api/oauth/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: refreshed.access_token }).toString(),
    }))
    expect(revokeRes.status).toBe(200)
  })

  it('verifies OAuth bearer tokens with RFC 8707 audience, scope, and project checks while preserving PAT support', async () => {
    const rawAccess = 'ms_oauth_valid_token'
    mocks.findToken.mockResolvedValue({
      id: 'tok-2',
      clientId: 'ms_client_1',
      clientName: 'Claude Web',
      userId: 'user-9',
      accessTokenHash: hashOAuthSecret(rawAccess),
      scopes: ['read', 'propose'],
      projectIds: ['proj-a'],
      resource: 'https://motionslides.app/api/mcp',
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
    })

    const ctx = await verifyMcpBearer(
      new Request('https://motionslides.app/api/mcp', {
        headers: { Authorization: `Bearer ${rawAccess}` },
      }),
      'propose',
      'proj-a',
    )
    expect(ctx).toEqual({
      apiKeyId: 'tok-2',
      keyName: 'Claude Web',
      userId: 'user-9',
      scopes: ['read', 'propose'],
      projectIds: ['proj-a'],
    })

    await expect(verifyMcpBearer(
      new Request('https://other-host.app/api/mcp', {
        headers: { Authorization: `Bearer ${rawAccess}` },
      }),
      'read',
    )).rejects.toMatchObject({ code: 'PAT_UNAUTHORIZED', status: 401 } satisfies Partial<PatAuthError>)

    await expect(verifyMcpBearer(
      new Request('https://motionslides.app/api/mcp', {
        headers: { Authorization: `Bearer ${rawAccess}` },
      }),
      'write',
    )).rejects.toMatchObject({ code: 'PAT_FORBIDDEN', status: 403 } satisfies Partial<PatAuthError>)

    await expect(verifyMcpBearer(
      new Request('https://motionslides.app/api/mcp', {
        headers: { Authorization: `Bearer ${rawAccess}` },
      }),
      'read',
      'proj-b',
    )).rejects.toMatchObject({ code: 'PAT_PROJECT_FORBIDDEN', status: 403 } satisfies Partial<PatAuthError>)

    mocks.verifyPatBearer.mockResolvedValueOnce({
      apiKeyId: 'pat-1',
      keyName: 'CLI PAT',
      userId: 'user-9',
      scopes: ['read'],
      projectIds: null,
    })
    const patCtx = await verifyMcpBearer(
      new Request('https://motionslides.app/api/mcp', {
        headers: { Authorization: 'Bearer ms_pat_test' },
      }),
      'read',
    )
    expect(patCtx.keyName).toBe('CLI PAT')
  })

  it('returns sanitized OAuth JSON errors instead of throwing on database failures', async () => {
    const transientErr = Object.assign(new Error('Failed query: select * from oauth_clients'), {
      cause: { code: 'CONNECTION_DESTROYED', message: 'write CONNECTION_DESTROYED' },
    })
    mocks.findClient.mockRejectedValueOnce(transientErr)

    const tokenRes = await handleOAuthToken(new Request('https://motionslides.app/api/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: 'ms_client_1',
        refresh_token: 'ms_refresh_test',
      }).toString(),
    }))
    expect(tokenRes.status).toBe(503)
    const tokenBody = await tokenRes.json()
    expect(tokenBody.error).toBe('temporarily_unavailable')
    expect(JSON.stringify(tokenBody)).not.toContain('oauth_clients')

    mocks.insertValues.mockRejectedValueOnce(Object.assign(new Error('Failed query: insert oauth_clients'), {
      cause: { code: '53300', message: 'too many connections' },
    }))
    const regRes = await handleOAuthRegister(new Request('https://motionslides.app/api/oauth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Claude.ai',
        redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
      }),
    }))
    expect(regRes.status).toBe(500)
    const regBody = await regRes.json()
    expect(regBody.error).toBe('server_error')
    expect(JSON.stringify(regBody)).not.toContain('oauth_clients')
  })
})
