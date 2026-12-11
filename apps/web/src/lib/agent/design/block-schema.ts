import { z } from 'zod'
import { UI_ICON_IDS } from '@/lib/generation/ui-icons'
import { ChartSchema, CodeBlockSchema, DeckSlideSchema, TableSchema } from '../tools/deck-synthesis-tools'
import { ComposedImageSchema, Copy, StableId } from './schema-primitives'

export const BlockLeafSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('badge'),
    id: StableId,
    text: Copy(40),
    tone: z.enum(['accent', 'neutral', 'secondary']).optional().default('accent'),
  }),
  z.object({
    kind: z.literal('heading'),
    id: StableId,
    text: Copy(120),
    size: z.enum(['display', 'h1', 'h2', 'h3']).optional().default('h2'),
    align: z.enum(['left', 'center', 'right']).optional().default('left'),
  }),
  z.object({
    kind: z.literal('text'),
    id: StableId,
    text: Copy(320),
    tone: z.enum(['primary', 'muted']).optional().default('primary'),
    size: z.enum(['lg', 'md', 'sm']).optional().default('md'),
    align: z.enum(['left', 'center', 'right']).optional().default('left'),
  }),
  z.object({
    kind: z.literal('stat'),
    id: StableId,
    value: Copy(32),
    label: Copy(64),
    detail: Copy(160).optional(),
    trend: Copy(24).optional(),
    icon: z.enum(UI_ICON_IDS).optional(),
  }),
  z.object({
    kind: z.literal('icon-item'),
    id: StableId,
    icon: z.enum(UI_ICON_IDS),
    heading: Copy(72),
    body: Copy(200).optional(),
  }),
  z.object({
    kind: z.literal('list'),
    id: StableId,
    heading: Copy(72).optional(),
    bullets: z.array(Copy(140)).min(1).max(6),
    style: z.enum(['bullet', 'numbered', 'check']).optional().default('bullet'),
  }),
  z.object({
    kind: z.literal('callout'),
    id: StableId,
    badge: Copy(32).optional(),
    heading: Copy(72),
    body: Copy(220),
    tone: z.enum(['accent', 'neutral']).optional().default('neutral'),
  }),
  z.object({
    kind: z.literal('progress'),
    id: StableId,
    label: Copy(64),
    valueLabel: Copy(24),
    percent: z.number().min(0).max(100),
    detail: Copy(120).optional(),
  }),
  z.object({
    kind: z.literal('divider'),
    id: StableId,
  }),
  z.object({
    kind: z.literal('image'),
    id: StableId,
    image: ComposedImageSchema,
  }),
  z.object({
    kind: z.literal('diagram'),
    id: StableId,
    direction: z.enum(['LR', 'TB']).optional().default('LR'),
    nodes: DeckSlideSchema.shape.nodes,
    edges: DeckSlideSchema.shape.edges,
    sections: DeckSlideSchema.shape.sections,
  }),
  z.object({
    kind: z.literal('chart'),
    id: StableId,
    chart: ChartSchema,
  }),
  z.object({
    kind: z.literal('table'),
    id: StableId,
    table: TableSchema,
  }),
  z.object({
    kind: z.literal('code'),
    id: StableId,
    code: CodeBlockSchema,
  }),
  z.object({
    kind: z.literal('vs-comparison'),
    id: StableId,
    leftTitle: Copy(48),
    leftPoints: z.array(Copy(110)).min(2).max(5),
    rightTitle: Copy(48),
    rightPoints: z.array(Copy(110)).min(2).max(5),
    leftTone: z.enum(['accent', 'neutral', 'muted']).optional().default('accent'),
    rightTone: z.enum(['accent', 'neutral', 'muted']).optional().default('neutral'),
  }),
  z.object({
    kind: z.literal('chevron-steps'),
    id: StableId,
    steps: z.array(z.object({
      label: Copy(40),
      detail: Copy(90).optional(),
    })).min(3).max(5),
  }),
  z.object({
    kind: z.literal('pyramid'),
    id: StableId,
    tiers: z.array(z.object({
      label: Copy(48),
      detail: Copy(110).optional(),
    })).min(3).max(5),
  }),
  z.object({
    kind: z.literal('cycle-hub'),
    id: StableId,
    centerLabel: Copy(36),
    nodes: z.array(z.object({
      label: Copy(40),
      detail: Copy(80).optional(),
    })).min(3).max(6),
  }),
])

export const CardBlockSchema = z.object({
  kind: z.literal('card'),
  id: StableId,
  variant: z.enum(['elevated', 'bordered', 'tinted', 'accent', 'ghost']).optional().default('elevated'),
  accentBar: z.enum(['none', 'top', 'left']).optional().default('none'),
  weight: z.number().min(1).max(12).optional().default(1),
  children: z.array(BlockLeafSchema).min(1).max(8),
})

export const GroupBlockSchema = z.object({
  kind: z.literal('stack'),
  id: StableId,
  direction: z.enum(['row', 'column']),
  gap: z.enum(['sm', 'md', 'lg']).optional().default('md'),
  weight: z.number().min(1).max(12).optional().default(1),
  align: z.enum(['stretch', 'center', 'start']).optional().default('stretch'),
  children: z.array(z.union([CardBlockSchema, BlockLeafSchema])).min(1).max(6),
})

export const BlocksLayoutSchema = z.object({
  direction: z.enum(['row', 'column']),
  gap: z.enum(['sm', 'md', 'lg']).optional().default('md'),
  align: z.enum(['stretch', 'center', 'start']).optional().default('stretch'),
  children: z.array(z.union([GroupBlockSchema, CardBlockSchema, BlockLeafSchema])).min(1).max(6),
})

export type BlockLeaf = z.infer<typeof BlockLeafSchema>
export type CardBlock = z.infer<typeof CardBlockSchema>
export type GroupBlock = z.infer<typeof GroupBlockSchema>
export type BlocksLayout = z.infer<typeof BlocksLayoutSchema>
