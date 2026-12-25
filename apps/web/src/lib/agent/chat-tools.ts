import { jsonSchema, type ToolSet } from 'ai'
import { z } from 'zod'
import { agentToolSchemas, type AgentToolName } from './tools'

export type ChatIntentMode = 'auto' | 'deck' | 'diagram'
export type ChatProviderKind = 'groq' | 'ollama' | 'anthropic' | 'openai'

/**
 * Compact JSON Schema for `ComposedSlide` sent to LLM providers.
 *
 * Why this exists:
 * `BlocksLayoutSchema` in Zod nests `GroupBlock -> CardBlock -> BlockLeaf` (18 union variants
 * including the full icon enum), causing `z.toJSONSchema()` to unroll `BlockLeaf` 4× per tool
 * (~82 KB for `composeDeck` + ~80 KB for `recomposeSlide` = 163 KB / ~41k tokens).
 * Converting 46 huge Zod schemas per request exhausted Cloudflare Worker CPU/memory limits
 * (Error 1102 / HTTP 503) and broke Groq's 7,000 ITPM limit (HTTP 413).
 *
 * Runtime execution (`applyAgentTool`) still validates every argument strictly against the
 * full Zod `ComposeDeckSchema` / `RecomposeSlideSchema`.
 */
const COMPACT_SLIDE_JSON_SCHEMA = {
  type: 'object',
  required: ['id', 'title', 'layout'],
  properties: {
    id: { type: 'string', description: 'Stable kebab-case slide ID.' },
    title: { type: 'string', description: 'Concise slide title (max 180 chars).' },
    layout: {
      type: 'string',
      enum: [
        'hero', 'section', 'statement', 'split', 'bento', 'roadmap', 'metric', 'closing',
        'architecture', 'chart', 'table', 'code',
        'quadrant-2x2', 'funnel', 'timeline', 'pricing-tiers', 'quote-portrait', 'multi-metric',
        'full-bleed-image', 'image-gallery', 'custom-grid', 'blocks',
      ],
    },
    kicker: { type: 'string' },
    subtitle: { type: 'string' },
    items: {
      type: 'array',
      maxItems: 5,
      items: {
        type: 'object',
        required: ['heading'],
        properties: {
          heading: { type: 'string' },
          body: { type: 'string' },
          value: { type: 'string' },
          source: { type: 'string' },
          featured: { type: 'boolean' },
        },
      },
    },
    axes: {
      type: 'object',
      properties: {
        xLow: { type: 'string' },
        xHigh: { type: 'string' },
        yLow: { type: 'string' },
        yHigh: { type: 'string' },
      },
    },
    image: {
      type: 'object',
      properties: {
        src: { type: 'string' },
        query: { type: 'string' },
        alt: { type: 'string' },
        attribution: { type: 'string' },
        decorative: { type: 'boolean' },
      },
    },
    accentImage: {
      type: 'object',
      properties: {
        position: { type: 'string', enum: ['left', 'right', 'top', 'background'] },
        query: { type: 'string' },
        src: { type: 'string' },
        alt: { type: 'string' },
      },
    },
    diagramDirection: { type: 'string', enum: ['LR', 'TB', 'RL', 'BT'] },
    sections: {
      type: 'array',
      description: 'Compound trust/VPC boundary containers for architecture slides.',
      items: {
        type: 'object',
        required: ['label', 'layer'],
        properties: {
          label: { type: 'string' },
          layer: { type: 'string' },
        },
      },
    },
    nodes: {
      type: 'array',
      description: 'Architecture nodes (id, shapeType, label required). Keep to 3–6 focused nodes (never duplicate section labels as extra nodes) so ELK renders legible node sizes.',
      items: {
        type: 'object',
        required: ['id', 'shapeType', 'label'],
        properties: {
          id: { type: 'string' },
          shapeType: {
            type: 'string',
            enum: [
              'rectangle', 'rounded-rectangle', 'circle', 'cylinder', 'diamond', 'hexagon',
              'database', 'server', 'cloud', 'client', 'user', 'bucket', 'queue', 'document',
              'aws-icon', 'gcp-icon', 'icon',
            ],
          },
          label: { type: 'string' },
          sublabel: { type: 'string' },
          layer: { type: 'string' },
          parentLayer: { type: 'string' },
        },
      },
    },
    edges: {
      type: 'array',
      items: {
        type: 'object',
        required: ['from', 'to'],
        properties: {
          from: { type: 'string' },
          to: { type: 'string' },
          label: { type: 'string' },
          style: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
          flowAnimation: { type: 'string', enum: ['none', 'forward', 'reverse', 'packet', 'dash-and-packet'] },
          flowSpeed: { type: 'string', enum: ['slow', 'normal', 'fast'] },
        },
      },
    },
    charts: {
      type: 'array',
      items: {
        type: 'object',
        required: ['title', 'chartType', 'data'],
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          chartType: { type: 'string', enum: ['bar', 'line', 'pie', 'area'] },
          unit: { type: 'string' },
          insight: { type: 'string' },
          data: {
            type: 'array',
            minItems: 2,
            items: {
              type: 'object',
              required: ['label', 'value'],
              properties: { label: { type: 'string' }, value: { type: 'number' } },
            },
          },
        },
      },
    },
    tables: {
      type: 'array',
      items: {
        type: 'object',
        required: ['columns', 'rows'],
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          subtitle: { type: 'string' },
          variant: { type: 'string', enum: ['bordered', 'striped', 'minimal'] },
          columns: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              required: ['header'],
              properties: {
                id: { type: 'string' },
                header: { type: 'string' },
                align: { type: 'string', enum: ['left', 'center', 'right'] },
              },
            },
          },
          rows: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              required: ['cells'],
              properties: {
                id: { type: 'string' },
                cells: { type: 'array', items: { type: 'string' } },
              },
            },
          },
        },
      },
    },
    codeBlocks: {
      type: 'array',
      items: {
        type: 'object',
        required: ['title', 'language', 'value'],
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          language: { type: 'string' },
          value: { type: 'string', description: 'Code snippet text (<= 30 lines).' },
          caption: { type: 'string' },
          highlightLines: { type: 'array', items: { type: 'integer' } },
        },
      },
    },
    blocks: {
      type: 'object',
      description:
        'ONLY include when layout="blocks" (omit for hero/architecture/code/table/roadmap). Composable flex blocks: { direction: "row"|"column", gap?: "sm"|"md"|"lg", children: [...] }. Every child MUST include a unique kebab-case `id` and `kind` (stack, card, badge, heading, text, stat, icon-item, list, callout, progress, divider, image, diagram, chart, table, code, vs-comparison, chevron-steps, pyramid, cycle-hub).',
      properties: {
        direction: { type: 'string', enum: ['row', 'column'] },
        gap: { type: 'string', enum: ['sm', 'md', 'lg'] },
        align: { type: 'string', enum: ['stretch', 'center', 'start'] },
        children: { type: 'array', items: { type: 'object', additionalProperties: true } },
      },
    },
    source: { type: 'string' },
    speakerNotes: { type: 'string' },
  },
} as const

const COMPACT_BRIEF_JSON_SCHEMA = {
  type: 'object',
  required: ['direction', 'audience', 'purpose', 'tone', 'rationale'],
  properties: {
    direction: { type: 'string', enum: ['editorial', 'vibrant', 'studio', 'botanical', 'technical', 'minimal'] },
    audience: { type: 'string' },
    purpose: { type: 'string' },
    tone: { type: 'string' },
    rationale: { type: 'string' },
    assumptions: { type: 'array', items: { type: 'string' } },
  },
} as const

const COMPACT_OVERRIDES: Partial<Record<AgentToolName, Record<string, unknown>>> = {
  composeDeck: {
    type: 'object',
    required: ['documentTitle', 'brief', 'slides'],
    properties: {
      documentTitle: { type: 'string' },
      brief: COMPACT_BRIEF_JSON_SCHEMA,
      slides: { type: 'array', minItems: 1, maxItems: 20, items: COMPACT_SLIDE_JSON_SCHEMA },
      transitions: { type: 'string', enum: ['fade', 'magic-move', 'none'] },
    },
  },
  recomposeSlide: {
    type: 'object',
    required: ['slideIndex', 'slide'],
    properties: {
      slideIndex: { type: 'integer', minimum: 0 },
      direction: { type: 'string', enum: ['editorial', 'vibrant', 'studio', 'botanical', 'technical', 'minimal'] },
      slide: COMPACT_SLIDE_JSON_SCHEMA,
    },
  },
}

const DECK_MODE_TOOLS: AgentToolName[] = [
  'getProjectContext',
  'getDesignGuidance',
  'requestDesignInput',
  'composeDeck',
  'recomposeSlide',
  'updateDesignSystem',
  'addSlide',
  'goToSlide',
  'deleteSlide',
  'setTransition',
  'optimizeMagicMove',
  'auditPresentationQuality',
  'generateSpeakerNotes',
]

const DIAGRAM_MODE_TOOLS: AgentToolName[] = [
  'getProjectContext',
  'generateDiagram',
  'patchDiagram',
  'addShapeElement',
  'addSectionElement',
  'addLineElement',
  'addTextElement',
  'updateElementText',
  'deleteElement',
  'setSlideBackground',
  'choreographFlow',
  'setLineFlow',
  'setTransition',
  'addSlide',
  'goToSlide',
]

const AUTO_CORE_TOOLS: AgentToolName[] = [
  'getProjectContext',
  'getDesignGuidance',
  'requestDesignInput',
  'composeDeck',
  'recomposeSlide',
  'updateDesignSystem',
  'generateDiagram',
  'patchDiagram',
  'addSlide',
  'goToSlide',
  'deleteSlide',
  'setSlideBackground',
  'addTextElement',
  'updateElementText',
  'addCodeElement',
  'updateCodeElement',
  'createCodeWalkthrough',
  'addChartElement',
  'addTableElement',
  'addShapeElement',
  'addSectionElement',
  'addLineElement',
  'deleteElement',
  'setTransition',
  'choreographFlow',
  'setLineFlow',
  'optimizeMagicMove',
  'auditPresentationQuality',
  'generateSpeakerNotes',
]

/** Tight tool subsets for rate-limited Groq on-demand models (stays well under 7k ITPM even with large prompts). */
const GROQ_DECK_TOOLS: AgentToolName[] = [
  'getProjectContext',
  'composeDeck',
  'generateDiagram',
  'addSlide',
  'addTextElement',
  'addCodeElement',
  'setTransition',
]

const GROQ_DIAGRAM_TOOLS: AgentToolName[] = [
  'getProjectContext',
  'generateDiagram',
  'patchDiagram',
  'addTextElement',
  'setLineFlow',
  'setTransition',
]

// Precompile every tool's JSON Schema ONCE at module initialization (0ms Zod conversion per request!)
const compiledToolCache = new Map<AgentToolName, ToolSet[string]>()

function getCompiledTool(name: AgentToolName): ToolSet[string] {
  const cached = compiledToolCache.get(name)
  if (cached) return cached

  const rawTool = agentToolSchemas[name] as { description?: string; inputSchema: z.ZodType }
  const overrideSchema = COMPACT_OVERRIDES[name]
  const rawJsonSchema = overrideSchema
    ? overrideSchema
    : (z.toJSONSchema(rawTool.inputSchema, { unrepresentable: 'any' }) as Record<string, unknown>)

  // Strip $schema boilerplate to keep wire payloads lean
  const { $schema: _ignored, ...cleanSchema } = rawJsonSchema

  const compiled: ToolSet[string] = {
    description: rawTool.description,
    inputSchema: jsonSchema(cleanSchema),
  }
  compiledToolCache.set(name, compiled)
  return compiled
}

/**
 * Returns a precompiled, compact ToolSet scoped to the active intent mode and provider.
 * Zero Zod-to-JSON-Schema work happens on the request path.
 */
export function buildChatTools(
  mode: ChatIntentMode,
  provider: ChatProviderKind,
  extraServerTools?: ToolSet,
): ToolSet {
  const names =
    provider === 'groq'
      ? mode === 'diagram'
        ? GROQ_DIAGRAM_TOOLS
        : GROQ_DECK_TOOLS
      : mode === 'deck'
        ? DECK_MODE_TOOLS
        : mode === 'diagram'
          ? DIAGRAM_MODE_TOOLS
          : AUTO_CORE_TOOLS

  const tools: ToolSet = {}
  for (const name of names) {
    if (name in agentToolSchemas) {
      tools[name] = getCompiledTool(name)
    }
  }

  // Only attach server media tools on providers with generous token limits
  if (extraServerTools && provider !== 'groq') {
    Object.assign(tools, extraServerTools)
  }

  return tools
}
