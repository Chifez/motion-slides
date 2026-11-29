import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  updateSet: vi.fn(),
  updateWhere: vi.fn(),
}))

vi.mock('@/lib/db', () => ({
  withDbRetry: (operation: () => Promise<unknown>) => operation(),
  db: {
    query: {
      apiKeys: {
        findFirst: mocks.findFirst,
      },
    },
    update: vi.fn(() => ({
      set: (value: unknown) => {
        mocks.updateSet(value)
        return {
          where: mocks.updateWhere,
        }
      },
    })),
  },
}))

import {
  generatePatToken,
  hashPatToken,
  hasRequiredScope,
  isPatProjectAllowed,
  PatAuthError,
  verifyPatBearer,
} from './auth-pat'

function makeRequest(authHeader?: string): Request {
  return new Request('http://localhost/api/mcp', {
    method: 'POST',
    headers: authHeader ? { Authorization: authHeader } : {},
  })
}

describe('PAT utilities and bearer verification', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.updateWhere.mockResolvedValue(undefined)
  })

  it('generates a one-way MotionSlides token record', () => {
    const generated = generatePatToken()
    expect(generated.rawToken).toMatch(/^ms_pat_[A-Za-z0-9_-]{43}$/)
    expect(generated.keyPrefix).toBe(generated.rawToken.slice(0, 15))
    expect(generated.keyHash).toBe(hashPatToken(generated.rawToken))
    expect(generated.keyHash).toMatch(/^[a-f0-9]{64}$/)
    expect(hashPatToken(`${generated.rawToken}x`)).not.toBe(generated.keyHash)
  })

  it('enforces the read < propose < write hierarchy', () => {
    expect(hasRequiredScope(['read'], 'propose')).toBe(false)
    expect(hasRequiredScope(['propose'], 'read')).toBe(true)
    expect(hasRequiredScope(['propose'], 'write')).toBe(false)
    expect(hasRequiredScope(['write'], 'read')).toBe(true)
    expect(hasRequiredScope(['write'], 'propose')).toBe(true)
    expect(hasRequiredScope(['write'], 'write')).toBe(true)
  })

  it('supports all-project and explicit project allowlists', () => {
    expect(isPatProjectAllowed(null, 'project-a')).toBe(true)
    expect(isPatProjectAllowed(undefined, 'project-a')).toBe(true)
    expect(isPatProjectAllowed(['project-a'], 'project-a')).toBe(true)
    expect(isPatProjectAllowed(['project-a'], 'project-b')).toBe(false)
  })

  it('rejects missing or malformed bearer tokens with 401 PAT_UNAUTHORIZED', async () => {
    await expect(verifyPatBearer(makeRequest(), 'read')).rejects.toMatchObject({
      code: 'PAT_UNAUTHORIZED',
      status: 401,
    } satisfies Partial<PatAuthError>)

    await expect(verifyPatBearer(makeRequest('Bearer not_a_pat'), 'read')).rejects.toMatchObject({
      code: 'PAT_UNAUTHORIZED',
      status: 401,
    } satisfies Partial<PatAuthError>)
  })

  it('rejects unknown, revoked, and expired tokens with 401', async () => {
    const token = generatePatToken()
    mocks.findFirst.mockResolvedValueOnce(null)
    await expect(verifyPatBearer(makeRequest(`Bearer ${token.rawToken}`), 'read')).rejects.toMatchObject({
      code: 'PAT_UNAUTHORIZED',
      status: 401,
    } satisfies Partial<PatAuthError>)

    mocks.findFirst.mockResolvedValueOnce({
      id: 'key-1',
      name: 'CI',
      userId: 'user-1',
      keyHash: token.keyHash,
      scopes: ['read'],
      projectIds: null,
      revokedAt: new Date(),
      expiresAt: null,
    })
    await expect(verifyPatBearer(makeRequest(`Bearer ${token.rawToken}`), 'read')).rejects.toMatchObject({
      code: 'PAT_UNAUTHORIZED',
      status: 401,
    } satisfies Partial<PatAuthError>)

    mocks.findFirst.mockResolvedValueOnce({
      id: 'key-2',
      name: 'Expired',
      userId: 'user-1',
      keyHash: token.keyHash,
      scopes: ['read'],
      projectIds: null,
      revokedAt: null,
      expiresAt: new Date(Date.now() - 1_000),
    })
    await expect(verifyPatBearer(makeRequest(`Bearer ${token.rawToken}`), 'read')).rejects.toMatchObject({
      code: 'PAT_UNAUTHORIZED',
      status: 401,
    } satisfies Partial<PatAuthError>)
  })

  it('enforces required scope and project allowlist with 403', async () => {
    const token = generatePatToken()
    mocks.findFirst.mockResolvedValue({
      id: 'key-3',
      name: 'Scoped',
      userId: 'user-1',
      keyHash: token.keyHash,
      scopes: ['propose'],
      projectIds: ['proj-allowed'],
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    })

    await expect(verifyPatBearer(makeRequest(`Bearer ${token.rawToken}`), 'write')).rejects.toMatchObject({
      code: 'PAT_FORBIDDEN',
      status: 403,
    } satisfies Partial<PatAuthError>)

    await expect(verifyPatBearer(makeRequest(`Bearer ${token.rawToken}`), 'propose', 'proj-other')).rejects.toMatchObject({
      code: 'PAT_PROJECT_FORBIDDEN',
      status: 403,
    } satisfies Partial<PatAuthError>)
  })

  it('returns VerifiedPatContext and updates lastUsedAt for valid bearer tokens', async () => {
    const token = generatePatToken()
    mocks.findFirst.mockResolvedValue({
      id: 'key-valid',
      name: 'Cursor Laptop',
      userId: 'user-42',
      keyHash: token.keyHash,
      scopes: ['read', 'propose'],
      projectIds: ['proj-1'],
      revokedAt: null,
      expiresAt: null,
    })

    const context = await verifyPatBearer(makeRequest(`Bearer ${token.rawToken}`), 'propose', 'proj-1')
    expect(context).toEqual({
      apiKeyId: 'key-valid',
      keyName: 'Cursor Laptop',
      userId: 'user-42',
      scopes: ['read', 'propose'],
      projectIds: ['proj-1'],
    })
    expect(mocks.updateSet).toHaveBeenCalledWith(expect.objectContaining({ lastUsedAt: expect.any(Date) }))
    expect(mocks.updateWhere).toHaveBeenCalledTimes(1)
  })
})
