import { createFileRoute } from '@tanstack/react-router'

// Lazily load the vision-critique pipeline (AI SDKs + design compilers) on demand.
export const Route = createFileRoute('/api/design/visual-review')({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const { handleVisualReviewPost } = await import('@/lib/server-handlers/visual-review')
        return handleVisualReviewPost(request)
      },
    },
  },
})
