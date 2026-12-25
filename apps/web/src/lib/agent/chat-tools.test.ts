import { describe, expect, it } from 'vitest'
import { buildChatTools } from './chat-tools'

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
    expect(groqDeckBytes).toBeLessThan(15_000)
    expect(groqDiagramBytes).toBeLessThan(10_000)
    expect(deckBytes).toBeLessThan(20_000)
    expect(autoBytes).toBeLessThan(45_000)
  })

  it('reuses cached precompiled tool objects across calls', () => {
    const first = buildChatTools('deck', 'openai')
    const second = buildChatTools('deck', 'openai')
    expect(first.composeDeck).toBe(second.composeDeck)
  })
})
