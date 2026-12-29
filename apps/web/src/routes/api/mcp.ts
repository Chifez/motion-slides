import { createFileRoute } from '@tanstack/react-router'

// The MCP handler registers every agent tool (and transitively the ELK/design compilers),
// so it is imported on demand instead of during Worker module evaluation.
const loadMcpHandler = () => import('@/lib/mcp/handler')

export const Route = createFileRoute('/api/mcp')({
  server: {
    handlers: {
      POST: async ({ request }) => (await loadMcpHandler()).handleMcpPost(request),
      GET: async ({ request }) => (await loadMcpHandler()).handleMcpGet(request),
      DELETE: async () => (await loadMcpHandler()).handleMcpDelete(),
      OPTIONS: async () => (await loadMcpHandler()).handleMcpOptions(),
    },
  },
})
