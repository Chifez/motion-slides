import crypto from 'node:crypto'
import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { and, desc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { db, withDbRetry } from '@/lib/db'
import { oauthAuthCodes, oauthClients, oauthTokens, projects, type PatScope } from '@/lib/db/schema'
import { hashOAuthSecret, normalizeResourceUri, parseRequestedScopes, resolvePublicOrigin } from '@/lib/mcp/oauth'

const AUTH_CODE_TTL_MS = 5 * 60_000
const presetSchema = z.enum(['read', 'propose', 'write'])

const scopesByPreset: Record<z.infer<typeof presetSchema>, PatScope[]> = {
  read: ['read'],
  propose: ['read', 'propose'],
  write: ['read', 'propose', 'write'],
}

const consentQuerySchema = z.object({
  client_id: z.string().default(''),
  redirect_uri: z.string().default(''),
  response_type: z.string().default(''),
  code_challenge: z.string().default(''),
  code_challenge_method: z.string().default(''),
  scope: z.string().optional(),
  state: z.string().optional(),
  resource: z.string().optional(),
})

const approveConsentSchema = consentQuerySchema.extend({
  scopePreset: presetSchema,
  projectIds: z.array(z.string()).min(1).nullable().optional(),
})

function validateAuthorizationTarget(
  request: Request,
  client: typeof oauthClients.$inferSelect | undefined,
  params: z.infer<typeof consentQuerySchema>,
): { valid: true; canonicalResource: string } | { valid: false; error: string } {
  if (!client) return { valid: false, error: 'Unknown OAuth client_id.' }
  if (params.response_type !== 'code') return { valid: false, error: 'Only response_type=code is supported.' }
  if (!params.redirect_uri || !client.redirectUris.includes(params.redirect_uri)) {
    return { valid: false, error: 'redirect_uri does not match this client registration.' }
  }
  if (!params.code_challenge || params.code_challenge.length < 43) {
    return { valid: false, error: 'A valid PKCE code_challenge is required.' }
  }
  if (params.code_challenge_method !== 'S256') {
    return { valid: false, error: 'Only PKCE code_challenge_method=S256 is supported.' }
  }

  const canonicalResource = normalizeResourceUri(`${resolvePublicOrigin(request)}/api/mcp`)
  if (params.resource) {
    try {
      if (normalizeResourceUri(params.resource) !== canonicalResource) {
        return { valid: false, error: 'Requested resource does not match this MotionSlides MCP server.' }
      }
    } catch {
      return { valid: false, error: 'Invalid resource URI.' }
    }
  }

  return { valid: true, canonicalResource }
}

function scopesToPreset(scopes: PatScope[]): z.infer<typeof presetSchema> {
  if (scopes.includes('write')) return 'write'
  if (scopes.includes('propose')) return 'propose'
  return 'read'
}

export const getOAuthConsentRequestAction = createServerFn({ method: 'GET' })
  .inputValidator(consentQuerySchema)
  .handler(async ({ data }) => {
    const request = getRequest()
    const client = data.client_id
      ? await withDbRetry(() => db.query.oauthClients.findFirst({ where: eq(oauthClients.id, data.client_id) }))
      : undefined
    const check = validateAuthorizationTarget(request, client, data)
    if (!check.valid || !client) {
      return { valid: false as const, error: check.valid ? 'Unknown client.' : check.error }
    }

    const session = await auth.api.getSession({ headers: request.headers })
    const ownedProjects = session?.user
      ? await withDbRetry(() => db.select({ id: projects.id, name: projects.name })
          .from(projects)
          .where(eq(projects.ownerId, session.user.id)))
      : []

    let redirectHost = client.redirectUris[0] ?? data.redirect_uri
    try {
      redirectHost = new URL(data.redirect_uri).origin
    } catch {
      // Custom scheme URL without standard origin fallback already handled
    }

    return {
      valid: true as const,
      client: {
        id: client.id,
        name: client.clientName,
        uri: client.clientUri,
        redirectHost,
      },
      requestedPreset: scopesToPreset(parseRequestedScopes(data.scope)),
      isAuthenticated: Boolean(session?.user),
      user: session?.user ? { id: session.user.id, name: session.user.name, email: session.user.email } : null,
      ownedProjects,
    }
  })

export const approveOAuthConsentAction = createServerFn({ method: 'POST' })
  .inputValidator(approveConsentSchema)
  .handler(async ({ data }) => {
    const request = getRequest()
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session?.user) throw new Error('Unauthorized: Please sign in first.')

    const client = await withDbRetry(() => db.query.oauthClients.findFirst({ where: eq(oauthClients.id, data.client_id) }))
    const check = validateAuthorizationTarget(request, client, data)
    if (!check.valid || !client) {
      throw new Error(check.valid ? 'Unknown client.' : check.error)
    }

    const projectIds = data.projectIds ?? null
    if (projectIds) {
      const owned = await withDbRetry(() => db.select({ id: projects.id }).from(projects).where(and(
        eq(projects.ownerId, session.user.id),
        inArray(projects.id, projectIds),
      )))
      if (owned.length !== new Set(projectIds).size) {
        throw new Error('One or more selected projects are not owned by your account.')
      }
    }

    const rawCode = `ms_code_${crypto.randomBytes(32).toString('base64url')}`
    await db.insert(oauthAuthCodes).values({
      codeHash: hashOAuthSecret(rawCode),
      clientId: client.id,
      userId: session.user.id,
      redirectUri: data.redirect_uri,
      scopes: scopesByPreset[data.scopePreset],
      projectIds,
      codeChallenge: data.code_challenge,
      codeChallengeMethod: 'S256',
      resource: check.canonicalResource,
      expiresAt: new Date(Date.now() + AUTH_CODE_TTL_MS),
    })

    const redirectUrl = new URL(data.redirect_uri)
    redirectUrl.searchParams.set('code', rawCode)
    if (data.state) redirectUrl.searchParams.set('state', data.state)

    return { redirectUrl: redirectUrl.toString() }
  })

export const listOAuthConnectionsAction = createServerFn({ method: 'GET' })
  .handler(async () => {
    const request = getRequest()
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session?.user) throw new Error('Unauthorized')

    return withDbRetry(() => db.select({
      id: oauthTokens.id,
      clientId: oauthTokens.clientId,
      clientName: oauthTokens.clientName,
      scopes: oauthTokens.scopes,
      projectIds: oauthTokens.projectIds,
      lastUsedAt: oauthTokens.lastUsedAt,
      expiresAt: oauthTokens.expiresAt,
      refreshExpiresAt: oauthTokens.refreshExpiresAt,
      revokedAt: oauthTokens.revokedAt,
      createdAt: oauthTokens.createdAt,
    })
      .from(oauthTokens)
      .where(eq(oauthTokens.userId, session.user.id))
      .orderBy(desc(oauthTokens.createdAt)))
  })

export const revokeOAuthConnectionAction = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ tokenId: z.string() }))
  .handler(async ({ data: { tokenId } }) => {
    const request = getRequest()
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session?.user) throw new Error('Unauthorized')

    await withDbRetry(() => db.update(oauthTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(oauthTokens.id, tokenId), eq(oauthTokens.userId, session.user.id))))

    return { success: true }
  })
