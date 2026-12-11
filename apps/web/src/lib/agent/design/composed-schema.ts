import { z } from 'zod'
import { DeckSlideSchema } from '../tools/deck-synthesis-tools'

export const StableId = z.string().trim().min(1).max(60).regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/)
export const Copy = (max: number) => z.string().trim().min(1).max(max)

export const ComposedImageSchema = z.object({
  src: z.string().trim().min(1).max(262144).describe('HTTPS URL, /api/uploads/... path, or compact raster data:image/*;base64 URI.'),
  alt: z.string().trim().max(240).optional().describe('Accessible description of the image, required unless decorative is true.'),
  decorative: z.boolean().optional().default(false),
  objectFit: z.enum(['cover', 'contain']).optional().default('cover'),
  focalPoint: z.object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
  }).optional(),
  mask: z.enum(['none', 'rounded', 'circle', 'pill', 'arch']).optional(),
  caption: Copy(160).optional(),
  attribution: Copy(160).optional(),
})

export const GridCellSchema = z.object({
  id: StableId,
  colStart: z.number().int().min(1).max(12),
  colSpan: z.number().int().min(1).max(12),
  rowStart: z.number().int().min(1).max(8),
  rowSpan: z.number().int().min(1).max(8),
  surface: z.enum(['none', 'card', 'accent', 'tinted']).default('none'),
  slot: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('text'), role: z.enum(['kicker', 'display', 'heading', 'body', 'quote']), text: Copy(320), align: z.enum(['left', 'center', 'right']).optional() }),
    z.object({ kind: z.literal('stat'), value: Copy(20), label: Copy(64), detail: Copy(140).optional() }),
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
  'full-bleed-image', 'image-gallery', 'custom-grid',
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
    value: Copy(16).optional(),
    featured: z.boolean().optional().describe('Emphasize this item (quadrant, multi-metric, pricing-tiers).'),
  })).max(5).default([]),
  axes: z.object({
    xLow: Copy(32),
    xHigh: Copy(32),
    yLow: Copy(32),
    yHigh: Copy(32),
  }).optional().describe('Axis pole labels for quadrant-2x2. Items map to [top-left, top-right, bottom-left, bottom-right]; top is yHigh and right is xHigh.'),
  image: ComposedImageSchema.optional().describe('Optional image asset for hero, closing, statement, split, metric and quote-portrait slides; required for full-bleed-image.'),
  images: z.array(ComposedImageSchema).max(3).default([]).describe('Two or three images for image-gallery.'),
  grid: CustomGridSpecSchema.optional().describe('12-column by 8-row native composition; required for custom-grid.'),
  source: Copy(160).optional().describe('Source attribution. Required for metric, multi-metric and quote-portrait (attribution). Never invent a source.'),
  speakerNotes: Copy(4000).optional(),
})

export type ComposedSlide = z.infer<typeof ComposedSlideSchema>
export type ComposedImage = z.infer<typeof ComposedImageSchema>

export const EXTENDED_LAYOUTS = [
  'quadrant-2x2', 'funnel', 'timeline', 'pricing-tiers', 'quote-portrait', 'multi-metric',
  'full-bleed-image', 'image-gallery',
] as const satisfies readonly CompositionLayout[]

export function isExtendedLayout(layout: string): layout is typeof EXTENDED_LAYOUTS[number] {
  return (EXTENDED_LAYOUTS as readonly string[]).includes(layout)
}
