import { z } from 'zod'
import type {
  ChartContent,
  CodeContent,
  ImageContent,
  LineContent,
  Project,
  SceneElement,
  SectionContent,
  ShapeContent,
  Slide,
  TableContent,
  TextContent,
} from '@motionslides/shared'
import type { ToolContext, ToolResult } from '../engine/types'
import { createToolSession } from '../engine/session'
import { DesignBriefSchema, DesignQuestionSchema } from '../design/brief'
import {
  COMPOSITION_GUIDANCE,
  DESIGN_DIRECTIONS,
  DESIGN_DIRECTION_IDS,
  type DesignDirection,
  type DesignDirectionId,
} from '../design/directions'
import { validateImageSrc } from '../../image-validation'
import { executeDeckSynthesisTool } from './deck-synthesis-tools'
import { Copy, ComposedImageSchema, ComposedSlideSchema, isExtendedLayout, type ComposedSlide } from '../design/composed-schema'
import { base, composer, type Box } from '../design/composer'
import { composeExtended } from '../design/extended-layouts'
import { deckRhythmWarnings } from '../design/rhythm'
import { estimateTextLines, layoutText } from '../design/text-metrics'
import { composeCustomGrid, validateCustomGrid } from '../design/grid-compiler'
import { getContrastRatio } from '../evaluation/static-evaluator'
import { BrandKitInputSchema, compileBrandTokens, type BrandKitInput } from '../design/brand-compiler'
import { attachAccentImage, blocksHaveNumericMetrics, collectBlockImages, compileBlocksSlide, resolveBlocksBackground } from '../design/block-compiler'
import { compileElkArchitectureElements, tierAccentBorder } from '../design/elk-composer'

export { ComposedImageSchema, ComposedSlideSchema, estimateTextLines }

export const ComposeDeckSchema = z.object({
  documentTitle: Copy(160),
  brief: DesignBriefSchema,
  slides: z.array(ComposedSlideSchema).min(1).max(20),
  transitions: z.enum(['fade', 'magic-move', 'none']).default('fade'),
})

export const RecomposeSlideSchema = z.object({
  slideIndex: z.number().int().min(0).describe('0-based index of the slide to recompose in place.'),
  direction: z.enum(DESIGN_DIRECTION_IDS).optional().describe('Optional direction override; defaults to the slide or deck direction.'),
  slide: ComposedSlideSchema,
})

export const UpdateDesignSystemSchema = z.object({
  direction: z.enum(DESIGN_DIRECTION_IDS).optional().describe('Target curated design direction. Omit when applying a brandKit.'),
  brandKit: BrandKitInputSchema.optional().describe('Custom brand kit; overrides curated colors and typography.'),
  brandKitId: z.string().uuid().optional().describe('Saved brand kit ID; resolved by the host.'),
  rationale: Copy(300).optional().describe('Why this updated direction fits the presentation.'),
})

export const designToolSchemas = {
  getDesignGuidance: {
    description: 'Read curated art directions and composition recipes before designing a deck. Omit direction to compare choices; specify one for its exact palette and typography. Read-only.',
    inputSchema: z.object({ direction: z.enum(DESIGN_DIRECTION_IDS).optional() }),
  },
  requestDesignInput: {
    description: 'Ask one consequential design clarification with 2–3 choices and free text. Use only when audience, purpose or visual direction is materially unclear. Wait for the answer; never call composition tools in the same step.',
    inputSchema: DesignQuestionSchema,
  },
  composeDeck: {
    description: 'Create or replace a complete editable deck from a design brief and curated or Gamma-style composable `blocks` layouts (plus full-slide ELK `architecture`, `chart`, `table`, `code`, and image layouts). Prefer for new decks. Invalid or overflowing candidates leave the current deck untouched. For edits to individual existing slides use recomposeSlide or targeted element tools instead.',
    inputSchema: ComposeDeckSchema,
  },
  recomposeSlide: {
    description: 'Recompose a single slide in place using `blocks` or any of the curated layouts while preserving the rest of the deck, the slide ID, and transitions. Validates text budgets, image sources, and architecture topology atomically before updating.',
    inputSchema: RecomposeSlideSchema,
  },
  updateDesignSystem: {
    description: 'Switch an entire deck coherently to one of the 6 curated design directions (editorial, vibrant, studio, botanical, technical, minimal), updating canvas, surfaces, typography, charts, tables, sections, and connectors while preserving content and diagram topology.',
    inputSchema: UpdateDesignSystemSchema,
  },
}

const TECHNICAL = new Set(['architecture', 'chart', 'table', 'code'])
const IMAGE_COMPATIBLE_LAYOUTS = new Set(['hero', 'closing', 'statement', 'split', 'metric', 'full-bleed-image', 'quote-portrait'])
/** Layouts whose items display a `value`, and the subset that requires one on every item. */
const VALUE_LAYOUTS = new Set(['metric', 'funnel', 'timeline', 'pricing-tiers', 'multi-metric'])
const ITEM_BOUNDS: Record<string, [number, number]> = {
  bento: [3, 3], roadmap: [2, 4], metric: [1, 1],
  'quadrant-2x2': [4, 4], funnel: [3, 5], timeline: [3, 5], 'pricing-tiers': [2, 3], 'multi-metric': [2, 4],
}

type SlideAccentImage = {
  position: 'left' | 'right' | 'top' | 'background'
  query?: string
  src?: string
  alt?: string
  attribution?: string
  decorative?: boolean
}

function getSlideAccentImage(slide: ComposedSlide): SlideAccentImage | undefined {
  return (slide as ComposedSlide & { accentImage?: SlideAccentImage }).accentImage
}

function fitDisplaySize(value: string, width: number, maxHeight: number, fontFamily: string, sizes: number[]): number {
  for (const size of sizes) {
    const layout = layoutText(value, width, size, { fontFamily, bold: true, letterSpacingEm: -0.02 })
    if (layout.lines.length * size * 1.12 <= maxHeight) return size
  }
  return sizes[sizes.length - 1]
}

function validateContent(slide: ComposedSlide) {
  if (slide.layout === 'custom-grid') {
    if (!slide.grid) throw new Error(`Slide "${slide.title}": custom-grid requires grid cells.`)
    validateCustomGrid(slide.grid, slide.title)
    for (const cell of slide.grid.cells) if (cell.slot.kind === 'image') {
      const check = validateImageSrc(cell.slot.image.src)
      if (!check.valid) throw new Error(`Slide "${slide.title}": ${check.reason}`)
      if (!cell.slot.image.decorative && !cell.slot.image.alt?.trim()) throw new Error(`Slide "${slide.title}": grid images require alt text.`)
    }
  } else if (slide.grid) throw new Error(`Slide "${slide.title}": grid cells require the custom-grid layout.`)
  if (TECHNICAL.has(slide.layout) && slide.kicker) throw new Error(`Slide "${slide.title}": technical layouts use a title and subtitle; move the kicker into one of those fields.`)
  if (slide.charts.length > 1 || slide.tables.length > 1 || slide.codeBlocks.length > 1) throw new Error(`Slide "${slide.title}": keep one native artifact per slide for legibility.`)
  if (slide.charts.some(chart => chart.series?.length && !['bar', 'line'].includes(chart.chartType))) throw new Error(`Slide "${slide.title}": multi-series data requires a bar or line chart in the current renderer.`)
  const checkImage = (image: NonNullable<ComposedSlide['image']>) => {
    const check = validateImageSrc(image.src)
    if (!check.valid) throw new Error(`Slide "${slide.title}": ${check.reason}`)
    if (!image.decorative && !(image.alt ?? '').trim()) {
      throw new Error(`Slide "${slide.title}": non-decorative images require an alt description.`)
    }
  }
  if (slide.layout === 'blocks') {
    if (!slide.blocks) throw new Error(`Slide "${slide.title}": blocks layout requires \`blocks\`.`)
    collectBlockImages(slide.blocks).forEach(checkImage)
  } else if (slide.blocks) {
    throw new Error(`Slide "${slide.title}": \`blocks\` requires the blocks layout.`)
  }
  if (slide.image) {
    if (!IMAGE_COMPATIBLE_LAYOUTS.has(slide.layout)) {
      throw new Error(`Slide "${slide.title}": a single image is supported on hero, closing, statement, split, metric, quote-portrait and full-bleed-image layouts.`)
    }
    checkImage(slide.image)
  }
  const accentImage = getSlideAccentImage(slide)
  if (accentImage?.src) {
    const check = validateImageSrc(accentImage.src)
    if (!check.valid) throw new Error(`Slide "${slide.title}": ${check.reason}`)
    if (!accentImage.decorative && !(accentImage.alt ?? slide.title).trim()) {
      throw new Error(`Slide "${slide.title}": non-decorative images require an alt description.`)
    }
  }
  if (slide.layout === 'full-bleed-image' && !slide.image) throw new Error(`Slide "${slide.title}": full-bleed-image requires an image.`)
  if (slide.layout === 'image-gallery') {
    if (slide.image) throw new Error(`Slide "${slide.title}": image-gallery takes an \`images\` array, not a single image.`)
    if (slide.images.length < 2 || slide.images.length > 3) throw new Error(`Slide "${slide.title}": image-gallery requires 2–3 images.`)
    slide.images.forEach(checkImage)
  } else if (slide.images.length) {
    throw new Error(`Slide "${slide.title}": \`images\` is only supported by image-gallery.`)
  }
  if (slide.layout === 'quadrant-2x2' && !slide.axes) throw new Error(`Slide "${slide.title}": quadrant-2x2 requires axes.`)
  if (slide.layout !== 'quadrant-2x2' && slide.axes) throw new Error(`Slide "${slide.title}": axes are only supported by quadrant-2x2.`)
  if (slide.layout === 'quote-portrait' && slide.kicker) throw new Error(`Slide "${slide.title}": quote-portrait does not use a kicker.`)
  if (slide.layout === 'quote-portrait' && !slide.source) throw new Error(`Slide "${slide.title}": quote-portrait requires the quote's real attribution in source.`)
  if (slide.items.filter(item => item.featured).length > 1) throw new Error(`Slide "${slide.title}": feature at most one item.`)
  const splitBounds: [number, number] = slide.image ? [1, 2] : [2, 2]
  const sizes: Record<string, [number, number]> = { ...ITEM_BOUNDS, split: splitBounds }
  const [min, max] = sizes[slide.layout] ?? [0, 0]
  if (slide.items.length < min || slide.items.length > max) throw new Error(`Slide "${slide.title}": ${slide.layout} requires ${min === max ? min : `${min}–${max}`} items.`)
  if (VALUE_LAYOUTS.has(slide.layout)) {
    if (slide.items.some(item => !item.value)) throw new Error(`Slide "${slide.title}": every ${slide.layout} item needs a value.`)
  } else if (slide.items.some(item => item.value)) {
    throw new Error(`Slide "${slide.title}": use a value-bearing layout (metric, multi-metric, funnel, timeline, pricing-tiers) to display values.`)
  }
  const hasBlockStats = slide.layout === 'blocks' && Boolean(slide.blocks && blocksHaveNumericMetrics(slide.blocks))
  const needsSource = slide.layout === 'metric' || slide.layout === 'multi-metric' || hasBlockStats || (slide.layout === 'funnel' && slide.items.some(item => /\d/.test(item.value ?? '')))
  if (needsSource && !slide.source) {
    throw new Error(`Slide "${slide.title}": ${slide.layout} displays figures and requires a top-level \`source\` field on the slide (not only inside \`items\`). For illustrative or back-of-the-envelope calculations, set \`source\` to e.g. "Illustrative back-of-the-envelope estimate".`)
  }
  const allowed: Record<string, string[]> = { architecture: ['nodes', 'edges', 'sections'], chart: ['charts'], table: ['tables'], code: ['codeBlocks'] }
  for (const key of ['nodes', 'edges', 'sections', 'charts', 'tables', 'codeBlocks'] as const) {
    if (slide[key].length && !allowed[slide.layout]?.includes(key)) throw new Error(`Slide "${slide.title}": ${key} cannot be rendered by ${slide.layout}. Choose the matching native layout on a separate slide.`)
  }
  const required = { architecture: slide.nodes.length >= 2 && slide.edges.length > 0, chart: slide.charts.length > 0, table: slide.tables.length > 0, code: slide.codeBlocks.length > 0 }
  if (TECHNICAL.has(slide.layout) && !required[slide.layout as keyof typeof required]) throw new Error(`Slide "${slide.title}": provide native ${slide.layout} content.`)
  const ids = [...slide.nodes, ...slide.charts, ...slide.tables, ...slide.codeBlocks].flatMap(item => item.id ? [item.id] : [])
  if (ids.some(id => id.startsWith('ms-compose-'))) throw new Error('Element IDs beginning with ms-compose- are reserved for composition elements.')
}

function composeEditorial(slide: ComposedSlide, d: DesignDirection): Pick<Slide, 'elements' | 'background'> {
  if (slide.layout === 'custom-grid') return composeCustomGrid(slide, d)
  if (isExtendedLayout(slide.layout)) return composeExtended(slide, d)
  const { elements, text, field, picture } = composer(slide, d)
  // Dark directions (technical, studio, dark brand kits) follow the Linear / Vercel / WWDC pattern:
  // atmospheric canvas, elevated cards with hairline borders, and a restrained accent used as a
  // thin bar or focal value. Light directions keep bold editorial color blocks (Pitch / editorial).
  const dark = getContrastRatio('#FFFFFF', d.canvas) > getContrastRatio('#000000', d.canvas)
  const accentField = dark ? d.surface : d.accent
  let background = dark ? resolveBlocksBackground(d) : d.canvas
  const { layout } = slide
  let sourceWidth = 1120

  const accentImage = getSlideAccentImage(slide)
  const effectiveImage = slide.image ?? (accentImage?.src ? {
    src: accentImage.src,
    alt: (accentImage.alt ?? slide.title).trim(),
    decorative: Boolean(accentImage.decorative),
    objectFit: 'cover' as const,
    focalPoint: { x: 0.5, y: 0.5 },
    mask: accentImage.position === 'background' ? 'none' as const : 'rounded' as const,
    attribution: accentImage.attribution,
  } : undefined)

  if (layout === 'hero' || layout === 'closing') {
    if (effectiveImage && !slide.image && accentImage?.position === 'background') {
      picture('hero-bg-image', effectiveImage, [0, 0, 1280, 720], 'none', { zIndex: 0, designRole: 'background', stripCaption: true })
      field('scrim', [0, 0, 1280, 720], d.canvas, false, { zIndex: 1, opacity: 0.86 })
      field('rule', [80, 124, 88, 5], d.accent, false, { zIndex: 2 })
      text('kicker', slide.kicker, [80, 76, 1000, 32], 18, d.muted)
      text('title', slide.title, [80, 160, 1000, 280], fitDisplaySize(slide.title, 1000, 280, d.headingFont, [72, 56]), d.ink, true)
      text('subtitle', slide.subtitle, [80, 470, 960, 152], 28, d.muted)
      sourceWidth = 960
    } else if (effectiveImage && !slide.image && accentImage?.position === 'top') {
      picture('hero-image', effectiveImage, [80, 40, 1120, 180], 'rounded')
      field('rule', [80, 248, 88, 5], d.accent)
      text('kicker', slide.kicker, [188, 236, 920, 32], 18, d.muted)
      text('title', slide.title, [80, 276, 1120, 240], fitDisplaySize(slide.title, 1120, 240, d.headingFont, [60, 52]), d.ink, true)
      text('subtitle', slide.subtitle, [80, 532, 1040, 120], 24, d.muted)
      sourceWidth = 1040
    } else if (effectiveImage && !slide.image && accentImage?.position === 'left') {
      field('color-field', [0, 0, 500, 720], accentField)
      picture('hero-image', effectiveImage, [40, 64, 420, 592], effectiveImage.mask ?? 'rounded')
      field('rule', [540, 124, 88, 5], d.accent)
      text('kicker', slide.kicker, [540, 76, 660, 32], 18, d.muted)
      text('title', slide.title, [540, 160, 660, 280], fitDisplaySize(slide.title, 660, 280, d.headingFont, [64, 56]), d.ink, true)
      text('subtitle', slide.subtitle, [540, 468, 640, 152], 26, d.muted)
      sourceWidth = 660
    } else if (effectiveImage) {
      field('color-field', [780, 0, 500, 720], accentField)
      picture('hero-image', effectiveImage, [820, 64, 420, 592], effectiveImage.mask ?? 'arch')
      field('rule', [80, 124, 88, 5], d.accent)
      text('kicker', slide.kicker, [80, 76, 660, 32], 18, d.muted)
      text('title', slide.title, [80, 160, 660, 280], fitDisplaySize(slide.title, 660, 280, d.headingFont, [64, 56]), d.ink, true)
      text('subtitle', slide.subtitle, [80, 468, 640, 152], 26, d.muted)
      sourceWidth = 660
    } else if (dark && d.canvasTexture === 'spotlight' && d.headingFont === 'Outfit') {
      // Studio / Keynote centered stage: centered accent rule, oversized centered headline, zero slabs.
      field('rule', [604, 154, 72, 4], d.accent)
      text('kicker', slide.kicker, [160, 102, 960, 32], 18, d.muted, false, 'center')
      text('title', slide.title, [120, 192, 1040, 270], fitDisplaySize(slide.title, 1040, 270, d.headingFont, [74, 62, 54]), d.ink, true, 'center')
      text('subtitle', slide.subtitle, [200, 488, 880, 130], 26, d.muted, false, 'center')
      sourceWidth = 960
    } else if (dark) {
      // Technical Keynote opener: oversized tight headline on an obsidian dot-grid canvas.
      field('rule', [80, 124, 72, 4], d.accent)
      text('kicker', slide.kicker, [80, 76, 1000, 32], 18, d.muted)
      text('title', slide.title, [80, 160, 1040, 280], fitDisplaySize(slide.title, 1040, 280, d.headingFont, [76, 64, 56]), d.ink, true)
      text('subtitle', slide.subtitle, [80, 470, 880, 152], 28, d.muted)
      sourceWidth = 960
    } else if (d.cardStyle === 'elevated') {
      // Vibrant launch poster: framed bold saturated hero card floating inside warm cream.
      field('inset', [48, 44, 1184, 610], d.accent, true, { cornerRadius: 28, shadow: 'none', stroke: 'transparent', strokeWidth: 0 })
      field('rule', [108, 154, 84, 6], d.secondary, false, { zIndex: 1 })
      text('kicker', slide.kicker, [108, 104, 960, 32], 18, d.accentInk)
      text('title', slide.title, [108, 190, 1020, 260], fitDisplaySize(slide.title, 1020, 260, d.headingFont, [72, 60, 52]), d.accentInk, true)
      text('subtitle', slide.subtitle, [108, 474, 920, 130], 26, d.accentInk)
      sourceWidth = 1040
    } else if (d.headingFont === 'Inter' && d.cardStyle === 'hairline') {
      // Minimal Swiss grid: crisp full-bleed top accent bar + clean white canvas + structured subtitle card.
      field('accent-band', [0, 0, 1280, 10], d.accent)
      text('kicker', slide.kicker, [80, 74, 960, 32], 16, d.accent, true)
      text('title', slide.title, [80, 128, 790, 290], fitDisplaySize(slide.title, 790, 290, d.headingFont, [68, 56]), d.ink, true)
      if (slide.subtitle) {
        field('inset', [80, 472, 1120, 152], d.surface, true, { cornerRadius: 12, accentBar: 'left', accentColor: d.accent, stroke: d.border, strokeWidth: 1, shadow: 'none' })
        text('subtitle', slide.subtitle, [112, 504, 1040, 96], 24, d.muted)
      }
      sourceWidth = 1120
    } else if (d.headingFont === 'Playfair Display' && (d.cardRadius ?? 0) >= 14) {
      // Botanical gallery frame: centered matte card on soft sage with warm ochre divider.
      field('inset', [72, 56, 1136, 588], d.surface, true, { cornerRadius: 22, stroke: d.border, strokeWidth: 1, shadow: 'none' })
      field('rule', [596, 168, 88, 5], d.secondary, false, { zIndex: 1 })
      text('kicker', slide.kicker, [160, 116, 960, 32], 16, d.muted, false, 'center')
      text('title', slide.title, [140, 204, 1000, 250], fitDisplaySize(slide.title, 1000, 250, d.headingFont, [64, 54]), d.ink, true, 'center')
      text('subtitle', slide.subtitle, [200, 474, 880, 128], 24, d.muted, false, 'center')
      sourceWidth = 1040
    } else {
      // Editorial paper magazine cover: asymmetric serif typography beside bold terracotta color field.
      field('accent-band', [956, 0, 24, 720], d.secondary)
      field('color-field', [980, 0, 300, 720], d.accent)
      field('rule', [80, 124, 88, 5], d.accent)
      text('kicker', slide.kicker, [80, 76, 790, 32], 18, d.muted)
      text('title', slide.title, [80, 160, 790, 280], fitDisplaySize(slide.title, 790, 280, d.headingFont, [72, 56]), d.ink, true)
      text('subtitle', slide.subtitle, [80, 470, 760, 152], 28, d.muted)
      sourceWidth = 840
    }
  } else if (layout === 'section' || layout === 'statement') {
    const sectionOnAccent = layout === 'section' && !dark
    background = layout === 'section' ? (dark ? d.surface : d.accent) : background
    const ink = sectionOnAccent ? d.accentInk : d.ink
    if (layout === 'statement' && effectiveImage && !slide.image && accentImage?.position === 'background') {
      picture('statement-bg-image', effectiveImage, [0, 0, 1280, 720], 'none', { zIndex: 0, designRole: 'background', stripCaption: true })
      field('scrim', [0, 0, 1280, 720], d.canvas, false, { zIndex: 1, opacity: 0.86 })
      field('rule', [80, 176, 100, 6], d.accent, false, { zIndex: 2 })
      text('kicker', slide.kicker, [80, 88, 1120, 32], 18, d.ink)
      text('title', slide.title, [80, 220, 1080, 250], fitDisplaySize(slide.title, 1080, 250, d.headingFont, [64, 52]), d.ink, true)
      text('subtitle', slide.subtitle, [80, 520, 1000, 114], 26, d.ink)
    } else if (layout === 'statement' && effectiveImage && !slide.image && accentImage?.position === 'left') {
      field('rule', [560, 176, 100, 6], d.accent)
      text('kicker', slide.kicker, [560, 88, 640, 32], 18, ink)
      text('title', slide.title, [560, 210, 640, 260], fitDisplaySize(slide.title, 640, 260, d.headingFont, [54, 46]), ink, true)
      text('subtitle', slide.subtitle, [560, 500, 620, 120], 24, d.muted)
      picture('statement-image', effectiveImage, [80, 88, 440, 544])
      sourceWidth = 640
    } else if (layout === 'statement' && effectiveImage) {
      field('rule', [80, 176, 100, 6], d.accent)
      text('kicker', slide.kicker, [80, 88, 640, 32], 18, ink)
      text('title', slide.title, [80, 210, 640, 260], fitDisplaySize(slide.title, 640, 260, d.headingFont, [54, 46]), ink, true)
      text('subtitle', slide.subtitle, [80, 500, 620, 120], 24, d.muted)
      picture('statement-image', effectiveImage, [760, 88, 440, 544])
      sourceWidth = 640
    } else {
      field('rule', [80, 176, 100, 6], sectionOnAccent ? d.accentInk : d.accent)
      text('kicker', slide.kicker, [80, 88, 1120, 32], 18, ink)
      text('title', slide.title, [80, 220, 1080, 250], fitDisplaySize(slide.title, 1080, 250, d.headingFont, [64, 52]), ink, true)
      text('subtitle', slide.subtitle, [80, 520, 1000, 114], 26, ink)
    }
  } else {
    text('kicker', slide.kicker, [80, 32, 1120, 28], 16, d.muted)
    text('title', slide.title, [80, 76, 1120, 112], 44, d.ink, true)
    text('subtitle', slide.subtitle, [80, 190, 1120, 60], 20, d.muted)
    if (layout === 'metric') {
      const item = slide.items[0]
      if (dark) field('metric-field', [80, 280, 480, 350], d.surface, true, { accentBar: 'top', accentColor: d.accent })
      else field('metric-field', [80, 280, 480, 350], d.accent, true)
      text('value', item.value, [112, 340, 416, 180], 72, dark ? d.accent : d.accentInk, true)
      if (slide.image) {
        text('item-0-heading', item.heading, [600, 288, 330, 110], 32, d.ink, true)
        text('item-0-body', item.body, [600, 416, 330, 200], 21, d.muted)
        picture('metric-image', slide.image, [960, 280, 240, 350])
      } else {
        text('item-0-heading', item.heading, [616, 296, 560, 110], 36, d.ink, true)
        text('item-0-body', item.body, [616, 430, 560, 192], 24, d.muted)
      }
    } else if (layout === 'split' && slide.image) {
      if (slide.items.length === 1) {
        const item = slide.items[0]
        field('card-0', [80, 280, 536, 360], d.surface, true)
        text('item-0-heading', item.heading, [108, 308, 480, 112], 30, d.ink, true)
        text('item-0-body', item.body, [108, 436, 480, 180], 22, d.muted)
      } else {
        slide.items.forEach((item, i) => {
          const y = 280 + i * 192
          const solidFeature = i === 0 && !dark
          if (i === 0 && dark) field(`card-${i}`, [80, y, 536, 168], d.surface, true, { accentBar: 'top', accentColor: d.accent, stroke: d.accent, strokeWidth: 1 })
          else field(`card-${i}`, [80, y, 536, 168], solidFeature ? d.accent : d.surface, true)
          const ink = solidFeature ? d.accentInk : d.ink
          text(`item-${i}-heading`, item.heading, [108, y + 22, 480, 56], 24, ink, true)
          text(`item-${i}-body`, item.body, [108, y + 84, 480, 64], 19, solidFeature ? d.accentInk : d.muted)
        })
      }
      picture('split-image', slide.image, [648, 280, 552, 360])
    } else {
      const boxes: Box[] = layout === 'split' ? [[80, 280, 536, 360], [640, 280, 560, 360]]
        : layout === 'bento' ? [[80, 280, 544, 360], [648, 280, 552, 168], [648, 472, 552, 168]]
        : slide.items.map((_, i) => [80 + i * (1144 / slide.items.length), 280, 1144 / slide.items.length - 24, 360] as Box)
      slide.items.forEach((item, i) => {
        const [x, y, w, h] = boxes[i]
        const featured = i === 0 && layout !== 'roadmap'
        const solidFeature = featured && !dark
        const compact = h < 200
        if (featured && dark) field(`card-${i}`, boxes[i], d.surface, true, { accentBar: 'top', accentColor: d.accent, stroke: d.accent, strokeWidth: 1 })
        else field(`card-${i}`, boxes[i], solidFeature ? d.accent : d.surface, true)
        const ink = solidFeature ? d.accentInk : d.ink
        if (layout === 'roadmap') {
          text(`item-${i}-index`, String(i + 1).padStart(2, '0'), [x + 28, y + 22, w - 56, 26], 16, d.muted, true)
          text(`item-${i}-heading`, item.heading, [x + 28, y + 56, w - 56, 96], 28, ink, true)
          text(`item-${i}-body`, item.body, [x + 28, y + 164, w - 56, 168], 21, d.muted)
        } else {
          text(`item-${i}-heading`, item.heading, [x + 28, y + 24, w - 56, compact ? 60 : 112], compact ? 24 : 30, ink, true)
          text(`item-${i}-body`, item.body, [x + 28, y + (compact ? 88 : 152), w - 56, compact ? 60 : 180], compact ? 20 : 22, solidFeature ? d.accentInk : d.muted)
        }
      })
    }
  }
  text('source', slide.source, [80, 670, sourceWidth, 36], 14, layout === 'section' && !dark ? d.accentInk : d.muted)
  return { elements, background }
}

function styleTechnical(slide: Slide, input: ComposedSlide, d: DesignDirection): Slide {
  const code = input.codeBlocks[0]
  const codeLines = code?.value.split('\n') ?? []
  const maxLineCols = Math.max(
    0,
    ...codeLines.map(line => [...line.replace(/\t/g, '    ')].reduce((n, char) => n + (char.charCodeAt(0) > 0x2ff ? 2 : 1), 0)),
  )
  const maxCodeHeight = code?.caption ? 400 : 450
  const measureCode = (fontSize: number) => ({
    fontSize,
    width: Math.max(640, Math.ceil(maxLineCols * fontSize * 0.62 + 64)),
    height: Math.max(180, Math.ceil(codeLines.length * fontSize * 1.45 + 64)),
  })
  const measured =
    [22, 20, 18, 16]
      .map(measureCode)
      .find(candidate => candidate.width <= 1120 && candidate.height <= maxCodeHeight) ??
    measureCode(16)
  const codeFontSize = measured.fontSize
  const codeWidth = measured.width
  const codeHeight = measured.height
  if (code && (codeWidth > 1120 || codeHeight > maxCodeHeight)) throw new Error(`Slide "${input.title}": code exceeds the readable 16px–22px window. Use a shorter excerpt or a walkthrough.`)
  if (code?.highlightLines?.some(line => line > codeLines.length)) throw new Error(`Slide "${input.title}": a highlighted line does not exist in this code version.`)
  // Diagram styling never modifies geometry, node identity, labels, connections, ports or arrow direction.
  const elements = slide.elements.filter(el => !(el.type === 'text' && (el.id.startsWith('title-') || el.id.startsWith('subtitle-')))).map(el => {
    if (el.type === 'text') {
      const content = el.content as TextContent
      const isCodeCaption = code?.caption && content.value === code.caption
      return { ...el, ...(isCodeCaption ? { position: { x: (1280 - codeWidth) / 2, y: 190 + codeHeight + 12 }, size: { width: codeWidth, height: 50 } } : {}), content: { ...content, color: d.ink, fontFamily: d.bodyFont } }
    }
    if (el.type === 'shape') {
      const c = el.content as ShapeContent
      if (el.size.width < 110 || el.size.height < 64) throw new Error(`Slide "${input.title}": diagram nodes are too small. Use a focused subgraph on additional slides without inventing connections.`)
      return { ...el, layer: input.nodes.find(node => node.id === el.id)?.layer, content: { ...c, textColor: d.ink, labelFontSize: 16, fill: c.fill === 'transparent' ? c.fill : d.surface, stroke: c.stroke === 'transparent' ? c.stroke : d.accent } }
    }
    if (el.type === 'line') return { ...el, content: { ...el.content as LineContent, color: d.accent, labelFontSize: 14 } }
    if (el.type === 'section') return { ...el, content: { ...el.content as SectionContent, backgroundColor: d.surface, borderColor: d.border, labelFontSize: 14 } }
    if (el.type === 'chart') return { ...el, content: { ...el.content as ChartContent, colors: [d.accent, d.ink, d.muted], textColor: d.ink, gridColor: d.border, backgroundColor: d.canvas } }
    if (el.type === 'code') return { ...el, position: { x: (1280 - codeWidth) / 2, y: 190 }, size: { width: codeWidth, height: codeHeight }, content: { ...el.content as CodeContent, fontSize: codeFontSize, dimUnfocusedLines: code?.dimUnfocusedLines ?? false } }
    if (el.type === 'table') {
      const table = el.content as TableContent
      if (table.rows.length > 6 || table.columns.length > 5) throw new Error(`Slide "${input.title}": split the table into at most 6 rows and 5 columns per slide.`)
      const weights = table.columns.reduce((total, column) => total + (column.widthWeight ?? 1), 0)
      for (const column of table.columns) {
        const width = el.size.width * (column.widthWeight ?? 1) / weights - 28
        const values = [{ value: column.header, size: 16 }, ...table.rows.flatMap(row => {
          const cell = row.cells[column.id]
          return typeof cell === 'string' ? [{ value: cell, size: 20 }] : [{ value: cell?.badge ?? cell?.text ?? '', size: 20 }, { value: cell?.subtext ?? '', size: 14 }]
        })]
        if (values.some(({ value, size }) => estimateTextLines(value, width, size) > 1)) throw new Error(`Slide "${input.title}": table column "${column.header}" would truncate. Shorten the cells or increase its width weight.`)
      }
      return {
        ...el,
        content: {
          ...table,
          fontSize: 20,
          headerFontSize: 16,
          accentColor: d.accent,
          backgroundColor: d.surface,
          textColor: d.ink,
          mutedTextColor: d.muted,
          borderColor: d.border,
        },
      }
    }
    return el
  })
  const header = composer(input, d)
  header.text('title', input.title, [80, 40, 1120, 50], 34, d.ink, true)
  header.text('subtitle', input.subtitle, [80, 100, 1120, 36], 20, d.muted)
  header.text('source', input.source, [80, 680, 1120, 36], 13, d.muted)
  return { ...slide, elements: [...elements, ...header.elements], background: d.canvas }
}

function architectureDotGridBackground(d: DesignDirection): string {
  const isDark = getContrastRatio('#FFFFFF', d.canvas) > getContrastRatio('#000000', d.canvas)
  const dotColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(23, 35, 56, 0.08)'
  return `radial-gradient(circle, ${dotColor} 1px, ${d.canvas} 1px)`
}

function verifyArchitecture(input: ComposedSlide, slide: Slide) {
  if (input.layout !== 'architecture') return
  const explicitDirection = (input as ComposedSlide & { diagramDirection?: 'LR' | 'TB' | 'RL' | 'BT' }).diagramDirection
  const expectedDirection = explicitDirection ?? (input.nodes.length > 8 ? 'TB' : 'LR')
  const expectedStartHandle =
    expectedDirection === 'TB' ? 'bottom'
      : expectedDirection === 'BT' ? 'top'
        : expectedDirection === 'RL' ? 'left'
          : 'right'
  const expectedEndHandle =
    expectedDirection === 'TB' ? 'top'
      : expectedDirection === 'BT' ? 'bottom'
        : expectedDirection === 'RL' ? 'right'
          : 'left'
  const shapes = slide.elements.filter(el => el.type === 'shape')
  const actualEdges = slide.elements.filter(el => el.type === 'line').map(el => {
    const c = el.content as LineContent
    if (c.arrow !== 'end' || c.startConnection?.handleId !== expectedStartHandle || c.endConnection?.handleId !== expectedEndHandle) throw new Error('Architecture ports or arrow direction changed during composition.')
    return JSON.stringify([c.startConnection.elementId, c.endConnection.elementId, c.label ?? '', c.style, c.flowAnimation ?? 'none', c.flowSpeed ?? 'normal'])
  }).sort()
  const expectedEdges = input.edges.map(edge => JSON.stringify([edge.from, edge.to, edge.label ?? '', edge.style, edge.flowAnimation ?? 'none', edge.flowSpeed ?? 'normal'])).sort()
  if (shapes.length !== input.nodes.length || input.nodes.some(node => !shapes.some(el => el.id === node.id && (el.content as ShapeContent).label === node.label && el.layer === node.layer)) || JSON.stringify(actualEdges) !== JSON.stringify(expectedEdges)) {
    throw new Error('Architecture topology changed during composition. The candidate was not applied.')
  }
}

function formatZodError(error: z.ZodError): string {
  const formatted = error.issues.slice(0, 3).map((issue) => {
    const path = issue.path.length ? issue.path.join('.') : 'input'
    return `${path}: ${issue.message}`
  }).join('; ')
  return error.issues.length > 3 ? `${formatted} (+${error.issues.length - 3} more)` : formatted
}

function normalizeComposedSlide(slide: ComposedSlide): ComposedSlide {
  if (slide.source || !slide.items.length) return slide
  const itemSources = [...new Set(slide.items.map(item => item.source?.trim()).filter((s): s is string => Boolean(s)))]
  if (!itemSources.length) return slide
  return {
    ...slide,
    source: itemSources.join(' · ').slice(0, 160).trim(),
  }
}

async function compileElkArchitectureSlide(slide: ComposedSlide, d: DesignDirection): Promise<Pick<Slide, 'elements' | 'background'>> {
  const diagramGroupId = `ms-compose-arch-${slide.id}`
  const explicitDirection = (slide as ComposedSlide & { diagramDirection?: 'LR' | 'TB' | 'RL' | 'BT' }).diagramDirection
  const topY = slide.subtitle ? 146 : 104
  const bottomY = slide.source ? 666 : 696
  const diagramElements = await compileElkArchitectureElements({
    title: slide.title,
    nodes: slide.nodes,
    edges: slide.edges,
    sections: slide.sections,
    direction: explicitDirection,
    bounds: { x: 72, y: topY, width: 1136, height: bottomY - topY },
    theme: d,
    diagramGroupId,
    enforceMinNodeSize: true,
  })
  const header = composer(slide, d)
  header.text('title', slide.title, [80, 40, 1120, 50], 34, d.ink, true)
  header.text('subtitle', slide.subtitle, [80, 100, 1120, 36], 20, d.muted)
  header.text('source', slide.source, [80, 674, 1120, 36], 13, d.muted)
  return { elements: [...diagramElements, ...header.elements], background: architectureDotGridBackground(d) }
}

async function compileSlidesForBrief(
  project: Project,
  documentTitle: string,
  brief: z.infer<typeof DesignBriefSchema>,
  rawSlides: ComposedSlide[],
  preserveSlideIds?: string[],
): Promise<Slide[]> {
  const slidesInput = rawSlides.map(normalizeComposedSlide)
  if (new Set(slidesInput.map(slide => slide.id)).size !== slidesInput.length) {
    throw new Error('Slide IDs must be unique.')
  }
  slidesInput.forEach(validateContent)
  const SYNTHESIS_TECHNICAL = new Set(['chart', 'table', 'code'])
  const technical = slidesInput.filter(slide => SYNTHESIS_TECHNICAL.has(slide.layout))
  const direction = brief.brandKit ? compileBrandTokens(brief.brandKit) : DESIGN_DIRECTIONS[brief.direction]
  let technicalSlides: Slide[] = []
  if (technical.length) {
    // Compile in an isolated session. No undo point, project mutation or host effects escape on failure.
    const candidate = createToolSession({ project, activeSlideIndex: 0 })
    const result = await executeDeckSynthesisTool(candidate.ctx, 'synthesizeDeckFromDocument', {
      documentTitle,
      theme: 'editorial-ivory',
      setMagicMoveTransitions: false,
      slides: technical.map(slide => ({
        ...slide,
        name: slide.title,
        title: slide.title,
        intent: slide.layout === 'code' ? 'code' : 'comparison',
        blueprint: slide.layout === 'code' ? 'code-deepdive' : 'data-comparison',
      })),
    })
    if (!result.success) {
      throw new Error(typeof result.error === 'string' ? result.error : 'Technical slide compilation failed.')
    }
    technicalSlides = candidate.finish(result).project.slides
  }

  let technicalIndex = 0
  const compiledSlides: Slide[] = []
  for (const [idx, raw] of slidesInput.entries()) {
    const baseCompiled = raw.layout === 'blocks'
      ? await compileBlocksSlide(raw, direction)
      : raw.layout === 'architecture'
        ? await compileElkArchitectureSlide(raw, direction)
        : SYNTHESIS_TECHNICAL.has(raw.layout)
          ? styleTechnical(technicalSlides[technicalIndex++], raw, direction)
          : composeEditorial(raw, direction)
    const compiled = raw.accentImage?.src && !['blocks', 'hero', 'closing', 'statement'].includes(raw.layout)
      ? attachAccentImage(baseCompiled, raw, direction)
      : baseCompiled
    const serializedSpec = JSON.stringify(raw)
    const slideId = preserveSlideIds?.[idx] ?? `ms-compose-${raw.id}`
    const slide: Slide = {
      ...compiled,
      id: slideId,
      name: raw.title,
      customWidth: 1280,
      customHeight: 720,
      script: raw.speakerNotes ?? null,
      design: { version: 1, ...brief, layout: raw.layout, source: raw.source, ...(serializedSpec.length < 8000 ? { sourceSpec: serializedSpec } : {}) },
    }
    // IDs of native entities survive across walkthrough slides. Connections receive deterministic IDs too.
    if (raw.layout === 'architecture') {
      slide.elements = slide.elements.map(el => {
        if (el.type !== 'line') return el
        const c = el.content as LineContent
        const from = c.startConnection?.elementId ?? ''
        const to = c.endConnection?.elementId ?? ''
        return { ...el, id: `ms-compose-edge-${from.length}-${from}-${to.length}-${to}` }
      })
    }
    if (new Set(slide.elements.map(el => el.id)).size !== slide.elements.length) {
      throw new Error(`Slide "${raw.title}" has duplicate element IDs.`)
    }
    for (const el of slide.elements) {
      const { x, y } = el.position
      const { width, height } = el.size
      if (![x, y, width, height].every(Number.isFinite) || x < 0 || y < 0 || width <= 0 || height <= 0 || x + width > 1281 || y + height > 721) {
        throw new Error(`Slide "${raw.title}" exceeds the canvas. Split dense content across slides before retrying.`)
      }
    }
    verifyArchitecture(raw, slide)
    compiledSlides.push(slide)
  }
  return compiledSlides
}

function restyleSlideToDirection(slide: Slide, directionId: DesignDirectionId, rationale?: string, brandKit?: BrandKitInput): Slide {
  const d = brandKit ? compileBrandTokens(brandKit) : DESIGN_DIRECTIONS[directionId]
  const prevDirection = slide.design?.brandKit ? compileBrandTokens(slide.design.brandKit)
    : slide.design?.direction && slide.design.direction in DESIGN_DIRECTIONS
      ? DESIGN_DIRECTIONS[slide.design.direction as DesignDirectionId]
      : undefined
  const isSectionLayout = slide.design?.layout === 'section'
  const isArchitectureLayout = slide.design?.layout === 'architecture'
  const keepPhotoBg = slide.background?.trim().startsWith('url(')
  const nextBackground = keepPhotoBg
    ? slide.background
    : isSectionLayout
      ? d.accent
      : isArchitectureLayout
        ? architectureDotGridBackground(d)
        : d.canvas

  // Map surface elements first so text sitting on featured accent cards gets accentInk.
  const accentSurfaces: SceneElement[] = []
  const elementsPass1 = slide.elements.map((el) => {
    if (el.type === 'shape' && (el.designRole === 'background' || el.designRole === 'surface')) {
      const c = el.content as ShapeContent
      const id = el.id
      let fill = d.surface
      if (id.endsWith('-accent-band') || id.endsWith('-inset')) {
        fill = d.secondary
      } else if (id.endsWith('-scrim')) {
        fill = d.canvas
      } else if (id.includes('-dot-')) {
        fill = d.accent
      } else if (id.includes('-spine-')) {
        fill = d.border
      } else if (id.endsWith('-rule')) {
        fill = isSectionLayout ? d.accentInk : d.accent
      } else if (
        id.endsWith('-color-field') ||
        id.endsWith('-metric-field') ||
        (id.endsWith('-card-0') && slide.design?.layout !== 'roadmap' && (prevDirection ? c.fill === prevDirection.accent : false))
      ) {
        fill = d.accent
      } else if (prevDirection && c.fill.toLowerCase() === prevDirection.accent.toLowerCase()) {
        fill = d.accent
      } else if (prevDirection && c.fill.toLowerCase() === prevDirection.secondary.toLowerCase()) {
        fill = d.secondary
      }
      const updated: SceneElement = c.uiIcon
        ? { ...el, content: { ...c, fill: d.canvas, stroke: d.border, textColor: d.accent } }
        : {
            ...el,
            content: {
              ...c,
              fill,
              ...(c.strokeWidth && c.strokeWidth > 0 && c.stroke !== 'transparent'
                ? { stroke: fill === d.accent ? 'transparent' : d.border }
                : {}),
              ...(c.accentBar && c.accentBar !== 'none'
                ? { accentColor: fill === d.accent ? d.accentInk : d.accent }
                : {}),
            },
          }
      if (fill === d.accent && (id.includes('-card-') || id.endsWith('-metric-field') || id.includes('-grid-') || slide.design?.layout === 'blocks')) {
        accentSurfaces.push(updated)
      }
      return updated
    }
    return el
  })

  const contains = (outer: SceneElement, inner: SceneElement) =>
    outer.position.x <= inner.position.x &&
    outer.position.y <= inner.position.y &&
    outer.position.x + outer.size.width >= inner.position.x + inner.size.width &&
    outer.position.y + outer.size.height >= inner.position.y + inner.size.height

  const nextElements = elementsPass1.map((el) => {
    if (el.type === 'text') {
      const tc = el.content as TextContent
      const onAccentCard = accentSurfaces.some(surface => surface.zIndex < el.zIndex && contains(surface, el))
      const isHeading = el.designRole === 'heading' || (!el.designRole && tc.fontSize >= 28)
      const isMutedRole =
        el.designRole === 'caption' ||
        (prevDirection ? tc.color.toLowerCase() === prevDirection.muted.toLowerCase() : (!isHeading && tc.fontSize <= 22))
      const isAccentText = !onAccentCard && !isSectionLayout && (el.id.endsWith('-value') || el.id.endsWith('-quote-mark'))
      let color = isSectionLayout || onAccentCard
        ? d.accentInk
        : isAccentText
          ? d.accent
          : isMutedRole
            ? d.muted
            : d.ink
      if (slide.design?.layout === 'custom-grid' || slide.design?.layout === 'blocks') {
        const surface = elementsPass1.find(candidate => candidate.type === 'shape' && candidate.designRole === 'surface' && !((candidate.content as ShapeContent).uiIcon) && contains(candidate, el))
        if (surface) {
          const fill = (surface.content as ShapeContent).fill
          if (getContrastRatio(color, fill) < 4.5) color = [d.ink, d.accentInk, '#FFFFFF', '#172338']
            .sort((a, b) => getContrastRatio(b, fill) - getContrastRatio(a, fill))[0]
        }
      }
      return {
        ...el,
        content: {
          ...tc,
          fontFamily: isHeading ? d.headingFont : d.bodyFont,
          color,
        },
      }
    }
    if (el.type === 'shape' && el.designRole !== 'background' && el.designRole !== 'surface') {
      const sc = el.content as ShapeContent
      const isIcon = sc.shapeType === 'aws-icon' || sc.shapeType === 'gcp-icon' || sc.shapeType === 'icon'
      return {
        ...el,
        content: {
          ...sc,
          textColor: d.ink,
          fill: isIcon || sc.fill === 'transparent' ? sc.fill : d.surface,
          stroke: isIcon || sc.stroke === 'transparent'
            ? sc.stroke
            : tierAccentBorder({ shapeType: sc.shapeType, label: sc.label, sublabel: sc.sublabel, layer: el.layer }, d),
        },
      }
    }
    if (el.type === 'line') {
      const lc = el.content as LineContent
      return { ...el, content: { ...lc, color: d.accent } }
    }
    if (el.type === 'section') {
      const sec = el.content as SectionContent
      return { ...el, content: { ...sec, backgroundColor: d.surface, borderColor: d.border } }
    }
    if (el.type === 'chart') {
      const cc = el.content as ChartContent
      return {
        ...el,
        content: {
          ...cc,
          colors: [d.accent, d.ink, d.muted],
          textColor: d.ink,
          gridColor: d.border,
          backgroundColor: d.canvas,
        },
      }
    }
    if (el.type === 'table') {
      const tc = el.content as TableContent
      return {
        ...el,
        content: {
          ...tc,
          accentColor: d.accent,
          backgroundColor: d.surface,
          textColor: d.ink,
          mutedTextColor: d.muted,
          borderColor: d.border,
        },
      }
    }
    return el
  })

  return {
    ...slide,
    background: nextBackground,
    elements: nextElements,
    design: slide.design
      ? {
          ...slide.design,
          direction: directionId,
          brandKit,
          ...(rationale ? { rationale } : {}),
        }
      : {
          version: 1,
          direction: directionId,
          brandKit,
          layout: 'custom',
          audience: 'General audience',
          purpose: 'Presentation',
          tone: d.name,
          rationale: rationale ?? `Updated deck direction to ${d.name}.`,
          assumptions: [],
        },
  }
}

export async function executeDesignTool(ctx: ToolContext, name: keyof typeof designToolSchemas, args: Record<string, unknown>): Promise<ToolResult> {
  if (name === 'getDesignGuidance') {
    const parsed = designToolSchemas.getDesignGuidance.inputSchema.safeParse(args)
    if (!parsed.success) return { success: false, error: parsed.error.message }
    return {
      success: true,
      version: 1,
      directions: parsed.data.direction ? { [parsed.data.direction]: DESIGN_DIRECTIONS[parsed.data.direction] } : DESIGN_DIRECTIONS,
      layouts: COMPOSITION_GUIDANCE,
      rules: [
        'Honor explicit user style; infer and record assumptions when sufficient context exists.',
        'Ask at most one consequential question at a time, only when needed.',
        'Use one direction per deck, vary layout with narrative purpose.',
        'Only supplied facts and data; never fabricate metrics, quotes, statuses or sources.',
        'Text budgets are estimated, not screenshot-verified. Review the rendered deck.',
        'Architecture styling preserves supplied connectivity; it does not verify real-world system correctness.',
      ],
    }
  }

  if (name === 'requestDesignInput') {
    const parsed = DesignQuestionSchema.safeParse(args)
    return parsed.success
      ? {
          success: true,
          status: 'needs_input',
          ...parsed.data,
          instruction: 'Present this question to the user and wait. Do not infer an answer or compose a deck until they reply.',
        }
      : { success: false, error: parsed.error.message }
  }

  if (name === 'recomposeSlide') {
    const parsed = RecomposeSlideSchema.safeParse(args)
    if (!parsed.success) return { success: false, error: formatZodError(parsed.error) }
    const project = ctx.store.activeProject()
    if (!project) return { success: false, error: 'No active project.' }
    const existingSlide = project.slides[parsed.data.slideIndex]
    if (!existingSlide) {
      return { success: false, error: `Slide index ${parsed.data.slideIndex} does not exist (deck has ${project.slides.length} slides).` }
    }
    const inheritedDesign = existingSlide.design ?? project.slides.find(s => s.design)?.design
    const resolvedDirection: DesignDirectionId =
      parsed.data.direction ??
      (inheritedDesign?.direction && inheritedDesign.direction in DESIGN_DIRECTIONS
        ? (inheritedDesign.direction as DesignDirectionId)
        : 'editorial')

    const brief: z.infer<typeof DesignBriefSchema> = {
      audience: inheritedDesign?.audience ?? 'Presentation audience',
      purpose: inheritedDesign?.purpose ?? (project.name || 'Communicate slide takeaway'),
      tone: inheritedDesign?.tone ?? DESIGN_DIRECTIONS[resolvedDirection].name,
      direction: resolvedDirection,
      rationale: inheritedDesign?.rationale ?? `Recomposed slide in ${DESIGN_DIRECTIONS[resolvedDirection].name}.`,
      assumptions: inheritedDesign?.assumptions ?? [],
      ...(inheritedDesign?.brandKit ? { brandKit: inheritedDesign.brandKit } : {}),
    }

    try {
      const [recomposed] = await compileSlidesForBrief(
        project,
        project.name || parsed.data.slide.title,
        brief,
        [parsed.data.slide],
        [existingSlide.id],
      )
      ctx.store.pushSnapshot()
      ctx.setState(state => ({
        projects: state.projects.map(p =>
          p.id !== project.id
            ? p
            : {
                ...p,
                slides: p.slides.map((sl, i) => (i === parsed.data.slideIndex ? recomposed : sl)),
                updatedAt: Date.now(),
                synced: false,
              },
        ),
        activeSlideIndex: parsed.data.slideIndex,
        selectedElementIds: [],
        isEditingId: null,
      }))
      return {
        success: true,
        slideIndex: parsed.data.slideIndex,
        slideId: recomposed.id,
        layout: parsed.data.slide.layout,
        direction: resolvedDirection,
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        retryGuidance: 'Fix the identified content or choose a roomier layout. The slide is unchanged.',
      }
    }
  }

  if (name === 'updateDesignSystem') {
    const parsed = UpdateDesignSystemSchema.safeParse(args)
    if (!parsed.success) return { success: false, error: formatZodError(parsed.error) }
    const project = ctx.store.activeProject()
    if (!project) return { success: false, error: 'No active project.' }
    const { brandKit, rationale } = parsed.data
    if (parsed.data.brandKitId && !brandKit) return { success: false, error: 'Saved brand kit must be resolved by the host.' }
    const direction = parsed.data.direction ?? (project.slides.find(slide => slide.design?.direction)?.design?.direction as DesignDirectionId | undefined) ?? 'editorial'
    if (!parsed.data.direction && !brandKit) return { success: false, error: 'Choose a direction or a brand kit.' }
    const updatedSlides = project.slides.map(slide => restyleSlideToDirection(slide, direction, rationale, brandKit))
    ctx.store.pushSnapshot()
    ctx.setState(state => ({
      projects: state.projects.map(p =>
        p.id !== project.id
          ? p
          : {
              ...p,
              slides: updatedSlides,
              updatedAt: Date.now(),
              synced: false,
            },
      ),
      selectedElementIds: [],
      isEditingId: null,
    }))
    return {
      success: true,
      direction,
      slidesUpdated: updatedSlides.length,
      palette: brandKit?.name ?? DESIGN_DIRECTIONS[direction].name,
    }
  }

  const parsed = ComposeDeckSchema.safeParse(args)
  if (!parsed.success) return { success: false, error: formatZodError(parsed.error) }
  const input = parsed.data
  if (input.brief.brandKitId && !input.brief.brandKit) return { success: false, error: 'Saved brand kit must be resolved by the host.' }
  const project = ctx.store.activeProject()
  if (!project) return { success: false, error: 'No active project.' }
  try {
    const slides = await compileSlidesForBrief(project, input.documentTitle, input.brief, input.slides)
    const transitions = input.transitions === 'none' ? [] : slides.slice(0, -1).map((slide, i) => ({
      id: `ms-compose-transition-${input.slides[i].id}`,
      fromSlideId: slide.id,
      toSlideId: slides[i + 1].id,
      animation: input.transitions as 'fade' | 'magic-move',
      duration: 650,
      ease: { x1: 0.22, y1: 1, x2: 0.36, y2: 1 },
      trigger: 'click' as const,
    }))
    ctx.store.pushSnapshot()
    ctx.setState(state => ({
      projects: state.projects.map(p =>
        p.id === project.id
          ? { ...p, name: input.documentTitle, slides, transitions, prototypeLayout: {}, updatedAt: Date.now(), synced: false }
          : p,
      ),
      activeSlideIndex: 0,
      selectedElementIds: [],
      selectedTransitionId: null,
      isEditingId: null,
    }))
    return {
      success: true,
      slideCount: slides.length,
      direction: input.brief.direction,
      assumptions: input.brief.assumptions,
      warnings: deckRhythmWarnings(input.slides),
      validation: 'Content, estimated editorial text fit, image contracts, canvas bounds and supplied architecture connectivity checked. Rendered appearance and factual accuracy still require review.',
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
      retryGuidance: 'Fix the identified content or choose a roomier layout. The current project is unchanged.',
    }
  }
}
