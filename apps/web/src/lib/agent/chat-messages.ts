import { convertToModelMessages, type UIMessage } from 'ai'

const MAX_FAILED_TOOL_INPUT_CHARS = 400

function compactFailedToolInputs(messages: UIMessage[]): UIMessage[] {
  return messages.map((msg) => {
    if (msg.role !== 'assistant' || !Array.isArray(msg.parts)) return msg
    let changed = false
    const nextParts = msg.parts.map((part) => {
      const p = part as Record<string, unknown>
      const isToolPart =
        typeof p.type === 'string' && (p.type.startsWith('tool-') || p.type === 'dynamic-tool')
      if (!isToolPart || !('input' in p) || p.input == null) return part

      const state = String(p.state ?? '')
      const output = p.output as Record<string, unknown> | undefined
      const isFailed =
        state === 'output-error' || (state === 'output-available' && output?.success === false)
      if (!isFailed) return part

      const serializedLen = (() => {
        try {
          return JSON.stringify(p.input).length
        } catch {
          return 0
        }
      })()
      if (serializedLen <= MAX_FAILED_TOOL_INPUT_CHARS) return part

      changed = true
      return {
        ...p,
        input: { _omittedFailedArgs: true },
      } as typeof part
    })
    return changed ? { ...msg, parts: nextParts } : msg
  })
}

export function prepareChatMessages(messages: UIMessage[]) {
  // Preserve completed results when continuing after a broken stream, and strip
  // oversized inputs from previously failed tool attempts so retries never blow
  // provider token budgets (especially Groq's 7k–8k ITPM limit).
  return convertToModelMessages(compactFailedToolInputs(messages), {
    ignoreIncompleteToolCalls: true,
  })
}
