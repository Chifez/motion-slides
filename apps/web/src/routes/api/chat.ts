import { createFileRoute } from '@tanstack/react-router'

// The chat handler pulls in the AI SDKs, every agent tool schema, and the design compilers.
// Loading it lazily keeps those modules out of the Worker's cold-start path, so pages and
// lightweight API routes never pay their parse/evaluation cost (Cloudflare Error 1102).
export const Route = createFileRoute('/api/chat')({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const { handleChatPost } = await import('@/lib/server-handlers/chat')
        return handleChatPost(request)
      },
    },
  },
})
