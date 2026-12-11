import { z } from 'zod'
import { DeckSlideSchema } from '../tools/deck-synthesis-tools'
import { BlocksLayoutSchema } from './block-schema'
import { AccentImageSchema, ComposedImageSchema, Copy, StableId } from './schema-primitives'

export { StableId, Copy, ComposedImageSchema, AccentImageSchema }

export const GridCellSchema = z.object({
  id: StableId,
  colStart: z.number().int().min(1).max(12),
  colSpan: z.number().int().min(1).max(12),
  rowStart: z.number().int().min(1).max(8),
  rowSpan: z.number().int().min(1).max(8),
  surface: z.enum(['none', 'card', 'accent', 'tinted']).default('none'),
  slot: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('text'), role: z.enum(['kicker', 'display', 'heading', 'body', 'quote']), text: Copy(320), align: z.enum(['left', 'center', 'right']).optional() }),
    z.object({ kind: z.literal('stat'), value: Copy(32), label: Copy(64), detail: Copy(140).optional() }),
    z.object({ kind: z.literal('list'), heading: Copy(64).optional(), bullets: z.array(Copy(110)).min(2).max(5) }),
    z.object({ kind: z.literal('image'), image: ComposedImageSchema }),
    z.object({ kind: z.literal('callout'), badge: Copy(24).optional(), heading: Copy(64), body: Copy(200) }),
  ]),
})

export const CustomGridSpecSchema = z.object({
  cells: z.array(GridCellSchema).min(1).max(24),
})

export const COMPOSITION_LAYOUTS = [
  'hero', 'section', 'statement', 'split', 'bento', 'roadmap', 'metric', 'closing',
  'architecture', 'chart', 'table', 'code',
  'quadrant-2x2', 'funnel', 'timeline', 'pricing-tiers', 'quote-portrait', 'multi-metric',
  'full-bleed-image', 'image-gallery', 'custom-grid', 'blocks',
] as const

export type CompositionLayout = typeof COMPOSITION_LAYOUTS[number]

export const ComposedSlideSchema = DeckSlideSchema.pick({
  nodes: true,
  edges: true,
  sections: true,
  charts: true,
  tables: true,
  codeBlocks: true,
}).extend({
  id: StableId.describe('Stable slide identity, reused when revising this composition.'),
  title: Copy(180),
  layout: z.enum(COMPOSITION_LAYOUTS),
  kicker: Copy(48).optional(),
  subtitle: Copy(200).optional(),
  items: z.array(z.object({
    heading: Copy(64),
    body: Copy(260).optional(),
    value: Copy(32).optional(),
    source: Copy(160).optional().describe('Optional per-item source; promoted to top-level slide.source if slide.source is omitted.'),
    featured: z.boolean().optional().describe('Emphasize this item (quadrant, multi-metric, pricing-tiers).'),
  })).max(5).default([]),
  axes: z.object({
    xLow: Copy(32),
    xHigh: Copy(32),
    yLow: Copy(32),
    yHigh: Copy(32),
  }).optional().describe('Axis pole labels for quadrant-2x2. Items map to [top-left, top-right, bottom-left, bottom-right]; top is yHigh and right is xHigh.'),
  image: ComposedImageSchema.optional().describe('Optional image asset for hero, closing, statement, split, metric and quote-portrait slides; required for full-bleed-image.'),
  accentImage: AccentImageSchema.optional().describe('Optional edge-to-edge accent image slot (left, right, top, or full background scrim) for blocks slides.'),
  images: z.array(ComposedImageSchema).max(3).default([]).describe('Two or three images for image-gallery.'),
  diagramDirection: z.enum(['LR', 'TB', 'RL', 'BT']).optional().describe('Optional ELK flow direction for architecture slides.'),
  grid: CustomGridSpecSchema.optional().describe('12-column by 8-row native composition; required for custom-grid.'),
  blocks: BlocksLayoutSchema.optional().describe('Gamma-style composable flex blocks (row/column stacks, elevated cards, badges, icon items, progress bars, stats, callouts, and embedded ELK diagrams/charts/tables/code). Required for layout="blocks".'),
  source: Copy(160).optional().describe('Top-level slide source attribution. Required for metric, multi-metric, numeric funnel, and quote-portrait (speaker). For back-of-the-envelope calculations, use e.g. "Illustrative back-of-the-envelope estimate"; never invent real-world citations.'),
  speakerNotes: Copy(4000).optional(),
})

export type ComposedSlide = z.infer<typeof ComposedSlideSchema>
export type ComposedImage = z.infer<typeof ComposedImageSchema>
export type AccentImage = z.infer<typeof AccentImageSchema>

export const EXTENDED_LAYOUTS = [
  'quadrant-2x2', 'funnel', 'timeline', 'pricing-tiers', 'quote-portrait', 'multi-metric',
  'full-bleed-image', 'image-gallery',
] as const satisfies readonly CompositionLayout[]

export function isExtendedLayout(layout: string): layout is typeof EXTENDED_LAYOUTS[number] {
  return (EXTENDED_LAYOUTS as readonly string[]).includes(layout)
}
