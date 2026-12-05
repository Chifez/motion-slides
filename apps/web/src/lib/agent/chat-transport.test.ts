import { describe, expect, it, vi } from 'vitest'
import type { UIMessage } from 'ai'
import { createAgentChatTransport } from './chat-transport'
import { prepareChatMessages } from './chat-messages'

describe('agent request continuity', () => {
  it('sends the currently selected model on initial requests and automatic follow-ups', async () => {
    const bodies: Array<{ model: string; messages: UIMessage[] }> = []
    const fetch = vi.fn<typeof globalThis.fetch>(async (_url, init) => {
      bodies.push(JSON.parse(init!.body as string))
      return new Response('data: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } })
    })
    let model = 'gpt-4o'
    const transport = createAgentChatTransport(() => model, fetch)
    const options = { chatId: 'thread', trigger: 'submit-message' as const, messageId: undefined, abortSignal: undefined, messages: [] }
    await transport.sendMessages(options)
    model = 'claude-test-model'
    await transport.sendMessages(options)
    expect(bodies.map(body => body.model)).toEqual(['gpt-4o', 'claude-test-model'])
  })

  it('keeps completed mutation results and the answered brief while excluding interrupted arguments', async () => {
    const messages: UIMessage[] = [{ id: 'm', role: 'assistant', parts: [
      { type: 'tool-composeDeck', toolCallId: 'done', state: 'output-available', input: { documentTitle: 'Existing result' }, output: { success: true, slideCount: 4 } },
      { type: 'tool-requestDesignInput', toolCallId: 'answer', state: 'output-available', input: { question: 'Style?', options: ['Light', 'Dark'] }, output: { success: true, status: 'answered', answer: 'Light' } },
      { type: 'tool-composeDeck', toolCallId: 'partial', state: 'input-streaming', input: { documentTitle: 'Unfinished' } },
    ] }, { id: 'u', role: 'user', parts: [{ type: 'text', text: 'Continue from the current state.' }] }]
    const converted = await prepareChatMessages(messages)
    const serialized = JSON.stringify(converted)
    expect(serialized).toContain('Existing result')
    expect(serialized).toContain('slideCount')
    expect(serialized).toContain('Light')
    expect(serialized).not.toContain('Unfinished')
    expect(serialized).not.toContain('partial')
    expect(converted.at(-1)?.role).toBe('user')
  })
})
