import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { DESIGN_DIRECTION_IDS } from '@/lib/agent/design/directions'
import { MAX_ACCENT_IMAGE_BATCH, resolveAccentImages } from '@/lib/media/resolve-accent-images'

const ResolveBatchBodySchema = z.object({
  items: z.array(
    z.object({
      query: z.string().trim().min(1).max(160),
      direction: z.enum(DESIGN_DIRECTION_IDS).optional(),
      orientation: z.enum(['landscape', 'portrait', 'squarish']).optional(),
    }),
  ).min(1).max(MAX_ACCENT_IMAGE_BATCH),
})

export const Route = createFileRoute('/api/media/resolve-batch')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const origin = request.headers.get('origin')
        if (origin && origin !== new URL(request.url).origin) {
          return Response.json({ error: 'Invalid request origin.' }, { status: 403 })
        }
        const session = await auth.api.getSession({ headers: request.headers })
        if (!session?.user?.id) {
          return Response.json({ error: 'Sign in to resolve visual assets.' }, { status: 401 })
        }
        const parsed = ResolveBatchBodySchema.safeParse(await request.json().catch(() => null))
        if (!parsed.success) {
          return Response.json({ error: 'Invalid media batch request.' }, { status: 400 })
        }
        const results = await resolveAccentImages(parsed.data.items, request)
        return Response.json(
          { results },
          { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } },
        )
      },
    },
  },
})
