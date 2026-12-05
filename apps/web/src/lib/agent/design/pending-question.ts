import type { UIMessage } from 'ai'
import { DesignQuestionSchema, type DesignQuestion } from './brief'

/** Derive waiting state from persisted messages so reopening a thread keeps the question. */
export function pendingDesignQuestions(messages: UIMessage[]): Array<DesignQuestion & { toolCallId: string }> {
  const last = messages.at(-1)
  if (last?.role !== 'assistant') return []
  return last.parts.flatMap(part => {
    if (part.type !== 'tool-requestDesignInput' && !(part.type === 'dynamic-tool' && part.toolName === 'requestDesignInput')) return []
    if (part.state !== 'input-available') return []
    const parsed = DesignQuestionSchema.safeParse(part.input)
    return parsed.success ? [{ ...parsed.data, toolCallId: part.toolCallId }] : []
  })
}
