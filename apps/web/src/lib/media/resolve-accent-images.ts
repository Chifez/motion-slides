import { DESIGN_DIRECTION_IDS, type DesignDirectionId } from '@/lib/agent/design/directions'
import { importStockImage, searchStockImages, type StockCandidate, type StockOrientation } from './stock-images'

export const MAX_ACCENT_IMAGE_BATCH = 12
const DIRECTION_SET = new Set<string>(DESIGN_DIRECTION_IDS)

function asDirectionId(value: unknown): DesignDirectionId | undefined {
  return typeof value === 'string' && DIRECTION_SET.has(value) ? (value as DesignDirectionId) : undefined
}

export interface AccentImageQueryItem {
  query: string
  direction?: DesignDirectionId
  orientation?: StockOrientation
}

export interface ResolvedAccentImage {
  src: string
  alt: string
  attribution: string
}

/**
 * Resolves a batch of accent-image queries in parallel (capped at 12 items),
 * deduplicating repeated stock candidates across the batch and isolating failures per item.
 */
export async function resolveAccentImages(
  items: AccentImageQueryItem[],
  request?: Request,
): Promise<Array<ResolvedAccentImage | null>> {
  const capped = items.slice(0, MAX_ACCENT_IMAGE_BATCH)
  if (capped.length === 0) return []

  const candidateLists = await Promise.all(
    capped.map(async (item): Promise<StockCandidate[] | null> => {
      const query = item.query.trim()
      if (!query) return null
      try {
        return await searchStockImages(query, item.orientation ?? 'landscape', item.direction)
      } catch {
        return null
      }
    }),
  )

  // Pick one candidate per slide deterministically so repeated queries get varied assets.
  const usedRefs = new Set<string>()
  const selected = candidateLists.map((candidates) => {
    if (!candidates?.length) return null
    const fresh = candidates.find(candidate => !usedRefs.has(candidate.assetRef))
    const chosen = fresh ?? candidates[0]
    usedRefs.add(chosen.assetRef)
    return chosen
  })

  return Promise.all(
    selected.map(async (candidate): Promise<ResolvedAccentImage | null> => {
      if (!candidate) return null
      try {
        const imported = await importStockImage(candidate.assetRef, request)
        return {
          src: imported.src,
          alt: imported.alt,
          attribution: imported.attribution,
        }
      } catch {
        return null
      }
    }),
  )
}

/**
 * Resolves unresolved `accentImage.query` slots on `composeDeck` / `recomposeSlide` tool arguments
 * directly on the server before composition, dropping any failed entries so generation still succeeds.
 */
export async function resolveToolAccentImages(
  toolName: string,
  args: Record<string, unknown>,
  request?: Request,
): Promise<Record<string, unknown>> {
  if (toolName !== 'composeDeck' && toolName !== 'recomposeSlide') return args

  const slides = toolName === 'composeDeck'
    ? (Array.isArray(args.slides) ? args.slides : [])
    : (args.slide && typeof args.slide === 'object' ? [args.slide] : [])
  if (slides.length === 0) return args

  const direction = toolName === 'composeDeck'
    ? asDirectionId((args.brief as Record<string, unknown> | undefined)?.direction)
    : asDirectionId(args.direction)

  const pending: Array<{ index: number; item: AccentImageQueryItem }> = []
  slides.forEach((rawSlide, index) => {
    if (!rawSlide || typeof rawSlide !== 'object') return
    const accent = (rawSlide as { accentImage?: unknown }).accentImage
    if (!accent || typeof accent !== 'object') return
    const record = accent as Record<string, unknown>
    const src = typeof record.src === 'string' ? record.src.trim() : ''
    const query = typeof record.query === 'string' ? record.query.trim() : ''
    if (src || !query) return
    const pos = record.position
    const orientation: StockOrientation = pos === 'left' || pos === 'right' ? 'portrait' : 'landscape'
    pending.push({
      index,
      item: { query, orientation, ...(direction ? { direction } : {}) },
    })
  })

  if (pending.length === 0) return args

  const batch = pending.slice(0, MAX_ACCENT_IMAGE_BATCH)
  let results: Array<ResolvedAccentImage | null> = []
  try {
    results = await resolveAccentImages(batch.map(entry => entry.item), request)
  } catch {
    results = []
  }

  const resolvedByIndex = new Map<number, ResolvedAccentImage | null>()
  batch.forEach((entry, batchIdx) => {
    resolvedByIndex.set(entry.index, results[batchIdx] ?? null)
  })

  const nextSlides = slides.map((rawSlide, idx) => {
    if (!rawSlide || typeof rawSlide !== 'object') return rawSlide
    const slide = rawSlide as Record<string, unknown>
    const accent = slide.accentImage
    if (!accent || typeof accent !== 'object') return rawSlide
    const record = accent as Record<string, unknown>
    if (typeof record.src === 'string' && record.src.trim()) return rawSlide
    const resolved = resolvedByIndex.get(idx)
    if (!resolved) {
      const { accentImage: _dropped, ...rest } = slide
      return rest
    }
    const existingAlt = typeof record.alt === 'string' ? record.alt.trim() : ''
    const existingAttribution = typeof record.attribution === 'string' ? record.attribution.trim() : ''
    return {
      ...slide,
      accentImage: {
        ...record,
        src: resolved.src,
        alt: existingAlt || resolved.alt,
        attribution: existingAttribution || resolved.attribution,
      },
    }
  })

  return toolName === 'composeDeck'
    ? { ...args, slides: nextSlides }
    : { ...args, slide: nextSlides[0] }
}
