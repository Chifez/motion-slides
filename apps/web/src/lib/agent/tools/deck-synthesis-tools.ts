import { z } from 'zod'
import dagre from 'dagre'
import { v4 as uuid } from 'uuid'
import type { ToolContext, ToolResult, ToolStore } from '../engine/types'
import type {
  SceneElement,
  ShapeContent,
  SectionContent,
  LineContent,
  TextContent,
  ChartContent,
  CodeContent,
  TableContent,
  Slide,
  SlideTransition,
  ShapeType,
} from '@motionslides/shared'
import { resolveIconPathString } from '@/lib/generation/icon-resolver'
import { TABLE_COL_HEADER_HEIGHT, TABLE_TITLE_BAR_HEIGHT } from '@/lib/table-geometry'
import { normalizeTablePayload } from './element-tools'

const ELEMENT_ID_SCHEMA = z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/, 'Use letters, numbers, underscores, or hyphens only.')
const HEX_COLOR_SCHEMA = z.string().regex(/^#[0-9a-f]{6}$/i, 'Use a six-digit hex color.')
const optionalText = (maxLen: number) =>
  z.string().trim().max(maxLen).nullish().transform((v) => (v && v.length > 0 ? v : undefined))

const SHAPE_TYPES = [
  'rectangle', 'rounded-rectangle', 'circle', 'cylinder', 'diamond', 'hexagon',
  'database', 'server', 'cloud', 'client', 'user', 'bucket', 'queue', 'document',
  'aws-icon', 'gcp-icon', 'icon',
] as const satisfies readonly ShapeType[]

export const ChartSchema = z.object({
  id: ELEMENT_ID_SCHEMA.optional().describe('Stable chart ID when it should Magic Move across slides.'),
  title: z.string().trim().min(1).max(100).describe('Short, decision-oriented chart title, e.g. "Upload success rate".'),
  chartType: z.enum(['bar', 'line', 'pie', 'area']).default('bar')
    .describe('Chart type: bar, line, pie, or area.'),
  unit: optionalText(20).describe('Optional unit of values in this chart, e.g. "%" or "ms".'),
  data: z.array(z.object({
    label: z.string().trim().min(1).max(50),
    value: z.number().finite(),
    color: HEX_COLOR_SCHEMA.optional(),
  })).min(2).max(12).optional().describe('Data points for single-series chart. E.g. [{ label: "Regular", value: 92 }, { label: "Secure", value: 99.5 }]'),
  categories: z.array(z.string().trim().min(1).max(50)).min(2).max(12).optional()
    .describe('Optional shared x-axis labels for multi-series charts.'),
  series: z.array(z.object({
    name: z.string().trim().min(1).max(50),
    values: z.array(z.number().finite()).min(2).max(12),
    color: HEX_COLOR_SCHEMA.optional(),
  })).min(1).max(4).optional().describe('Optional multi-series data comparing several systems across categories.'),
  insight: optionalText(160).describe('One short conclusion rendered beneath the chart.'),
  showGrid: z.boolean().optional().default(true),
  showLabels: z.boolean().optional().default(true),
}).superRefine((chart, ctx) => {
  if (chart.categories && chart.series) {
    const catLabels = chart.categories.map((c) => c.toLowerCase())
    if (new Set(catLabels).size !== catLabels.length) {
      ctx.addIssue({ code: 'custom', path: ['categories'], message: 'Category labels must be unique.' })
    }
    const seriesNames = chart.series.map((s) => s.name.toLowerCase())
    if (new Set(seriesNames).size !== seriesNames.length) {
      ctx.addIssue({ code: 'custom', path: ['series'], message: 'Series names must be unique.' })
    }
    for (const [si, s] of chart.series.entries()) {
      if (s.values.length !== chart.categories.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['series', si, 'values'],
          message: `Series "${s.name}" has ${s.values.length} values but there are ${chart.categories.length} categories.`,
        })
      }
    }
    return
  }

  if (!chart.data || chart.data.length < 2) {
    ctx.addIssue({
      code: 'custom',
      path: ['data'],
      message: 'Provide either `data` (at least 2 points) or `categories` and `series`.',
    })
    return
  }

  const labels = chart.data.map((point) => point.label.toLowerCase())
  if (new Set(labels).size !== labels.length) {
    ctx.addIssue({ code: 'custom', path: ['data'], message: 'Chart data labels must be unique.' })
  }
  if (chart.chartType === 'pie') {
    if (chart.data.some((point) => point.value < 0)) {
      ctx.addIssue({ code: 'custom', path: ['data'], message: 'Pie chart values cannot be negative.' })
    }
    if (chart.data.every((point) => point.value === 0)) {
      ctx.addIssue({ code: 'custom', path: ['data'], message: 'A pie chart needs at least one positive value.' })
    }
  }
})

export const CodeBlockSchema = z.object({
  id: ELEMENT_ID_SCHEMA.optional().describe('Stable code block ID when it should Magic Move across slides.'),
  title: z.string().trim().min(1).max(100).describe('Filename or short label shown in the code window.'),
  language: z.string().trim().min(1).max(40).describe('Syntax language such as typescript, python, json, yaml, bash, or sql.'),
  value: z.string().min(1).max(5000)
    .refine((value) => value.split('\n').length <= 30, 'Keep code blocks to 30 lines or fewer.')
    .describe('A concise snippet of at most 30 lines, focused on the slide takeaway.'),
  caption: optionalText(160).describe('One short explanation rendered beneath the code block.'),
  highlightLines: z.array(z.number().int().positive()).max(30).optional().describe('Optional 1-based lines to spotlight.'),
  dimUnfocusedLines: z.boolean().optional(),
})

const TableCellSchema = z.union([
  z.string().trim().max(200),
  z.object({
    text: z.string().trim().max(200),
    subtext: optionalText(160),
    badge: optionalText(40),
    tone: z.enum(['default', 'success', 'warning', 'danger', 'info', 'muted']).optional(),
    mono: z.boolean().optional(),
  }),
])

export const TableSchema = z.object({
  id: ELEMENT_ID_SCHEMA.optional().describe('Stable table ID when it should Magic Move across slides.'),
  title: optionalText(100),
  subtitle: optionalText(100),
  variant: z.enum(['bordered', 'striped', 'minimal']).optional().default('bordered'),
  columns: z.array(z.object({
    id: ELEMENT_ID_SCHEMA.optional(),
    header: z.string().trim().min(1).max(60),
    align: z.enum(['left', 'center', 'right']).optional(),
    widthWeight: z.number().positive().max(6).optional(),
  })).min(1).max(10),
  rows: z.array(z.object({
    id: ELEMENT_ID_SCHEMA.optional(),
    cells: z.union([
      z.record(z.string(), TableCellSchema),
      z.array(TableCellSchema),
    ]),
  })).min(1).max(16),
  highlightRowIds: z.array(z.string()).optional(),
  highlightColumnIds: z.array(z.string()).optional(),
  dimUnfocused: z.boolean().optional().default(true),
})

export const DeckSlideSchema = z.object({
  name: z.string().trim().min(1).max(100).describe('Name/title of this slide'),
  intent: z.enum(['title', 'architecture', 'comparison', 'metrics', 'code', 'summary']).optional().describe('The communication job of this slide. Keep architecture diagrams and metric charts on separate slides unless explicitly requested otherwise.'),
  blueprint: z.enum([
    'hero-title', 'kpi-spotlight', 'bento-pillars', 'split-narrative',
    'architecture-diagram', 'code-deepdive', 'action-roadmap',
    'overview-topology', 'pipeline-flow', 'mesh-architecture', 'database-tier',
    'data-comparison', 'code-walkthrough', 'summary',
  ]).optional(),
  background: optionalText(240)
    .refine((value) => !value || !/(?:url\s*\(|expression\s*\(|@import)/i.test(value), 'Remote or executable CSS backgrounds are not allowed.'),
  title: optionalText(120).describe('Slide header title text'),
  subtitle: optionalText(200).describe('Slide subtitle text'),
  nodes: z.array(z.object({
    id: ELEMENT_ID_SCHEMA.describe('Stable node ID (shared across slides for Magic Move morphing)'),
    shapeType: z.enum(SHAPE_TYPES).describe('Visual primitive or cloud icon type.'),
    label: z.string().trim().min(1).max(80),
    sublabel: optionalText(100),
    layer: optionalText(80).describe('Container layer grouping (e.g. Ingestion, Compute, Storage)'),
    parentLayer: optionalText(80).describe('Optional outer container layer name for nested hierarchies such as AWS Region > Private Subnet'),
  })).max(40).optional().default([]),
  diagramDirection: z.enum(['LR', 'TB']).optional().describe('Optional diagram layout flow direction (LR or TB).'),
  edges: z.array(z.object({
    from: ELEMENT_ID_SCHEMA.describe('Source node ID'),
    to: ELEMENT_ID_SCHEMA.describe('Target node ID'),
    label: optionalText(80),
    style: z.enum(['solid', 'dashed', 'dotted']).optional().default('solid'),
    flowAnimation: z.enum(['none', 'forward', 'reverse', 'packet', 'dash-and-packet']).optional(),
    flowSpeed: z.enum(['slow', 'normal', 'fast']).optional(),
  })).max(80).optional().default([]),
  sections: z.array(z.object({
    label: z.string().trim().min(1).max(80),
    layer: z.string().trim().min(1).max(80),
  })).max(12).optional().default([]),
  charts: z.array(ChartSchema).max(3).optional().default([]),
  codeBlocks: z.array(CodeBlockSchema).max(2).optional().default([]),
  tables: z.array(TableSchema).max(2).optional().default([]),
  speakerNotes: optionalText(4000),
})

const DeckSynthesisInputSchema = z.object({
  documentTitle: z.string().trim().min(1).max(160).describe('Title of the synthesized deck'),
  theme: z.enum([
    'linear-obsidian', 'midnight-indigo', 'editorial-ivory', 'emerald-telemetry', 'amber-studio',
    'nordic-light', 'obsidian-cyan', 'emerald-tech', 'cyberpunk-neon',
  ]).optional().default('linear-obsidian'),
  slides: z.array(DeckSlideSchema).min(1).max(20),
  setMagicMoveTransitions: z.boolean().optional().default(true),
})

export const deckSynthesisToolSchemas = {
  synthesizeDeckFromDocument: {
    description: 'Legacy compatibility tool for raw document synthesis. Prefer `composeDeck` for all new presentations (including architecture diagrams, charts, tables, code, and metrics) so design directions, Taste profiles, Brand Kits, and text-fit validation apply automatically.',
    inputSchema: DeckSynthesisInputSchema,
  },
}

export type DeckSynthesisToolName = keyof typeof deckSynthesisToolSchemas

const THEME_BACKGROUNDS: Record<string, string> = {
  'linear-obsidian': 'radial-gradient(circle at 50% 0%, #151828 0%, #070709 65%)',
  'midnight-indigo': 'linear-gradient(135deg, #0b0c16 0%, #151828 100%)',
  'editorial-ivory': '#fbfbfd',
  'emerald-telemetry': 'radial-gradient(circle at 50% 0%, #0a241c 0%, #040d0a 68%)',
  'amber-studio': 'radial-gradient(circle at 50% 0%, #261c0d 0%, #0e0b07 68%)',
  'nordic-light': '#f8fafc',
  'obsidian-cyan': '#080c14',
  'emerald-tech': '#06120e',
  'cyberpunk-neon': '#0a0614',
}

const THEME_ACCENTS: Record<string, { stroke: string; fill: string; text: string; line: string }> = {
  'linear-obsidian': { stroke: '#6366f1', fill: 'rgba(255, 255, 255, 0.04)', text: '#ffffff', line: '#818cf8' },
  'midnight-indigo': { stroke: '#60a5fa', fill: 'rgba(59, 130, 246, 0.25)', text: '#ffffff', line: '#93c5fd' },
  'editorial-ivory': { stroke: '#2563eb', fill: '#ffffff', text: '#0f172a', line: '#475569' },
  'emerald-telemetry': { stroke: '#10b981', fill: 'rgba(16, 185, 129, 0.08)', text: '#ffffff', line: '#34d399' },
  'amber-studio': { stroke: '#f59e0b', fill: 'rgba(245, 158, 11, 0.08)', text: '#ffffff', line: '#fbbf24' },
  'nordic-light': { stroke: '#2563eb', fill: 'rgba(37, 99, 235, 0.12)', text: '#0f172a', line: '#3b82f6' },
  'obsidian-cyan': { stroke: '#22d3ee', fill: 'rgba(6, 182, 212, 0.25)', text: '#ffffff', line: '#67e8f9' },
  'emerald-tech': { stroke: '#34d399', fill: 'rgba(16, 185, 129, 0.25)', text: '#ffffff', line: '#6ee7b7' },
  'cyberpunk-neon': { stroke: '#f472b6', fill: 'rgba(236, 72, 153, 0.25)', text: '#ffffff', line: '#f472b6' },
}

type DeckSynthesisInput = z.infer<typeof DeckSynthesisInputSchema>
type DeckSlide = DeckSynthesisInput['slides'][number]
type DeckChart = DeckSlide['charts'][number]
type DeckCodeBlock = DeckSlide['codeBlocks'][number]
type DeckTable = DeckSlide['tables'][number]

export function normalizeChart(chart: DeckChart): Pick<ChartContent, 'data' | 'series'> {
  if (Array.isArray(chart.categories) && chart.categories.length >= 2 && Array.isArray(chart.series) && chart.series.length >= 1) {
    const series = chart.series.map((entry, index) => ({ key: `s${index}`, name: entry.name, color: entry.color }))
    const data = chart.categories.map((label, i) => ({
      label,
      value: chart.series![0]?.values[i] ?? 0,
      values: Object.fromEntries(series.map((entry, si) => [entry.key, chart.series![si]?.values[i] ?? 0])),
    }))
    return { data, series }
  }
  return { data: chart.data ?? [] }
}

const CHART_COLORS = ['#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#a78bfa', '#f472b6']

function addDataElements({
  elements,
  charts,
  codeBlocks,
  tables,
  intent,
  textColor,
  mutedTextColor,
}: {
  elements: SceneElement[]
  charts: DeckChart[]
  codeBlocks: DeckCodeBlock[]
  tables: DeckTable[]
  intent?: string
  textColor: string
  mutedTextColor: string
}) {
  if (charts.length === 0 && codeBlocks.length === 0 && tables.length === 0) return

  const addLabel = (value: string, x: number, y: number, width: number, size = 16, color = textColor) => {
    elements.push({
      id: `data-label-${uuid().slice(0, 8)}`,
      type: 'text',
      position: { x, y }, size: { width, height: 28 }, rotation: 0, opacity: 1,
      zIndex: 12, animation: 'fade-in', animationDelay: 0.25,
      content: {
        value, fontSize: size, fontFamily: 'Inter', fontWeight: 'semibold',
        fontStyle: 'normal', color, align: 'left',
      },
    })
  }

  const addChart = (chart: DeckChart, x: number, y: number, width: number, height: number, index: number) => {
    const normalized = normalizeChart(chart)
    addLabel(chart.unit ? `${chart.title} (${chart.unit})` : chart.title, x, y - 34, width)
    elements.push({
      id: chart.id || `chart-${uuid().slice(0, 8)}`,
      type: 'chart',
      position: { x, y }, size: { width, height }, rotation: 0, opacity: 1,
      zIndex: 11, animation: 'fade-in', animationDelay: 0.32 + index * 0.08,
      content: {
        chartType: chart.chartType,
        data: normalized.data,
        series: normalized.series,
        colors: CHART_COLORS,
        showGrid: chart.showGrid ?? true,
        showLabels: chart.showLabels ?? true,
        barSize: normalized.series ? 28 : normalized.data.length > 7 ? 20 : 42,
      } satisfies ChartContent,
    })
    if (chart.insight) addLabel(chart.insight, x, y + height + 12, width, 14, mutedTextColor)
  }

  // Fit the code window to its content instead of filling the whole slot, so
  // short snippets don't leave a large empty panel. `maxWidth`/`maxHeight` are
  // the slot bounds; `centerX` is the slot's horizontal center.
  const addCodeBlock = (block: DeckCodeBlock, centerX: number, y: number, maxWidth: number, maxHeight: number, index: number) => {
    const lines = block.value.split('\n')
    const lineCount = lines.length
    const longestLine = Math.max(...lines.map((line) => line.length))
    const fontSize = lineCount > 18 ? 11 : lineCount > 12 ? 12 : lineCount > 6 ? 14 : 16
    const lineHeight = 1.45
    const CODE_CHROME_HEIGHT = 56 // window title bar + vertical padding
    const CODE_CHROME_WIDTH = 64 // horizontal padding
    const CHAR_WIDTH_RATIO = 0.62 // monospace advance width relative to font size

    const width = Math.round(Math.min(maxWidth, Math.max(420, longestLine * fontSize * CHAR_WIDTH_RATIO + CODE_CHROME_WIDTH)))
    const height = Math.round(Math.min(maxHeight, Math.max(120, lineCount * fontSize * lineHeight + CODE_CHROME_HEIGHT)))
    const x = Math.round(centerX - width / 2)

    elements.push({
      id: block.id || `code-${uuid().slice(0, 8)}`,
      type: 'code',
      position: { x, y }, size: { width, height }, rotation: 0, opacity: 1,
      zIndex: 11, animation: 'fade-in', animationDelay: 0.32 + index * 0.08,
      content: {
        value: block.value,
        language: block.language,
        title: block.title,
        fontSize,
        lineHeight,
        theme: 'dark',
        ...(block.highlightLines?.length ? { highlightLines: block.highlightLines } : {}),
        ...(block.dimUnfocusedLines !== undefined ? { dimUnfocusedLines: block.dimUnfocusedLines } : {}),
      } satisfies CodeContent,
    })
    if (block.caption) addLabel(block.caption, x, y + height + 12, width, 14, mutedTextColor)
  }

  const addTable = (table: DeckTable, x: number, y: number, width: number, maxHeight: number, index: number) => {
    const normalized = normalizeTablePayload({ columns: table.columns, rows: table.rows })
    const topChrome = (table.title || table.subtitle ? TABLE_TITLE_BAR_HEIGHT : 0) + TABLE_COL_HEADER_HEIGHT
    const fittedHeight = Math.min(maxHeight, Math.max(180, topChrome + normalized.rows.length * 48))

    elements.push({
      id: table.id || `table-${uuid().slice(0, 8)}`,
      type: 'table',
      position: { x, y }, size: { width, height: fittedHeight }, rotation: 0, opacity: 1,
      zIndex: 11, animation: 'fade-in', animationDelay: 0.3 + index * 0.08,
      content: {
        title: table.title,
        subtitle: table.subtitle,
        variant: table.variant ?? 'bordered',
        columns: normalized.columns,
        rows: normalized.rows,
        highlightRowIds: table.highlightRowIds?.length ? table.highlightRowIds : undefined,
        highlightColumnIds: table.highlightColumnIds?.length ? table.highlightColumnIds : undefined,
        dimUnfocused: table.dimUnfocused ?? true,
        fontSize: normalized.rows.length > 7 ? 12 : 13,
      } satisfies TableContent,
    })
  }

  // Pair combinations in a balanced two-column composition
  if (tables.length > 0 && charts.length > 0) {
    addChart(charts[0], 70, 205, 520, 310, 0)
    addTable(tables[0], 630, 185, 580, 360, 0)
    return
  }

  if (tables.length > 0 && codeBlocks.length > 0) {
    addCodeBlock(codeBlocks[0], 340, 175, 540, 380, 0)
    addTable(tables[0], 640, 185, 570, 380, 0)
    return
  }

  if (tables.length > 0) {
    if (tables.length === 1) {
      addTable(tables[0], 140, 185, 1000, 420, 0)
    } else {
      addTable(tables[0], 70, 185, 555, 420, 0)
      addTable(tables[1], 655, 185, 555, 420, 1)
    }
    return
  }

  // The mixed view is intentionally a balanced two-column composition. The
  // other layouts reserve most of the canvas for the visual evidence itself.
  if (charts.length > 0 && codeBlocks.length > 0) {
    addChart(charts[0], 80, 205, 520, 310, 0)
    addCodeBlock(codeBlocks[0], 930, 170, 540, 365, 0)
    return
  }

  if (charts.length > 0) {
    if (charts.length === 1) {
      addChart(charts[0], 110, 190, 1060, intent === 'comparison' ? 360 : 400, 0)
    } else if (charts.length === 2) {
      addChart(charts[0], 80, 205, 530, 315, 0)
      addChart(charts[1], 670, 205, 530, 315, 1)
    } else {
      charts.slice(0, 3).forEach((chart, index) => addChart(chart, 70 + index * 405, 205, 370, 275, index))
    }
    return
  }

  if (codeBlocks.length === 1) {
    addCodeBlock(codeBlocks[0], 640, 175, 1080, 420, 0)
  } else {
    addCodeBlock(codeBlocks[0], 350, 170, 540, 390, 0)
    addCodeBlock(codeBlocks[1], 930, 170, 540, 390, 1)
  }
}

function addEditorialArchetype({
  elements,
  slide,
  textColor,
  mutedTextColor,
  accent,
}: {
  elements: SceneElement[]
  slide: DeckSlide
  textColor: string
  mutedTextColor: string
  accent: string
}): boolean {
  const addCard = (x: number, y: number, width: number, height: number, delay: number, accentBar: 'top' | 'left' = 'top') => {
    elements.push({
      id: `editorial-card-${uuid().slice(0, 8)}`,
      type: 'shape',
      position: { x, y },
      size: { width, height },
      rotation: 0,
      opacity: 1,
      zIndex: 2,
      animation: 'fade-in',
      animationDelay: delay,
      content: {
        shapeType: 'rounded-rectangle',
        fill: 'rgba(255,255,255,0.035)',
        stroke: 'rgba(255,255,255,0.08)',
        textColor,
        cornerRadius: 18,
        glass: true,
        backdropBlur: 16,
        accentBar,
        accentColor: accent,
        shadow: 'md',
      } satisfies ShapeContent,
    })
  }
  const addText = (value: string, x: number, y: number, width: number, height: number, fontSize: number, options: Partial<TextContent> = {}) => {
    elements.push({
      id: `editorial-text-${uuid().slice(0, 8)}`,
      type: 'text',
      position: { x, y },
      size: { width, height },
      rotation: 0,
      opacity: 1,
      zIndex: 5,
      animation: 'fade-in',
      animationDelay: 0.22,
      content: {
        value,
        fontSize,
        fontFamily: 'Inter',
        fontWeight: 'normal',
        fontStyle: 'normal',
        color: textColor,
        align: 'left',
        lineHeight: 1.35,
        ...options,
      } satisfies TextContent,
    })
  }
  const items: Array<{ label: string; sublabel?: string }> = slide.nodes.length > 0
    ? slide.nodes.map(node => ({ label: node.label, sublabel: node.sublabel }))
    : [
        { label: slide.subtitle || 'The defining idea', sublabel: 'Use this space for the primary evidence.' },
        { label: 'Evidence', sublabel: 'Pair the claim with a concrete artifact.' },
        { label: 'Action', sublabel: 'Close with a decision or clear next step.' },
      ]

  if (slide.blueprint === 'bento-pillars') {
    const slots = [
      { x: 80, y: 180, width: 680, height: 460 },
      { x: 780, y: 180, width: 420, height: 215 },
      { x: 780, y: 425, width: 420, height: 215 },
    ]
    slots.forEach((slot, index) => {
      const item = items[index] ?? items.at(-1)!
      addCard(slot.x, slot.y, slot.width, slot.height, 0.12 + index * 0.07, index === 0 ? 'left' : 'top')
      addText(String(index + 1).padStart(2, '0'), slot.x + 28, slot.y + 28, 48, 24, 11, { fontWeight: 'semibold', color: accent, letterSpacing: '0.12em' })
      addText(item.label, slot.x + 28, slot.y + (index === 0 ? 92 : 70), slot.width - 56, 58, index === 0 ? 28 : 20, { fontWeight: 'semibold', letterSpacing: '-0.015em' })
      addText(item.sublabel ?? 'A focused pillar with a concise, decision-oriented explanation.', slot.x + 28, slot.y + (index === 0 ? 168 : 120), slot.width - 56, index === 0 ? 100 : 62, 14, { color: mutedTextColor })
      if (index === 0) addText('PRIMARY PILLAR  •  EVIDENCE  •  OUTCOME', slot.x + 28, slot.y + 364, slot.width - 56, 34, 12, { badge: true, badgeVariant: 'subtle', color: accent, letterSpacing: '0.1em' })
    })
    return true
  }

  if (slide.blueprint === 'split-narrative') {
    addCard(560, 150, 640, 490, 0.14, 'left')
    addText('WHY THIS CHANGES', 80, 168, 360, 28, 12, { badge: true, badgeVariant: 'subtle', color: accent, fontWeight: 'semibold', letterSpacing: '0.12em' })
    items.slice(0, 3).forEach((item, index) => {
      const y = 250 + index * 105
      addText(`0${index + 1}`, 80, y, 38, 24, 11, { color: accent, fontWeight: 'semibold', letterSpacing: '0.1em' })
      addText(item.label, 128, y - 4, 360, 30, 17, { fontWeight: 'semibold' })
      addText(item.sublabel ?? 'A concise takeaway that advances the argument.', 128, y + 30, 360, 48, 13, { color: mutedTextColor })
    })
    const artifact = items[0]
    addText('FOCUSED ARTIFACT', 596, 184, 210, 28, 11, { color: accent, fontWeight: 'semibold', letterSpacing: '0.12em' })
    addText(artifact.label, 596, 242, 540, 54, 28, { fontWeight: 'semibold', letterSpacing: '-0.02em' })
    addText(artifact.sublabel ?? slide.subtitle ?? 'Use the evidence panel for a comparison, architecture detail, or focused implementation excerpt.', 596, 316, 540, 90, 15, { color: mutedTextColor })
    addText('CLAIM', 596, 500, 110, 30, 11, { badge: true, color: accent, letterSpacing: '0.1em' })
    addText('EVIDENCE', 720, 500, 130, 30, 11, { badge: true, color: accent, letterSpacing: '0.1em' })
    addText('DECISION', 864, 500, 130, 30, 11, { badge: true, color: accent, letterSpacing: '0.1em' })
    return true
  }

  if (slide.blueprint === 'action-roadmap') {
    const roadmapItems = items.slice(0, 4)
    while (roadmapItems.length < 4) roadmapItems.push(items.at(-1)!)
    const statuses = ['COMPLETED', 'IN PROGRESS', 'UPCOMING', 'UPCOMING']
    roadmapItems.forEach((item, index) => {
      const x = 80 + index * 285
      const statusColor = index === 0 ? '#10b981' : index === 1 ? accent : mutedTextColor
      addCard(x, 210, 260, 350, 0.12 + index * 0.06, 'top')
      addText(`PHASE ${index + 1}`, x + 24, 238, 110, 24, 11, { color: mutedTextColor, fontWeight: 'semibold', letterSpacing: '0.1em' })
      addText(statuses[index], x + 24, 286, 180, 30, 11, { badge: true, badgeVariant: 'pill', color: statusColor, fontWeight: 'semibold', letterSpacing: '0.08em' })
      addText(item.label, x + 24, 350, 212, 58, 20, { fontWeight: 'semibold', letterSpacing: '-0.015em' })
      addText(item.sublabel ?? 'Define the owner, timing, and key deliverable for this phase.', x + 24, 430, 212, 78, 13, { color: mutedTextColor })
    })
    addText('NOW', 80, 585, 60, 24, 10, { color: accent, fontWeight: 'semibold', letterSpacing: '0.12em' })
    addText('NEXT', 1130, 585, 70, 24, 10, { color: mutedTextColor, fontWeight: 'semibold', letterSpacing: '0.12em', align: 'right' })
    return true
  }

  return false
}

function formatSchemaError(error: z.ZodError): string {
  return error.issues
    .slice(0, 4)
    .map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`)
    .join('; ')
}

function validateSlideSemantics(slides: DeckSlide[]): string | null {
  for (const slide of slides) {
    const { nodes, edges, sections, charts, codeBlocks, tables } = slide

    if ((slide.intent === 'metrics' || slide.intent === 'comparison') && charts.length === 0 && tables.length === 0) {
      return `Slide "${slide.name}" is a ${slide.intent} slide but has no native chart or table. Add at least one charts or tables entry; metric claims must be visual evidence, not text alone.`
    }
    if (slide.intent === 'code' && codeBlocks.length === 0) {
      return `Slide "${slide.name}" is a code slide but has no native code block. Add at least one codeBlocks entry.`
    }
    if (slide.intent === 'architecture' && (nodes.length < 2 || edges.length === 0)) {
      return `Slide "${slide.name}" is an architecture slide but needs at least two nodes and one edge to communicate a system flow.`
    }
    if (nodes.length > 0 && (charts.length > 0 || codeBlocks.length > 0 || tables.length > 0)) {
      return `Slide "${slide.name}" mixes an architecture graph with charts, tables, or code. Split these into focused slides so no supplied elements are dropped.`
    }
    const kindCount = (charts.length > 0 ? 1 : 0) + (codeBlocks.length > 0 ? 1 : 0) + (tables.length > 0 ? 1 : 0)
    if (kindCount > 1 && (charts.length > 1 || codeBlocks.length > 1 || tables.length > 1)) {
      return `Slide "${slide.name}" can combine at most one chart, code block, or table per paired slot. Split additional evidence across slides.`
    }

    const explicitIds = [
      ...nodes.map((node) => node.id),
      ...charts.flatMap((chart) => chart.id ? [chart.id] : []),
      ...codeBlocks.flatMap((block) => block.id ? [block.id] : []),
      ...tables.flatMap((table) => table.id ? [table.id] : []),
    ]
    if (new Set(explicitIds).size !== explicitIds.length) {
      return `Slide "${slide.name}" contains duplicate element IDs. Every node, chart, table, and code block on a slide must have a unique ID.`
    }

    const nodeIds = new Set(nodes.map((node) => node.id))
    const edgeKeys = new Set<string>()
    for (const edge of edges) {
      if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) {
        return `Slide "${slide.name}" has an edge ${edge.from} → ${edge.to} that does not reference existing node IDs.`
      }
      if (edge.from === edge.to) {
        return `Slide "${slide.name}" has a self-referencing edge on "${edge.from}". Use two distinct nodes.`
      }
      const edgeKey = `${edge.from}\u0000${edge.to}`
      if (edgeKeys.has(edgeKey)) {
        return `Slide "${slide.name}" contains duplicate edges from "${edge.from}" to "${edge.to}".`
      }
      edgeKeys.add(edgeKey)
    }

    const nodeLayers = new Set(nodes.flatMap((node) => {
      const entries: string[] = []
      if (node.layer) entries.push(node.layer)
      if (node.parentLayer) entries.push(node.parentLayer)
      if (node.parentLayer && node.layer) {
        entries.push(`${node.parentLayer}/${node.layer}`, `${node.parentLayer} / ${node.layer}`)
      }
      return entries
    }))
    const sectionLayers = sections.map((section) => section.layer)
    if (new Set(sectionLayers).size !== sectionLayers.length) {
      return `Slide "${slide.name}" defines the same section layer more than once.`
    }
    const unusedSection = sections.find((section) => !nodeLayers.has(section.layer))
    if (unusedSection) {
      return `Slide "${slide.name}" defines section "${unusedSection.label}" but no node uses layer "${unusedSection.layer}".`
    }
  }

  return null
}

export async function executeDeckSynthesisTool(ctx: ToolContext, toolName: DeckSynthesisToolName,
  args: Record<string, unknown>
): Promise<{ success: boolean; data?: unknown; error?: string }> {
  switch (toolName) {
    case 'synthesizeDeckFromDocument': {
      const store = ctx.store
      const { activeProjectId } = store
      if (!activeProjectId) {
        return { success: false, error: 'No active project found to synthesize deck into.' }
      }

      const parsed = DeckSynthesisInputSchema.safeParse(args)
      if (!parsed.success) {
        return { success: false, error: `Invalid deck synthesis payload: ${formatSchemaError(parsed.error)}` }
      }
      const input = parsed.data
      const rawSlides = input.slides
      const semanticError = validateSlideSemantics(rawSlides)
      if (semanticError) return { success: false, error: semanticError }

      const themeKey = input.theme
      const defaultBg = THEME_BACKGROUNDS[themeKey] || '#0b0c16'
      const themeAccent = THEME_ACCENTS[themeKey] || THEME_ACCENTS['midnight-indigo']
      const mutedTextColor = /^#[0-9a-f]{6}$/i.test(themeAccent.text) ? `${themeAccent.text}99` : themeAccent.text

      const synthesizedSlides: Slide[] = []
      const slideTransitions: SlideTransition[] = []

      rawSlides.forEach((s, sIdx) => {
        const slideId = `slide-${uuid().slice(0, 8)}`
        const elements: SceneElement[] = []
        const diagramGroupId = `group-deck-${uuid().slice(0, 8)}`

        // Title slides get a centered hero composition; every other slide uses the
        // compact top-left header so content below has room.
        const isHero = s.intent === 'title' || s.blueprint === 'hero-title'
        const titleBox = isHero
          ? { position: { x: 140, y: 230 }, size: { width: 1000, height: 110 }, fontSize: 58, align: 'center' as const }
          : { position: { x: 80, y: 50 }, size: { width: 900, height: 46 }, fontSize: 34, align: 'left' as const }
        const subtitleBox = isHero
          ? { position: { x: 200, y: 355 }, size: { width: 880, height: 50 }, fontSize: 22, align: 'center' as const }
          : { position: { x: 80, y: 100 }, size: { width: 900, height: 32 }, fontSize: 18, align: 'left' as const }

        // Header Title
        const headerTitle = s.title || s.name
        if (headerTitle) {
          elements.push({
            id: `title-${uuid().slice(0, 8)}`,
            type: 'text',
            position: titleBox.position,
            size: titleBox.size,
            rotation: 0,
            opacity: 1,
            zIndex: 10,
            animation: 'fade-in',
            animationDelay: 0.1,
            content: {
              value: headerTitle,
              fontSize: titleBox.fontSize,
              fontFamily: 'Inter',
              fontWeight: 'bold',
              fontStyle: 'normal',
              color: themeAccent.text,
              align: titleBox.align,
              lineHeight: 1.08,
              letterSpacing: isHero ? '-0.02em' : '-0.015em',
            } satisfies TextContent,
          })
        }

        // Subtitle
        if (s.subtitle) {
          elements.push({
            id: `subtitle-${uuid().slice(0, 8)}`,
            type: 'text',
            position: subtitleBox.position,
            size: subtitleBox.size,
            rotation: 0,
            opacity: 1,
            zIndex: 10,
            animation: 'fade-in',
            animationDelay: 0.2,
            content: {
              value: s.subtitle,
              fontSize: subtitleBox.fontSize,
              fontFamily: 'Inter',
              fontWeight: 'normal',
              fontStyle: 'normal',
              color: mutedTextColor,
              align: subtitleBox.align,
              lineHeight: 1.4,
            } satisfies TextContent,
          })
        }

        const { nodes, edges, sections, charts, codeBlocks, tables } = s

        if (isHero) {
          elements.unshift({
            id: `kicker-${uuid().slice(0, 8)}`,
            type: 'text',
            position: { x: 540, y: 180 },
            size: { width: 200, height: 32 },
            rotation: 0,
            opacity: 1,
            zIndex: 10,
            animation: 'fade-in',
            animationDelay: 0,
            content: {
              value: 'COMPANY VISION / ANNOUNCEMENT', fontSize: 12, fontFamily: 'Inter',
              fontWeight: 'semibold', fontStyle: 'normal', color: themeAccent.line,
              align: 'center', badge: true, badgeVariant: 'subtle', letterSpacing: '0.12em',
            } satisfies TextContent,
          })
        }

        const metricPoints = s.blueprint === 'kpi-spotlight' ? charts[0]?.data?.slice(0, 4) : undefined
        if (metricPoints?.length) {
          const count = metricPoints.length
          const gap = 20
          const cardWidth = (1120 - gap * (count - 1)) / count
          metricPoints.forEach((point, index) => {
            const x = 80 + index * (cardWidth + gap)
            const accent = point.color ?? (index % 2 === 0 ? '#10b981' : '#6366f1')
            elements.push({
              id: `metric-card-${uuid().slice(0, 8)}`, type: 'shape', position: { x, y: 190 },
              size: { width: cardWidth, height: 380 }, rotation: 0, opacity: 1, zIndex: 2,
              animation: 'fade-in', animationDelay: 0.15 + index * 0.06,
              content: { shapeType: 'rounded-rectangle', fill: 'rgba(255,255,255,0.035)', stroke: 'rgba(255,255,255,0.08)', textColor: themeAccent.text, cornerRadius: 18, glass: true, backdropBlur: 16, accentBar: 'top', accentColor: accent, shadow: 'md' } satisfies ShapeContent,
            })
            elements.push({
              id: `metric-value-${uuid().slice(0, 8)}`, type: 'text', position: { x: x + 28, y: 245 },
              size: { width: cardWidth - 56, height: 86 }, rotation: 0, opacity: 1, zIndex: 5,
              animation: 'fade-in', animationDelay: 0.2 + index * 0.06,
              content: { value: `${point.value}${charts[0]?.unit ?? ''}`, fontSize: 58, fontFamily: 'Outfit', fontWeight: 'bold', fontStyle: 'normal', color: accent, align: 'left', lineHeight: 1, letterSpacing: '-0.035em' } satisfies TextContent,
            })
            elements.push({
              id: `metric-label-${uuid().slice(0, 8)}`, type: 'text', position: { x: x + 28, y: 345 },
              size: { width: cardWidth - 56, height: 38 }, rotation: 0, opacity: 1, zIndex: 5,
              animation: 'fade-in', animationDelay: 0.25 + index * 0.06,
              content: { value: point.label.toUpperCase(), fontSize: 13, fontFamily: 'Inter', fontWeight: 'semibold', fontStyle: 'normal', color: mutedTextColor, align: 'left', letterSpacing: '0.1em' } satisfies TextContent,
            })
            elements.push({
              id: `metric-badge-${uuid().slice(0, 8)}`, type: 'text', position: { x: x + 28, y: 402 },
              size: { width: Math.min(150, cardWidth - 56), height: 30 }, rotation: 0, opacity: 1, zIndex: 5,
              animation: 'fade-in', animationDelay: 0.28 + index * 0.06,
              content: { value: 'FOCUS METRIC', fontSize: 11, fontFamily: 'Inter', fontWeight: 'semibold', fontStyle: 'normal', color: accent, align: 'left', badge: true, badgeVariant: 'pill', letterSpacing: '0.1em' } satisfies TextContent,
            })
            elements.push({
              id: `metric-description-${uuid().slice(0, 8)}`, type: 'text', position: { x: x + 28, y: 468 },
              size: { width: cardWidth - 56, height: 64 }, rotation: 0, opacity: 1, zIndex: 5,
              animation: 'fade-in', animationDelay: 0.3 + index * 0.06,
              content: { value: charts[0]?.insight ?? 'A primary signal used to evaluate this decision.', fontSize: 14, fontFamily: 'Inter', fontWeight: 'normal', fontStyle: 'normal', color: mutedTextColor, align: 'left', lineHeight: 1.45 } satisfies TextContent,
            })
          })
        }

        const hasEditorialLayout = !metricPoints?.length && charts.length === 0 && codeBlocks.length === 0 && tables.length === 0
          ? addEditorialArchetype({
              elements,
              slide: s,
              textColor: themeAccent.text,
              mutedTextColor,
              accent: themeAccent.stroke,
            })
          : false

        if (!metricPoints?.length && !hasEditorialLayout) addDataElements({
          elements,
          charts,
          codeBlocks,
          tables,
          intent: s.intent,
          textColor: themeAccent.text,
          mutedTextColor,
        })

        // Charts and code blocks communicate a different idea than topology. Keep
        // the diagram canvas uncluttered unless the caller deliberately supplied
        // an architecture-only slide.
        if (nodes.length > 0 && !hasEditorialLayout && charts.length === 0 && codeBlocks.length === 0 && tables.length === 0) {
          // Build Dagre layout for slide nodes
          const rankdir = s.diagramDirection ?? 'LR'
          const g = new dagre.graphlib.Graph({ compound: true })
          g.setGraph({
            rankdir,
            nodesep: 45,
            ranksep: 75,
            marginx: 20,
            marginy: 20,
          })
          g.setDefaultEdgeLabel(() => ({}))

          const nodeWidth = 140
          const nodeHeight = 80

          // Register layers
          const layerLabels = new Map<string, string>()
          nodes.forEach((n) => {
            if (n.layer) layerLabels.set(n.layer, n.layer)
          })
          sections.forEach((sec) => {
            layerLabels.set(sec.layer, sec.label)
          })

          const layerGraphIds = new Map<string, string>()
          layerLabels.forEach((label, layerName) => {
            const graphId = `__layer__${layerName}`
            layerGraphIds.set(layerName, graphId)
            g.setNode(graphId, { label, clusterNode: true })
          })

          // Add nodes
          nodes.forEach((n) => {
            g.setNode(n.id, { width: nodeWidth, height: nodeHeight, label: n.label })
            if (n.layer) {
              g.setParent(n.id, layerGraphIds.get(n.layer)!)
            }
          })

          // Add edges
          edges.forEach((e) => {
            if (g.hasNode(e.from) && g.hasNode(e.to)) {
              g.setEdge(e.from, e.to)
            }
          })

          dagre.layout(g)

          // Calculate bounding box
          let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
          const nodePositions = new Map<string, { x: number; y: number }>()

          nodes.forEach((n) => {
            const layoutNode = g.node(n.id)
            if (layoutNode && layoutNode.x !== undefined && layoutNode.y !== undefined) {
              const nx = layoutNode.x - nodeWidth / 2
              const ny = layoutNode.y - nodeHeight / 2
              nodePositions.set(n.id, { x: nx, y: ny })
              minX = Math.min(minX, nx)
              minY = Math.min(minY, ny)
              maxX = Math.max(maxX, nx + nodeWidth)
              maxY = Math.max(maxY, ny + nodeHeight)
            }
          })

          // Fit into 1280x720 canvas (offset Y for title at top)
          const canvasW = 1280
          const canvasH = 720
          const paddingX = 80
          const paddingYTop = 150
          const paddingYBottom = 60
          const targetW = canvasW - paddingX * 2
          const targetH = canvasH - paddingYTop - paddingYBottom
          const graphW = Math.max(1, maxX - minX)
          const graphH = Math.max(1, maxY - minY)

          const scale = Math.min(1, Math.min(targetW / graphW, targetH / graphH))
          const finalGraphW = graphW * scale
          const finalGraphH = graphH * scale
          const offsetX = paddingX + (targetW - finalGraphW) / 2 - minX * scale
          const offsetY = paddingYTop + (targetH - finalGraphH) / 2 - minY * scale

          const transformedNodeMap = new Map<string, { x: number; y: number; width: number; height: number }>()
          nodes.forEach((n) => {
            const rawPos = nodePositions.get(n.id) || { x: 100, y: 100 }
            transformedNodeMap.set(n.id, {
              x: Math.round(rawPos.x * scale + offsetX),
              y: Math.round(rawPos.y * scale + offsetY),
              width: Math.round(nodeWidth * scale),
              height: Math.round(nodeHeight * scale),
            })
          })

          // Create Container Section Cards (zIndex: 1)
          layerLabels.forEach((layerLabel, layerName) => {
            const childNodes = nodes.filter((n) => n.layer === layerName)
            if (childNodes.length === 0) return

            let layerMinX = Infinity, layerMinY = Infinity, layerMaxX = -Infinity, layerMaxY = -Infinity
            childNodes.forEach((cn) => {
              const t = transformedNodeMap.get(cn.id)
              if (t) {
                layerMinX = Math.min(layerMinX, t.x)
                layerMinY = Math.min(layerMinY, t.y)
                layerMaxX = Math.max(layerMaxX, t.x + t.width)
                layerMaxY = Math.max(layerMaxY, t.y + t.height)
              }
            })

            const pad = 24
            elements.push({
              id: `section-${uuid().slice(0, 8)}`,
              type: 'section',
              diagramGroupId,
              position: {
                x: Math.max(20, Math.round(layerMinX - pad)),
                y: Math.max(20, Math.round(layerMinY - pad - 16)),
              },
              size: {
                width: Math.round(layerMaxX - layerMinX + pad * 2),
                height: Math.round(layerMaxY - layerMinY + pad * 2 + 16),
              },
              rotation: 0,
              opacity: 1,
              zIndex: 1,
              animation: 'fade-in',
              animationDelay: 0.1,
              content: {
                label: layerLabel,
                backgroundColor: 'rgba(255, 255, 255, 0.04)',
                borderColor: 'rgba(255, 255, 255, 0.15)',
                borderStyle: 'dashed',
                borderWidth: 1,
                cornerRadius: 12,
              } satisfies SectionContent,
            })
          })

          // Create Shape Elements (zIndex: 2)
          nodes.forEach((n, idx) => {
            const t = transformedNodeMap.get(n.id) || { x: 100, y: 100, width: 140, height: 80 }
            const iconPathStr = resolveIconPathString(n.label || n.sublabel || n.shapeType)
            const finalShapeType: ShapeType = (iconPathStr && (n.shapeType === 'rectangle' || n.shapeType === 'aws-icon' || n.shapeType === 'icon')) ? 'aws-icon' : n.shapeType
            const isIcon = finalShapeType === 'aws-icon' || finalShapeType === 'gcp-icon' || finalShapeType === 'icon'

            const shapeFill = isIcon ? 'transparent' : (themeAccent.fill || 'rgba(59, 130, 246, 0.25)')
            const shapeStroke = isIcon ? 'transparent' : (themeAccent.stroke || '#60a5fa')

            elements.push({
              id: n.id,
              type: 'shape',
              diagramGroupId,
              position: { x: t.x, y: t.y },
              size: { width: t.width, height: t.height },
              rotation: 0,
              opacity: 1,
              zIndex: 2,
              animation: 'fade-in',
              animationDelay: 0.15 + idx * 0.08,
              content: {
                shapeType: finalShapeType,
                label: n.label,
                sublabel: n.sublabel,
                iconPath: iconPathStr,
                fill: shapeFill,
                stroke: shapeStroke,
                textColor: themeAccent.text,
                strokeWidth: 1.5,
              } satisfies ShapeContent,
            })
          })

          // Semantic validation guarantees every edge points at an existing node.
          edges.forEach((e, idx) => {
            const lineId = `line-${uuid().slice(0, 8)}`
            elements.push({
              id: lineId,
              type: 'line',
              diagramGroupId,
              position: { x: 0, y: 0 },
              size: { width: 100, height: 100 },
              rotation: 0,
              opacity: 1,
              zIndex: 3,
              animation: 'draw',
              animationDelay: 0.3 + idx * 0.1,
              content: {
                lineType: 'elbow',
                style: e.style || 'solid',
                arrow: 'end',
                color: themeAccent.line || '#93c5fd',
                strokeWidth: 1.5,
                label: e.label,
                ...(e.flowAnimation ? { flowAnimation: e.flowAnimation } : {}),
                ...(e.flowSpeed ? { flowSpeed: e.flowSpeed } : {}),
                x1: 0,
                y1: 0,
                x2: 1,
                y2: 1,
                startConnection: { elementId: e.from, handleId: (s.diagramDirection ?? 'LR') === 'TB' ? 'bottom' : 'right' },
                endConnection: { elementId: e.to, handleId: (s.diagramDirection ?? 'LR') === 'TB' ? 'top' : 'left' },
              } satisfies LineContent,
            })
          })
        }

        synthesizedSlides.push({
          id: slideId,
          name: s.name,
          background: s.background || (isHero
            ? 'radial-gradient(ellipse at 50% 30%, rgba(99, 102, 241, 0.15) 0%, #070709 70%)'
            : defaultBg),
          elements,
          script: s.speakerNotes || null,
        })

        // Add transition to next slide
        if (input.setMagicMoveTransitions && sIdx < rawSlides.length - 1) {
          const nextSlideId = `slide-placeholder-${sIdx + 1}`
          slideTransitions.push({
            id: `transition-${uuid().slice(0, 8)}`,
            fromSlideId: slideId,
            toSlideId: nextSlideId,
            animation: 'magic-move',
            duration: 650,
            ease: { x1: 0.22, y1: 1, x2: 0.36, y2: 1 },
            trigger: 'click',
          })
        }
      })

      // Fix nextSlideId references
      slideTransitions.forEach((t, i) => {
        if (synthesizedSlides[i + 1]) {
          t.toSlideId = synthesizedSlides[i + 1].id
        }
      })

      // Update editor store state
      store.pushSnapshot()
      ctx.setState((state) => ({
        projects: state.projects.map((p) => {
          if (p.id !== activeProjectId) return p
          return {
            ...p,
            name: input.documentTitle || p.name,
            slides: synthesizedSlides,
            transitions: slideTransitions,
            updatedAt: Date.now(),
            synced: false,
          }
        }),
        activeSlideIndex: 0,
        selectedElementIds: [],
        selectedTransitionId: null,
        isEditingId: null,
      }))

      // Recalculate line coordinates across all synthesized slides
      synthesizedSlides.forEach((_, idx) => {
        ctx.store.recalculateLines(idx)
      })

      return {
        success: true,
        data: {
          slideCount: synthesizedSlides.length,
          title: input.documentTitle,
          theme: themeKey,
          message: `Successfully synthesized ${synthesizedSlides.length}-slide deck for "${input.documentTitle}"${input.setMagicMoveTransitions ? ' with Magic Move transitions' : ''}.`,
        },
      }
    }

    default:
      return { success: false, error: `Unknown deck synthesis tool: ${toolName}` }
  }
}
