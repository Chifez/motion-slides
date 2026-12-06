import { createFileRoute } from '@tanstack/react-router'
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

          return new Response(
            JSON.stringify({
              url,
              assetId: key,
              fileName: safeName,
              mimeType: detectedMime,
              size: bytes.byteLength,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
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
