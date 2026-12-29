import { createFileRoute } from '@tanstack/react-router'

// Lazily load the taste-extraction pipeline (AI SDKs) on demand.
export const Route = createFileRoute('/api/design/extract-taste')({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const { handleExtractTastePost } = await import('@/lib/server-handlers/extract-taste')
        return handleExtractTastePost(request)
      },
    },
  },
})
