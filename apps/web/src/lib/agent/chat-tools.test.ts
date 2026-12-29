import { describe, expect, it } from 'vitest'
import { buildChatTools } from './chat-tools'
import { applyAgentTool, stripNullToolArgs } from './tools'
import { ComposeDeckSchema } from './tools/design-tools'
import { createDefaultProject } from '@/store/defaults'

function serializedToolBytes(tools: ReturnType<typeof buildChatTools>): number {
  return Object.entries(tools).reduce((sum, [, tool]) => {
    const schema = (tool as { inputSchema?: { jsonSchema?: unknown } }).inputSchema?.jsonSchema
    return sum + JSON.stringify(schema ?? {}).length + (tool.description?.length ?? 0)
  }, 0)
}

describe('buildChatTools', () => {
  it('keeps total wire schema compact so Cloudflare Workers, Groq, and Ollama stay within limits', () => {
    const groqDeckBytes = serializedToolBytes(buildChatTools('auto', 'groq'))
    const ollamaDeckBytes = serializedToolBytes(buildChatTools('auto', 'ollama'))
    const groqDiagramBytes = serializedToolBytes(buildChatTools('diagram', 'groq'))
    const deckBytes = serializedToolBytes(buildChatTools('deck', 'openai'))
    const autoBytes = serializedToolBytes(buildChatTools('auto', 'openai'))

    // Previously 216,996 bytes (~54k tokens); keep strictly bounded
    expect(groqDeckBytes).toBeLessThan(14_000)
    expect(ollamaDeckBytes).toBe(groqDeckBytes)
    expect(groqDiagramBytes).toBeLessThan(10_000)
    expect(deckBytes).toBeLessThan(20_000)
    expect(autoBytes).toBeLessThan(45_000)
  })

  it('reuses cached precompiled tool objects across calls', () => {
    const first = buildChatTools('deck', 'openai')
    const second = buildChatTools('deck', 'openai')
    expect(first.composeDeck).toBe(second.composeDeck)
  })

  it('marks optional fields nullable for Groq/Ollama so null placeholders pass Groq schema validation', () => {
    const groqTools = buildChatTools('auto', 'groq')
    const schema = (groqTools.composeDeck as { inputSchema: { jsonSchema: Record<string, any> } }).inputSchema.jsonSchema
    const slideProps = schema.properties.slides.items.properties
    // Required fields stay non-nullable strings
    expect(slideProps.title.type).toBe('string')
    // Optional fields accept null (including enum optional fields)
    expect(slideProps.subtitle.type).toEqual(['string', 'null'])
    expect(slideProps.diagramDirection.type).toEqual(['string', 'null'])
    expect(slideProps.diagramDirection.enum).toContain(null)
    expect(slideProps.tables.items.properties.title.type).toEqual(['string', 'null'])
  })

  it('strips null optional fields before Zod ComposeDeckSchema parses them', () => {
    const rawFromGroq = {
      documentTitle: 'Null-Safe Deck',
      brief: {
        direction: 'technical',
        audience: 'Engineers',
        purpose: 'Verify null stripping',
        tone: 'Concise',
        rationale: 'Dark canvas',
        assumptions: null,
      },
      transitions: 'magic-move',
      slides: [
        {
          id: 'hero',
          title: 'Platform v2',
          layout: 'hero',
          subtitle: null,
          source: null,
        },
        {
          id: 'plugins',
          title: 'Plugins',
          layout: 'table',
          tables: [
            {
              title: null,
              variant: null,
              columns: [{ header: 'Plugin', align: null }, { header: 'Isolation', align: 'left' }],
              rows: [{ cells: ['Code Runner', 'Web Worker'] }],
            },
          ],
        },
      ],
    }

    const cleaned = stripNullToolArgs(rawFromGroq)
    expect(() => ComposeDeckSchema.parse(cleaned)).not.toThrow()
  })

  it('normalizes open-weight shorthand aliases (code, headers, string[][] rows, custom shapeType) in applyAgentTool', async () => {
    const project = createDefaultProject('Alias Test', true, 'u1', 'l1')
    const outcome = await applyAgentTool({ project, activeSlideIndex: 0 }, 'composeDeck', {
      documentTitle: 'Groq Shorthand Deck',
      brief: {
        direction: 'technical',
        audience: 'CTO',
        purpose: 'Test open-weight normalization',
        tone: 'Concise',
        rationale: 'Dark technical',
      },
      transitions: 'magic-move',
      slides: [
        { id: 'hero', title: 'Platform v2', subtitle: 'Overview', layout: 'hero' },
        {
          id: 'arch',
          title: 'Runtime Flow',
          layout: 'architecture',
          nodes: [
            { id: 'host', shapeType: 'sandbox', label: 'Core Host', layer: 'Runtime' },
            { id: 'db', shapeType: 'postgres-storage', label: 'Org Storage', layer: 'Data' },
          ],
          edges: [{ from: 'host', to: 'db', label: 'RLS Query', flowAnimation: 'pulse' }],
        },
        {
          id: 'code',
          title: 'SDK Contract',
          layout: 'code',
          codeBlocks: [{ title: 'plugin.ts', language: 'typescript', code: 'export const ok = true\nexport const id = "demo"' }],
        },
        {
          id: 'tbl',
          title: 'Plugins',
          layout: 'table',
          tables: [
            {
              headers: ['Plugin', 'Surface'],
              rows: [
                ['Code Runner', 'Exercise'],
                ['Banner', 'LMS'],
              ],
            },
          ],
        },
        {
          id: 'cards',
          title: 'Capabilities',
          layout: 'bento',
          items: [
            { title: 'Isolation', description: 'Sandboxed iframes' },
            { title: 'Speed', description: 'Sub-second load' },
            { title: 'Security', description: 'Org-scoped RLS' },
          ],
        },
        {
          id: 'metrics-chart',
          title: 'Latency Breakdown',
          layout: 'chart',
          charts: [
            {
              title: 'P95 ms',
              type: 'bar',
              values: [
                { name: 'Cold', value: 42 },
                { name: 'Warm', value: 8 },
              ],
            },
          ],
        },
      ],
    })
    expect(outcome.result.success).toBe(true)
    expect(outcome.project.slides).toHaveLength(6)
  })

  it('matches Zod ComposeDeckSchema keys for architecture, code, table, and chart slides', () => {
    const sample = {
      documentTitle: 'Parity Test Deck',
      brief: {
        direction: 'technical',
        audience: 'Engineers',
        purpose: 'Verify compact wire schema matches Zod',
        tone: 'Concise',
        rationale: 'Technical dark canvas',
      },
      transitions: 'magic-move',
      slides: [
        {
          id: 'arch-slide',
          title: 'Runtime Flow',
          layout: 'architecture',
          sections: [{ label: 'Edge', layer: 'Edge' }],
          nodes: [
            { id: 'n1', shapeType: 'client', label: 'Browser', layer: 'Edge' },
            { id: 'n2', shapeType: 'server', label: 'API', layer: 'Edge' },
          ],
          edges: [{ from: 'n1', to: 'n2', label: 'HTTPS', style: 'dashed', flowAnimation: 'packet' }],
        },
        {
          id: 'code-slide',
          title: 'Edge CSP',
          layout: 'code',
          codeBlocks: [{ title: 'plugin-assets.ts', language: 'typescript', value: 'export const ok = true' }],
        },
        {
          id: 'table-slide',
          title: 'Quotas',
          layout: 'table',
          tables: [
            {
              title: 'Limits',
              columns: [{ header: 'Layer' }, { header: 'Cap' }],
              rows: [{ cells: ['RPC', '64 KB'] }],
            },
          ],
        },
        {
          id: 'chart-slide',
          title: 'Surface',
          layout: 'chart',
          charts: [
            {
              title: 'Counts',
              chartType: 'bar',
              data: [{ label: 'Active', value: 21 }, { label: 'Deferred', value: 9 }],
            },
          ],
        },
      ],
    }
    expect(() => ComposeDeckSchema.parse(sample)).not.toThrow()
  })

  it('auto-heals items[].content without heading, verbose subtitles, and multiple codeBlocks on one slide', async () => {
    const project = createDefaultProject('PDF Deck Test', true, 'u1', 'l1')
    const outcome = await applyAgentTool({ project, activeSlideIndex: 0 }, 'composeDeck', {
      documentTitle: 'Migration Guide',
      brief: {
        direction: 'technical',
        audience: 'Engineers',
        purpose: 'Summarize PDF upload guide',
        tone: 'Concise',
        rationale: 'Dark technical',
      },
      transitions: 'magic-move',
      slides: [
        {
          id: 'overview',
          title: 'Upload Guide',
          subtitle: 'A very long subtitle describing every single aspect of migrating repositories from GitHub and GitLab through the automated archive API pipeline without missing any details.',
          layout: 'hero',
        },
        {
          id: 'capabilities',
          title: 'Core Capabilities',
          layout: 'bento',
          items: [
            { type: 'text', content: 'GitHub Export: Stream repository archives via REST API.' },
            { type: 'text', content: 'GitLab Export: Schedule and download tarball bundles.' },
            { type: 'text', content: 'Secure Upload: Signed HTTPS upload with checksum validation.' },
          ],
        },
        {
          id: 'getting-started',
          title: 'Getting Started',
          layout: 'code',
          codeBlocks: [
            { title: 'GitHub Export', language: 'bash', value: 'curl -X POST https://api.github.com/orgs/demo/migrations' },
            { title: 'GitLab Export', language: 'bash', value: 'curl -X POST https://gitlab.com/api/v4/projects/1/export' },
          ],
        },
      ],
    })

    expect(outcome.result.success, JSON.stringify(outcome.result)).toBe(true)
    expect(outcome.project.slides).toHaveLength(3)
    const codeSlide = outcome.project.slides[2]
    expect(codeSlide.elements.filter((el) => el.type === 'code')).toHaveLength(1)
  })

  it('auto-maps item-count layout mismatches (statement/split/section with items -> bento/split) and strips technical kicker', async () => {
    const project = createDefaultProject('Layout Auto-Map Test', true, 'u1', 'l1')
    const outcome = await applyAgentTool({ project, activeSlideIndex: 0 }, 'composeDeck', {
      documentTitle: 'Coding Pilot',
      brief: {
        direction: 'technical',
        audience: 'Engineers',
        purpose: 'Test layout auto-mapping',
        tone: 'Concise',
        rationale: 'Dark technical',
      },
      transitions: 'magic-move',
      slides: [
        {
          id: 'caps-3',
          title: 'Core Capabilities',
          layout: 'statement',
          items: [
            { heading: 'GitHub Export', body: 'Stream org archives via REST API.' },
            { heading: 'GitLab Export', body: 'Download project export tarballs.' },
            { heading: 'Signed Upload', body: 'Transfer archives via presigned URLs.' },
          ],
        },
        {
          id: 'caps-2',
          title: 'Two Modes',
          layout: 'section',
          items: [
            { heading: 'Automated', body: 'Schedule export jobs via API.' },
            { heading: 'Manual', body: 'Upload archives through CLI.' },
          ],
        },
        {
          id: 'code-kicker',
          title: 'Quickstart',
          kicker: 'CLI EXAMPLE',
          layout: 'code',
          codeBlocks: [{ title: 'upload.sh', language: 'bash', value: 'curl -X POST https://example.com/upload' }],
        },
      ],
    })

    expect(outcome.result.success, JSON.stringify(outcome.result)).toBe(true)
    expect(outcome.project.slides).toHaveLength(3)
    expect(outcome.project.slides[0].design?.layout).toBe('bento')
    expect(outcome.project.slides[1].design?.layout).toBe('split')
  })
})
