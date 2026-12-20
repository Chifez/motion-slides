import { MAX_IMAGE_UPLOAD_BYTES, detectRasterImageMime } from '../image-validation'
import { getStorageProvider } from '../storage'
import { CURATED_EDITORIAL_LIBRARY } from './editorial-plates'

export type StockOrientation = 'landscape' | 'portrait' | 'squarish'
export interface StockCandidate {
  id: string
  assetRef: string
  provider: 'unsplash' | 'pexels' | 'library'
  previewUrl: string
  width: number
  height: number
  alt: string
  attribution: string
  sourceUrl: string
  dominantColor: string
}

interface UnsplashPhoto {
  id: string
  width: number
  height: number
  color?: string | null
  alt_description?: string | null
  description?: string | null
  urls: { small: string; regular: string; full?: string }
  links: { html: string; download_location?: string }
  user: { name: string }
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

function unsplashAttributionUrl(photo: UnsplashPhoto): string {
  try {
    const parsed = new URL(photo.links.html)
    if (parsed.protocol === 'https:' && parsed.hostname === 'unsplash.com' && !parsed.username && !parsed.password) {
      parsed.searchParams.set('utm_source', 'motionslides')
      parsed.searchParams.set('utm_medium', 'referral')
      return parsed.toString()
    }
  } catch {
    // Fall back to canonical photo page below.
  }
  return `https://unsplash.com/photos/${encodeURIComponent(photo.id)}?utm_source=motionslides&utm_medium=referral`
}

function unsplashCandidate(photo: UnsplashPhoto): StockCandidate {
  return {
    id: photo.id,
    assetRef: `unsplash:${photo.id}`,
    provider: 'unsplash',
    previewUrl: photo.urls.small || photo.urls.regular,
    width: photo.width,
    height: photo.height,
    alt: (photo.alt_description || photo.description || 'Editorial photograph').slice(0, 240),
    attribution: `Photo by ${photo.user.name} on Unsplash`.slice(0, 160),
    sourceUrl: unsplashAttributionUrl(photo),
    dominantColor: photo.color || '#777777',
  }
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

function unsplashKey(): string { return process.env.UNSPLASH_ACCESS_KEY?.trim() ?? '' }
function pexelsKey(): string { return process.env.PEXELS_API_KEY?.trim() ?? '' }

export async function searchStockImages(query: string, orientation: StockOrientation = 'landscape', direction?: string, fetcher: typeof fetch = fetch): Promise<StockCandidate[]> {
  const uKey = unsplashKey()
  if (uKey) {
    const url = new URL('https://api.unsplash.com/search/photos')
    url.searchParams.set('query', query)
    url.searchParams.set('per_page', '6')
    url.searchParams.set('orientation', orientation)
    url.searchParams.set('content_filter', 'high')
    try {
      const response = await fetcher(url, {
        headers: { Authorization: `Client-ID ${uKey}`, 'Accept-Version': 'v1' },
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      })
      if (response.ok) {
        const data = await response.json() as { results?: UnsplashPhoto[] }
        if (data.results?.length) return data.results.slice(0, 6).map(unsplashCandidate)
      }
    } catch {
      // Fall through to Pexels or curated library.
    }
  }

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

function assertUnsplashCdn(raw: string): URL {
  const url = new URL(raw)
  if (url.protocol !== 'https:' || url.hostname !== 'images.unsplash.com' || url.username || url.password) {
    throw new Error('The selected image is not on the allowlisted Unsplash CDN.')
  }
  return url
}

function assertUnsplashDownloadUrl(raw: string): URL {
  const url = new URL(raw)
  if (url.protocol !== 'https:' || url.hostname !== 'api.unsplash.com' || !url.pathname.startsWith('/photos/') || url.username || url.password) {
    throw new Error('The Unsplash download endpoint is not allowlisted.')
  }
  return url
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
  if (assetRef.startsWith('unsplash:')) {
    if (!/^unsplash:[A-Za-z0-9_-]{3,40}$/.test(assetRef)) throw new Error('Invalid stock asset reference.')
    const key = unsplashKey()
    if (!key) throw new Error('Unsplash is not configured.')
    const id = assetRef.slice(9)
    const detail = await fetcher(`https://api.unsplash.com/photos/${id}`, {
      headers: { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' },
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    })
    if (!detail.ok) throw new Error(`Unsplash photo lookup failed (${detail.status}).`)
    const photo = await detail.json() as UnsplashPhoto
    if (String(photo.id) !== id) throw new Error('Unsplash returned a different photo.')
    const cdnUrl = assertUnsplashCdn(photo.urls.regular || photo.urls.full || '')
    if (photo.links?.download_location) {
      const downloadUrl = assertUnsplashDownloadUrl(photo.links.download_location)
      await fetcher(downloadUrl, {
        headers: { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' },
        signal: AbortSignal.timeout(5000),
        redirect: 'error',
      }).catch(() => undefined)
    }
    const candidate = unsplashCandidate(photo)
    return { src: cdnUrl.toString(), assetId: assetRef, alt: candidate.alt, attribution: candidate.attribution, sourceUrl: candidate.sourceUrl }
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
