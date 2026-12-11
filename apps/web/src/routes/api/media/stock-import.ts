import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { importStockImage } from '@/lib/media/stock-images'

const Body = z.object({ assetRef: z.string().trim().min(1).max(100) })

export const Route = createFileRoute('/api/media/stock-import')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const origin = request.headers.get('origin')
        if (origin && origin !== new URL(request.url).origin) return Response.json({ error: 'Invalid request origin.' }, { status: 403 })
        const session = await auth.api.getSession({ headers: request.headers })
        if (!session?.user?.id) return Response.json({ error: 'Sign in to import visual assets.' }, { status: 401 })
        let input: z.infer<typeof Body>
        try { input = Body.parse(await request.json()) }
        catch { return Response.json({ error: 'Invalid asset reference.' }, { status: 400 }) }
        try {
          const asset = await importStockImage(input.assetRef, request)
          return Response.json(asset, { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
        } catch (error) {
          return Response.json({ error: error instanceof Error ? error.message : 'Image import failed.' }, { status: 422 })
        }
      },
    },
  },
})
