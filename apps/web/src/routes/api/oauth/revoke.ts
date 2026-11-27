import { createFileRoute } from '@tanstack/react-router'
import { handleOAuthOptions, handleOAuthRevoke } from '@/lib/mcp/oauth'

export const Route = createFileRoute('/api/oauth/revoke')({
  server: {
    handlers: {
      POST: ({ request }) => handleOAuthRevoke(request),
      OPTIONS: () => handleOAuthOptions(),
    },
  },
})
