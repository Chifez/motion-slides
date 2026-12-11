import { DefaultChatTransport } from 'ai'
import type { CopilotMode } from '@/store/slices/ai-slice'

/** Resolve the current selection on every request, including automatic tool follow-ups. */
export function createAgentChatTransport(
  getModel: () => string,
  fetch?: typeof globalThis.fetch,
  getProjectId?: () => string | null,
  getMode?: () => CopilotMode,
) {
  return new DefaultChatTransport({
    body: () => ({
      model: getModel(),
      projectId: getProjectId?.() ?? undefined,
      mode: getMode?.() ?? 'auto',
    }),
    ...(fetch ? { fetch } : {}),
  })
}
