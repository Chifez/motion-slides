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
        properties: {
          heading: { type: 'string' },
          title: { type: 'string', description: 'Alias for heading; prefer heading.' },
          body: { type: 'string' },
          description: { type: 'string', description: 'Alias for body; prefer body.' },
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

/**
 * Lean slide schema specifically tuned for Groq / Ollama open-weight models.
 * Trims rare layouts and optional fields that cause `qwen/qwen3.8-27b` repetition loops
 * and keeps request input tokens well under Groq's 7,000 ITPM free-tier ceiling.
 */
const COMPACT_OPEN_SOURCE_SLIDE_JSON_SCHEMA = {
  type: 'object',
  required: ['id', 'title', 'layout'],
  properties: {
    id: { type: 'string', description: 'Stable kebab-case slide ID.' },
    title: { type: 'string', description: 'Concise slide title (max 120 chars).' },
    layout: {
      type: 'string',
      enum: [
        'hero', 'section', 'statement', 'split', 'bento', 'roadmap', 'metric',
        'architecture', 'chart', 'table', 'code', 'closing',
      ],
    },
    subtitle: { type: 'string' },
    items: {
      type: 'array',
      maxItems: 5,
      items: {
        type: 'object',
        properties: {
          heading: { type: 'string' },
          title: { type: 'string', description: 'Alias for heading; prefer heading.' },
          body: { type: 'string' },
          description: { type: 'string', description: 'Alias for body; prefer body.' },
          value: { type: 'string' },
          source: { type: 'string' },
          featured: { type: 'boolean' },
        },
      },
    },
    diagramDirection: { type: 'string', enum: ['LR', 'TB', 'RL', 'BT'] },
    sections: {
      type: 'array',
      description: 'Trust/VPC boundary containers for architecture slides.',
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
      description: 'Architecture nodes (3–6 focused nodes; id, shapeType, label required).',
      items: {
        type: 'object',
        required: ['id', 'label'],
        properties: {
          id: { type: 'string' },
          shapeType: {
            type: 'string',
            description: 'One of: rectangle, rounded-rectangle, server, database, cloud, client, user, queue, bucket, document, circle, diamond, hexagon.',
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
          style: { type: 'string', description: 'solid, dashed, or dotted.' },
          flowAnimation: { type: 'string', description: 'none, forward, reverse, packet, or dash-and-packet.' },
        },
      },
    },
    charts: {
      type: 'array',
      items: {
        type: 'object',
        required: ['title'],
        properties: {
          title: { type: 'string' },
          chartType: { type: 'string', description: 'bar, line, pie, or area.' },
          type: { type: 'string', description: 'Alias for chartType; prefer chartType.' },
          unit: { type: 'string' },
          data: {
            type: 'array',
            minItems: 2,
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                name: { type: 'string', description: 'Alias for label; prefer label.' },
                value: { type: 'number' },
              },
            },
          },
          values: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                name: { type: 'string' },
                value: { type: 'number' },
              },
            },
            description: 'Alias for data; prefer data.',
          },
        },
      },
    },
    tables: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          variant: { type: 'string', description: 'bordered, striped, or minimal.' },
          columns: {
            type: 'array',
            minItems: 1,
            items: {
              anyOf: [
                { type: 'string' },
                {
                  type: 'object',
                  required: ['header'],
                  properties: {
                    header: { type: 'string' },
                    align: { type: 'string', description: 'left, center, or right.' },
                  },
                },
              ],
            },
          },
          headers: {
            type: 'array',
            items: { type: 'string' },
            description: 'Alias for columns; prefer columns: [{header}].',
          },
          rows: {
            type: 'array',
            minItems: 1,
            items: {
              anyOf: [
                { type: 'array', items: { type: 'string' } },
                {
                  type: 'object',
                  required: ['cells'],
                  properties: {
                    cells: { type: 'array', items: { type: 'string' } },
                  },
                },
              ],
            },
          },
        },
      },
    },
    codeBlocks: {
      type: 'array',
      items: {
        type: 'object',
        required: ['title', 'language'],
        properties: {
          title: { type: 'string' },
          language: { type: 'string' },
          value: {
            anyOf: [
              { type: 'string' },
              { type: 'array', items: { type: 'string' } },
            ],
            description: 'Short multi-line code snippet (4–10 lines, <= 65 chars per line; string or array of lines).',
          },
          code: {
            anyOf: [
              { type: 'string' },
              { type: 'array', items: { type: 'string' } },
            ],
            description: 'Alias for value; prefer value.',
          },
          caption: { type: 'string' },
          highlightLines: { type: 'array', items: { type: 'integer' } },
        },
      },
    },
    source: { type: 'string' },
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

const OPEN_SOURCE_OVERRIDES: Partial<Record<AgentToolName, Record<string, unknown>>> = {
  composeDeck: {
    type: 'object',
    required: ['documentTitle', 'brief', 'slides'],
    properties: {
      documentTitle: { type: 'string' },
      brief: COMPACT_BRIEF_JSON_SCHEMA,
      slides: { type: 'array', minItems: 1, maxItems: 12, items: COMPACT_OPEN_SOURCE_SLIDE_JSON_SCHEMA },
      transitions: { type: 'string', enum: ['fade', 'magic-move', 'none'] },
    },
  },
}

/**
 * Widens every non-required property in a JSON Schema to also allow `null`.
 * Groq runs a strict server-side JSON Schema validator on tool calls before returning
 * them to the app, and `openai/gpt-oss-120b` frequently outputs `null` for unused
 * optional fields (e.g. `"kicker": null`, `"title": null`). Accepting `null` at the
 * wire schema layer (and stripping it in `applyAgentTool`) eliminates `tool_use_failed`.
 */
export function makeOptionalPropsNullable(node: unknown, isOptional = false): unknown {
  if (Array.isArray(node)) {
    return node.map((item) => makeOptionalPropsNullable(item, false))
  }
  if (!node || typeof node !== 'object') return node

  const src = node as Record<string, unknown>
  const out: Record<string, unknown> = { ...src }

  if (out.properties && typeof out.properties === 'object') {
    const requiredSet = new Set(Array.isArray(out.required) ? out.required.filter((k): k is string => typeof k === 'string') : [])
    const nextProps: Record<string, unknown> = {}
    for (const [key, propSchema] of Object.entries(out.properties as Record<string, unknown>)) {
      nextProps[key] = makeOptionalPropsNullable(propSchema, !requiredSet.has(key))
    }
    out.properties = nextProps
  }

  if (out.items) {
    out.items = makeOptionalPropsNullable(out.items, false)
  }
  if (Array.isArray(out.anyOf)) {
    out.anyOf = out.anyOf.map((branch) => makeOptionalPropsNullable(branch, false))
  }
  if (Array.isArray(out.oneOf)) {
    out.oneOf = out.oneOf.map((branch) => makeOptionalPropsNullable(branch, false))
  }

  if (isOptional) {
    if (typeof out.type === 'string' && out.type !== 'null') {
      out.type = [out.type, 'null']
    } else if (Array.isArray(out.type) && !out.type.includes('null')) {
      out.type = [...out.type, 'null']
    } else if (!out.type && Array.isArray(out.anyOf)) {
      const hasNull = out.anyOf.some((branch) => branch && typeof branch === 'object' && (branch as Record<string, unknown>).type === 'null')
      if (!hasNull) out.anyOf = [...out.anyOf, { type: 'null' }]
    }
    if (Array.isArray(out.enum) && !out.enum.includes(null)) {
      out.enum = [...out.enum, null]
    }
  }

  return out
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
const compiledOpenSourceToolCache = new Map<AgentToolName, ToolSet[string]>()

function getCompiledTool(name: AgentToolName, openSource: boolean): ToolSet[string] {
  const cache = openSource ? compiledOpenSourceToolCache : compiledToolCache
  const cached = cache.get(name)
  if (cached) return cached

  const rawTool = agentToolSchemas[name] as { description?: string; inputSchema: z.ZodType }
  const overrideSchema = openSource
    ? (OPEN_SOURCE_OVERRIDES[name] ?? COMPACT_OVERRIDES[name])
    : COMPACT_OVERRIDES[name]
  const rawJsonSchema = overrideSchema
    ? overrideSchema
    : (z.toJSONSchema(rawTool.inputSchema, { unrepresentable: 'any' }) as Record<string, unknown>)

  // Strip $schema boilerplate to keep wire payloads lean
  const { $schema: _ignored, ...cleanSchema } = rawJsonSchema
  const finalSchema = openSource
    ? (makeOptionalPropsNullable(cleanSchema, false) as Record<string, unknown>)
    : cleanSchema

  const compiled: ToolSet[string] = {
    description: rawTool.description,
    inputSchema: jsonSchema(finalSchema),
  }
  cache.set(name, compiled)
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
  const isOpenSource = provider === 'groq' || provider === 'ollama'
  const names =
    isOpenSource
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
      tools[name] = getCompiledTool(name, isOpenSource)
    }
  }

  // Only attach server media tools on providers with generous token limits
  if (extraServerTools && !isOpenSource) {
    Object.assign(tools, extraServerTools)
  }

  return tools
}
