import { MAX_IMAGE_UPLOAD_BYTES, detectRasterImageMime } from '../image-validation'
import { getStorageProvider } from '../storage'
import { CURATED_EDITORIAL_LIBRARY } from './editorial-plates'

export type StockOrientation = 'landscape' | 'portrait' | 'squarish'
export interface StockCandidate {
  id: string
  assetRef: string
  provider: 'pexels' | 'library'
  previewUrl: string
  width: number
  height: number
  alt: string
  attribution: string
  sourceUrl: string
  dominantColor: string
}

interface PexelsPhoto {
  id: number
  width: number
  height: number
  url: string
  photographer: string
  avg_color: string
  alt: string
  src: { medium: string; large2x: string; large: string }
}

function pexelsCandidate(photo: PexelsPhoto): StockCandidate {
  return {
    id: String(photo.id),
    assetRef: `pexels:${photo.id}`,
    provider: 'pexels',
    previewUrl: photo.src.medium,
    width: photo.width,
    height: photo.height,
    alt: (photo.alt || 'Editorial photograph').slice(0, 240),
    attribution: `Photo by ${photo.photographer} on Pexels`.slice(0, 160),
    sourceUrl: photo.url,
    dominantColor: photo.avg_color || '#777777',
  }
}

function libraryCandidates(query: string, direction?: string): StockCandidate[] {
  const terms = query.toLowerCase().split(/\W+/).filter(Boolean)
  return CURATED_EDITORIAL_LIBRARY
    .map(plate => ({ plate, score: (plate.direction === direction ? 3 : 0) + terms.filter(term => plate.tags.some(tag => tag.includes(term)) || plate.id.includes(term)).length * 2 }))
    .sort((a, b) => b.score - a.score || a.plate.id.localeCompare(b.plate.id))
    .slice(0, 6)
    .map(({ plate }) => ({
      id: plate.id,
      assetRef: `library:${plate.id}`,
      provider: 'library' as const,
      previewUrl: plate.src,
      width: plate.width,
      height: plate.height,
      alt: plate.alt,
      attribution: plate.attribution,
      sourceUrl: plate.src,
      dominantColor: plate.dominantColor,
    }))
}

function pexelsKey(): string { return process.env.PEXELS_API_KEY?.trim() ?? '' }

export async function searchStockImages(query: string, orientation: StockOrientation = 'landscape', direction?: string, fetcher: typeof fetch = fetch): Promise<StockCandidate[]> {
  const key = pexelsKey()
  if (!key) return libraryCandidates(query, direction)
  const url = new URL('https://api.pexels.com/v1/search')
  url.searchParams.set('query', query)
  url.searchParams.set('per_page', '6')
  url.searchParams.set('orientation', orientation === 'squarish' ? 'square' : orientation)
  try {
    const response = await fetcher(url, { headers: { Authorization: key }, signal: AbortSignal.timeout(8000), redirect: 'error' })
    if (!response.ok) throw new Error(`Pexels search failed (${response.status}).`)
    const data = await response.json() as { photos?: PexelsPhoto[] }
    return data.photos?.length ? data.photos.slice(0, 6).map(pexelsCandidate) : libraryCandidates(query, direction)
  } catch {
    return libraryCandidates(query, direction)
  }
}

function assertPexelsCdn(raw: string): URL {
  const url = new URL(raw)
  if (url.protocol !== 'https:' || url.hostname !== 'images.pexels.com' || url.username || url.password) {
    throw new Error('The selected image is not on the allowlisted Pexels CDN.')
  }
  return url
}

async function boundedRaster(response: Response): Promise<{ bytes: Uint8Array; mimeType: string }> {
  if (!response.ok || !response.body) throw new Error('The image download failed.')
  const declared = Number(response.headers.get('content-length') ?? 0)
  if (declared > MAX_IMAGE_UPLOAD_BYTES) throw new Error('The selected image exceeds 10 MB.')
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_IMAGE_UPLOAD_BYTES) throw new Error('The selected image exceeds 10 MB.')
      chunks.push(value)
    }
  } finally {
    await reader.cancel().catch(() => undefined)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  const mimeType = detectRasterImageMime(bytes)
  if (!mimeType) throw new Error('The image response is not a supported raster image.')
  return { bytes, mimeType }
}

export async function importStockImage(assetRef: string, request?: Request, fetcher: typeof fetch = fetch) {
  if (assetRef.startsWith('library:')) {
    const plate = CURATED_EDITORIAL_LIBRARY.find(item => item.id === assetRef.slice(8))
    if (!plate) throw new Error('Unknown editorial library asset.')
    return { src: plate.src, assetId: assetRef, alt: plate.alt, attribution: plate.attribution, sourceUrl: plate.src }
  }
  if (!/^pexels:[1-9]\d{0,15}$/.test(assetRef)) throw new Error('Invalid stock asset reference.')
  const key = pexelsKey()
  if (!key) throw new Error('Pexels is not configured.')
  const id = assetRef.slice(7)
  const detail = await fetcher(`https://api.pexels.com/v1/photos/${id}`, { headers: { Authorization: key }, signal: AbortSignal.timeout(8000), redirect: 'error' })
  if (!detail.ok) throw new Error(`Pexels photo lookup failed (${detail.status}).`)
  const photo = await detail.json() as PexelsPhoto
  if (String(photo.id) !== id) throw new Error('Pexels returned a different photo.')
  const url = assertPexelsCdn(photo.src.large2x || photo.src.large)
  const response = await fetcher(url, { signal: AbortSignal.timeout(8000), redirect: 'error' })
  const { bytes, mimeType } = await boundedRaster(response)
  const extension = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif' }[mimeType] ?? 'bin'
  const { url: src, key: assetId } = await getStorageProvider(request).uploadFile(bytes, `pexels-${id}.${extension}`, mimeType)
  const candidate = pexelsCandidate(photo)
  return { src, assetId, alt: candidate.alt, attribution: candidate.attribution, sourceUrl: candidate.sourceUrl }
}
