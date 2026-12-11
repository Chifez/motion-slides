import { createFileRoute } from '@tanstack/react-router'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { userDesignPreferences } from '@/lib/db/schema'
import { diffPreferenceSignals, type SlideFingerprint } from '@/lib/agent/design/preference-signals'

const Fingerprint = z.object({ id: z.string().max(100), genre: z.string().max(30), direction: z.string().max(40), layout: z.string().max(40), headingFont: z.string().max(80), words: z.number().int().min(0).max(3000), cornerRadius: z.number().min(0).max(200) })
const Body = z.object({ before: z.array(Fingerprint).max(100), after: z.array(Fingerprint).max(100) })

export const Route = createFileRoute('/api/design/signals')({ server: { handlers: { POST: async ({ request }) => {
  const origin = request.headers.get('origin')
  if (origin && origin !== new URL(request.url).origin) return Response.json({ error: 'Invalid origin.' }, { status: 403 })
  const session = await auth.api.getSession({ headers: request.headers })
  if (!session?.user?.id) return Response.json({ error: 'Sign in to save design signals.' }, { status: 401 })
  const parsed = Body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: parsed.error.message }, { status: 400 })
  const signals = diffPreferenceSignals(parsed.data.before as SlideFingerprint[], parsed.data.after as SlideFingerprint[])
  if (!signals.length) return Response.json({ signals: [] })
  const current = await db.query.userDesignPreferences.findFirst({ where: eq(userDesignPreferences.userId, session.user.id) })
  const prior = current?.pendingSignals ?? []
  const existing = new Set(prior.map(signal => `${signal.genre}:${signal.rule}`))
  const pendingSignals = [...prior, ...signals.filter(signal => !existing.has(`${signal.genre}:${signal.rule}`))].slice(-20)
  await db.insert(userDesignPreferences).values({ userId: session.user.id, defaultProfileId: current?.defaultProfileId ?? null, confirmedRules: current?.confirmedRules ?? [], pendingSignals, projectProfiles: current?.projectProfiles ?? {}, updatedAt: Date.now() })
    .onConflictDoUpdate({ target: userDesignPreferences.userId, set: { pendingSignals, updatedAt: Date.now() } })
  return Response.json({ signals })
} } } })
