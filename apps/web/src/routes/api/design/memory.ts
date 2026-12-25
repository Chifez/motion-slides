import { createFileRoute } from '@tanstack/react-router'
import { and, eq, desc } from 'drizzle-orm'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { tasteProfiles, userDesignPreferences, projects } from '@/lib/db/schema'
import { TasteProfileSchema } from '@/lib/agent/design/taste-extractor'

const Update = z.object({
  defaultProfileId: z.string().uuid().nullable().optional(),
  confirmedRules: z.array(z.string().trim().min(1).max(140)).max(10).optional(),
  projectId: z.string().uuid().optional(),
  projectProfileId: z.string().uuid().nullable().optional(),
  dismissSignal: z.object({
    genre: z.string().trim().min(1).max(30),
    rule: z.string().trim().min(1).max(140),
  }).optional(),
})
const EditProfile = z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(80).optional(), maxWordsPerSlide: z.number().int().min(25).max(85).optional(), cornerStyle: z.enum(['sharp', 'crisp', 'rounded', 'pill']).optional(), whitespaceTarget: z.enum(['airy', 'balanced', 'analytical']).optional() })

export const Route = createFileRoute('/api/design/memory')({ server: { handlers: {
  GET: async ({ request }) => {
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session?.user?.id) return Response.json({ error: 'Sign in to view design memory.' }, { status: 401 })
    const emptyPreferences = { defaultProfileId: null, confirmedRules: [], pendingSignals: [], projectProfiles: {} }
    try {
      const [profiles, prefs] = await Promise.all([
        db.select().from(tasteProfiles).where(eq(tasteProfiles.ownerId, session.user.id)).orderBy(desc(tasteProfiles.updatedAt)).limit(30),
        db.query.userDesignPreferences.findFirst({ where: eq(userDesignPreferences.userId, session.user.id) }),
      ])
      return Response.json({ profiles, preferences: prefs ?? emptyPreferences }, { headers: { 'Cache-Control': 'no-store' } })
    } catch (err) {
      console.warn('[api/design/memory] Falling back to empty design memory:', err)
      return Response.json({ profiles: [], preferences: emptyPreferences }, { headers: { 'Cache-Control': 'no-store' } })
    }
  },
  POST: async ({ request }) => {
    const origin = request.headers.get('origin')
    if (origin && origin !== new URL(request.url).origin) return Response.json({ error: 'Invalid origin.' }, { status: 403 })
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session?.user?.id) return Response.json({ error: 'Sign in to edit design memory.' }, { status: 401 })
    const parsed = Update.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return Response.json({ error: parsed.error.message }, { status: 400 })
    const current = await db.query.userDesignPreferences.findFirst({ where: eq(userDesignPreferences.userId, session.user.id) })
    const defaultProfileId = parsed.data.defaultProfileId === undefined ? current?.defaultProfileId ?? null : parsed.data.defaultProfileId
    for (const id of [defaultProfileId, parsed.data.projectProfileId]) {
      if (!id) continue
      const owned = await db.query.tasteProfiles.findFirst({ where: and(eq(tasteProfiles.id, id), eq(tasteProfiles.ownerId, session.user.id)) })
      if (!owned) return Response.json({ error: 'Profile not found.' }, { status: 404 })
    }
    const projectProfiles = { ...(current?.projectProfiles ?? {}) }
    if (parsed.data.projectId && parsed.data.projectProfileId !== undefined) {
      const ownedProject = await db.query.projects.findFirst({ where: and(eq(projects.id, parsed.data.projectId), eq(projects.ownerId, session.user.id)) })
      if (!ownedProject) return Response.json({ error: 'Project not found.' }, { status: 404 })
      if (parsed.data.projectProfileId) projectProfiles[parsed.data.projectId] = parsed.data.projectProfileId
      else delete projectProfiles[parsed.data.projectId]
    }
    const confirmedRules = parsed.data.confirmedRules ?? current?.confirmedRules ?? []
    const dismiss = parsed.data.dismissSignal
    const pendingSignals = (current?.pendingSignals ?? []).filter(signal => {
      if (confirmedRules.includes(`${signal.genre}: ${signal.rule}`)) return false
      if (dismiss && signal.genre === dismiss.genre && signal.rule === dismiss.rule) return false
      return true
    })
    const [preferences] = await db.insert(userDesignPreferences).values({ userId: session.user.id, defaultProfileId, confirmedRules, pendingSignals, projectProfiles, updatedAt: Date.now() })
      .onConflictDoUpdate({ target: userDesignPreferences.userId, set: { defaultProfileId, confirmedRules, pendingSignals, projectProfiles, updatedAt: Date.now() } }).returning()
    if (parsed.data.defaultProfileId !== undefined) {
      await db.update(tasteProfiles).set({ isDefault: false }).where(eq(tasteProfiles.ownerId, session.user.id))
      if (defaultProfileId) await db.update(tasteProfiles).set({ isDefault: true }).where(and(eq(tasteProfiles.id, defaultProfileId), eq(tasteProfiles.ownerId, session.user.id)))
    }
    return Response.json({ preferences })
  },
  PATCH: async ({ request }) => {
    const origin = request.headers.get('origin')
    if (origin && origin !== new URL(request.url).origin) return Response.json({ error: 'Invalid origin.' }, { status: 403 })
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session?.user?.id) return Response.json({ error: 'Sign in to edit taste profiles.' }, { status: 401 })
    const parsed = EditProfile.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return Response.json({ error: parsed.error.message }, { status: 400 })
    const existing = await db.query.tasteProfiles.findFirst({ where: and(eq(tasteProfiles.id, parsed.data.id), eq(tasteProfiles.ownerId, session.user.id)) })
    if (!existing) return Response.json({ error: 'Profile not found.' }, { status: 404 })
    const prior = TasteProfileSchema.safeParse(existing.profileJson)
    if (!prior.success) return Response.json({ error: 'Stored profile is invalid.' }, { status: 422 })
    const profile = TasteProfileSchema.parse({
      ...prior.data, name: parsed.data.name ?? prior.data.name,
      geometry: { ...prior.data.geometry, cornerStyle: parsed.data.cornerStyle ?? prior.data.geometry.cornerStyle, whitespaceTarget: parsed.data.whitespaceTarget ?? prior.data.geometry.whitespaceTarget },
      typography: { ...prior.data.typography, maxWordsPerSlide: parsed.data.maxWordsPerSlide ?? prior.data.typography.maxWordsPerSlide },
    })
    const [saved] = await db.update(tasteProfiles).set({ name: profile.name, profileJson: profile, updatedAt: Date.now() }).where(and(eq(tasteProfiles.id, parsed.data.id), eq(tasteProfiles.ownerId, session.user.id))).returning()
    return Response.json({ profile: saved })
  },
  DELETE: async ({ request }) => {
    const origin = request.headers.get('origin')
    if (origin && origin !== new URL(request.url).origin) return Response.json({ error: 'Invalid origin.' }, { status: 403 })
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session?.user?.id) return Response.json({ error: 'Sign in to delete taste profiles.' }, { status: 401 })
    const id = new URL(request.url).searchParams.get('id')
    if (!id || !z.string().uuid().safeParse(id).success) return Response.json({ error: 'Invalid profile ID.' }, { status: 400 })
    const deleted = await db.delete(tasteProfiles).where(and(eq(tasteProfiles.id, id), eq(tasteProfiles.ownerId, session.user.id))).returning({ id: tasteProfiles.id })
    if (!deleted.length) return Response.json({ error: 'Profile not found.' }, { status: 404 })
    const prefs = await db.query.userDesignPreferences.findFirst({ where: eq(userDesignPreferences.userId, session.user.id) })
    if (prefs) await db.update(userDesignPreferences).set({ defaultProfileId: prefs.defaultProfileId === id ? null : prefs.defaultProfileId, projectProfiles: Object.fromEntries(Object.entries(prefs.projectProfiles).filter(([, profileId]) => profileId !== id)), updatedAt: Date.now() }).where(eq(userDesignPreferences.userId, session.user.id))
    return Response.json({ success: true })
  },
} } })
