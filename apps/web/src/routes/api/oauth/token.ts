import { createFileRoute } from '@tanstack/react-router'
import { handleOAuthOptions, handleOAuthToken } from '@/lib/mcp/oauth'

export const Route = createFileRoute('/api/oauth/token')({
  server: {
    handlers: {
      POST: ({ request }) => handleOAuthToken(request),
      OPTIONS: () => handleOAuthOptions(),
    },
  },
})
