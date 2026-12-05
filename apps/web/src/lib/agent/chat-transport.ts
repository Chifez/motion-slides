import { DefaultChatTransport } from 'ai'

/** Resolve the current selection on every request, including automatic tool follow-ups. */
export function createAgentChatTransport(getModel: () => string, fetch?: typeof globalThis.fetch) {
  return new DefaultChatTransport({ body: () => ({ model: getModel() }), ...(fetch ? { fetch } : {}) })
}
