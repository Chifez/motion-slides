import { z } from 'zod'
import type { ChartContent, CodeContent, LineContent, SceneElement, SectionContent, ShapeContent, Slide, TableContent, TextContent } from '@motionslides/shared'
import type { ToolContext, ToolResult } from '../engine/types'
import { createToolSession } from '../engine/session'
import { DesignBriefSchema, DesignQuestionSchema } from '../design/brief'
import { COMPOSITION_GUIDANCE, DESIGN_DIRECTIONS, DESIGN_DIRECTION_IDS, type DesignDirection } from '../design/directions'
import { DeckSlideSchema, executeDeckSynthesisTool } from './deck-synthesis-tools'

const StableId = z.string().trim().min(1).max(60).regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/)
const Copy = (max: number) => z.string().trim().min(1).max(max)

export const ComposedSlideSchema = DeckSlideSchema.pick({ nodes: true, edges: true, sections: true, charts: true, tables: true, codeBlocks: true }).extend({
  id: StableId.describe('Stable slide identity, reused when revising this composition.'),
  title: Copy(120),
  layout: z.enum(['hero', 'section', 'statement', 'split', 'bento', 'roadmap', 'metric', 'closing', 'architecture', 'chart', 'table', 'code']),
  kicker: Copy(48).optional(),
  subtitle: Copy(200).optional(),
  items: z.array(z.object({
    heading: Copy(64), body: Copy(260).optional(), value: Copy(16).optional(),
  })).max(4).default([]),
  source: Copy(160).optional().describe('Source attribution, required for a metric. Never invent a source.'),
  speakerNotes: Copy(4000).optional(),
})

export const ComposeDeckSchema = z.object({
  documentTitle: Copy(160),
  brief: DesignBriefSchema,
  slides: z.array(ComposedSlideSchema).min(1).max(20),
  transitions: z.enum(['fade', 'magic-move', 'none']).default('fade'),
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
    description: 'Create or replace a complete editable deck from a design brief and 12 curated layouts. Prefer for new decks. Uses expressive light/dark/colorful directions, native technical content, source-only copy, and preflight validation. Invalid or overflowing candidates leave the current deck untouched. Read project context and design guidance first. For edits to individual existing slides use targeted tools instead.',
    inputSchema: ComposeDeckSchema,
  },
}

type ComposedSlide = z.infer<typeof ComposedSlideSchema>
type Box = [x: number, y: number, width: number, height: number]
const TECHNICAL = new Set(['architecture', 'chart', 'table', 'code'])

/** Conservative preflight estimate, not a browser font measurement or visual-quality score. */
export function estimateTextLines(value: string, width: number, fontSize: number): number {
  const capacity = Math.max(1, width / (fontSize * 0.58))
  // Non-Latin glyphs tend to occupy a full em. Count them conservatively.
  const units = (text: string) => [...text].reduce((sum, char) => sum + (char.charCodeAt(0) > 0x2ff ? 1.75 : 1), 0)
  return value.split('\n').reduce((total, paragraph) => {
    let lines = 1, used = 0
    for (const word of paragraph.split(/\s+/)) {
      const length = units(word)
      if (used && used + 1 + length > capacity) { lines++; used = 0 }
      const occupied = length + (used ? 1 : 0)
      lines += Math.max(0, Math.ceil(occupied / capacity) - 1)
      used = occupied > capacity ? occupied % capacity || capacity : used + occupied
    }
    return total + lines
  }, 0)
}

function base(id: string, type: SceneElement['type'], box: Box, content: SceneElement['content'], zIndex = 2): SceneElement {
  return { id, type, position: { x: box[0], y: box[1] }, size: { width: box[2], height: box[3] }, rotation: 0, opacity: 1, zIndex, animation: 'fade-in', content }
}

function composer(slide: ComposedSlide, direction: DesignDirection) {
  const elements: SceneElement[] = []
  function text(role: string, value: string | undefined, box: Box, size: number, color = direction.ink, display = false) {
    if (!value) return
    const lineHeight = display ? 1.12 : 1.35
    if (estimateTextLines(value, box[2], size) * size * lineHeight > box[3]) {
      throw new Error(`Slide "${slide.title}": ${role} exceeds its text budget. Shorten the copy or split the slide; do not shrink the font.`)
    }
    elements.push({ ...base(`ms-compose-${slide.id}-${role}`, 'text', box, {
      value, fontSize: size, fontFamily: display ? direction.headingFont : direction.bodyFont,
      fontWeight: display ? 'bold' : 'normal', fontStyle: 'normal', color, align: 'left',
      lineHeight, letterSpacing: display ? '-0.02em' : '0em',
    } satisfies TextContent), designRole: role === 'source' || role === 'kicker' ? 'caption' : display ? 'heading' : 'body' })
  }
  function field(role: string, box: Box, fill: string, rounded = false) {
    elements.push({ ...base(`ms-compose-${slide.id}-${role}`, 'shape', box, {
      shapeType: rounded ? 'rounded-rectangle' : 'rectangle', fill, stroke: 'transparent', strokeWidth: 0,
      cornerRadius: rounded ? 20 : 0,
    } satisfies ShapeContent, 0), designRole: role === 'color-field' || role === 'inset' || role === 'rule' ? 'background' : 'surface' })
  }
  return { elements, text, field }
}

function validateContent(slide: ComposedSlide) {
  if (TECHNICAL.has(slide.layout) && slide.kicker) throw new Error(`Slide "${slide.title}": technical layouts use a title and subtitle; move the kicker into one of those fields.`)
  if (slide.charts.length > 1 || slide.tables.length > 1 || slide.codeBlocks.length > 1) throw new Error(`Slide "${slide.title}": keep one native artifact per slide for legibility.`)
  if (slide.charts.some(chart => chart.series?.length && !['bar', 'line'].includes(chart.chartType))) throw new Error(`Slide "${slide.title}": multi-series data requires a bar or line chart in the current renderer.`)
  const sizes: Record<string, [number, number]> = { split: [2, 2], bento: [3, 3], roadmap: [2, 4], metric: [1, 1] }
  const [min, max] = sizes[slide.layout] ?? [0, 0]
  if (slide.items.length < min || slide.items.length > max) throw new Error(`Slide "${slide.title}": ${slide.layout} requires ${min === max ? min : `${min}–${max}`} items.`)
  if (slide.layout === 'metric' && (!slide.items[0].value || !slide.source)) throw new Error(`Slide "${slide.title}": a metric needs a value and a source attribution.`)
  if (slide.layout !== 'metric' && slide.items.some(item => item.value)) throw new Error(`Slide "${slide.title}": use the metric layout to display values.`)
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
  const { elements, text, field } = composer(slide, d)
  let background = d.canvas
  const { layout } = slide
  if (layout === 'hero' || layout === 'closing') {
    field('color-field', [960, 0, 320, 720], d.accent)
    field('inset', [1008, 80, 224, 560], d.secondary, true)
    text('kicker', slide.kicker, [80, 80, 790, 32], 18, d.muted)
    text('title', slide.title, [80, 160, 790, 280], 72, d.ink, true)
    text('subtitle', slide.subtitle, [80, 470, 760, 152], 28, d.muted)
  } else if (layout === 'section' || layout === 'statement') {
    background = layout === 'section' ? d.accent : d.canvas
    const ink = layout === 'section' ? d.accentInk : d.ink
    field('rule', [80, 176, 100, 6], layout === 'section' ? d.accentInk : d.accent)
    text('kicker', slide.kicker, [80, 88, 1120, 32], 18, ink)
    text('title', slide.title, [80, 220, 1080, 250], 64, ink, true)
    text('subtitle', slide.subtitle, [80, 520, 1000, 114], 26, ink)
  } else {
    text('kicker', slide.kicker, [80, 32, 1120, 28], 16, d.muted)
    text('title', slide.title, [80, 76, 1120, 112], 44, d.ink, true)
    text('subtitle', slide.subtitle, [80, 190, 1120, 60], 20, d.muted)
    if (layout === 'metric') {
      const item = slide.items[0]
      field('metric-field', [80, 280, 520, 350], d.accent, true)
      text('value', item.value, [112, 340, 456, 180], 72, d.accentInk, true)
      text('item-0-heading', item.heading, [656, 296, 520, 110], 36, d.ink, true)
      text('item-0-body', item.body, [656, 430, 520, 192], 24, d.muted)
    } else {
      const boxes: Box[] = layout === 'split' ? [[80, 280, 536, 360], [640, 280, 560, 360]]
        : layout === 'bento' ? [[80, 280, 544, 360], [648, 280, 552, 168], [648, 472, 552, 168]]
        : slide.items.map((_, i) => [80 + i * (1144 / slide.items.length), 280, 1144 / slide.items.length - 24, 360] as Box)
      slide.items.forEach((item, i) => {
        const [x, y, w, h] = boxes[i]
        const featured = i === 0 && layout !== 'roadmap'
        const compact = h < 200
        field(`card-${i}`, boxes[i], featured ? d.accent : d.surface, true)
        const ink = featured ? d.accentInk : d.ink
        text(`item-${i}-heading`, item.heading, [x + 28, y + 24, w - 56, compact ? 60 : 112], compact ? 24 : 30, ink, true)
        text(`item-${i}-body`, item.body, [x + 28, y + (compact ? 88 : 152), w - 56, compact ? 60 : 180], compact ? 20 : 22, featured ? d.accentInk : d.muted)
      })
    }
  }
  text('source', slide.source, [80, 670, 1120, 36], 14, layout === 'section' ? d.accentInk : d.muted)
  return { elements, background }
}

function styleTechnical(slide: Slide, input: ComposedSlide, d: DesignDirection): Slide {
  const code = input.codeBlocks[0]
  const codeLines = code?.value.split('\n') ?? []
  const codeWidth = Math.max(640, Math.ceil(Math.max(0, ...codeLines.map(line => [...line.replace(/\t/g, '    ')].reduce((n, char) => n + (char.charCodeAt(0) > 0x2ff ? 2 : 1), 0))) * 22 * 0.62 + 64))
  const codeHeight = Math.max(180, Math.ceil(codeLines.length * 22 * 1.45 + 64))
  if (code && (codeWidth > 1120 || codeHeight > (code.caption ? 400 : 450))) throw new Error(`Slide "${input.title}": code exceeds the readable 22px window. Use a shorter excerpt or a walkthrough.`)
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
    if (el.type === 'code') return { ...el, position: { x: (1280 - codeWidth) / 2, y: 190 }, size: { width: codeWidth, height: codeHeight }, content: { ...el.content as CodeContent, fontSize: 22, dimUnfocusedLines: code?.dimUnfocusedLines ?? false } }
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
      return { ...el, content: { ...table, fontSize: 20, headerFontSize: 16, accentColor: d.accent } }
    }
    return el
  })
  const header = composer(input, d)
  header.text('title', input.title, [80, 40, 1120, 50], 34, d.ink, true)
  header.text('subtitle', input.subtitle, [80, 100, 1120, 36], 20, d.muted)
  header.text('source', input.source, [80, 680, 1120, 36], 13, d.muted)
  return { ...slide, elements: [...elements, ...header.elements], background: d.canvas }
}

function verifyArchitecture(input: ComposedSlide, slide: Slide) {
  if (input.layout !== 'architecture') return
  const shapes = slide.elements.filter(el => el.type === 'shape')
  const actualEdges = slide.elements.filter(el => el.type === 'line').map(el => {
    const c = el.content as LineContent
    if (c.arrow !== 'end' || c.startConnection?.handleId !== 'right' || c.endConnection?.handleId !== 'left') throw new Error('Architecture ports or arrow direction changed during composition.')
    return JSON.stringify([c.startConnection.elementId, c.endConnection.elementId, c.label ?? '', c.style, c.flowAnimation ?? 'none', c.flowSpeed ?? 'normal'])
  }).sort()
  const expectedEdges = input.edges.map(edge => JSON.stringify([edge.from, edge.to, edge.label ?? '', edge.style, edge.flowAnimation ?? 'none', edge.flowSpeed ?? 'normal'])).sort()
  if (shapes.length !== input.nodes.length || input.nodes.some(node => !shapes.some(el => el.id === node.id && (el.content as ShapeContent).label === node.label && el.layer === node.layer)) || JSON.stringify(actualEdges) !== JSON.stringify(expectedEdges)) {
    throw new Error('Architecture topology changed during composition. The candidate was not applied.')
  }
}

export async function executeDesignTool(ctx: ToolContext, name: keyof typeof designToolSchemas, args: Record<string, unknown>): Promise<ToolResult> {
  if (name === 'getDesignGuidance') {
    const parsed = designToolSchemas.getDesignGuidance.inputSchema.safeParse(args)
    if (!parsed.success) return { success: false, error: parsed.error.message }
    return { success: true, version: 1, directions: parsed.data.direction ? { [parsed.data.direction]: DESIGN_DIRECTIONS[parsed.data.direction] } : DESIGN_DIRECTIONS, layouts: COMPOSITION_GUIDANCE,
      rules: ['Honor explicit user style; infer and record assumptions when sufficient context exists.', 'Ask at most one consequential question at a time, only when needed.', 'Use one direction per deck, vary layout with narrative purpose.', 'Only supplied facts and data; never fabricate metrics, quotes, statuses or sources.', 'Text budgets are estimated, not screenshot-verified. Review the rendered deck.', 'Architecture styling preserves supplied connectivity; it does not verify real-world system correctness.'] }
  }
  if (name === 'requestDesignInput') {
    const parsed = DesignQuestionSchema.safeParse(args)
    return parsed.success ? { success: true, status: 'needs_input', ...parsed.data, instruction: 'Present this question to the user and wait. Do not infer an answer or compose a deck until they reply.' } : { success: false, error: parsed.error.message }
  }
  const parsed = ComposeDeckSchema.safeParse(args)
  if (!parsed.success) return { success: false, error: parsed.error.message }
  const input = parsed.data
  const project = ctx.store.activeProject()
  if (!project) return { success: false, error: 'No active project.' }
  try {
    if (new Set(input.slides.map(slide => slide.id)).size !== input.slides.length) throw new Error('Slide IDs must be unique.')
    input.slides.forEach(validateContent)
    const technical = input.slides.filter(slide => TECHNICAL.has(slide.layout))
    const direction = DESIGN_DIRECTIONS[input.brief.direction]
    let technicalSlides: Slide[] = []
    if (technical.length) {
      // Compile in an isolated session. No undo point, project mutation or host effects escape on failure.
      const candidate = createToolSession({ project, activeSlideIndex: 0 })
      const result = await executeDeckSynthesisTool(candidate.ctx, 'synthesizeDeckFromDocument', {
        documentTitle: input.documentTitle, theme: 'editorial-ivory', setMagicMoveTransitions: false,
        slides: technical.map(slide => ({ ...slide, name: slide.title, title: slide.title,
          intent: slide.layout === 'architecture' ? 'architecture' : slide.layout === 'code' ? 'code' : 'comparison',
          blueprint: slide.layout === 'architecture' ? 'architecture-diagram' : slide.layout === 'code' ? 'code-deepdive' : 'data-comparison',
        })),
      })
      if (!result.success) return result
      technicalSlides = candidate.finish(result).project.slides
    }
    let technicalIndex = 0
    const slides: Slide[] = input.slides.map(raw => {
      const compiled = TECHNICAL.has(raw.layout) ? styleTechnical(technicalSlides[technicalIndex++], raw, direction) : composeEditorial(raw, direction)
      const slide: Slide = { ...compiled, id: `ms-compose-${raw.id}`, name: raw.title, customWidth: 1280, customHeight: 720, script: raw.speakerNotes ?? null,
        design: { version: 1, ...input.brief, layout: raw.layout, source: raw.source } }
      // IDs of native entities survive across walkthrough slides. Connections receive deterministic IDs too.
      slide.elements = slide.elements.map(el => {
        if (el.type !== 'line') return el
        const c = el.content as LineContent
        const from = c.startConnection?.elementId ?? '', to = c.endConnection?.elementId ?? ''
        return { ...el, id: `ms-compose-edge-${from.length}-${from}-${to.length}-${to}` }
      })
      if (new Set(slide.elements.map(el => el.id)).size !== slide.elements.length) throw new Error(`Slide "${raw.title}" has duplicate element IDs.`)
      for (const el of slide.elements) {
        const { x, y } = el.position, { width, height } = el.size
        if (![x, y, width, height].every(Number.isFinite) || x < 0 || y < 0 || width <= 0 || height <= 0 || x + width > 1281 || y + height > 721) {
          throw new Error(`Slide "${raw.title}" exceeds the canvas. Split dense content across slides before retrying.`)
        }
      }
      verifyArchitecture(raw, slide)
      return slide
    })
    const transitions = input.transitions === 'none' ? [] : slides.slice(0, -1).map((slide, i) => ({
      id: `ms-compose-transition-${input.slides[i].id}`, fromSlideId: slide.id, toSlideId: slides[i + 1].id,
      animation: input.transitions as 'fade' | 'magic-move', duration: 650,
      ease: { x1: 0.22, y1: 1, x2: 0.36, y2: 1 }, trigger: 'click' as const,
    }))
    ctx.store.pushSnapshot()
    ctx.setState(state => ({ projects: state.projects.map(p => p.id === project.id ? { ...p, name: input.documentTitle, slides, transitions, prototypeLayout: {}, updatedAt: Date.now(), synced: false } : p), activeSlideIndex: 0, selectedElementIds: [], selectedTransitionId: null, isEditingId: null }))
    return { success: true, slideCount: slides.length, direction: input.brief.direction, assumptions: input.brief.assumptions,
      validation: 'Content, estimated editorial text fit, canvas bounds and supplied architecture connectivity checked. Rendered appearance and factual accuracy still require review.' }
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : String(error), retryGuidance: 'Fix the identified content or choose a roomier layout. The current project is unchanged.' }
  }
}
