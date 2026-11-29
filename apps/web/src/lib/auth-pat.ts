import crypto from 'node:crypto'
import { eq } from 'drizzle-orm'
import { db, withDbRetry } from '@/lib/db'
import { apiKeys } from '@/lib/db/schema'

export type PatScope = 'read' | 'propose' | 'write'

export interface VerifiedPatContext {
  apiKeyId: string
  keyName: string
  userId: string
  scopes: PatScope[]
  projectIds: string[] | null
}

export class PatAuthError extends Error {
  constructor(
    public readonly code: 'PAT_UNAUTHORIZED' | 'PAT_FORBIDDEN' | 'PAT_PROJECT_FORBIDDEN',
    public readonly status: 401 | 403,
    message: string,
  ) {
    super(message)
    this.name = 'PatAuthError'
  }
}

export function hashPatToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex')
}

export function generatePatToken() {
  const rawToken = `ms_pat_${crypto.randomBytes(32).toString('base64url')}`
  return {
    rawToken,
    keyPrefix: rawToken.slice(0, 15),
    keyHash: hashPatToken(rawToken),
  }
}

export function hasRequiredScope(grantedScopes: PatScope[], requiredScope: PatScope): boolean {
  const rank: Record<PatScope, number> = { read: 0, propose: 1, write: 2 }
  return grantedScopes.some((scope) => rank[scope] >= rank[requiredScope])
}

export function isPatProjectAllowed(projectIds: string[] | null | undefined, targetProjectId: string): boolean {
  return projectIds == null || projectIds.includes(targetProjectId)
}

export async function verifyPatBearer(
  request: Request,
  requiredScope: PatScope,
  targetProjectId?: string,
): Promise<VerifiedPatContext> {
  const match = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)
  const token = match?.[1]
  if (!token?.startsWith('ms_pat_')) {
    throw new PatAuthError('PAT_UNAUTHORIZED', 401, 'A valid MotionSlides bearer token is required.')
  }

  const suppliedHash = hashPatToken(token)
  const row = await withDbRetry(() => db.query.apiKeys.findFirst({ where: eq(apiKeys.keyHash, suppliedHash) }))
  if (!row) throw new PatAuthError('PAT_UNAUTHORIZED', 401, 'Invalid bearer token.')

  const expected = Buffer.from(row.keyHash, 'hex')
  const supplied = Buffer.from(suppliedHash, 'hex')
  if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) {
    throw new PatAuthError('PAT_UNAUTHORIZED', 401, 'Invalid bearer token.')
  }
  if (row.revokedAt || (row.expiresAt && row.expiresAt <= new Date())) {
    throw new PatAuthError('PAT_UNAUTHORIZED', 401, 'This bearer token is expired or revoked.')
  }
  if (!hasRequiredScope(row.scopes, requiredScope)) {
    throw new PatAuthError('PAT_FORBIDDEN', 403, `This token does not grant ${requiredScope} access.`)
  }
  if (targetProjectId && !isPatProjectAllowed(row.projectIds, targetProjectId)) {
    throw new PatAuthError('PAT_PROJECT_FORBIDDEN', 403, 'This token cannot access the requested project.')
  }

  try {
    await withDbRetry(() => db.update(apiKeys)
      .set({ lastUsedAt: new Date() })
      .where(eq(apiKeys.id, row.id)))
  } catch (error) {
    console.warn('Failed to update PAT last-used time:', error)
  }

  return {
    apiKeyId: row.id,
    keyName: row.name,
    userId: row.userId,
    scopes: row.scopes,
    projectIds: row.projectIds,
  }
}
