import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { and, desc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { generatePatToken } from '@/lib/auth-pat'
import { db } from '@/lib/db'
import { apiKeys, projects } from '@/lib/db/schema'
import { uuid } from '@/lib/uuid'

const patScopeSchema = z.enum(['read', 'propose', 'write'])
const createPatSchema = z.object({
  name: z.string().trim().min(1).max(64),
  scopes: z.array(patScopeSchema).min(1),
  projectIds: z.array(z.string()).min(1).nullable().optional(),
  expiresInDays: z.number().int().min(1).max(365).nullable().optional(),
})

async function requireUser() {
  const request = getRequest()
  const session = await auth.api.getSession({ headers: request.headers })
  if (!session) throw new Error('Unauthorized')
  return session.user
}

export const createPatAction = createServerFn({ method: 'POST' })
  .inputValidator(createPatSchema)
  .handler(async ({ data }) => {
    const currentUser = await requireUser()
    const projectIds = data.projectIds ?? null
    if (projectIds) {
      const owned = await db.select({ id: projects.id }).from(projects).where(and(
        eq(projects.ownerId, currentUser.id),
        inArray(projects.id, projectIds),
      ))
      if (owned.length !== new Set(projectIds).size) throw new Error('One or more projects are not owned by this user.')
    }

    const id = uuid()
    const createdAt = new Date()
    const expiresAt = data.expiresInDays
      ? new Date(createdAt.getTime() + data.expiresInDays * 86_400_000)
      : null
    const scopes = Array.from(new Set(data.scopes))
    const token = generatePatToken()
    await db.insert(apiKeys).values({
      id,
      userId: currentUser.id,
      name: data.name,
      keyPrefix: token.keyPrefix,
      keyHash: token.keyHash,
      scopes,
      projectIds,
      expiresAt,
      createdAt,
    })
    return { id, name: data.name, rawToken: token.rawToken, keyPrefix: token.keyPrefix, scopes, projectIds, expiresAt, createdAt }
  })

export const listPatsAction = createServerFn({ method: 'GET' }).handler(async () => {
  const currentUser = await requireUser()
  return db.select({
    id: apiKeys.id,
    name: apiKeys.name,
    keyPrefix: apiKeys.keyPrefix,
    scopes: apiKeys.scopes,
    projectIds: apiKeys.projectIds,
    lastUsedAt: apiKeys.lastUsedAt,
    expiresAt: apiKeys.expiresAt,
    revokedAt: apiKeys.revokedAt,
    createdAt: apiKeys.createdAt,
  }).from(apiKeys).where(eq(apiKeys.userId, currentUser.id)).orderBy(desc(apiKeys.createdAt))
})

export const revokePatAction = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ keyId: z.string() }))
  .handler(async ({ data }) => {
    const currentUser = await requireUser()
    const updated = await db.update(apiKeys)
      .set({ revokedAt: new Date() })
      .where(and(eq(apiKeys.id, data.keyId), eq(apiKeys.userId, currentUser.id)))
      .returning({ id: apiKeys.id })
    if (updated.length === 0) throw new Error('PAT_NOT_FOUND')
    return { success: true }
  })
