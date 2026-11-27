import { createFileRoute } from '@tanstack/react-router'
import { handleMcpDelete, handleMcpGet, handleMcpOptions, handleMcpPost } from '@/lib/mcp/handler'

export const Route = createFileRoute('/api/mcp')({
  server: {
    handlers: {
      POST: ({ request }) => handleMcpPost(request),
      GET: ({ request }) => handleMcpGet(request),
      DELETE: () => handleMcpDelete(),
      OPTIONS: () => handleMcpOptions(),
    },
  },
})
