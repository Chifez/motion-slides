import { z } from 'zod'
import { tool } from 'ai'
import type { ToolContext, ToolResult, ToolStore } from '../engine/types'
import { uuid } from '../../uuid'
import type {
  SceneElement,
  Slide,
  SlideTransition,
  ChartContent,
  ChartDataPoint,
  ChartSeries,
  CodeContent,
  CodeLineTone,
  ImageContent,
  ImageMask,
  TableCell,
  TableColumn,
  TableContent,
  TableRow,
  TableVariant,
  TextContent,
} from '@motionslides/shared'
import { TABLE_COL_HEADER_HEIGHT, TABLE_TITLE_BAR_HEIGHT } from '@/lib/table-geometry'
import { validateImageSrc } from '../../image-validation'

const CHART_COLORS = ['#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#a78bfa', '#f472b6']

function normalizeLineTones(
  raw?: Record<string, CodeLineTone>,
): Record<number, CodeLineTone> | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const out: Record<number, CodeLineTone> = {}
  for (const [k, tone] of Object.entries(raw)) {
    const ln = parseInt(k, 10)
    if (Number.isInteger(ln) && ln > 0 && (tone === 'added' || tone === 'removed' || tone === 'changed')) {
      out[ln] = tone
    }
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function slugifyId(text: string, prefix: string, fallbackIdx: number, used: Set<string>): string {
  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 28)
  const base = slug ? `${prefix}-${slug}` : `${prefix}-${fallbackIdx + 1}`
  let candidate = base
  let suffix = 2
  while (used.has(candidate)) {
    candidate = `${base}-${suffix++}`
  }
  used.add(candidate)
  return candidate
}

type RawCellInput = string | TableCell

export function normalizeTablePayload(input: {
  columns: Array<{ id?: string; header: string; align?: 'left' | 'center' | 'right'; widthWeight?: number }>
  rows: Array<{ id?: string; cells: Record<string, RawCellInput> | RawCellInput[] }>
}): { columns: TableColumn[]; rows: TableRow[] } {
  const usedColIds = new Set<string>()
  const columns: TableColumn[] = input.columns.map((c, idx) => {
    const id = c.id?.trim() ? c.id.trim() : slugifyId(c.header, 'col', idx, usedColIds)
    usedColIds.add(id)
    return {
      id,
      header: c.header,
      align: c.align ?? 'left',
      widthWeight: c.widthWeight ?? 1,
    }
  })

  const headerToColId = new Map<string, string>()
  columns.forEach((col) => {
    headerToColId.set(col.id.toLowerCase(), col.id)
    headerToColId.set(col.header.trim().toLowerCase(), col.id)
  })

  const usedRowIds = new Set<string>()
  const rows: TableRow[] = input.rows.map((r, rIdx) => {
    const normalizedCells: Record<string, RawCellInput> = {}
    if (Array.isArray(r.cells)) {
      const cellsArray = r.cells
      columns.forEach((col, cIdx) => {
        const val = cellsArray[cIdx]
        normalizedCells[col.id] = val ?? ''
      })
    } else if (r.cells && typeof r.cells === 'object') {
      for (const [key, val] of Object.entries(r.cells)) {
        const mappedColId = headerToColId.get(key.trim().toLowerCase()) ?? key
        normalizedCells[mappedColId] = val
      }
      columns.forEach((col) => {
        if (!(col.id in normalizedCells)) normalizedCells[col.id] = ''
      })
    }

    const firstCellRaw = columns[0] ? normalizedCells[columns[0].id] : undefined
    const firstText =
      typeof firstCellRaw === 'string'
        ? firstCellRaw
        : firstCellRaw?.text || ''

    const id = r.id?.trim() ? r.id.trim() : slugifyId(firstText, 'row', rIdx, usedRowIds)
    usedRowIds.add(id)

    return { id, cells: normalizedCells }
  })

  return { columns, rows }
}

function normalizeChartData(args: {
  data?: Array<{ label: string; value: number; color?: string }>
  categories?: string[]
  series?: Array<{ name: string; values: number[]; color?: string }>
}): { data: ChartDataPoint[]; series?: ChartSeries[] } {
  if (Array.isArray(args.categories) && args.categories.length >= 2 && Array.isArray(args.series) && args.series.length >= 1) {
    const series = args.series.map((entry, index) => ({ key: `s${index}`, name: entry.name, color: entry.color }))
    const data = args.categories.map((label, i) => ({
      label,
      value: args.series![0]?.values[i] ?? 0,
      values: Object.fromEntries(series.map((entry, si) => [entry.key, args.series![si]?.values[i] ?? 0])),
    }))
    return { data, series }
  }
  return { data: args.data ?? [] }
}

function resolveElementId(
  slide: Slide,
  { elementId, targetText }: { elementId?: string; targetText?: string }
): { id: string } | { error: string } {
  if (elementId) {
    const exists = slide.elements.some(el => el.id === elementId)
    return exists ? { id: elementId } : { error: `No element with id ${elementId} on this slide` }
  }
  if (targetText) {
    const exact = slide.elements.filter(el => {
      const val = (el.content as any)?.value
      return typeof val === 'string' && val === targetText
    })
    if (exact.length === 1) return { id: exact[0].id }
    
    const partial = slide.elements.filter(el => {
      const val = (el.content as any)?.value
      return typeof val === 'string' && val.includes(targetText)
    })
    if (partial.length === 1) return { id: partial[0].id }
    if (partial.length > 1) {
      return { error: `Multiple elements match "${targetText}" — ask the user which one, or use elementId.` }
    }
    return { error: `No element matching "${targetText}" found on this slide` }
  }
  return { error: 'Must provide either elementId or matchText' }
}

function nextAvailablePosition(slide: Slide, width: number, height: number) {
  const last = slide.elements[slide.elements.length - 1]
  if (!last) return { x: 80, y: 120 }
  const offset = 48
  const y = last.position.y + last.size.height + offset
  // wrap back to top if we've run off the bottom of a standard 720px slide
  return y + height > 700 ? { x: last.position.x + offset, y: 120 } : { x: last.position.x, y }
}

const NAMED_COLORS: Record<string, string> = {
  black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000',
  blue: '#0000ff', gray: '#808080', grey: '#808080', yellow: '#ffff00',
}

function normalizeToHex(input: string): string | null {
  const s = input.trim().toLowerCase()
  if (NAMED_COLORS[s]) return NAMED_COLORS[s]

  const rgb = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/)
  if (rgb) {
    const [r, g, b] = rgb.slice(1, 4).map(n => parseInt(n, 10))
    return `#${[r, g, b].map(n => Math.min(255, n).toString(16).padStart(2, '0')).join('')}`
  }

  let hex = s.replace('#', '')
  if (/^[0-9a-f]{3}$/.test(hex)) hex = hex.split('').map(c => c + c).join('')
  return /^[0-9a-f]{6}$/.test(hex) ? `#${hex}` : null
}

function getLuminance(hex: string): number {
  const rgb = hex.replace('#', '').match(/.{2}/g)?.map(x => parseInt(x, 16) / 255) || [0,0,0]
  const [r, g, b] = rgb.map(c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrastRatio(hex1: string, hex2: string): number {
  const l1 = getLuminance(hex1)
  const l2 = getLuminance(hex2)
  const lightest = Math.max(l1, l2)
  const darkest = Math.min(l1, l2)
  return (lightest + 0.05) / (darkest + 0.05)
}

function ensureReadable(color: string | undefined, background: string): string {
  const normalizedBg = normalizeToHex(background) || '#0d0d14'
  const normalizedColor = color ? normalizeToHex(color) : null
  
  // Treat unparseable colors exactly like omitted colors (fall through to luma check)
  if (!normalizedColor) {
    return contrastRatio('#ffffff', normalizedBg) > contrastRatio('#000000', normalizedBg)
      ? '#ffffff' : '#000000'
  }
  
  if (contrastRatio(normalizedColor, normalizedBg) >= 2.5) return normalizedColor
  
  return contrastRatio('#ffffff', normalizedBg) > contrastRatio('#000000', normalizedBg)
    ? '#ffffff' : '#000000'
}

const TableCellInputSchema = z.union([
  z.string(),
  z.object({
    text: z.string(),
    subtext: z.string().optional(),
    badge: z.string().optional(),
    tone: z.enum(['default', 'success', 'warning', 'danger', 'info', 'muted']).optional(),
    mono: z.boolean().optional(),
  }),
])

const TableColumnInputSchema = z.object({
  id: z.string().optional().describe('Optional stable column ID (e.g. "latency")'),
  header: z.string().min(1).describe('Column header label'),
  align: z.enum(['left', 'center', 'right']).optional(),
  widthWeight: z.number().positive().optional(),
})

const TableRowInputSchema = z.object({
  id: z.string().optional().describe('Optional stable row ID for Magic Move reordering & row-level arrow ports (row:<rowId>:left|right)'),
  cells: z.union([
    z.record(z.string(), TableCellInputSchema),
    z.array(TableCellInputSchema),
  ]).describe('Cell values keyed by column id/header OR ordered array matching columns'),
})

export const elementToolSchemas = {
  addTextElement: tool({
    description: 'Add a text element (heading, subtitle, body) to a target slide or the active slide.',
    inputSchema: z.object({
      text: z.string().describe('The text content to display'),
      slideIndex: z.number().optional().describe('Optional 0-based slide index target. Defaults to current active slide.'),
      fontSize: z.number().min(8).max(200).optional().describe('Font size in pixels'),
      fontWeight: z.enum(['normal', 'medium', 'semibold', 'bold']).optional(),
      color: z.string().optional().describe('Hex color for the text. Omit this field entirely to use the default readable color — only set it if explicitly asked.'),
      align: z.enum(['left', 'center', 'right']).optional(),
      x: z.number().optional().describe('X position (0–1280). Omit for auto-placement.'),
      y: z.number().optional().describe('Y position (0–720). Omit for auto-placement.'),
      width: z.number().optional().describe('Width in pixels'),
    }),
  }),
  updateElementText: tool({
    description: 'Update the text content of an existing text element. Prefer this over addTextElement whenever editing existing text — never create a duplicate element for an edit.',
    inputSchema: z.object({
      slideIndex: z.number().optional().describe('Optional 0-based slide index target.'),
      elementId: z.string().optional().describe('ID of the element, if already known.'),
      matchText: z.string().optional().describe('If elementId is unknown, the current (old) text to search for on the slide. Provide either elementId or matchText.'),
      newText: z.string().describe('The new text content'),
    }),
  }),
  deleteElement: tool({
    description: 'Delete a specific element from a slide.',
    inputSchema: z.object({
      slideIndex: z.number().optional().describe('Optional 0-based slide index target.'),
      elementId: z.string().optional().describe('The ID of the element to delete, if known.'),
      matchText: z.string().optional().describe('If elementId is unknown, the text of the element to delete. Provide either elementId or matchText.'),
    }),
  }),
  addChartElement: tool({
    description: 'Add a native chart element (bar, line, pie, or area chart) to a slide. Always use this instead of drawing shapes or boxes for data visualization.',
    inputSchema: z.object({
      slideIndex: z.number().optional().describe('Optional 0-based slide index target. Defaults to current active slide.'),
      title: z.string().optional().describe('Title of the chart (rendered above the chart)'),
      chartType: z.enum(['bar', 'line', 'pie', 'area']).default('bar').describe('The visual chart type: "bar", "line", "pie", or "area"'),
      unit: z.string().optional().describe('Optional unit for values, e.g. "%" or "ms"'),
      data: z.array(z.object({
        label: z.string().trim().min(1),
        value: z.number().finite(),
        color: z.string().optional(),
      })).optional().describe('Single-series data points: [{ label: "Regular", value: 92 }, { label: "Secure", value: 99.5 }]'),
      categories: z.array(z.string().trim().min(1)).optional().describe('Shared x-axis category labels for multi-series charts'),
      series: z.array(z.object({
        name: z.string().trim().min(1),
        values: z.array(z.number().finite()),
        color: z.string().optional(),
      })).optional().describe('Multi-series comparison data across categories'),
      x: z.number().optional().describe('X position (0–1280)'),
      y: z.number().optional().describe('Y position (0–720)'),
      width: z.number().optional().describe('Width in pixels'),
      height: z.number().optional().describe('Height in pixels'),
      showGrid: z.boolean().optional().default(true),
      showLabels: z.boolean().optional().default(true),
      insight: z.string().optional().describe('Short takeaway caption rendered beneath the chart'),
    }),
  }),
  updateChartElement: tool({
    description: 'Update an existing chart on a slide. Use this to switch chartType (e.g. from bar to line, area, or pie), update data points or series, or modify chart titles/units in place without deleting elements.',
    inputSchema: z.object({
      slideIndex: z.number().optional().describe('Optional 0-based slide index target. Defaults to current active slide.'),
      elementId: z.string().optional().describe('ID of the chart element to update. If omitted, targets the chart(s) on the slide.'),
      matchTitle: z.string().optional().describe('If elementId is unknown, match by chart title text.'),
      chartType: z.enum(['bar', 'line', 'pie', 'area']).optional().describe('New chart type to switch to: "line", "bar", "pie", or "area"'),
      title: z.string().optional().describe('New title for the chart'),
      unit: z.string().optional().describe('New unit label, e.g. "%" or "ms"'),
      data: z.array(z.object({
        label: z.string().trim().min(1),
        value: z.number().finite(),
        color: z.string().optional(),
      })).optional().describe('Updated single-series data points'),
      categories: z.array(z.string().trim().min(1)).optional().describe('Updated x-axis category labels'),
      series: z.array(z.object({
        name: z.string().trim().min(1),
        values: z.array(z.number().finite()),
        color: z.string().optional(),
      })).optional().describe('Updated multi-series data'),
      showGrid: z.boolean().optional(),
      showLabels: z.boolean().optional(),
      insight: z.string().optional().describe('Updated insight caption'),
    }),
  }),
  addCodeElement: tool({
    description: 'Add a native syntax-highlighted code block to a slide, with optional 1-based line focus spotlighting and diff tone bands.',
    inputSchema: z.object({
      slideIndex: z.number().optional().describe('Optional 0-based slide index target. Defaults to active slide.'),
      id: z.string().optional().describe('Optional stable element ID for Magic Move walkthroughs across slides.'),
      code: z.string().describe('The code snippet content'),
      language: z.string().default('typescript').describe('Language for syntax highlighting: typescript, python, json, yaml, bash, sql, etc.'),
      title: z.string().optional().describe('Filename or title shown in the window chrome header, e.g. "presigned-upload.ts"'),
      caption: z.string().optional().describe('Optional short explanation rendered beneath the code block'),
      highlightLines: z.array(z.number().int().positive()).optional().describe('Optional 1-based line numbers to spotlight'),
      dimUnfocusedLines: z.boolean().optional().describe('Dim unfocused lines when highlightLines is set (default: true)'),
      lineTones: z.record(z.string(), z.enum(['added', 'removed', 'changed'])).optional().describe('Optional 1-based line diff tones keyed by line number string, e.g. { "4": "added", "5": "removed" }'),
      x: z.number().optional().describe('X position (0–1280)'),
      y: z.number().optional().describe('Y position (0–720)'),
      width: z.number().optional().describe('Width in pixels'),
      height: z.number().optional().describe('Height in pixels'),
    }),
  }),
  updateCodeElement: tool({
    description: 'Update an existing code block on a slide, including code content, language, title, spotlight highlightLines, or diff lineTones without deleting the block.',
    inputSchema: z.object({
      slideIndex: z.number().optional().describe('Optional 0-based slide index target. Defaults to active slide.'),
      elementId: z.string().optional().describe('ID of the code block element to update. If omitted, targets the code block on the slide.'),
      code: z.string().optional().describe('The updated code snippet'),
      language: z.string().optional().describe('Updated programming language'),
      title: z.string().optional().describe('Updated filename/title'),
      caption: z.string().optional().describe('Updated caption'),
      highlightLines: z.array(z.number().int().positive()).optional().describe('Updated 1-based line numbers to spotlight (pass [] to clear)'),
      dimUnfocusedLines: z.boolean().optional().describe('Whether to dim unfocused lines'),
      lineTones: z.record(z.string(), z.enum(['added', 'removed', 'changed'])).optional().describe('Updated 1-based line diff tones (pass {} to clear)'),
    }),
  }),
  createCodeWalkthrough: tool({
    description: 'Create a multi-slide Magic Move code walkthrough that steps line-by-line or diff-by-diff across a shared code block.',
    inputSchema: z.object({
      title: z.string().describe('Walkthrough section/topic title'),
      fileName: z.string().optional().describe('Window chrome filename, e.g. "rate-limiter.ts"'),
      language: z.string().default('typescript').describe('Programming language'),
      baseCode: z.string().optional().describe('Shared base code snippet used by steps that omit step.code'),
      steps: z.array(z.object({
        slideTitle: z.string().describe('Heading shown on this step slide'),
        caption: z.string().optional().describe('Explanation shown below the code window'),
        code: z.string().optional().describe('Optional per-step code if morphing tokens across steps; defaults to baseCode'),
        highlightLines: z.array(z.number().int().positive()).optional().describe('1-based line numbers spotlighted on this step'),
        lineTones: z.record(z.string(), z.enum(['added', 'removed', 'changed'])).optional().describe('Optional 1-based diff tones on this step'),
        speakerNotes: z.string().optional(),
      })).min(2).max(8).describe('Ordered walkthrough steps (2 to 8 slides)'),
    }),
  }),
  addTableElement: tool({
    description: 'Add a native structured table element (comparison matrix, SLA/pricing table, schema table) with semantic status badges, row/column spotlighting, and connectable row ports.',
    inputSchema: z.object({
      slideIndex: z.number().optional().describe('Optional 0-based slide index target. Defaults to active slide.'),
      id: z.string().optional().describe('Optional stable element ID for Magic Move across slides.'),
      title: z.string().optional().describe('Optional header title inside the table card'),
      subtitle: z.string().optional().describe('Optional right-aligned metadata tag (e.g. "Production · p99")'),
      variant: z.enum(['bordered', 'striped', 'minimal']).optional().default('bordered'),
      columns: z.array(TableColumnInputSchema).min(1).max(10).describe('Table columns'),
      rows: z.array(TableRowInputSchema).min(1).max(16).describe('Table rows'),
      highlightRowIds: z.array(z.string()).optional().describe('Row IDs to spotlight'),
      highlightColumnIds: z.array(z.string()).optional().describe('Column IDs to spotlight'),
      dimUnfocused: z.boolean().optional().default(true).describe('Dim non-highlighted rows/columns when spotlighting'),
      x: z.number().optional().describe('X position (0–1280)'),
      y: z.number().optional().describe('Y position (0–720)'),
      width: z.number().optional().describe('Width in pixels'),
      height: z.number().optional().describe('Height in pixels'),
    }),
  }),
  updateTableElement: tool({
    description: 'Update an existing table element in place — edit cells, reorder rows (for Magic Move FLIP), add/remove columns, or change row/column spotlighting.',
    inputSchema: z.object({
      slideIndex: z.number().optional().describe('Optional 0-based slide index target. Defaults to active slide.'),
      elementId: z.string().optional().describe('ID of the table element to update. If omitted, targets the table on the slide.'),
      matchTitle: z.string().optional().describe('Match table by title if elementId is unknown.'),
      title: z.string().optional(),
      subtitle: z.string().optional(),
      variant: z.enum(['bordered', 'striped', 'minimal']).optional(),
      columns: z.array(TableColumnInputSchema).min(1).max(10).optional(),
      rows: z.array(TableRowInputSchema).min(1).max(16).optional(),
      highlightRowIds: z.array(z.string()).optional().describe('Updated spotlighted row IDs (pass [] to clear)'),
      highlightColumnIds: z.array(z.string()).optional().describe('Updated spotlighted column IDs (pass [] to clear)'),
      dimUnfocused: z.boolean().optional(),
    }),
  }),
  addImageElement: tool({
    description: 'Add a native raster image element to a slide with non-destructive crop (objectFit + focalPoint), editorial masks (none, rounded, circle, pill, arch), caption, attribution, and accessibility alt text.',
    inputSchema: z.object({
      slideIndex: z.number().int().min(0).optional().describe('Optional 0-based slide index target. Defaults to active slide.'),
      id: z.string().optional().describe('Optional stable element ID for Magic Move morphing across slides.'),
      src: z.string().trim().min(1).max(262144).describe('HTTPS URL, /api/uploads/... path, or compact raster data:image/*;base64 URI.'),
      alt: z.string().trim().max(240).optional().describe('Accessible description of the image (required unless decorative is true).'),
      decorative: z.boolean().optional().default(false).describe('Set true only for purely decorative background/accent imagery.'),
      objectFit: z.enum(['cover', 'contain']).optional().default('cover'),
      focalPoint: z.object({
        x: z.number().min(0).max(1),
        y: z.number().min(0).max(1),
      }).optional().describe('Normalized crop focal point (0..1 for x and y) when objectFit is cover.'),
      mask: z.enum(['none', 'rounded', 'circle', 'pill', 'arch']).optional().default('rounded'),
      cornerRadius: z.number().min(0).max(240).optional().describe('Corner radius in pixels when mask is rounded.'),
      caption: z.string().trim().max(160).optional(),
      attribution: z.string().trim().max(160).optional(),
      x: z.number().optional().describe('X position (0–1280)'),
      y: z.number().optional().describe('Y position (0–720)'),
      width: z.number().optional().describe('Width in pixels (default 520)'),
      height: z.number().optional().describe('Height in pixels (default 340)'),
    }),
  }),
  updateImageElement: tool({
    description: 'Update an existing native image element in place — swap src, adjust focalPoint or objectFit, change editorial mask, or edit alt/caption/attribution.',
    inputSchema: z.object({
      slideIndex: z.number().int().min(0).optional().describe('Optional 0-based slide index target. Defaults to active slide.'),
      elementId: z.string().optional().describe('ID of the image element to update. If omitted, targets the first image on the slide.'),
      src: z.string().trim().min(1).max(262144).optional(),
      alt: z.string().trim().max(240).optional(),
      decorative: z.boolean().optional(),
      objectFit: z.enum(['cover', 'contain']).optional(),
      focalPoint: z.object({
        x: z.number().min(0).max(1),
        y: z.number().min(0).max(1),
      }).optional(),
      mask: z.enum(['none', 'rounded', 'circle', 'pill', 'arch']).optional(),
      cornerRadius: z.number().min(0).max(240).optional(),
      caption: z.string().trim().max(160).optional(),
      attribution: z.string().trim().max(160).optional(),
      x: z.number().optional(),
      y: z.number().optional(),
      width: z.number().optional(),
      height: z.number().optional(),
    }),
  }),
}

function getTargetSlide(store: ToolStore, slideIndex?: number) {
  const project = store.activeProject()
  if (!project) return null
  if (slideIndex !== undefined) {
    return project.slides[slideIndex] ?? null
  }
  return store.activeSlide()
}

export type { ToolResult }

export async function executeElementTool(ctx: ToolContext, toolName: string, args: Record<string, unknown>): Promise<ToolResult> {
  const store = ctx.store

  switch (toolName) {
    case 'addTextElement': {
      const {
        text, fontSize = 32, fontWeight = 'bold', color,
        align = 'center', x, y, width = 1120, slideIndex,
      } = args as {
        text: string; fontSize?: number; fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold';
        color?: string; align?: 'left' | 'center' | 'right'; x?: number; y?: number; width?: number; slideIndex?: number
      }

      if (text === undefined || text === null || text === '') {
        return { success: false, error: "Missing required argument: 'text'. Please provide the text to display." }
      }

      const slide = getTargetSlide(store, slideIndex)
      if (!slide) return { success: false, error: `Slide ${slideIndex ?? 'active'} not found.` }

      const pos = nextAvailablePosition(slide, width, 80)
      const finalX = x ?? pos.x
      const finalY = y ?? pos.y
      const finalColor = ensureReadable(color, slide.background)

      const newElement: SceneElement = {
        id: uuid(), type: 'text',
        position: { x: finalX, y: finalY },
        size: { width, height: 80 },
        rotation: 0, opacity: 1,
        zIndex: (slide.elements.length + 1) * 10,
        animation: 'fade-in', animationDelay: 0,
        content: {
          value: text, fontSize, fontWeight,
          fontFamily: 'Outfit', fontStyle: 'normal', color: finalColor, align,
        } as unknown as SceneElement['content'],
      }

      const activeProjectId = store.activeProjectId
      ctx.setState((s) => ({
        projects: s.projects.map((p) =>
          p.id !== activeProjectId
            ? p
            : {
                ...p,
                slides: p.slides.map((sl) =>
                  sl.id !== slide.id ? sl : { ...sl, elements: [...sl.elements, newElement] }
                ),
                updatedAt: Date.now(),
              }
        ),
      }))

      return { success: true, elementId: newElement.id, slideName: slide.name, preview: `Added "${text}"` }
    }

    case 'updateElementText': {
      const { elementId, matchText, newText, slideIndex } = args as { elementId?: string; matchText?: string; newText: string; slideIndex?: number }
      const slide = getTargetSlide(store, slideIndex)
      if (!slide) return { success: false, error: `Slide ${slideIndex ?? 'active'} not found.` }
      
      const res = resolveElementId(slide, { elementId, targetText: matchText })
      if ('error' in res) return { success: false, error: res.error }
      const targetElementId = res.id

      const activeProjectId = store.activeProjectId
      ctx.setState((s) => {
        const p = s.projects.find(p => p.id === activeProjectId)
        const sl = p?.slides.find(sl => sl.id === slide.id)
        const el = sl?.elements.find(e => e.id === targetElementId)
        if (!el) return s
        const updatedContent = { ...(el.content as any), value: newText } as any
        return {
          projects: s.projects.map((proj) =>
            proj.id !== activeProjectId
              ? proj
              : {
                  ...proj,
                  slides: proj.slides.map((sld) =>
                    sld.id !== slide.id
                      ? sld
                      : {
                          ...sld,
                          elements: sld.elements.map((e) => (e.id !== targetElementId ? e : { ...e, content: updatedContent })),
                        }
                  ),
                  updatedAt: Date.now(),
                }
          ),
        }
      })

      return { success: true, elementId: targetElementId, slideName: slide.name, preview: `Updated text to "${newText}"` }
    }

    case 'deleteElement': {
      const { elementId, matchText, slideIndex } = args as { elementId?: string; matchText?: string; slideIndex?: number }
      const slide = getTargetSlide(store, slideIndex)
      if (!slide) return { success: false, error: `Slide ${slideIndex ?? 'active'} not found.` }
      
      const res = resolveElementId(slide, { elementId, targetText: matchText })
      if ('error' in res) return { success: false, error: res.error }
      const targetElementId = res.id

      const activeProjectId = store.activeProjectId
      ctx.setState((s) => ({
        projects: s.projects.map((p) =>
          p.id !== activeProjectId
            ? p
            : {
                ...p,
                slides: p.slides.map((sl) =>
                  sl.id !== slide.id
                    ? sl
                    : {
                        ...sl,
                        elements: sl.elements.filter((e) => e.id !== targetElementId),
                      }
                ),
                updatedAt: Date.now(),
              }
        ),
      }))

      return { success: true, elementId: targetElementId, slideName: slide.name, preview: `Deleted element ${targetElementId}` }
    }

    case 'addChartElement': {
      const {
        title, chartType = 'bar', unit, data, categories, series,
        x, y, width, height, showGrid = true, showLabels = true, insight, slideIndex,
      } = args as any

      const slide = getTargetSlide(store, slideIndex)
      if (!slide) return { success: false, error: `Slide ${slideIndex ?? 'active'} not found.` }

      const existingCharts = slide.elements.filter(e => e.type === 'chart')
      const finalWidth = width ?? (existingCharts.length === 0 ? 920 : 530)
      const finalHeight = height ?? (existingCharts.length === 0 ? 380 : 315)
      const finalX = x ?? (existingCharts.length === 0 ? Math.round((1280 - finalWidth) / 2) : 670)
      const finalY = y ?? (existingCharts.length === 0 ? 190 : 205)

      const normalized = normalizeChartData({ data, categories, series })
      const chartId = `chart-${uuid().slice(0, 8)}`
      const newElements: SceneElement[] = []

      // If title provided, add header label text element
      if (title) {
        const labelText = unit ? `${title} (${unit})` : title
        newElements.push({
          id: `data-label-${uuid().slice(0, 8)}`,
          type: 'text',
          position: { x: finalX, y: Math.max(10, finalY - 34) },
          size: { width: finalWidth, height: 28 },
          rotation: 0,
          opacity: 1,
          zIndex: 12,
          animation: 'fade-in',
          animationDelay: 0.2,
          content: {
            value: labelText,
            fontSize: 16,
            fontFamily: 'Inter',
            fontWeight: 'semibold',
            fontStyle: 'normal',
            color: '#ffffff',
            align: 'left',
          } as any,
        })
      }

      newElements.push({
        id: chartId,
        type: 'chart',
        position: { x: finalX, y: finalY },
        size: { width: finalWidth, height: finalHeight },
        rotation: 0,
        opacity: 1,
        zIndex: 11,
        animation: 'fade-in',
        animationDelay: 0.25,
        content: {
          chartType,
          data: normalized.data,
          series: normalized.series,
          colors: CHART_COLORS,
          showGrid,
          showLabels,
          barSize: normalized.series ? 28 : normalized.data.length > 7 ? 20 : 42,
        } satisfies ChartContent,
      })

      // If insight provided, add footer caption text element
      if (insight) {
        newElements.push({
          id: `data-label-${uuid().slice(0, 8)}`,
          type: 'text',
          position: { x: finalX, y: finalY + finalHeight + 12 },
          size: { width: finalWidth, height: 28 },
          rotation: 0,
          opacity: 1,
          zIndex: 12,
          animation: 'fade-in',
          animationDelay: 0.35,
          content: {
            value: insight,
            fontSize: 14,
            fontFamily: 'Inter',
            fontWeight: 'normal',
            fontStyle: 'normal',
            color: 'rgba(255, 255, 255, 0.7)',
            align: 'left',
          } as any,
        })
      }

      const activeProjectId = store.activeProjectId
      ctx.setState((s) => ({
        projects: s.projects.map((p) =>
          p.id !== activeProjectId
            ? p
            : {
                ...p,
                slides: p.slides.map((sl) =>
                  sl.id !== slide.id ? sl : { ...sl, elements: [...sl.elements, ...newElements] }
                ),
                updatedAt: Date.now(),
              }
        ),
      }))

      return {
        success: true,
        elementId: chartId,
        slideName: slide.name,
        preview: `Added ${chartType} chart "${title || 'Chart'}"`,
      }
    }

    case 'updateChartElement': {
      const {
        elementId, matchTitle, chartType, title, unit, data, categories,
        series, showGrid, showLabels, insight, slideIndex,
      } = args as any

      const slide = getTargetSlide(store, slideIndex)
      if (!slide) return { success: false, error: `Slide ${slideIndex ?? 'active'} not found.` }

      const allCharts = slide.elements.filter((e) => e.type === 'chart')
      if (allCharts.length === 0) {
        return { success: false, error: 'No chart found on this slide to update.' }
      }

      // Determine which chart(s) to update
      let targetCharts: SceneElement[] = []
      if (elementId) {
        const found = allCharts.find((e) => e.id === elementId)
        if (!found) return { success: false, error: `Chart element with ID "${elementId}" not found on this slide.` }
        targetCharts = [found]
      } else if (matchTitle) {
        const titleText = slide.elements.find(
          (e) => e.type === 'text' && typeof (e.content as any)?.value === 'string' &&
                 (e.content as any).value.toLowerCase().includes(matchTitle.toLowerCase())
        )
        if (titleText) {
          const nearest = allCharts.reduce((best, curr) => {
            const distCurr = Math.abs(curr.position.x - titleText.position.x) + Math.abs(curr.position.y - titleText.position.y)
            const distBest = Math.abs(best.position.x - titleText.position.x) + Math.abs(best.position.y - titleText.position.y)
            return distCurr < distBest ? curr : best
          }, allCharts[0])
          targetCharts = [nearest]
        } else {
          targetCharts = allCharts
        }
      } else if (allCharts.length === 1 || chartType) {
        targetCharts = allCharts
      } else {
        targetCharts = [allCharts[0]]
      }

      const normalized = (data || (categories && series))
        ? normalizeChartData({ data, categories, series })
        : null

      const activeProjectId = store.activeProjectId
      ctx.setState((s) => {
        const p = s.projects.find((proj) => proj.id === activeProjectId)
        if (!p) return s

        const updatedSlides = p.slides.map((sl) => {
          if (sl.id !== slide.id) return sl

          return {
            ...sl,
            elements: sl.elements.map((el) => {
              if (targetCharts.some((tc) => tc.id === el.id)) {
                const currentContent = el.content as ChartContent
                const updatedContent: ChartContent = {
                  ...currentContent,
                  chartType: chartType || currentContent.chartType,
                  data: normalized ? normalized.data : currentContent.data,
                  series: normalized?.series !== undefined ? normalized.series : currentContent.series,
                  showGrid: showGrid !== undefined ? showGrid : currentContent.showGrid,
                  showLabels: showLabels !== undefined ? showLabels : currentContent.showLabels,
                }
                return { ...el, content: updatedContent }
              }

              if (title) {
                const matchingChart = targetCharts.find(
                  (tc) => Math.abs(tc.position.x - el.position.x) < 40 &&
                          Math.abs(tc.position.y - (el.position.y + 34)) < 30
                )
                if (matchingChart && el.type === 'text') {
                  const labelVal = unit ? `${title} (${unit})` : title
                  return { ...el, content: { ...(el.content as any), value: labelVal } }
                }
              }

              return el
            }),
          }
        })

        return {
          ...s,
          projects: s.projects.map((proj) => (proj.id === activeProjectId ? { ...proj, slides: updatedSlides, updatedAt: Date.now() } : proj)),
        }
      })

      const summaryType = chartType ? ` switched type to "${chartType}"` : ''
      const summaryData = normalized ? ' and updated data' : ''
      return {
        success: true,
        updatedCount: targetCharts.length,
        slideName: slide.name,
        preview: `Updated ${targetCharts.length} chart(s)${summaryType}${summaryData}.`,
      }
    }

    case 'addCodeElement': {
      const {
        id, code, language = 'typescript', title, caption,
        highlightLines, dimUnfocusedLines, lineTones,
        x, y, width, height, slideIndex,
      } = args as any

      if (!code) {
        return { success: false, error: "Missing required argument 'code'." }
      }

      const slide = getTargetSlide(store, slideIndex)
      if (!slide) return { success: false, error: `Slide ${slideIndex ?? 'active'} not found.` }

      const lines = String(code).split('\n')
      const lineCount = lines.length
      const longestLine = Math.max(...lines.map((l: string) => l.length))
      const fontSize = lineCount > 18 ? 11 : lineCount > 12 ? 12 : lineCount > 6 ? 14 : 16
      const lineHeight = 1.45
      const CODE_CHROME_HEIGHT = 56
      const CODE_CHROME_WIDTH = 64
      const CHAR_WIDTH_RATIO = 0.62

      const finalWidth = width ?? Math.round(Math.min(1080, Math.max(420, longestLine * fontSize * CHAR_WIDTH_RATIO + CODE_CHROME_WIDTH)))
      const finalHeight = height ?? Math.round(Math.min(420, Math.max(120, lineCount * fontSize * lineHeight + CODE_CHROME_HEIGHT)))
      const finalX = x ?? Math.round(640 - finalWidth / 2)
      const finalY = y ?? 175

      const codeId = id || `code-${uuid().slice(0, 8)}`
      const parsedTones = normalizeLineTones(lineTones)
      const newElements: SceneElement[] = []

      newElements.push({
        id: codeId,
        type: 'code',
        position: { x: finalX, y: finalY },
        size: { width: finalWidth, height: finalHeight },
        rotation: 0,
        opacity: 1,
        zIndex: 11,
        animation: 'fade-in',
        animationDelay: 0.25,
        content: {
          value: code,
          language,
          title: title || 'snippet.ts',
          fontSize,
          lineHeight,
          theme: 'dark',
          ...(Array.isArray(highlightLines) && highlightLines.length > 0 ? { highlightLines } : {}),
          ...(dimUnfocusedLines !== undefined ? { dimUnfocusedLines } : {}),
          ...(parsedTones ? { lineTones: parsedTones } : {}),
        } satisfies CodeContent,
      })

      if (caption) {
        newElements.push({
          id: `data-label-${uuid().slice(0, 8)}`,
          type: 'text',
          position: { x: finalX, y: finalY + finalHeight + 12 },
          size: { width: finalWidth, height: 28 },
          rotation: 0,
          opacity: 1,
          zIndex: 12,
          animation: 'fade-in',
          animationDelay: 0.35,
          content: {
            value: caption,
            fontSize: 14,
            fontFamily: 'Inter',
            fontWeight: 'normal',
            fontStyle: 'normal',
            color: 'rgba(255, 255, 255, 0.7)',
            align: 'left',
          } as any,
        })
      }

      const activeProjectId = store.activeProjectId
      store.pushSnapshot()
      ctx.setState((s) => ({
        projects: s.projects.map((p) =>
          p.id !== activeProjectId
            ? p
            : {
                ...p,
                slides: p.slides.map((sl) =>
                  sl.id !== slide.id ? sl : { ...sl, elements: [...sl.elements, ...newElements] }
                ),
                updatedAt: Date.now(),
              }
        ),
      }))

      return {
        success: true,
        elementId: codeId,
        slideName: slide.name,
        preview: `Added code block "${title || 'snippet'}" (${language})`,
      }
    }

    case 'updateCodeElement': {
      const {
        elementId, code, language, title, caption,
        highlightLines, dimUnfocusedLines, lineTones, slideIndex,
      } = args as any
      const slide = getTargetSlide(store, slideIndex)
      if (!slide) return { success: false, error: `Slide ${slideIndex ?? 'active'} not found.` }

      const allCode = slide.elements.filter((e) => e.type === 'code')
      if (allCode.length === 0) {
        return { success: false, error: 'No code block found on this slide to update.' }
      }

      const target = elementId ? allCode.find((e) => e.id === elementId) : allCode[0]
      if (!target) {
        return { success: false, error: `Code block element with ID "${elementId}" not found.` }
      }

      const activeProjectId = store.activeProjectId
      store.pushSnapshot()
      ctx.setState((s) => {
        const p = s.projects.find((proj) => proj.id === activeProjectId)
        if (!p) return s

        const updatedSlides = p.slides.map((sl) => {
          if (sl.id !== slide.id) return sl

          return {
            ...sl,
            elements: sl.elements.map((el) => {
              if (el.id === target.id) {
                const currentContent = el.content as CodeContent
                const updatedCode = code ?? currentContent.value
                const lines = updatedCode.split('\n')
                const lineCount = lines.length
                const longestLine = Math.max(...lines.map((l: string) => l.length))
                const fontSize = lineCount > 18 ? 11 : lineCount > 12 ? 12 : lineCount > 6 ? 14 : 16
                const lineHeight = 1.45
                const CODE_CHROME_HEIGHT = 56
                const CODE_CHROME_WIDTH = 64
                const CHAR_WIDTH_RATIO = 0.62

                const newWidth = Math.round(Math.min(1080, Math.max(420, longestLine * fontSize * CHAR_WIDTH_RATIO + CODE_CHROME_WIDTH)))
                const newHeight = Math.round(Math.min(420, Math.max(120, lineCount * fontSize * lineHeight + CODE_CHROME_HEIGHT)))

                const nextHighlightLines =
                  highlightLines !== undefined
                    ? (highlightLines.length > 0 ? highlightLines : undefined)
                    : currentContent.highlightLines
                const nextLineTones =
                  lineTones !== undefined
                    ? normalizeLineTones(lineTones)
                    : currentContent.lineTones

                return {
                  ...el,
                  size: { width: newWidth, height: newHeight },
                  content: {
                    ...currentContent,
                    value: updatedCode,
                    language: language ?? currentContent.language,
                    title: title ?? currentContent.title,
                    fontSize,
                    highlightLines: nextHighlightLines,
                    dimUnfocusedLines: dimUnfocusedLines ?? currentContent.dimUnfocusedLines,
                    lineTones: nextLineTones,
                  },
                }
              }

              if (caption && Math.abs(target.position.x - el.position.x) < 40 && el.position.y > target.position.y && el.type === 'text') {
                return { ...el, content: { ...(el.content as any), value: caption } }
              }

              return el
            }),
          }
        })

        return {
          ...s,
          projects: s.projects.map((proj) => (proj.id === activeProjectId ? { ...proj, slides: updatedSlides, updatedAt: Date.now() } : proj)),
        }
      })

      return {
        success: true,
        elementId: target.id,
        slideName: slide.name,
        preview: `Updated code block "${title || (target.content as any)?.title || 'snippet'}".`,
      }
    }

    case 'createCodeWalkthrough': {
      const {
        title,
        fileName,
        language = 'typescript',
        baseCode,
        steps,
      } = args as {
        title: string
        fileName?: string
        language?: string
        baseCode?: string
        steps: Array<{
          slideTitle: string
          caption?: string
          code?: string
          highlightLines?: number[]
          lineTones?: Record<string, CodeLineTone>
          speakerNotes?: string
        }>
      }

      const project = store.activeProject()
      const activeProjectId = store.activeProjectId
      if (!project || !activeProjectId) {
        return { success: false, error: 'No active project found.' }
      }
      if (!Array.isArray(steps) || steps.length < 2) {
        return { success: false, error: 'createCodeWalkthrough requires at least 2 steps.' }
      }

      for (const [idx, st] of steps.entries()) {
        if (!st.code && !baseCode) {
          return {
            success: false,
            error: `Step ${idx + 1} has no code and no baseCode was supplied.`,
          }
        }
      }

      const sharedCodeId = `code-walkthrough-${uuid().slice(0, 8)}`
      const bg = project.slides[store.activeSlideIndex]?.background || '#0b0c16'
      const createdSlides: Slide[] = steps.map((step, stepIdx) => {
        const snippet = String(step.code ?? baseCode ?? '')
        const lines = snippet.split('\n')
        const lineCount = lines.length
        const longestLine = Math.max(...lines.map((l) => l.length))
        const fontSize = lineCount > 18 ? 11 : lineCount > 12 ? 12 : lineCount > 6 ? 14 : 16
        const lineHeight = 1.45
        const codeW = Math.round(Math.min(1080, Math.max(480, longestLine * fontSize * 0.62 + 64)))
        const codeH = Math.round(Math.min(430, Math.max(140, lineCount * fontSize * lineHeight + 56)))
        const codeX = Math.round(640 - codeW / 2)
        const codeY = 165
        const parsedTones = normalizeLineTones(step.lineTones)

        const slideElements: SceneElement[] = [
          {
            id: `title-${uuid().slice(0, 8)}`,
            type: 'text',
            position: { x: 80, y: 52 },
            size: { width: 1120, height: 44 },
            rotation: 0,
            opacity: 1,
            zIndex: 10,
            animation: 'fade-in',
            animationDelay: 0.08,
            content: {
              value: step.slideTitle || title,
              fontSize: 32,
              fontFamily: 'Inter',
              fontWeight: 'bold',
              fontStyle: 'normal',
              color: '#ffffff',
              align: 'left',
            } satisfies TextContent,
          },
          {
            id: sharedCodeId,
            type: 'code',
            position: { x: codeX, y: codeY },
            size: { width: codeW, height: codeH },
            rotation: 0,
            opacity: 1,
            zIndex: 11,
            animation: 'fade-in',
            animationDelay: 0.15,
            content: {
              value: snippet,
              language,
              title: fileName || 'snippet.ts',
              fontSize,
              lineHeight,
              theme: 'dark',
              highlightLines: step.highlightLines?.length ? step.highlightLines : undefined,
              dimUnfocusedLines: true,
              lineTones: parsedTones,
            } satisfies CodeContent,
          },
        ]

        if (step.caption) {
          slideElements.push({
            id: `caption-${uuid().slice(0, 8)}`,
            type: 'text',
            position: { x: codeX, y: codeY + codeH + 14 },
            size: { width: codeW, height: 32 },
            rotation: 0,
            opacity: 1,
            zIndex: 12,
            animation: 'fade-in',
            animationDelay: 0.25,
            content: {
              value: step.caption,
              fontSize: 15,
              fontFamily: 'Inter',
              fontWeight: 'normal',
              fontStyle: 'normal',
              color: 'rgba(255, 255, 255, 0.72)',
              align: 'left',
            } satisfies TextContent,
          })
        }

        return {
          id: `slide-${uuid().slice(0, 8)}`,
          name: step.slideTitle || `${title} (${stepIdx + 1})`,
          background: bg,
          elements: slideElements,
          script: step.speakerNotes || null,
        }
      })

      const newTransitions: SlideTransition[] = []
      for (let i = 0; i < createdSlides.length - 1; i++) {
        newTransitions.push({
          id: `transition-${uuid().slice(0, 8)}`,
          fromSlideId: createdSlides[i].id,
          toSlideId: createdSlides[i + 1].id,
          animation: 'magic-move',
          duration: 650,
          ease: { x1: 0.22, y1: 1, x2: 0.36, y2: 1 },
          trigger: 'click',
        })
      }

      const activeSlide = project.slides[store.activeSlideIndex]
      const replaceActiveEmpty =
        project.slides.length === 1 && activeSlide && activeSlide.elements.length === 0

      store.pushSnapshot()
      ctx.setState((s) => ({
        projects: s.projects.map((p) => {
          if (p.id !== activeProjectId) return p
          const nextSlides = replaceActiveEmpty
            ? createdSlides
            : [
                ...p.slides.slice(0, store.activeSlideIndex + 1),
                ...createdSlides,
                ...p.slides.slice(store.activeSlideIndex + 1),
              ]
          return {
            ...p,
            slides: nextSlides,
            transitions: [...p.transitions, ...newTransitions],
            updatedAt: Date.now(),
            synced: false,
          }
        }),
        activeSlideIndex: replaceActiveEmpty ? 0 : store.activeSlideIndex + 1,
      }))

      return {
        success: true,
        slideCount: createdSlides.length,
        codeElementId: sharedCodeId,
        slideIds: createdSlides.map((s) => s.id),
        preview: `Created ${createdSlides.length}-slide Magic Move code walkthrough for "${fileName || title}".`,
      }
    }

    case 'addTableElement': {
      const {
        slideIndex,
        id,
        title,
        subtitle,
        variant = 'bordered',
        columns: rawColumns,
        rows: rawRows,
        highlightRowIds,
        highlightColumnIds,
        dimUnfocused = true,
        x,
        y,
        width,
        height,
      } = args as {
        slideIndex?: number
        id?: string
        title?: string
        subtitle?: string
        variant?: TableVariant
        columns: Array<{ id?: string; header: string; align?: 'left' | 'center' | 'right'; widthWeight?: number }>
        rows: Array<{ id?: string; cells: Record<string, RawCellInput> | RawCellInput[] }>
        highlightRowIds?: string[]
        highlightColumnIds?: string[]
        dimUnfocused?: boolean
        x?: number
        y?: number
        width?: number
        height?: number
      }

      const slide = getTargetSlide(store, slideIndex)
      if (!slide) return { success: false, error: `Slide ${slideIndex ?? 'active'} not found.` }

      if (!Array.isArray(rawColumns) || rawColumns.length === 0 || !Array.isArray(rawRows) || rawRows.length === 0) {
        return { success: false, error: 'addTableElement requires non-empty columns and rows.' }
      }

      const { columns, rows } = normalizeTablePayload({ columns: rawColumns, rows: rawRows })
      const topChrome = (title || subtitle ? TABLE_TITLE_BAR_HEIGHT : 0) + TABLE_COL_HEADER_HEIGHT
      const finalWidth = width ?? Math.min(1040, Math.max(520, columns.length * 210))
      const finalHeight = height ?? Math.min(460, Math.max(160, topChrome + rows.length * 48))
      const finalX = x ?? Math.round((1280 - finalWidth) / 2)
      const finalY = y ?? 185

      const tableId = id || `table-${uuid().slice(0, 8)}`
      const newElement: SceneElement = {
        id: tableId,
        type: 'table',
        position: { x: finalX, y: finalY },
        size: { width: finalWidth, height: finalHeight },
        rotation: 0,
        opacity: 1,
        zIndex: 11,
        animation: 'fade-in',
        animationDelay: 0.2,
        content: {
          title,
          subtitle,
          variant,
          columns,
          rows,
          highlightRowIds: highlightRowIds?.length ? highlightRowIds : undefined,
          highlightColumnIds: highlightColumnIds?.length ? highlightColumnIds : undefined,
          dimUnfocused,
          fontSize: rows.length > 7 ? 12 : 13,
        } satisfies TableContent,
      }

      const activeProjectId = store.activeProjectId
      store.pushSnapshot()
      ctx.setState((s) => ({
        projects: s.projects.map((p) =>
          p.id !== activeProjectId
            ? p
            : {
                ...p,
                slides: p.slides.map((sl) =>
                  sl.id !== slide.id ? sl : { ...sl, elements: [...sl.elements, newElement] }
                ),
                updatedAt: Date.now(),
              }
        ),
      }))

      return {
        success: true,
        elementId: tableId,
        columnIds: columns.map((c) => c.id),
        rowIds: rows.map((r) => r.id),
        slideName: slide.name,
        preview: `Added table "${title || 'Comparison Table'}" (${columns.length} columns × ${rows.length} rows).`,
      }
    }

    case 'updateTableElement': {
      const {
        slideIndex,
        elementId,
        matchTitle,
        title,
        subtitle,
        variant,
        columns: rawColumns,
        rows: rawRows,
        highlightRowIds,
        highlightColumnIds,
        dimUnfocused,
      } = args as {
        slideIndex?: number
        elementId?: string
        matchTitle?: string
        title?: string
        subtitle?: string
        variant?: TableVariant
        columns?: Array<{ id?: string; header: string; align?: 'left' | 'center' | 'right'; widthWeight?: number }>
        rows?: Array<{ id?: string; cells: Record<string, RawCellInput> | RawCellInput[] }>
        highlightRowIds?: string[]
        highlightColumnIds?: string[]
        dimUnfocused?: boolean
      }

      const slide = getTargetSlide(store, slideIndex)
      if (!slide) return { success: false, error: `Slide ${slideIndex ?? 'active'} not found.` }

      const allTables = slide.elements.filter((e) => e.type === 'table')
      if (allTables.length === 0) {
        return { success: false, error: 'No table element found on this slide to update.' }
      }

      let target: SceneElement | undefined
      if (elementId) {
        target = allTables.find((t) => t.id === elementId)
        if (!target) return { success: false, error: `Table element "${elementId}" not found on this slide.` }
      } else if (matchTitle) {
        const needle = matchTitle.toLowerCase()
        target = allTables.find((t) => ((t.content as TableContent).title || '').toLowerCase().includes(needle)) ?? allTables[0]
      } else {
        target = allTables[0]
      }

      const current = target.content as TableContent
      const mergedColumnsInput = rawColumns ?? current.columns
      const normalized = rawRows
        ? normalizeTablePayload({ columns: mergedColumnsInput, rows: rawRows })
        : rawColumns
          ? {
              columns: normalizeTablePayload({ columns: rawColumns, rows: [] }).columns,
              rows: current.rows,
            }
          : { columns: current.columns, rows: current.rows }

      const nextTitle = title !== undefined ? title : current.title
      const nextSubtitle = subtitle !== undefined ? subtitle : current.subtitle
      const topChrome = (nextTitle || nextSubtitle ? TABLE_TITLE_BAR_HEIGHT : 0) + TABLE_COL_HEADER_HEIGHT
      const nextHeight = rawRows
        ? Math.min(460, Math.max(160, topChrome + normalized.rows.length * 48))
        : target.size.height

      const updatedContent: TableContent = {
        ...current,
        title: nextTitle,
        subtitle: nextSubtitle,
        variant: variant ?? current.variant,
        columns: normalized.columns,
        rows: normalized.rows,
        highlightRowIds:
          highlightRowIds !== undefined
            ? (highlightRowIds.length > 0 ? highlightRowIds : undefined)
            : current.highlightRowIds,
        highlightColumnIds:
          highlightColumnIds !== undefined
            ? (highlightColumnIds.length > 0 ? highlightColumnIds : undefined)
            : current.highlightColumnIds,
        dimUnfocused: dimUnfocused ?? current.dimUnfocused,
      }

      const activeProjectId = store.activeProjectId
      const targetSlideIdx = slideIndex !== undefined ? slideIndex : store.activeSlideIndex

      store.pushSnapshot()
      ctx.setState((s) => ({
        projects: s.projects.map((p) =>
          p.id !== activeProjectId
            ? p
            : {
                ...p,
                slides: p.slides.map((sl) =>
                  sl.id !== slide.id
                    ? sl
                    : {
                        ...sl,
                        elements: sl.elements.map((el) =>
                          el.id !== target!.id
                            ? el
                            : {
                                ...el,
                                size: { ...el.size, height: nextHeight },
                                content: updatedContent,
                              }
                        ),
                      }
                ),
                updatedAt: Date.now(),
              }
        ),
      }))

      ctx.store.recalculateLines(targetSlideIdx)

      return {
        success: true,
        elementId: target.id,
        columnIds: updatedContent.columns.map((c) => c.id),
        rowIds: updatedContent.rows.map((r) => r.id),
        slideName: slide.name,
        preview: `Updated table "${updatedContent.title || 'Table'}".`,
      }
    }

    case 'addImageElement': {
      const {
        slideIndex,
        id: requestedId,
        src: rawSrc,
        alt,
        decorative = false,
        objectFit = 'cover',
        focalPoint,
        mask = 'rounded',
        cornerRadius,
        caption,
        attribution,
        x,
        y,
        width,
        height,
      } = args as {
        slideIndex?: number
        id?: string
        src?: string
        alt?: string
        decorative?: boolean
        objectFit?: 'cover' | 'contain'
        focalPoint?: { x: number; y: number }
        mask?: ImageMask
        cornerRadius?: number
        caption?: string
        attribution?: string
        x?: number
        y?: number
        width?: number
        height?: number
      }

      if (!rawSrc || typeof rawSrc !== 'string') {
        return { success: false, error: "Missing required argument: 'src'." }
      }
      const srcCheck = validateImageSrc(rawSrc)
      if (!srcCheck.valid) {
        return { success: false, error: srcCheck.reason }
      }
      const trimmedAlt = typeof alt === 'string' ? alt.trim() : ''
      if (!decorative && !trimmedAlt) {
        return {
          success: false,
          error: "Non-decorative images require a meaningful 'alt' description (or set decorative: true).",
        }
      }

      const slide = getTargetSlide(store, slideIndex)
      if (!slide) {
        return { success: false, error: 'Target slide not found.' }
      }

      const elementId = requestedId?.trim() || uuid()
      if (slide.elements.some((el) => el.id === elementId)) {
        return { success: false, error: `An element with id "${elementId}" already exists on ${slide.name}.` }
      }

      const w = Math.max(48, Math.min(1280, Math.round(width ?? 520)))
      const h = Math.max(48, Math.min(720, Math.round(height ?? 340)))
      const posX = Math.max(0, Math.min(1280 - w, Math.round(x ?? (1280 - w) / 2)))
      const posY = Math.max(0, Math.min(720 - h, Math.round(y ?? (720 - h) / 2)))

      const content: ImageContent = {
        src: srcCheck.src,
        alt: decorative ? '' : trimmedAlt,
        decorative,
        objectFit,
        focalPoint: focalPoint ?? { x: 0.5, y: 0.5 },
        mask,
        cornerRadius: cornerRadius ?? (mask === 'rounded' ? 20 : 0),
        ...(caption ? { caption } : {}),
        ...(attribution ? { attribution } : {}),
      }

      const newElement: SceneElement = {
        id: elementId,
        type: 'image',
        position: { x: posX, y: posY },
        size: { width: w, height: h },
        rotation: 0,
        opacity: 1,
        zIndex: slide.elements.length + 1,
        content,
      }

      const activeProjectId = store.activeProjectId
      store.pushSnapshot()
      ctx.setState((s) => ({
        projects: s.projects.map((p) =>
          p.id !== activeProjectId
            ? p
            : {
                ...p,
                slides: p.slides.map((sl) =>
                  sl.id !== slide.id
                    ? sl
                    : { ...sl, elements: [...sl.elements, newElement] },
                ),
                updatedAt: Date.now(),
              },
        ),
      }))

      return {
        success: true,
        elementId,
        slideName: slide.name,
        preview: `Added image (${mask}) to ${slide.name}.`,
      }
    }

    case 'updateImageElement': {
      const {
        slideIndex,
        elementId,
        src: rawSrc,
        alt,
        decorative,
        objectFit,
        focalPoint,
        mask,
        cornerRadius,
        caption,
        attribution,
        x,
        y,
        width,
        height,
      } = args as {
        slideIndex?: number
        elementId?: string
        src?: string
        alt?: string
        decorative?: boolean
        objectFit?: 'cover' | 'contain'
        focalPoint?: { x: number; y: number }
        mask?: ImageMask
        cornerRadius?: number
        caption?: string
        attribution?: string
        x?: number
        y?: number
        width?: number
        height?: number
      }

      const slide = getTargetSlide(store, slideIndex)
      if (!slide) {
        return { success: false, error: 'Target slide not found.' }
      }

      const target = elementId
        ? slide.elements.find((el) => el.id === elementId && el.type === 'image')
        : slide.elements.find((el) => el.type === 'image')

      if (!target || target.type !== 'image') {
        return {
          success: false,
          error: elementId
            ? `Image element "${elementId}" was not found on ${slide.name}.`
            : `No image element found on ${slide.name}.`,
        }
      }

      const current = target.content as ImageContent
      let nextSrc = current.src
      if (rawSrc !== undefined) {
        const srcCheck = validateImageSrc(rawSrc)
        if (!srcCheck.valid) {
          return { success: false, error: srcCheck.reason }
        }
        nextSrc = srcCheck.src
      }

      const nextDecorative = decorative ?? Boolean(current.decorative)
      const nextAlt = alt !== undefined ? alt.trim() : current.alt
      if (!nextDecorative && !nextAlt) {
        return {
          success: false,
          error: "Non-decorative images require a meaningful 'alt' description (or set decorative: true).",
        }
      }

      const nextWidth = width !== undefined ? Math.max(48, Math.min(1280, Math.round(width))) : target.size.width
      const nextHeight = height !== undefined ? Math.max(48, Math.min(720, Math.round(height))) : target.size.height
      const nextX = x !== undefined ? Math.max(0, Math.min(1280 - nextWidth, Math.round(x))) : target.position.x
      const nextY = y !== undefined ? Math.max(0, Math.min(720 - nextHeight, Math.round(y))) : target.position.y

      const updatedContent: ImageContent = {
        ...current,
        src: nextSrc,
        alt: nextDecorative ? '' : nextAlt,
        decorative: nextDecorative,
        objectFit: objectFit ?? current.objectFit,
        focalPoint: focalPoint ?? current.focalPoint,
        mask: mask ?? current.mask,
        cornerRadius: cornerRadius ?? current.cornerRadius,
        caption: caption !== undefined ? (caption || undefined) : current.caption,
        attribution: attribution !== undefined ? (attribution || undefined) : current.attribution,
      }

      const activeProjectId = store.activeProjectId
      store.pushSnapshot()
      ctx.setState((s) => ({
        projects: s.projects.map((p) =>
          p.id !== activeProjectId
            ? p
            : {
                ...p,
                slides: p.slides.map((sl) =>
                  sl.id !== slide.id
                    ? sl
                    : {
                        ...sl,
                        elements: sl.elements.map((el) =>
                          el.id !== target.id
                            ? el
                            : {
                                ...el,
                                position: { x: nextX, y: nextY },
                                size: { width: nextWidth, height: nextHeight },
                                content: updatedContent,
                              },
                        ),
                      },
                ),
                updatedAt: Date.now(),
              },
        ),
      }))

      return {
        success: true,
        elementId: target.id,
        slideName: slide.name,
        preview: `Updated image on ${slide.name}.`,
      }
    }

    default:
      return { success: false, error: `Unknown element tool: ${toolName}` }
  }
}
