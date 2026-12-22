import { createFileRoute } from '@tanstack/react-router'
import { auth } from '@/lib/auth'
import { getExportAuthSecret, signExportSessionToken } from '@/lib/export-auth'

export const Route = createFileRoute('/api/export/token')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const origin = request.headers.get('origin')
        if (origin && origin !== new URL(request.url).origin) {
          return Response.json({ error: 'Invalid request origin.' }, { status: 403 })
        }

        const session = await auth.api.getSession({ headers: request.headers })
        if (!session?.user?.id) {
          return Response.json(
            { error: 'Please sign in to export presentations.' },
            { status: 401, headers: { 'Cache-Control': 'no-store' } },
          )
        }

        const secret = getExportAuthSecret()
        if (!secret) {
          if (process.env.NODE_ENV !== 'production') {
            return Response.json(
              { token: null },
              {
                status: 200,
                headers: {
                  'Cache-Control': 'no-store',
                  'X-Content-Type-Options': 'nosniff',
                },
              },
            )
          }
          return Response.json(
            { error: 'Export authentication secret is not configured.' },
            { status: 503 },
          )
        }

        const token = signExportSessionToken(session.user.id, secret)
        return Response.json(
          { token },
          {
            status: 200,
            headers: {
              'Cache-Control': 'no-store',
              'X-Content-Type-Options': 'nosniff',
            },
          },
        )
      },
    },
  },
})
