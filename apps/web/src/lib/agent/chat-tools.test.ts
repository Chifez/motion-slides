import { describe, expect, it } from 'vitest'
import { buildChatTools } from './chat-tools'
import { ComposeDeckSchema } from './tools/design-tools'

function serializedToolBytes(tools: ReturnType<typeof buildChatTools>): number {
  return Object.entries(tools).reduce((sum, [, tool]) => {
    const schema = (tool as { inputSchema?: { jsonSchema?: unknown } }).inputSchema?.jsonSchema
    return sum + JSON.stringify(schema ?? {}).length + (tool.description?.length ?? 0)
  }, 0)
}

describe('buildChatTools', () => {
  it('keeps total wire schema compact so Cloudflare Workers and Groq stay within limits', () => {
    const groqDeckBytes = serializedToolBytes(buildChatTools('auto', 'groq'))
    const groqDiagramBytes = serializedToolBytes(buildChatTools('diagram', 'groq'))
    const deckBytes = serializedToolBytes(buildChatTools('deck', 'openai'))
    const autoBytes = serializedToolBytes(buildChatTools('auto', 'openai'))

    // Previously 216,996 bytes (~54k tokens); keep strictly bounded
    expect(groqDeckBytes).toBeLessThan(16_000)
    expect(groqDiagramBytes).toBeLessThan(10_000)
    expect(deckBytes).toBeLessThan(20_000)
    expect(autoBytes).toBeLessThan(45_000)
  })

  it('reuses cached precompiled tool objects across calls', () => {
    const first = buildChatTools('deck', 'openai')
    const second = buildChatTools('deck', 'openai')
    expect(first.composeDeck).toBe(second.composeDeck)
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
})
