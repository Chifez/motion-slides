import { convertToModelMessages, type UIMessage } from 'ai'

const MAX_HISTORICAL_TOOL_INPUT_CHARS = 400

/**
 * Strips oversized serialized `input` objects from already-completed or failed tool calls
 * (e.g. multi-KB `composeDeck` / `generateDiagram` payloads) on subsequent turns while
 * keeping the tool's `output` summary/error intact. This keeps wrap-up and retry requests
 * tiny so Cloudflare Workers and rate-limited providers never hit payload/CPU ceilings.
 */
export function compactHistoricalToolInputs(messages: UIMessage[]): UIMessage[] {
  return messages.map((msg) => {
    if (msg.role !== 'assistant' || !Array.isArray(msg.parts)) return msg
    let changed = false
    const nextParts = msg.parts.map((part) => {
      const p = part as Record<string, unknown>
      const isToolPart =
        typeof p.type === 'string' && (p.type.startsWith('tool-') || p.type === 'dynamic-tool')
      if (!isToolPart || !('input' in p) || p.input == null) return part

      const state = String(p.state ?? '')
      const isFinished = state === 'output-error' || state === 'output-available'
      if (!isFinished) return part

      const serializedLen = (() => {
        try {
          return JSON.stringify(p.input).length
        } catch {
          return 0
        }
      })()
      if (serializedLen <= MAX_HISTORICAL_TOOL_INPUT_CHARS) return part

      changed = true
      return {
        ...p,
        input: { _omittedArgs: true },
      } as typeof part
    })
    return changed ? { ...msg, parts: nextParts } : msg
  })
}

export function prepareChatMessages(messages: UIMessage[]) {
  // Preserve completed results when continuing after a broken stream, and strip
  // oversized inputs from finished/failed tool attempts so wrap-ups and retries stay fast and lean.
  return convertToModelMessages(compactHistoricalToolInputs(messages), {
    ignoreIncompleteToolCalls: true,
  })
}
