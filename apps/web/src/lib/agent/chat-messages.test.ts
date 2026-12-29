import { describe, expect, it } from 'vitest'
import type { UIMessage } from 'ai'
import { compactHistoricalToolInputs } from './chat-messages'

describe('compactHistoricalToolInputs', () => {
  it('compacts oversized inputs for both completed and failed tool calls while preserving outputs', () => {
    const hugeArgs = { slides: Array.from({ length: 10 }, (_, i) => ({ id: `s-${i}`, title: 'A'.repeat(80) })) }
    const messages = [
      {
        id: 'm1',
        role: 'assistant',
        parts: [
          {
            type: 'tool-composeDeck',
            toolCallId: 'c1',
            state: 'output-available',
            input: hugeArgs,
            output: { success: true, summary: 'Composed 4 slides' },
          },
          {
            type: 'tool-composeDeck',
            toolCallId: 'c2',
            state: 'output-error',
            input: hugeArgs,
            errorText: 'Validation failed',
          },
          {
            type: 'tool-getProjectContext',
            toolCallId: 'c3',
            state: 'output-available',
            input: { slideIndex: 0 },
            output: { success: true },
          },
        ],
      },
    ] as unknown as UIMessage[]

    const compacted = compactHistoricalToolInputs(messages)
    const parts = compacted[0].parts as Array<Record<string, unknown>>

    expect(parts[0].input).toEqual({ _omittedArgs: true })
    expect(parts[0].output).toEqual({ success: true, summary: 'Composed 4 slides' })
    expect(parts[1].input).toEqual({ _omittedArgs: true })
    expect(parts[1].errorText).toBe('Validation failed')
    // Small inputs stay intact
    expect(parts[2].input).toEqual({ slideIndex: 0 })
  })
})
