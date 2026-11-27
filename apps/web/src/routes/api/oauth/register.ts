import { createFileRoute } from '@tanstack/react-router'
import { handleOAuthOptions, handleOAuthRegister } from '@/lib/mcp/oauth'

export const Route = createFileRoute('/api/oauth/register')({
  server: {
    handlers: {
      POST: ({ request }) => handleOAuthRegister(request),
      OPTIONS: () => handleOAuthOptions(),
    },
  },
})
