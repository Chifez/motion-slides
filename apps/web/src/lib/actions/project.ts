import { createServerFn } from '@tanstack/react-start'
import { db, withDbRetry } from '../db'
import { projectCommits, projectSuggestions, projects } from '../db/schema'
import { eq, and, or, sql, inArray, desc } from 'drizzle-orm'
import { auth } from '../auth'
import { z } from 'zod'
import { getRequest } from '@tanstack/react-start/server'
import { uuid } from '../uuid'
import type { Project } from '@motionslides/shared'
import { getDatabaseErrorMessage, isDatabaseSchemaError } from '../db/errors'
import { toPublicEmbedProject } from '../embed-dto'


const projectSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().default(''),
  slides: z.array(z.unknown()).default([]),
  transitions: z.array(z.unknown()).default([]),
  prototypeLayout: z.record(z.string(), z.object({ x: z.number(), y: z.number() })).default({}),
  playbackSettings: z.record(z.string(), z.unknown()).optional(),
  shareKey: z.string(),
  visibility: z.enum(['private', 'link-shared', 'collaborative', 'public']).default('private'),
  createdAt: z.number(),
  updatedAt: z.number(),
  revision: z.number().int().min(1).optional(),
  baseRevision: z.number().int().min(1).optional(),
  headCommitId: z.string().nullable().optional(),
  forkedFromId: z.string().nullable().optional(),
  captions: z.array(z.unknown()).optional(),
  synced: z.boolean().optional(),
  localAuthorId: z.string().optional(),
})


export const syncProjectsAction = createServerFn({ method: 'POST' })
  .inputValidator(z.array(projectSchema))
  .handler(async ({ data: projectsToSync }) => {
    try {
      const request = getRequest()
      const session = await auth.api.getSession({ headers: request.headers })

      if (!session) {
        return { success: false, error: 'Unauthorized: You must be logged in to sync projects.', code: 'UNAUTHORIZED' }
      }

      const userId = session.user.id

      const synced: Array<{ id: string; revision: number; updatedAt: number }> = []
      const conflicts: Array<{ id: string; serverRevision: number; serverUpdatedAt: number; headCommitId: string | null }> = []
      const errors: Array<{ id: string; error: string }> = []

      await db.transaction(async (transaction) => {
        for (const project of projectsToSync) {
          const existing = await transaction.query.projects.findFirst({ where: eq(projects.id, project.id) })
          if (!existing) {
            const inserted = await transaction.insert(projects).values({
              id: project.id,
              ownerId: userId,
              name: project.name,
              description: project.description ?? '',
              slides: project.slides ?? [],
              transitions: project.transitions ?? [],
              prototypeLayout: project.prototypeLayout ?? {},
              playbackSettings: project.playbackSettings ?? {},
              captions: project.captions ?? [],
              shareKey: project.shareKey,
              visibility: project.visibility ?? 'private',
              createdAt: project.createdAt,
              updatedAt: project.updatedAt,
              revision: 1,
              headCommitId: project.headCommitId ?? null,
              forkedFromId: project.forkedFromId ?? null,
            })
              .returning({ id: projects.id, revision: projects.revision, updatedAt: projects.updatedAt })
            synced.push(inserted[0])
            continue
          }

          const authorized = existing.ownerId === userId || (
            existing.visibility === 'collaborative' && existing.shareKey === project.shareKey
          )
          if (!authorized) {
            errors.push({ id: project.id, error: 'Access denied.' })
            continue
          }

          const clientBaseRevision = project.baseRevision ?? project.revision
          const hasRevisionConflict = clientBaseRevision !== undefined && existing.revision > clientBaseRevision
          const hasLegacyConflict = clientBaseRevision === undefined && existing.updatedAt > project.updatedAt
          if ((hasRevisionConflict || hasLegacyConflict) && existing.updatedAt === project.updatedAt) {
            // The server already holds this exact client write (same edit timestamp). This happens
            // when a previous sync committed but its response was lost (e.g. a Worker 503 / network
            // drop), leaving the client on a stale revision. Acknowledge it instead of flagging a
            // permanent self-conflict.
            synced.push({ id: existing.id, revision: existing.revision, updatedAt: existing.updatedAt })
            continue
          }
          if (hasRevisionConflict || hasLegacyConflict) {
            conflicts.push({
              id: project.id,
              serverRevision: existing.revision,
              serverUpdatedAt: existing.updatedAt,
              headCommitId: existing.headCommitId,
            })
            continue
          }

          const updated = await transaction.update(projects).set({
            name: project.name,
            description: project.description,
            slides: project.slides,
            transitions: project.transitions,
            prototypeLayout: project.prototypeLayout,
            playbackSettings: project.playbackSettings ?? existing.playbackSettings,
            captions: project.captions ?? existing.captions,
            visibility: project.visibility,
            shareKey: project.shareKey,
            updatedAt: project.updatedAt,
            headCommitId: project.headCommitId ?? existing.headCommitId,
            forkedFromId: project.forkedFromId ?? existing.forkedFromId,
            revision: sql`${projects.revision} + 1`,
          }).where(and(eq(projects.id, project.id), eq(projects.revision, existing.revision)))
            .returning({ id: projects.id, revision: projects.revision, updatedAt: projects.updatedAt })
          if (updated[0]) {
            synced.push(updated[0])
          } else {
            const latest = await transaction.query.projects.findFirst({ where: eq(projects.id, project.id) })
            conflicts.push({
              id: project.id,
              serverRevision: latest?.revision ?? existing.revision + 1,
              serverUpdatedAt: latest?.updatedAt ?? project.updatedAt,
              headCommitId: latest?.headCommitId ?? existing.headCommitId,
            })
          }
        }
      })

      return { success: conflicts.length === 0 && errors.length === 0, count: synced.length, synced, conflicts, errors }
    } catch (error: unknown) {
      const errorMessage = getDatabaseErrorMessage(error)
      console.error('Sync error:', errorMessage)
      // Check if this was a security failure (e.g. tried to update a project they don't own/have key for)
      // Note: onConflictDoUpdate silently fails to update if WHERE isn't met.
      // We'd need to check rows affected to be 100% sure, but for now we'll return success.
      return { success: false, error: errorMessage, code: isDatabaseSchemaError(error) ? 'SCHEMA_OUT_OF_DATE' : 'SYNC_ERROR' }
    }
  })

/**
 * Server Action to rotate a project's share key (revokes old links).
 */
export const rotateShareKeyAction = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ projectId: z.string() }))
  .handler(async ({ data: { projectId } }) => {
    const request = getRequest()
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session) throw new Error('Unauthorized')

    const newKey = uuid()
    const updatedAt = Date.now()
    
    await db.update(projects)
      .set({ shareKey: newKey, updatedAt })
      .where(and(
        eq(projects.id, projectId),
        eq(projects.ownerId, session.user.id)
      ))

    return { success: true, newKey, updatedAt }
  })

export const updateProjectVisibilityAction = createServerFn({ method: 'POST' })
  .inputValidator(z.object({
    projectId: z.string(),
    visibility: z.enum(['private', 'link-shared', 'collaborative', 'public']),
    rotateKey: z.boolean().optional(),
  }))
  .handler(async ({ data: { projectId, visibility, rotateKey } }) => {
    const request = getRequest()
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session) throw new Error('Unauthorized')

    const newKey = rotateKey ? uuid() : undefined
    const updatedAt = Date.now()
    const updates: {
      visibility: typeof visibility
      updatedAt: number
      shareKey?: string
    } = {
      visibility,
      updatedAt,
    }

    if (newKey) {
      updates.shareKey = newKey
    }

    await db.update(projects)
      .set(updates)
      .where(and(
        eq(projects.id, projectId),
        eq(projects.ownerId, session.user.id)
      ))

    return { success: true, shareKey: newKey, updatedAt }
  })

export const listRemoteProjectsAction = createServerFn({ method: 'GET' })
  .handler(async () => {
    try {
      const request = getRequest()
      const session = await auth.api.getSession({ headers: request.headers })
      if (!session) return []

      const userProjects = await withDbRetry(() => db.query.projects.findMany({
        where: eq(projects.ownerId, session.user.id),
        columns: { id: true }
      }))
      
      const userProjectIds = userProjects.map(p => p.id)
      
      const results = await withDbRetry(() => db.query.projects.findMany({
        where: or(
          eq(projects.ownerId, session.user.id),
          userProjectIds.length > 0 ? inArray(projects.forkedFromId, userProjectIds) : undefined
        )
      }))
      return results as unknown as Project[]
    } catch (err) {
      console.error('Failed to list remote projects:', err)
      throw new Error(getDatabaseErrorMessage(err))
    }
  })

export const getRemoteProjectAction = createServerFn({ method: 'GET' })
  .inputValidator(z.object({ projectId: z.string(), shareKey: z.string().optional() }))
  .handler(async ({ data: { projectId, shareKey } }) => {
    const request = getRequest()

    const result = await withDbRetry(() => db.query.projects.findFirst({
      where: eq(projects.id, projectId)
    }))

    if (!result) {
      return null
    }

    if (result.visibility === 'public') return result as unknown as Project

    const session = await auth.api.getSession({ headers: request.headers })
    const isOwner = session && session.user.id === result.ownerId
    if (isOwner) return result as unknown as Project

    const isShared = result.visibility === 'link-shared' || result.visibility === 'collaborative'
    if (isShared) {
      const keysMatch = shareKey === result.shareKey
      if (shareKey && keysMatch) {
        return result as unknown as Project
      }
    }

    if (!isShared) {
      throw new Error('Access Denied: This project is private.')
    }
    throw new Error('Access Denied: Invalid or expired share key.')
  })

export const getEmbedProjectAction = createServerFn({ method: 'GET' })
  .inputValidator(z.object({ projectId: z.string(), shareKey: z.string().optional() }))
  .handler(async ({ data: { projectId, shareKey } }) => {
    const request = getRequest()

    const result = await withDbRetry(() => db.query.projects.findFirst({
      where: eq(projects.id, projectId),
    }))

    if (!result) {
      return { status: 'not_found' as const, project: null }
    }

    if (result.visibility === 'public') {
      return { status: 'ok' as const, project: toPublicEmbedProject(result as unknown as Project) }
    }

    const session = await auth.api.getSession({ headers: request.headers })
    const isOwner = Boolean(session && session.user.id === result.ownerId)
    if (isOwner) {
      return { status: 'ok' as const, project: toPublicEmbedProject(result as unknown as Project) }
    }

    const isLegacyShared = result.visibility === 'link-shared' || result.visibility === 'collaborative'
    if (isLegacyShared && shareKey && shareKey === result.shareKey) {
      return { status: 'ok' as const, project: toPublicEmbedProject(result as unknown as Project) }
    }

    return { status: 'access_denied' as const, project: null }
  })

export const getProjectSyncHeadAction = createServerFn({ method: 'GET' })
  .inputValidator(z.object({ projectId: z.string(), shareKey: z.string().optional() }))
  .handler(async ({ data: { projectId, shareKey } }) => {
    const request = getRequest()
    const project = await withDbRetry(() => db.query.projects.findFirst({ where: eq(projects.id, projectId) }))
    if (!project) throw new Error('Project not found')

    const session = await auth.api.getSession({ headers: request.headers })
    const isOwner = session?.user.id === project.ownerId
    const isPublic = project.visibility === 'public'
    const isShared = (project.visibility === 'link-shared' || project.visibility === 'collaborative') && Boolean(shareKey) && shareKey === project.shareKey
    if (!isOwner && !isPublic && !isShared) throw new Error('Access denied')

    const [pendingSuggestions, latestCommit] = await Promise.all([
      isOwner
        ? db.query.projectSuggestions.findMany({
            where: and(eq(projectSuggestions.projectId, projectId), eq(projectSuggestions.status, 'pending')),
            columns: { id: true },
          })
        : Promise.resolve([]),
      db.query.projectCommits.findFirst({
        where: eq(projectCommits.projectId, projectId),
        orderBy: [desc(projectCommits.createdAt)],
        columns: { authorName: true, message: true },
      }),
    ])

    return {
      revision: project.revision,
      updatedAt: project.updatedAt,
      headCommitId: project.headCommitId,
      pendingSuggestionsCount: isOwner ? pendingSuggestions.length : 0,
      latestCommitAuthor: latestCommit?.authorName,
      latestCommitMessage: latestCommit?.message,
    }
  })

export const deleteRemoteProjectAction = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ projectId: z.string() }))
  .handler(async ({ data: { projectId } }) => {
    const request = getRequest()
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session) throw new Error('Unauthorized')

    await db.delete(projects)
      .where(
        and(
          eq(projects.id, projectId),
          eq(projects.ownerId, session.user.id)
        )
      )

    return { success: true }
  })
