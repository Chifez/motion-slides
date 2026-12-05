import { convertToModelMessages, type UIMessage } from 'ai'

export function prepareChatMessages(messages: UIMessage[]) {
  // Preserve completed results when continuing after a broken stream. Incomplete
  // tool arguments are neither executable requests nor fabricated tool results.
  return convertToModelMessages(messages, { ignoreIncompleteToolCalls: true })
}
