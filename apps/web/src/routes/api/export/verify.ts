import { createFileRoute } from '@tanstack/react-router'
import { getExportAuthSecret, verifyExportSessionToken } from '@/lib/export-auth'

export const Route = createFileRoute('/api/export/verify')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const authHeader = request.headers.get('authorization') ?? ''
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
        if (!token) {
          return Response.json(
            { error: 'Missing export token.' },
            { status: 401, headers: { 'Cache-Control': 'no-store' } },
          )
        }

        const verified = verifyExportSessionToken(token, getExportAuthSecret())
        if (!verified) {
          return Response.json(
            { error: 'Invalid or expired export token.' },
            { status: 401, headers: { 'Cache-Control': 'no-store' } },
          )
        }

        return Response.json(
          { user: { id: verified.userId } },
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
