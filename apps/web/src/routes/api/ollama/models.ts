import { createFileRoute } from '@tanstack/react-router'
import { listLocalOllamaModels } from '@/lib/agent/ollama'

export const Route = createFileRoute('/api/ollama/models')({
  server: {
    handlers: {
      GET: async () => {
        const models = await listLocalOllamaModels()
        return Response.json({ models })
      },
    },
  },
})
