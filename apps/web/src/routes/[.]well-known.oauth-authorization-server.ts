import { createFileRoute } from '@tanstack/react-router'
import { handleAuthorizationServerMetadata, handleOAuthOptions } from '@/lib/mcp/oauth'

export const Route = createFileRoute('/.well-known/oauth-authorization-server')({
  server: {
    handlers: {
      GET: ({ request }) => handleAuthorizationServerMetadata(request),
      OPTIONS: () => handleOAuthOptions(),
    },
  },
})
