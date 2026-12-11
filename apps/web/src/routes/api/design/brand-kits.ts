import { createFileRoute } from '@tanstack/react-router'
import { eq, and, desc } from 'drizzle-orm'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { brandKits } from '@/lib/db/schema'
import { BrandKitInputSchema, compileBrandTokens } from '@/lib/agent/design/brand-compiler'

const SaveBody = BrandKitInputSchema.extend({ id: z.string().uuid().optional() })

async function owner(request: Request) {
  return (await auth.api.getSession({ headers: request.headers }))?.user?.id
}
function sameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  return !origin || origin === new URL(request.url).origin
}

export const Route = createFileRoute('/api/design/brand-kits')({
  server: { handlers: {
    GET: async ({ request }) => {
      const ownerId = await owner(request)
      if (!ownerId) return Response.json({ error: 'Sign in to view brand kits.' }, { status: 401 })
      const kits = await db.select().from(brandKits).where(eq(brandKits.ownerId, ownerId)).orderBy(desc(brandKits.updatedAt)).limit(30)
      return Response.json({ kits }, { headers: { 'Cache-Control': 'no-store' } })
    },
    POST: async ({ request }) => {
      if (!sameOrigin(request)) return Response.json({ error: 'Invalid origin.' }, { status: 403 })
      const ownerId = await owner(request)
      if (!ownerId) return Response.json({ error: 'Sign in to save brand kits.' }, { status: 401 })
      const parsed = SaveBody.safeParse(await request.json().catch(() => null))
      if (!parsed.success) return Response.json({ error: parsed.error.message }, { status: 400 })
      const { id, ...input } = parsed.data
      const tokens = compileBrandTokens(input)
      const now = Date.now()
      if (id) {
        const [kit] = await db.update(brandKits).set({ ...input, secondaryHex: input.secondaryHex ?? null, canvasHex: input.canvasHex ?? null, logoAssetId: input.logoAssetId ?? null, tokensJson: tokens, updatedAt: now })
          .where(and(eq(brandKits.id, id), eq(brandKits.ownerId, ownerId))).returning()
        if (!kit) return Response.json({ error: 'Brand kit not found.' }, { status: 404 })
        return Response.json({ kit })
      }
      const [kit] = await db.insert(brandKits).values({ id: crypto.randomUUID(), ownerId, ...input, secondaryHex: input.secondaryHex ?? null, canvasHex: input.canvasHex ?? null, logoAssetId: input.logoAssetId ?? null, tokensJson: tokens, createdAt: now, updatedAt: now }).returning()
      return Response.json({ kit }, { status: 201 })
    },
    DELETE: async ({ request }) => {
      if (!sameOrigin(request)) return Response.json({ error: 'Invalid origin.' }, { status: 403 })
      const ownerId = await owner(request)
      if (!ownerId) return Response.json({ error: 'Sign in to delete brand kits.' }, { status: 401 })
      const id = new URL(request.url).searchParams.get('id')
      if (!id || !z.string().uuid().safeParse(id).success) return Response.json({ error: 'Invalid kit ID.' }, { status: 400 })
      const deleted = await db.delete(brandKits).where(and(eq(brandKits.id, id), eq(brandKits.ownerId, ownerId))).returning({ id: brandKits.id })
      if (!deleted.length) return Response.json({ error: 'Brand kit not found.' }, { status: 404 })
      return Response.json({ success: true })
    },
  } },
})
