import { slideToolSchemas, executeSlideTool } from './tools/slide-tools'
import { elementToolSchemas, executeElementTool } from './tools/element-tools'
import { diagramToolSchemas, executeDiagramTool } from './tools/diagram-tools'
import { animationToolSchemas, executeAnimationTool } from './tools/animation-tools'
import { deckSynthesisToolSchemas, executeDeckSynthesisTool } from './tools/deck-synthesis-tools'
import { themeToolSchemas, executeThemeTool } from './tools/theme-tools'
import { motionToolSchemas, executeMotionTool } from './tools/motion-tools'
import { gitToolSchemas, executeGitTool } from './tools/git-tools'
import { auditToolSchemas, executeAuditTool } from './tools/audit-tools'
import { presenterToolSchemas, executePresenterTool } from './tools/presenter-tools'
import { designToolSchemas, executeDesignTool } from './tools/design-tools'
import { createToolSession } from './engine/session'
import type { ToolContext, ToolInput, ToolOutcome, ToolResult } from './engine/types'

// ─────────────────────────────────────────────────────────────────
// Aggregated Tool Schemas (sent to server / streamText / MCP)
// ─────────────────────────────────────────────────────────────────

export const agentToolSchemas = {
  ...slideToolSchemas,
  ...elementToolSchemas,
  ...diagramToolSchemas,
  ...animationToolSchemas,
  ...deckSynthesisToolSchemas,
  ...themeToolSchemas,
  ...motionToolSchemas,
  ...gitToolSchemas,
  ...auditToolSchemas,
  ...presenterToolSchemas,
  ...designToolSchemas,
}

export type AgentToolName = keyof typeof agentToolSchemas
export type { ToolInput, ToolOutcome, ToolResult }

// ─────────────────────────────────────────────────────────────────
// Pure engine entry point — NO editor store, NO browser globals.
// Shared by the in-app Copilot (via execute-in-editor.ts) and server-side agents.
// ─────────────────────────────────────────────────────────────────

async function dispatch(ctx: ToolContext, toolName: AgentToolName, args: Record<string, unknown>): Promise<ToolResult> {
  if (toolName in slideToolSchemas) return executeSlideTool(ctx, toolName, args)
  if (toolName in elementToolSchemas) return executeElementTool(ctx, toolName, args)
  if (toolName in diagramToolSchemas) return executeDiagramTool(ctx, toolName, args)
  if (toolName in animationToolSchemas) return executeAnimationTool(ctx, toolName, args)
  if (toolName in deckSynthesisToolSchemas) return executeDeckSynthesisTool(ctx, toolName as any, args)
  if (toolName in themeToolSchemas) return executeThemeTool(ctx, toolName as any, args)
  if (toolName in motionToolSchemas) return executeMotionTool(ctx, toolName as any, args)
  if (toolName in gitToolSchemas) return executeGitTool(ctx, toolName as any, args)
  if (toolName in auditToolSchemas) return executeAuditTool(ctx, toolName as any, args)
  if (toolName in presenterToolSchemas) return executePresenterTool(ctx, toolName as any, args)
  if (toolName in designToolSchemas) return executeDesignTool(ctx, toolName as keyof typeof designToolSchemas, args)
  return { success: false, error: `Unknown tool: ${toolName}` }
}

const VALID_SHAPE_TYPES = new Set([
  'rectangle', 'rounded-rectangle', 'circle', 'cylinder', 'diamond', 'hexagon',
  'database', 'server', 'cloud', 'client', 'user', 'bucket', 'queue', 'document',
  'aws-icon', 'gcp-icon', 'icon',
])
const VALID_EDGE_STYLES = new Set(['solid', 'dashed', 'dotted'])
const VALID_FLOW_ANIMATIONS = new Set(['none', 'forward', 'reverse', 'packet', 'dash-and-packet'])
const VALID_TABLE_VARIANTS = new Set(['bordered', 'striped', 'minimal'])
const VALID_ALIGNMENTS = new Set(['left', 'center', 'right'])
const VALID_CHART_TYPES = new Set(['bar', 'line', 'pie', 'area'])

/**
 * Normalizes common open-weight model shorthand aliases (`codeBlocks[].code` -> `value`,
 * `tables[].headers` -> `columns`, `tables[].columns: string[]` -> `{ header }`,
 * `tables[].rows: string[][]` -> `{ cells }`, unknown `shapeType` -> `'rounded-rectangle'`,
 * etc.) on `composeDeck` / `recomposeSlide` before strict Zod validation runs.
 */
function normalizeSlideAliases(slide: unknown): unknown {
  if (!slide || typeof slide !== 'object' || Array.isArray(slide)) return slide
  const s = { ...(slide as Record<string, unknown>) }

  if (Array.isArray(s.nodes)) {
    s.nodes = s.nodes.map((node) => {
      if (!node || typeof node !== 'object' || Array.isArray(node)) return node
      const n = { ...(node as Record<string, unknown>) }
      const rawShape = typeof n.shapeType === 'string' ? n.shapeType.toLowerCase().trim() : ''
      if (!VALID_SHAPE_TYPES.has(rawShape)) {
        if (rawShape.includes('db') || rawShape.includes('data') || rawShape.includes('storage') || rawShape.includes('postgres')) {
          n.shapeType = 'database'
        } else if (rawShape.includes('queue') || rawShape.includes('bus') || rawShape.includes('stream')) {
          n.shapeType = 'queue'
        } else if (rawShape.includes('cloud') || rawShape.includes('cdn') || rawShape.includes('edge')) {
          n.shapeType = 'cloud'
        } else if (rawShape.includes('user') || rawShape.includes('browser') || rawShape.includes('client')) {
          n.shapeType = 'client'
        } else if (rawShape.includes('server') || rawShape.includes('host') || rawShape.includes('api') || rawShape.includes('service')) {
          n.shapeType = 'server'
        } else {
          n.shapeType = 'rounded-rectangle'
        }
      } else {
        n.shapeType = rawShape
      }
      return n
    })
  }

  if (Array.isArray(s.edges)) {
    s.edges = s.edges.map((edge) => {
      if (!edge || typeof edge !== 'object' || Array.isArray(edge)) return edge
      const e = { ...(edge as Record<string, unknown>) }
      if (typeof e.style === 'string' && !VALID_EDGE_STYLES.has(e.style)) {
        e.style = 'solid'
      }
      if (typeof e.flowAnimation === 'string' && !VALID_FLOW_ANIMATIONS.has(e.flowAnimation)) {
        e.flowAnimation = e.flowAnimation === 'pulse' || e.flowAnimation === 'animated' ? 'packet' : 'forward'
      }
      return e
    })
  }

  if (Array.isArray(s.items)) {
    s.items = s.items.map((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return item
      const it = { ...(item as Record<string, unknown>) }
      if (typeof it.heading !== 'string') {
        const fallbackHeading = it.title ?? it.label ?? it.name
        if (typeof fallbackHeading === 'string') it.heading = fallbackHeading
      }
      if (typeof it.body !== 'string') {
        const fallbackBody = it.description ?? it.text ?? it.subtitle
        if (typeof fallbackBody === 'string') it.body = fallbackBody
      }
      delete it.title
      delete it.label
      delete it.name
      delete it.description
      delete it.text
      delete it.subtitle
      return it
    })
  }

  if (Array.isArray(s.charts)) {
    s.charts = s.charts.map((chart) => {
      if (!chart || typeof chart !== 'object' || Array.isArray(chart)) return chart
      const c = { ...(chart as Record<string, unknown>) }
      if (typeof c.chartType !== 'string' && typeof c.type === 'string') {
        c.chartType = c.type
      }
      delete c.type
      if (typeof c.chartType !== 'string' || !VALID_CHART_TYPES.has(c.chartType)) {
        c.chartType = 'bar'
      }
      if (!Array.isArray(c.data)) {
        if (Array.isArray(c.values)) c.data = c.values
        else if (Array.isArray(c.points)) c.data = c.points
      }
      delete c.values
      delete c.points
      if (Array.isArray(c.data)) {
        c.data = c.data.map((point) => {
          if (!point || typeof point !== 'object' || Array.isArray(point)) return point
          const p = { ...(point as Record<string, unknown>) }
          if (typeof p.label !== 'string' && typeof p.name === 'string') {
            p.label = p.name
          }
          delete p.name
          return p
        })
      }
      return c
    })
  }

  if (Array.isArray(s.codeBlocks)) {
    s.codeBlocks = s.codeBlocks.map((block) => {
      if (!block || typeof block !== 'object' || Array.isArray(block)) return block
      const b = { ...(block as Record<string, unknown>) }
      const rawCode = b.value !== undefined ? b.value : b.code
      if (Array.isArray(rawCode)) {
        b.value = rawCode.map(String).join('\n')
      } else if (typeof rawCode === 'string') {
        b.value = !rawCode.includes('\n') && rawCode.includes('\\n')
          ? rawCode.replace(/\\n/g, '\n')
          : rawCode
      }
      delete b.code
      return b
    })
  }

  if (Array.isArray(s.tables)) {
    s.tables = s.tables.map((table) => {
      if (!table || typeof table !== 'object' || Array.isArray(table)) return table
      const t = { ...(table as Record<string, unknown>) }
      if (typeof t.variant === 'string' && !VALID_TABLE_VARIANTS.has(t.variant)) {
        t.variant = 'striped'
      }
      if (!Array.isArray(t.columns) && Array.isArray(t.headers)) {
        t.columns = t.headers
      }
      delete t.headers
      if (Array.isArray(t.columns)) {
        t.columns = t.columns.map((col) => {
          if (typeof col === 'string') return { header: col }
          if (col && typeof col === 'object' && !Array.isArray(col)) {
            const c = { ...(col as Record<string, unknown>) }
            if (typeof c.align === 'string' && !VALID_ALIGNMENTS.has(c.align)) {
              c.align = 'left'
            }
            return c
          }
          return col
        })
      }
      if (Array.isArray(t.rows)) {
        t.rows = t.rows.map((row) => (Array.isArray(row) ? { cells: row.map(String) } : row))
      }
      return t
    })
  }

  return s
}

/**
 * Recursively strips `null` and `undefined` properties from tool argument objects.
 * Open-weight models (especially `openai/gpt-oss-120b` on Groq) frequently emit
 * `null` for unused optional fields instead of omitting keys; stripping them here
 * keeps strict Zod runtime schemas clean across all hosts.
 */
export function stripNullToolArgs(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripNullToolArgs)
  }
  if (value !== null && typeof value === 'object') {
    const cleaned: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (entry === null || entry === undefined) continue
      cleaned[key] = stripNullToolArgs(entry)
    }
    return cleaned
  }
  return value
}

/**
 * Apply one agent tool to an immutable project. Never mutates `input`.
 * Returns the next project, the tool result, and host-side effects to perform.
 */
export async function applyAgentTool(
  input: ToolInput,
  toolName: AgentToolName,
  args: Record<string, unknown>,
): Promise<ToolOutcome> {
  const { ctx, finish } = createToolSession(input)
  const sanitizedArgs = (stripNullToolArgs(args) ?? {}) as Record<string, unknown>
  if (toolName === 'composeDeck' && Array.isArray(sanitizedArgs.slides)) {
    sanitizedArgs.slides = sanitizedArgs.slides.map(normalizeSlideAliases)
  } else if (toolName === 'recomposeSlide' && sanitizedArgs.slide) {
    sanitizedArgs.slide = normalizeSlideAliases(sanitizedArgs.slide)
  }
  const result = await dispatch(ctx, toolName, sanitizedArgs)
  return finish(result)
}
