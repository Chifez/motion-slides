import { z } from 'zod'
import { DESIGN_DIRECTIONS, DESIGN_DIRECTION_IDS } from '../agent/design/directions'
import { MAX_IMAGE_UPLOAD_BYTES, detectRasterImageMime } from '../image-validation'
import { getStorageProvider } from '../storage'

export const GenerateIllustrationSchema = z.object({
  subject: z.string().trim().min(8).max(300),
  direction: z.enum(DESIGN_DIRECTION_IDS),
  style: z.enum(['editorial-linocut', 'minimal-studio', 'architectural-risograph']).default('editorial-linocut'),
})

const MAX_JSON_BYTES = Math.ceil(MAX_IMAGE_UPLOAD_BYTES * 4 / 3) + 16_384

async function limitedJson(response: Response): Promise<{ data?: Array<{ b64_json?: string }> }> {
  if (!response.ok || !response.body) throw new Error(`Illustration generation failed (${response.status}).`)
  const length = Number(response.headers.get('content-length') ?? 0)
  if (length > MAX_JSON_BYTES) throw new Error('Generated image exceeds the 10 MB asset limit.')
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_JSON_BYTES) throw new Error('Generated image exceeds the 10 MB asset limit.')
      chunks.push(value)
    }
  } finally { await reader.cancel().catch(() => undefined) }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  return JSON.parse(new TextDecoder().decode(bytes))
}

/** BYOK-only, server-side generation; no platform key or quota is consumed. */
export async function generateIllustrationAsset(
  input: z.infer<typeof GenerateIllustrationSchema>,
  apiKey: string,
  request: Request,
  fetcher: typeof fetch = fetch,
) {
  if (!apiKey) throw new Error('A personal OpenAI API key is required for illustration generation.')
  const direction = DESIGN_DIRECTIONS[input.direction]
  const prompt = `Create one polished ${input.style.replaceAll('-', ' ')} editorial illustration for a presentation slide about: ${input.subject}. Use only this palette: canvas ${direction.canvas}, surface ${direction.surface}, accent ${direction.accent}, secondary ${direction.secondary}, ink ${direction.ink}. Wide 3:2 composition. No typography, words, logos, watermarks, UI mockups, or factual labels. Keep the focal subject clear with negative space for slide copy.`
  const response = await fetcher('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'gpt-image-2.5-sunburst', prompt, size: '1536x1024', quality: 'medium', output_format: 'webp', n: 1 }),
    signal: AbortSignal.timeout(60_000),
    redirect: 'error',
  })
  const json = await limitedJson(response)
  const encoded = json.data?.[0]?.b64_json
  if (!encoded || encoded.length > MAX_JSON_BYTES || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new Error('The image provider returned invalid image data.')
  const binary = atob(encoded)
  if (binary.length > MAX_IMAGE_UPLOAD_BYTES) throw new Error('Generated image exceeds the 10 MB asset limit.')
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0))
  const mimeType = detectRasterImageMime(bytes)
  if (!mimeType) throw new Error('The image provider returned a non-raster asset.')
  const extension = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif' }[mimeType] ?? 'bin'
  const { url: src, key: assetId } = await getStorageProvider(request).uploadFile(bytes, `editorial-illustration.${extension}`, mimeType)
  return { src, assetId, alt: input.subject.slice(0, 240), attribution: 'AI illustration generated with OpenAI' }
}
