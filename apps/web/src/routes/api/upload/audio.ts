import { createFileRoute } from '@tanstack/react-router'
import { auth } from '@/lib/auth'
import {
  ALLOWED_AUDIO_MIMES,
  MAX_AUDIO_UPLOAD_BYTES,
  detectAudioMime,
  ensureAudioExtension,
} from '@/lib/audio-validation'
import { getStorageProvider } from '@/lib/storage'

export const Route = createFileRoute('/api/upload/audio')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const origin = request.headers.get('origin')
          if (origin && origin !== new URL(request.url).origin) {
            return Response.json({ error: 'Invalid request origin.' }, { status: 403 })
          }

          const session = await auth.api.getSession({ headers: request.headers })
          if (!session?.user?.id) {
            return Response.json({ error: 'Sign in to upload audio files.' }, { status: 401 })
          }

          const contentLength = Number(request.headers.get('content-length') ?? 0)
          if (contentLength > MAX_AUDIO_UPLOAD_BYTES + 1024 * 1024) {
            return Response.json(
              { error: 'Audio file must be between 1 byte and 25 MB.' },
              { status: 413 },
            )
          }

          const formData = await request.formData()
          const file = formData.get('file')
          const durationStr = formData.get('duration')

          if (!(file instanceof File)) {
            return Response.json({ error: 'No audio file uploaded.' }, { status: 400 })
          }

          if (file.size <= 0 || file.size > MAX_AUDIO_UPLOAD_BYTES) {
            return Response.json(
              { error: 'Audio file must be between 1 byte and 25 MB.' },
              { status: 400 },
            )
          }

          const uint8Array = new Uint8Array(await file.arrayBuffer())
          const detectedMime = detectAudioMime(uint8Array)
          if (!detectedMime || !ALLOWED_AUDIO_MIMES.has(detectedMime)) {
            return Response.json(
              {
                error:
                  'Unsupported audio format. Upload an MP3, WAV, M4A, WebM, OGG, FLAC, or AAC file.',
              },
              { status: 400 },
            )
          }

          const safeName = ensureAudioExtension(file.name, detectedMime)
          const storage = getStorageProvider(request)
          const { url } = await storage.uploadFile(uint8Array, safeName, detectedMime)

          const parsedDuration = typeof durationStr === 'string' ? parseFloat(durationStr) : 0
          const duration = Number.isFinite(parsedDuration) && parsedDuration > 0 ? parsedDuration : 0

          return Response.json(
            {
              url,
              fileName: safeName,
              mimeType: detectedMime,
              duration,
            },
            {
              status: 200,
              headers: {
                'Cache-Control': 'no-store',
                'X-Content-Type-Options': 'nosniff',
              },
            },
          )
        } catch (err: unknown) {
          console.error('[API Upload Audio] Failed:', err)
          return Response.json(
            { error: err instanceof Error ? err.message : 'Upload failed.' },
            { status: 500 },
          )
        }
      },
    },
  },
})
