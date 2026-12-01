import crypto from 'node:crypto'
import { and, eq, isNull, or } from 'drizzle-orm'
import { z } from 'zod'
import { hasRequiredScope, isPatProjectAllowed, PatAuthError, verifyPatBearer, type VerifiedPatContext } from '@/lib/auth-pat'
import { db, withDbRetry } from '@/lib/db'
import { getDatabaseErrorCode, isTransientDatabaseError } from '@/lib/db/errors'
import { oauthAuthCodes, oauthClients, oauthTokens, type PatScope } from '@/lib/db/schema'
import { uuid } from '@/lib/uuid'

const ACCESS_TOKEN_TTL_SECONDS = 3600
const REFRESH_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30
const DANGEROUS_REDIRECT_SCHEMES = new Set(['javascript:', 'data:', 'vbscript:', 'file:', 'about:', 'blob:'])
const LOCALHOST_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])
const VALID_SCOPES = new Set<PatScope>(['read', 'propose', 'write'])

export const oauthCorsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
}

function oauthJsonResponse(body: unknown, status = 200, noStore = false) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...oauthCorsHeaders,
      'Content-Type': 'application/json',
      ...(noStore ? { 'Cache-Control': 'no-store', Pragma: 'no-cache' } : {}),
    },
  })
}

function oauthErrorResponse(error: string, errorDescription: string, status = 400) {
  return oauthJsonResponse({ error, error_description: errorDescription }, status, true)
}

function oauthDatabaseErrorResponse(request: Request, operation: string, error: unknown): Response {
  const transient = isTransientDatabaseError(error)
  const databaseCode = getDatabaseErrorCode(error) ?? (transient ? 'TRANSIENT_DATABASE_ERROR' : 'UNKNOWN_DATABASE_ERROR')
  const cfRay = request.headers.get('cf-ray') ?? undefined
  console.error(`OAuth ${operation} database request failed.`, { databaseCode, cfRay, transient })
  if (transient) {
    return oauthErrorResponse(
      'temporarily_unavailable',
      'MotionSlides temporarily lost its database connection. Please retry.',
      503,
    )
  }
  return oauthErrorResponse(
    'server_error',
    'MotionSlides could not complete the OAuth request.',
    500,
  )
}

export function resolvePublicOrigin(request: Request): string {
  const urlOrigin = new URL(request.url).origin
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim()
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
    ?? request.headers.get('host')?.split(',')[0]?.trim()

  if (!forwardedHost) return urlOrigin
  const proto = forwardedProto || new URL(request.url).protocol.replace(':', '')
  try {
    return new URL(`${proto}://${forwardedHost}`).origin
  } catch {
    return urlOrigin
  }
}

export function normalizeResourceUri(rawUri: string): string {
  const url = new URL(rawUri)
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname
  return `${url.origin}${pathname}`
}

export function buildWwwAuthenticateHeader(
  request: Request,
  options?: { error?: string; scope?: string },
): string {
  const origin = resolvePublicOrigin(request)
  const parts = [
    `Bearer realm="motionslides"`,
    `resource_metadata="${origin}/.well-known/oauth-protected-resource/api/mcp"`,
  ]
  if (options?.error) parts.push(`error="${options.error}"`)
  if (options?.scope) parts.push(`scope="${options.scope}"`)
  return parts.join(', ')
}

export function hashOAuthSecret(rawSecret: string): string {
  return crypto.createHash('sha256').update(rawSecret, 'utf8').digest('hex')
}

function timingSafeHexEqual(expectedHex: string, suppliedHex: string): boolean {
  const expected = Buffer.from(expectedHex, 'hex')
  const supplied = Buffer.from(suppliedHex, 'hex')
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied)
}

export function verifyPkceS256(codeVerifier: string, expectedChallenge: string): boolean {
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(codeVerifier)) return false
  const actualChallenge = crypto.createHash('sha256').update(codeVerifier, 'ascii').digest('base64url')
  const actualBuf = Buffer.from(actualChallenge, 'utf8')
  const expectedBuf = Buffer.from(expectedChallenge, 'utf8')
  return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf)
}

export function validateRedirectUri(rawUri: string): boolean {
  try {
    const parsed = new URL(rawUri)
    if (parsed.hash) return false
    if (DANGEROUS_REDIRECT_SCHEMES.has(parsed.protocol)) return false
    if (parsed.protocol === 'https:') return parsed.hostname.length > 0
    if (parsed.protocol === 'http:') return LOCALHOST_HOSTS.has(parsed.hostname.toLowerCase())
    return /^[a-z][a-z0-9+.-]*:$/.test(parsed.protocol)
  } catch {
    return false
  }
}

export function parseRequestedScopes(rawScope?: string | null): PatScope[] {
  if (!rawScope) return ['read', 'propose']
  const parsed = rawScope
    .split(/[\s,]+/)
    .map(part => part.trim())
    .filter((part): part is PatScope => VALID_SCOPES.has(part as PatScope))
  const unique = Array.from(new Set(parsed))
  return unique.length > 0 ? unique : ['read', 'propose']
}

export function buildProtectedResourceMetadata(request: Request) {
  const origin = resolvePublicOrigin(request)
  return {
    resource: `${origin}/api/mcp`,
    authorization_servers: [origin],
    scopes_supported: ['read', 'propose', 'write'],
    bearer_methods_supported: ['header'],
    resource_name: 'MotionSlides',
    resource_documentation: `${origin}/skills/motionslides/SKILL.md`,
  }
}

export function buildAuthorizationServerMetadata(request: Request) {
  const origin = resolvePublicOrigin(request)
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    revocation_endpoint: `${origin}/api/oauth/revoke`,
    response_types_supported: ['code'],
    response_modes_supported: ['query'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: ['read', 'propose', 'write'],
    service_documentation: `${origin}/skills/motionslides/SKILL.md`,
  }
}

export async function handleProtectedResourceMetadata(request: Request): Promise<Response> {
  return oauthJsonResponse(buildProtectedResourceMetadata(request), 200)
}

export async function handleAuthorizationServerMetadata(request: Request): Promise<Response> {
  return oauthJsonResponse(buildAuthorizationServerMetadata(request), 200)
}

export async function handleOAuthOptions(): Promise<Response> {
  return new Response(null, { status: 204, headers: oauthCorsHeaders })
}

const registerClientSchema = z.object({
  client_name: z.string().trim().min(1).max(120).optional().default('MCP Client'),
  client_uri: z.string().url().optional(),
  redirect_uris: z.array(z.string()).min(1).max(20),
  grant_types: z.array(z.string()).optional().default(['authorization_code', 'refresh_token']),
  response_types: z.array(z.string()).optional().default(['code']),
  token_endpoint_auth_method: z.enum(['none', 'client_secret_post', 'client_secret_basic']).optional().default('none'),
  scope: z.string().max(200).optional().default('read propose'),
})

export async function handleOAuthRegister(request: Request): Promise<Response> {
  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return oauthErrorResponse('invalid_client_metadata', 'Request body must be valid JSON.', 400)
  }

  const parsed = registerClientSchema.safeParse(rawBody)
  if (!parsed.success) {
    return oauthErrorResponse('invalid_client_metadata', parsed.error.issues[0]?.message ?? 'Invalid client metadata.', 400)
  }

  for (const uri of parsed.data.redirect_uris) {
    if (!validateRedirectUri(uri)) {
      return oauthErrorResponse('invalid_redirect_uri', `Redirect URI is not allowed: ${uri}`, 400)
    }
  }

  const clientId = `ms_client_${crypto.randomBytes(12).toString('hex')}`
  const isConfidential = parsed.data.token_endpoint_auth_method !== 'none'
  const rawSecret = isConfidential ? `ms_secret_${crypto.randomBytes(24).toString('base64url')}` : null
  const issuedAt = Math.floor(Date.now() / 1000)

  try {
    await db.insert(oauthClients).values({
      id: clientId,
      clientName: parsed.data.client_name,
      clientUri: parsed.data.client_uri ?? null,
      redirectUris: parsed.data.redirect_uris,
      grantTypes: parsed.data.grant_types,
      responseTypes: parsed.data.response_types,
      tokenEndpointAuthMethod: parsed.data.token_endpoint_auth_method,
      clientSecretHash: rawSecret ? hashOAuthSecret(rawSecret) : null,
      scope: parsed.data.scope,
    })
  } catch (error) {
    return oauthDatabaseErrorResponse(request, 'register', error)
  }

  return oauthJsonResponse({
    client_id: clientId,
    client_id_issued_at: issuedAt,
    client_name: parsed.data.client_name,
    ...(parsed.data.client_uri ? { client_uri: parsed.data.client_uri } : {}),
    redirect_uris: parsed.data.redirect_uris,
    grant_types: parsed.data.grant_types,
    response_types: parsed.data.response_types,
    token_endpoint_auth_method: parsed.data.token_endpoint_auth_method,
    scope: parsed.data.scope,
    ...(rawSecret ? { client_secret: rawSecret, client_secret_expires_at: 0 } : {}),
  }, 201, true)
}

async function parseOAuthParams(request: Request): Promise<Record<string, string>> {
  const contentType = request.headers.get('content-type') ?? ''
  if (contentType.includes('application/json')) {
    const body = await request.json() as Record<string, unknown>
    const result: Record<string, string> = {}
    for (const [key, value] of Object.entries(body)) {
      if (typeof value === 'string') result[key] = value
    }
    return result
  }
  const text = await request.text()
  const params = new URLSearchParams(text)
  const result: Record<string, string> = {}
  for (const [key, value] of params.entries()) {
    result[key] = value
  }
  return result
}

function decodeBasicCredentials(request: Request): { clientId?: string; clientSecret?: string } {
  const header = request.headers.get('authorization')
  if (!header?.toLowerCase().startsWith('basic ')) return {}
  try {
    const decoded = Buffer.from(header.slice(6).trim(), 'base64').toString('utf8')
    const sep = decoded.indexOf(':')
    if (sep === -1) return {}
    const rawId = decoded.slice(0, sep)
    const rawSecret = decoded.slice(sep + 1)
    return {
      clientId: decodeURIComponent(rawId),
      clientSecret: decodeURIComponent(rawSecret),
    }
  } catch {
    return {}
  }
}

async function authenticateOAuthClient(clientId: string, suppliedSecret: string | undefined) {
  const client = await withDbRetry(() => db.query.oauthClients.findFirst({ where: eq(oauthClients.id, clientId) }))
  if (!client) return null
  if (client.tokenEndpointAuthMethod !== 'none') {
    if (!suppliedSecret || !client.clientSecretHash) return null
    if (!timingSafeHexEqual(client.clientSecretHash, hashOAuthSecret(suppliedSecret))) return null
  }
  return client
}

function issueTokenPair() {
  const now = Date.now()
  const accessToken = `ms_oauth_${crypto.randomBytes(32).toString('base64url')}`
  const refreshToken = `ms_refresh_${crypto.randomBytes(32).toString('base64url')}`
  return {
    accessToken,
    refreshToken,
    accessTokenHash: hashOAuthSecret(accessToken),
    refreshTokenHash: hashOAuthSecret(refreshToken),
    expiresAt: new Date(now + ACCESS_TOKEN_TTL_SECONDS * 1000),
    refreshExpiresAt: new Date(now + REFRESH_TOKEN_TTL_SECONDS * 1000),
  }
}

export async function handleOAuthToken(request: Request): Promise<Response> {
  let params: Record<string, string>
  try {
    params = await parseOAuthParams(request)
  } catch {
    return oauthErrorResponse('invalid_request', 'Malformed token request body.', 400)
  }

  const basic = decodeBasicCredentials(request)
  const clientId = params.client_id ?? basic.clientId
  const clientSecret = params.client_secret ?? basic.clientSecret
  if (params.client_id && basic.clientId && params.client_id !== basic.clientId) {
    return oauthErrorResponse('invalid_request', 'Conflicting client_id values.', 400)
  }
  if (!clientId) {
    return oauthErrorResponse('invalid_client', 'client_id is required.', 401)
  }

  try {
    const client = await authenticateOAuthClient(clientId, clientSecret)
    if (!client) {
      return oauthErrorResponse('invalid_client', 'Client authentication failed.', 401)
    }

    const origin = resolvePublicOrigin(request)
    const canonicalResource = normalizeResourceUri(`${origin}/api/mcp`)

    if (params.grant_type === 'authorization_code') {
      const code = params.code
      const redirectUri = params.redirect_uri
      const codeVerifier = params.code_verifier
      if (!code || !redirectUri || !codeVerifier) {
        return oauthErrorResponse('invalid_request', 'code, redirect_uri, and code_verifier are required.', 400)
      }

      const codeHash = hashOAuthSecret(code)
      const consumed = await db.update(oauthAuthCodes)
        .set({ usedAt: new Date() })
        .where(and(eq(oauthAuthCodes.codeHash, codeHash), isNull(oauthAuthCodes.usedAt)))
        .returning()

      const authCode = consumed[0]
      if (!authCode || authCode.clientId !== client.id || authCode.redirectUri !== redirectUri || authCode.expiresAt <= new Date()) {
        return oauthErrorResponse('invalid_grant', 'Authorization code is invalid or expired.', 400)
      }

      if (!verifyPkceS256(codeVerifier, authCode.codeChallenge)) {
        return oauthErrorResponse('invalid_grant', 'PKCE code_verifier verification failed.', 400)
      }

      if (params.resource) {
        try {
          const suppliedResource = normalizeResourceUri(params.resource)
          const expectedResource = authCode.resource ? normalizeResourceUri(authCode.resource) : canonicalResource
          if (suppliedResource !== expectedResource) {
            return oauthErrorResponse('invalid_target', 'Resource does not match the authorized MCP endpoint.', 400)
          }
        } catch {
          return oauthErrorResponse('invalid_target', 'Invalid resource URI.', 400)
        }
      }

      const issued = issueTokenPair()
      await db.insert(oauthTokens).values({
        id: uuid(),
        clientId: client.id,
        clientName: client.clientName,
        userId: authCode.userId,
        accessTokenHash: issued.accessTokenHash,
        refreshTokenHash: issued.refreshTokenHash,
        scopes: authCode.scopes,
        projectIds: authCode.projectIds,
        resource: authCode.resource ?? canonicalResource,
        expiresAt: issued.expiresAt,
        refreshExpiresAt: issued.refreshExpiresAt,
      })

      return oauthJsonResponse({
        access_token: issued.accessToken,
        token_type: 'Bearer',
        expires_in: ACCESS_TOKEN_TTL_SECONDS,
        refresh_token: issued.refreshToken,
        scope: authCode.scopes.join(' '),
      }, 200, true)
    }

    if (params.grant_type === 'refresh_token') {
      const refreshToken = params.refresh_token
      if (!refreshToken) {
        return oauthErrorResponse('invalid_request', 'refresh_token is required.', 400)
      }

      const existing = await withDbRetry(() => db.query.oauthTokens.findFirst({
        where: eq(oauthTokens.refreshTokenHash, hashOAuthSecret(refreshToken)),
      }))

      if (
        !existing ||
        existing.clientId !== client.id ||
        existing.revokedAt ||
        !existing.refreshExpiresAt ||
        existing.refreshExpiresAt <= new Date()
      ) {
        return oauthErrorResponse('invalid_grant', 'Refresh token is invalid or expired.', 400)
      }

      if (params.resource) {
        try {
          const suppliedResource = normalizeResourceUri(params.resource)
          const expectedResource = existing.resource ? normalizeResourceUri(existing.resource) : canonicalResource
          if (suppliedResource !== expectedResource) {
            return oauthErrorResponse('invalid_target', 'Resource does not match the authorized MCP endpoint.', 400)
          }
        } catch {
          return oauthErrorResponse('invalid_target', 'Invalid resource URI.', 400)
        }
      }

      const issued = issueTokenPair()
      const rotated = await db.transaction(async (transaction) => {
        const revoked = await transaction.update(oauthTokens)
          .set({ revokedAt: new Date() })
          .where(and(eq(oauthTokens.id, existing.id), isNull(oauthTokens.revokedAt)))
          .returning({ id: oauthTokens.id })
        if (!revoked[0]) return false

        await transaction.insert(oauthTokens).values({
          id: uuid(),
          clientId: client.id,
          clientName: existing.clientName,
          userId: existing.userId,
          accessTokenHash: issued.accessTokenHash,
          refreshTokenHash: issued.refreshTokenHash,
          scopes: existing.scopes,
          projectIds: existing.projectIds,
          resource: existing.resource ?? canonicalResource,
          expiresAt: issued.expiresAt,
          refreshExpiresAt: issued.refreshExpiresAt,
        })
        return true
      })

      if (!rotated) {
        return oauthErrorResponse('invalid_grant', 'Refresh token has already been used.', 400)
      }

      return oauthJsonResponse({
        access_token: issued.accessToken,
        token_type: 'Bearer',
        expires_in: ACCESS_TOKEN_TTL_SECONDS,
        refresh_token: issued.refreshToken,
        scope: existing.scopes.join(' '),
      }, 200, true)
    }

    return oauthErrorResponse('unsupported_grant_type', `Unsupported grant_type: ${params.grant_type ?? 'missing'}`, 400)
  } catch (error) {
    return oauthDatabaseErrorResponse(request, 'token', error)
  }
}

export async function handleOAuthRevoke(request: Request): Promise<Response> {
  let params: Record<string, string>
  try {
    params = await parseOAuthParams(request)
  } catch {
    return oauthErrorResponse('invalid_request', 'Malformed revocation request body.', 400)
  }

  const token = params.token
  if (!token) {
    return oauthErrorResponse('invalid_request', 'token is required.', 400)
  }

  const tokenHash = hashOAuthSecret(token)
  try {
    await withDbRetry(() => db.update(oauthTokens)
      .set({ revokedAt: new Date() })
      .where(or(eq(oauthTokens.accessTokenHash, tokenHash), eq(oauthTokens.refreshTokenHash, tokenHash))))
  } catch (error) {
    return oauthDatabaseErrorResponse(request, 'revoke', error)
  }

  return oauthJsonResponse({}, 200, true)
}

export async function verifyMcpBearer(
  request: Request,
  requiredScope: PatScope,
  targetProjectId?: string,
): Promise<VerifiedPatContext> {
  const match = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)
  const token = match?.[1]
  if (!token) {
    throw new PatAuthError('PAT_UNAUTHORIZED', 401, 'A valid MotionSlides bearer token is required.')
  }

  if (token.startsWith('ms_pat_')) {
    return verifyPatBearer(request, requiredScope, targetProjectId)
  }

  if (!token.startsWith('ms_oauth_')) {
    throw new PatAuthError('PAT_UNAUTHORIZED', 401, 'A valid MotionSlides bearer token is required.')
  }

  const suppliedHash = hashOAuthSecret(token)
  const row = await withDbRetry(() => db.query.oauthTokens.findFirst({
    where: eq(oauthTokens.accessTokenHash, suppliedHash),
  }))
  if (!row || !timingSafeHexEqual(row.accessTokenHash, suppliedHash)) {
    throw new PatAuthError('PAT_UNAUTHORIZED', 401, 'Invalid OAuth access token.')
  }
  if (row.revokedAt || row.expiresAt <= new Date()) {
    throw new PatAuthError('PAT_UNAUTHORIZED', 401, 'This OAuth access token is expired or revoked.')
  }

  if (row.resource) {
    const expectedResource = normalizeResourceUri(`${resolvePublicOrigin(request)}/api/mcp`)
    if (normalizeResourceUri(row.resource) !== expectedResource) {
      throw new PatAuthError('PAT_UNAUTHORIZED', 401, 'This token is not valid for the MotionSlides MCP resource.')
    }
  }

  if (!hasRequiredScope(row.scopes, requiredScope)) {
    throw new PatAuthError('PAT_FORBIDDEN', 403, `This token does not grant ${requiredScope} access.`)
  }
  if (targetProjectId && !isPatProjectAllowed(row.projectIds, targetProjectId)) {
    throw new PatAuthError('PAT_PROJECT_FORBIDDEN', 403, 'This token cannot access the requested project.')
  }

  try {
    await withDbRetry(() => db.update(oauthTokens)
      .set({ lastUsedAt: new Date() })
      .where(eq(oauthTokens.id, row.id)))
  } catch (error) {
    console.warn('Failed to update OAuth token last-used time:', error)
  }

  return {
    apiKeyId: row.id,
    keyName: row.clientName,
    userId: row.userId,
    scopes: row.scopes,
    projectIds: row.projectIds,
  }
}
