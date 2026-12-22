import { createFileRoute } from '@tanstack/react-router'
import { auth } from '@/lib/auth'
import { ALLOWED_RASTER_IMAGE_MIMES, MAX_IMAGE_UPLOAD_BYTES, detectRasterImageMime } from '@/lib/image-validation'
import { getStorageProvider } from '@/lib/storage'

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'image/gif': '.gif',
}

function ensureExtension(filename: string, mimeType: string): string {
  const expectedExt = EXTENSION_BY_MIME[mimeType] ?? '.bin'
  const base = filename.replace(/\.[^.]+$/, '') || 'image'
  return `${base}${expectedExt}`
}

export const Route = createFileRoute('/api/upload/image')({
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
            return Response.json({ error: 'Sign in to upload images.' }, { status: 401 })
          }

          const contentLength = Number(request.headers.get('content-length') ?? 0)
          if (contentLength > MAX_IMAGE_UPLOAD_BYTES + 1024 * 1024) {
            return Response.json(
              { error: 'Image file must be between 1 byte and 10 MB.' },
              { status: 413 },
            )
          }

          const formData = await request.formData()
          const file = formData.get('file')
          if (!(file instanceof File)) {
            return new Response(JSON.stringify({ error: 'No image file uploaded.' }), {
              status: 400,
              headers: { 'Content-Type': 'application/json' },
            })
          }

          if (file.size <= 0 || file.size > MAX_IMAGE_UPLOAD_BYTES) {
            return new Response(
              JSON.stringify({ error: 'Image file must be between 1 byte and 10 MB.' }),
              { status: 400, headers: { 'Content-Type': 'application/json' } },
            )
          }

          const bytes = new Uint8Array(await file.arrayBuffer())
          const detectedMime = detectRasterImageMime(bytes)
          if (!detectedMime || !ALLOWED_RASTER_IMAGE_MIMES.has(detectedMime)) {
            return new Response(
              JSON.stringify({
                error: 'Unsupported image format. Upload a PNG, JPEG, WebP, AVIF, or GIF image.',
              }),
              { status: 400, headers: { 'Content-Type': 'application/json' } },
            )
          }

          const safeName = ensureExtension(file.name, detectedMime)
          const storage = getStorageProvider(request)
          const { url, key } = await storage.uploadFile(bytes, safeName, detectedMime)

          return Response.json(
            {
              url,
              assetId: key,
              fileName: safeName,
              mimeType: detectedMime,
              size: bytes.byteLength,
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
          console.error('[API Upload Image] Failed:', err)
          return new Response(
            JSON.stringify({ error: err instanceof Error ? err.message : 'Image upload failed.' }),
            { status: 500, headers: { 'Content-Type': 'application/json' } },
          )
        }
      },
    },
  },
})
