import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { searchStockImages } from '@/lib/media/stock-images'

const Query = z.object({
  q: z.string().trim().min(2).max(120),
  orientation: z.enum(['landscape', 'portrait', 'squarish']).default('landscape'),
  direction: z.enum(['editorial', 'vibrant', 'studio', 'botanical', 'technical', 'minimal']).optional(),
})

export const Route = createFileRoute('/api/media/stock-search')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await auth.api.getSession({ headers: request.headers })
        if (!session?.user?.id) return Response.json({ error: 'Sign in to search visual assets.' }, { status: 401 })
        const url = new URL(request.url)
        const parsed = Query.safeParse(Object.fromEntries(url.searchParams))
        if (!parsed.success) return Response.json({ error: 'Invalid stock search parameters.' }, { status: 400 })
        const candidates = await searchStockImages(parsed.data.q, parsed.data.orientation, parsed.data.direction)
        return Response.json({ candidates }, { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
      },
    },
  },
})
