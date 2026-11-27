import { createFileRoute } from '@tanstack/react-router'
import { handleOAuthOptions, handleProtectedResourceMetadata } from '@/lib/mcp/oauth'

export const Route = createFileRoute('/.well-known/oauth-protected-resource')({
  server: {
    handlers: {
      GET: ({ request }) => handleProtectedResourceMetadata(request),
      OPTIONS: () => handleOAuthOptions(),
    },
  },
})
