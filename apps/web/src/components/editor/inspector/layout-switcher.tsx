import { useState } from 'react'
import { Image as ImageIcon, LayoutGrid } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { executeAgentTool } from '@/lib/agent/execute-in-editor'

export type AccentImagePosition = 'left' | 'right' | 'top' | 'background' | 'none'

export interface SourceSpecItem {
  heading: string
  body?: string
  value?: string
  source?: string
  featured?: boolean
}

export interface SourceSpecAccentImage {
  position: Exclude<AccentImagePosition, 'none'>
  query?: string
  src?: string
  alt?: string
  attribution?: string
  decorative?: boolean
}

export interface SourceSpecImage {
  src: string
  alt?: string
  decorative?: boolean
  objectFit?: 'cover' | 'contain'
  focalPoint?: { x: number; y: number }
  mask?: 'none' | 'rounded' | 'circle' | 'pill' | 'arch'
  caption?: string
  attribution?: string
}

export interface SourceSpecRecord {
  id?: string
  title: string
  layout: string
  kicker?: string
  subtitle?: string
  source?: string
  speakerNotes?: string
  items?: SourceSpecItem[]
  axes?: { xLow: string; xHigh: string; yLow: string; yHigh: string }
  image?: SourceSpecImage
  images?: SourceSpecImage[]
  accentImage?: SourceSpecAccentImage
  blocks?: unknown
  grid?: unknown
  [key: string]: unknown
}

const SECTION_CLS = 'px-3 py-3 border-b border-(--ms-border)'

const LAYOUT_LABELS: Record<string, string> = {
  hero: 'Hero',
  statement: 'Statement',
  closing: 'Closing',
  section: 'Section',
  split: 'Split',
  bento: 'Bento',
  roadmap: 'Roadmap',
  timeline: 'Timeline',
  'multi-metric': 'Multi-Metric',
  'quadrant-2x2': 'Quadrant 2x2',
  funnel: 'Funnel',
  'pricing-tiers': 'Pricing Tiers',
  metric: 'Metric',
  blocks: 'Blocks',
  architecture: 'Architecture',
  chart: 'Chart',
  table: 'Table',
  code: 'Code',
  'full-bleed-image': 'Full Bleed',
  'image-gallery': 'Gallery',
  'quote-portrait': 'Quote',
  'custom-grid': 'Custom Grid',
}

const ACCENT_IMAGE_POSITIONS: Array<{ id: AccentImagePosition; label: string }> = [
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
  { id: 'top', label: 'Top' },
  { id: 'background', label: 'Full Bg' },
  { id: 'none', label: 'None' },
]

const ARTIFACT_ONLY_LAYOUTS = new Set([
  'architecture',
  'chart',
  'table',
  'code',
  'full-bleed-image',
  'image-gallery',
  'quote-portrait',
  'custom-grid',
])

const IMAGE_COMPATIBLE_LAYOUTS = new Set([
  'hero',
  'closing',
  'statement',
  'split',
  'metric',
  'full-bleed-image',
  'quote-portrait',
])

const VALUE_LAYOUTS = new Set([
  'metric',
  'funnel',
  'timeline',
  'pricing-tiers',
  'multi-metric',
])

const TEXT_ONLY_LAYOUTS = new Set(['hero', 'statement', 'closing', 'section'])
const TEXT_LAYOUT_TARGETS = ['hero', 'statement', 'closing'] as const

export function parseSourceSpec(raw: string | undefined): SourceSpecRecord | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const record = parsed as Record<string, unknown>
    if (typeof record.layout !== 'string' || typeof record.title !== 'string') return null
    return record as SourceSpecRecord
  } catch {
    return null
  }
}

export function getCompatibleLayouts(spec: SourceSpecRecord): string[] {
  if (ARTIFACT_ONLY_LAYOUTS.has(spec.layout)) {
    return [spec.layout]
  }

  const itemCount = Array.isArray(spec.items) ? spec.items.length : 0
  const candidates: string[] = []

  if (itemCount === 1) {
    if (spec.image) candidates.push('split')
    candidates.push('metric')
  } else if (itemCount === 2) {
    candidates.push('split', 'multi-metric', 'roadmap')
  } else if (itemCount === 3) {
    candidates.push('bento', 'roadmap', 'timeline', 'multi-metric')
  } else if (itemCount === 4) {
    candidates.push('roadmap', 'timeline', 'quadrant-2x2', 'multi-metric')
  } else if (itemCount === 5) {
    candidates.push('timeline', 'funnel')
  }

  if (
    spec.layout &&
    !candidates.includes(spec.layout) &&
    !TEXT_LAYOUT_TARGETS.includes(spec.layout as (typeof TEXT_LAYOUT_TARGETS)[number])
  ) {
    candidates.unshift(spec.layout)
  }

  for (const layout of TEXT_LAYOUT_TARGETS) {
    candidates.push(layout)
  }

  return Array.from(new Set(candidates))
}

export function buildRecomposedSpecForLayout(spec: SourceSpecRecord, targetLayout: string): SourceSpecRecord {
  const next: SourceSpecRecord = { ...spec, layout: targetLayout }

  if (targetLayout !== 'blocks') delete next.blocks
  if (targetLayout !== 'custom-grid') delete next.grid
  if (targetLayout !== 'image-gallery') delete next.images

  if (targetLayout !== 'quadrant-2x2') {
    delete next.axes
  } else if (!next.axes) {
    next.axes = { xLow: 'Low', xHigh: 'High', yLow: 'Low', yHigh: 'High' }
  }

  if (next.image && !IMAGE_COMPATIBLE_LAYOUTS.has(targetLayout)) {
    delete next.image
  }

  if (ARTIFACT_ONLY_LAYOUTS.has(targetLayout) && targetLayout !== 'full-bleed-image' && targetLayout !== 'image-gallery' && targetLayout !== 'custom-grid') {
    delete next.kicker
  }

  const baseItems = Array.isArray(spec.items) ? spec.items : []
  if (TEXT_ONLY_LAYOUTS.has(targetLayout) || targetLayout === 'blocks') {
    next.items = []
  } else if (VALUE_LAYOUTS.has(targetLayout)) {
    next.items = baseItems.map((item, idx) => ({
      ...item,
      value: typeof item.value === 'string' && item.value.trim() ? item.value : String(idx + 1).padStart(2, '0'),
    }))
    if ((targetLayout === 'metric' || targetLayout === 'multi-metric' || targetLayout === 'funnel') && !next.source) {
      next.source = 'Slide summary'
    }
  } else {
    next.items = baseItems.map((item) => {
      const { value: _value, ...rest } = item
      return rest
    })
  }

  return next
}

export function buildRecomposedSpecForAccentImage(
  spec: SourceSpecRecord,
  position: AccentImagePosition,
): SourceSpecRecord {
  if (position === 'none') {
    const { accentImage: _removed, ...rest } = spec
    return rest
  }

  if (spec.accentImage?.src) {
    return {
      ...spec,
      accentImage: { ...spec.accentImage, position },
    }
  }

  if (spec.image?.src) {
    return {
      ...spec,
      accentImage: {
        position,
        src: spec.image.src,
        ...(spec.image.alt ? { alt: spec.image.alt } : {}),
        ...(spec.image.attribution ? { attribution: spec.image.attribution } : {}),
        ...(spec.image.decorative ? { decorative: spec.image.decorative } : {}),
      },
    }
  }

  const query =
    typeof spec.accentImage?.query === 'string' && spec.accentImage.query.trim()
      ? spec.accentImage.query.trim()
      : String(spec.title || 'modern editorial architecture')

  return {
    ...spec,
    accentImage: {
      position,
      query,
    },
  }
}

export function LayoutSwitcher() {
  const slide = useEditorStore((s) => s.activeSlide())
  const activeSlideIndex = useEditorStore((s) => s.activeSlideIndex)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const spec = parseSourceSpec(slide?.design?.sourceSpec)
  if (!slide || !spec) return null

  const compatibleLayouts = getCompatibleLayouts(spec)
  const activeAccentPosition: AccentImagePosition = spec.accentImage?.position ?? 'none'

  async function handleSelectLayout(targetLayout: string) {
    if (!spec || busyKey || targetLayout === spec.layout) return
    setBusyKey(`layout:${targetLayout}`)
    setErrorMsg(null)
    try {
      const updatedSpec = buildRecomposedSpecForLayout(spec, targetLayout)
      const result = await executeAgentTool('recomposeSlide', {
        slideIndex: activeSlideIndex,
        slide: updatedSpec,
      })
      if (!result.success && typeof result.error === 'string') {
        setErrorMsg(result.error)
      }
    } finally {
      setBusyKey(null)
    }
  }

  async function handleSelectAccentPosition(position: AccentImagePosition) {
    if (!spec || busyKey || position === activeAccentPosition) return
    setBusyKey(`accent:${position}`)
    setErrorMsg(null)
    try {
      const updatedSpec = buildRecomposedSpecForAccentImage(spec, position)
      const result = await executeAgentTool('recomposeSlide', {
        slideIndex: activeSlideIndex,
        slide: updatedSpec,
      })
      if (!result.success && typeof result.error === 'string') {
        setErrorMsg(result.error)
      }
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <div className={SECTION_CLS}>
      <div className="mb-2.5 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <LayoutGrid size={13} className="text-(--ms-text-muted)" />
          <span className="text-[10px] font-semibold tracking-wider text-(--ms-text-muted) uppercase">
            Switch Layout
          </span>
        </div>
      </div>

      <div className="mb-3 grid grid-cols-2 gap-1.5">
        {compatibleLayouts.map((layout) => {
          const isSelected = spec.layout === layout
          const isApplying = busyKey === `layout:${layout}`
          const label = LAYOUT_LABELS[layout] ?? layout
          return (
            <button
              key={layout}
              type="button"
              disabled={Boolean(busyKey)}
              aria-pressed={isSelected}
              onClick={() => void handleSelectLayout(layout)}
              className={`flex cursor-pointer items-center justify-between gap-1.5 rounded-md border px-2 py-1.5 text-left text-[11px] font-medium transition-colors active:scale-[0.98] disabled:opacity-60 ${
                isSelected
                  ? 'border-blue-500 bg-blue-500/10 text-(--ms-text-primary)'
                  : 'border-(--ms-border) bg-(--ms-bg-base)/45 text-(--ms-text-secondary) hover:bg-(--ms-bg-base) hover:text-(--ms-text-primary)'
              }`}
            >
              <span className="truncate">{isApplying ? 'Applying…' : label}</span>
            </button>
          )
        })}
      </div>

      <div>
        <div className="mb-1.5 flex items-center gap-1.5">
          <ImageIcon size={11} className="text-(--ms-text-muted)" />
          <span className="text-[10px] text-(--ms-text-secondary)">Accent Image</span>
        </div>
        <div className="flex flex-wrap gap-1">
          {ACCENT_IMAGE_POSITIONS.map((option) => {
            const isSelected = activeAccentPosition === option.id
            const isApplying = busyKey === `accent:${option.id}`
            return (
              <button
                key={option.id}
                type="button"
                disabled={Boolean(busyKey)}
                aria-pressed={isSelected}
                onClick={() => void handleSelectAccentPosition(option.id)}
                className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-medium transition-colors active:scale-[0.98] disabled:opacity-60 ${
                  isSelected
                    ? 'border-blue-500 bg-blue-500/10 text-(--ms-text-primary)'
                    : 'border-(--ms-border) bg-(--ms-bg-base)/45 text-(--ms-text-secondary) hover:bg-(--ms-bg-base) hover:text-(--ms-text-primary)'
                }`}
              >
                {isApplying ? '…' : option.label}
              </button>
            )
          })}
        </div>
      </div>

      {errorMsg && (
        <p role="alert" className="mt-2 text-[11px] leading-snug text-rose-400">
          {errorMsg}
        </p>
      )}
    </div>
  )
}
