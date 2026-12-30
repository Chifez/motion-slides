import type { StateCreator } from 'zustand'
import type { EditorState } from '@/store/editor-store'
import { getStorageItem, setStorageItem } from '@/lib/safe-storage'

export const CHAT_PANEL_MIN_WIDTH = 340
export const CHAT_PANEL_MAX_WIDTH = 560
export const CHAT_PANEL_DEFAULT_WIDTH = 384
const CHAT_PANEL_WIDTH_KEY = 'ms:copilot-width'
const CHAT_MODEL_KEY = 'ms:copilot-model'
const CHAT_COPILOT_MODE_KEY = 'ms:copilot-mode'
export const DEFAULT_COPILOT_MODEL = 'auto'

export type CopilotMode = 'auto' | 'deck' | 'diagram'

function normalizeCopilotMode(mode: string | null | undefined): CopilotMode {
  if (mode === 'deck' || mode === 'diagram') return mode
  return 'auto'
}

function readPersistedCopilotMode(): CopilotMode {
  return normalizeCopilotMode(getStorageItem(CHAT_COPILOT_MODE_KEY))
}

const VALID_COPILOT_MODELS = new Set([
  'auto',
  'claude-haiku-5-5',
  'claude-sonnet-5-6',
  'gpt-4.1-mini',
  'gpt-4.1',
  'gpt-5.4-mini',
  'gpt-5.4',
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-20b',
])

function normalizeCopilotModel(model: string): string {
  const trimmed = model.trim()
  if (!trimmed) return DEFAULT_COPILOT_MODEL
  if (trimmed.startsWith('ollama:') && trimmed.length > 'ollama:'.length) return trimmed
  if (!VALID_COPILOT_MODELS.has(trimmed)) return DEFAULT_COPILOT_MODEL
  return trimmed
}

function readPersistedCopilotModel(): string {
  const raw = getStorageItem(CHAT_MODEL_KEY)
  return raw ? normalizeCopilotModel(raw) : DEFAULT_COPILOT_MODEL
}

export function clampChatPanelWidth(width: number): number {
  return Math.min(CHAT_PANEL_MAX_WIDTH, Math.max(CHAT_PANEL_MIN_WIDTH, Math.round(width)))
}

function readPersistedChatPanelWidth(): number {
  const raw = getStorageItem(CHAT_PANEL_WIDTH_KEY)
  const parsed = raw ? Number(raw) : NaN
  return Number.isFinite(parsed) ? clampChatPanelWidth(parsed) : CHAT_PANEL_DEFAULT_WIDTH
}

// ─────────────────────────────────────────────────────────────────
// AISlice
//
// Responsible only for:
//  - Chat panel open/close state
//  - The selected model
//
// Note: The chat message history is owned by `useChat` (via @ai-sdk/react)
// for real-time streaming. If you need to persist conversation history
// across route changes you can mirror it here via `setPersistedMessages`.
// ─────────────────────────────────────────────────────────────────

export interface AISlice {
  /** Whether the AI Chat side panel is open */
  isChatOpen: boolean
  toggleChat: () => void
  setChatOpen: (open: boolean) => void

  /** Docked width of the Copilot rail in px (persisted on commit). */
  chatPanelWidth: number
  setChatPanelWidth: (width: number) => void
  commitChatPanelWidth: () => void

  /** True while the agent is generating or running tools (drives the toolbar indicator). */
  isAgentBusy: boolean
  setAgentBusy: (busy: boolean) => void

  /** The currently selected model ID */
  selectedModel: string
  setSelectedModel: (model: string) => void

  /** Copilot intent routing mode ('auto' | 'deck' | 'diagram') */
  copilotMode: CopilotMode
  setCopilotMode: (mode: CopilotMode) => void

  /** Currently active chat thread ID */
  activeThreadId: string | null
  setActiveThreadId: (id: string | null) => void

  /** Whether AI generation (slides, diagrams, themes) was performed on the current deck */
  hasAiGenerated: boolean
  setHasAiGenerated: (has: boolean) => void

  /** Whether the Deck Quality / Critic modal is open */
  isCriticModalOpen: boolean
  setIsCriticModalOpen: (open: boolean) => void
  openCriticModal: () => void
  closeCriticModal: () => void
}

export const createAISlice: StateCreator<EditorState, [], [], AISlice> = (set, get) => ({
  isChatOpen: false,
  toggleChat: () => set((s) => ({ isChatOpen: !s.isChatOpen })),
  setChatOpen: (open) => set({ isChatOpen: open }),

  chatPanelWidth: readPersistedChatPanelWidth(),
  setChatPanelWidth: (width) => set({ chatPanelWidth: clampChatPanelWidth(width) }),
  commitChatPanelWidth: () => setStorageItem(CHAT_PANEL_WIDTH_KEY, String(get().chatPanelWidth)),

  isAgentBusy: false,
  setAgentBusy: (busy) => set((s) => (s.isAgentBusy === busy ? s : { isAgentBusy: busy })),

  selectedModel: readPersistedCopilotModel(),
  setSelectedModel: (model) => {
    const normalized = normalizeCopilotModel(model)
    setStorageItem(CHAT_MODEL_KEY, normalized)
    set({ selectedModel: normalized })
  },

  copilotMode: readPersistedCopilotMode(),
  setCopilotMode: (mode) => {
    const normalized = normalizeCopilotMode(mode)
    setStorageItem(CHAT_COPILOT_MODE_KEY, normalized)
    set({ copilotMode: normalized })
  },

  activeThreadId: null,
  setActiveThreadId: (id) => set({ activeThreadId: id }),

  hasAiGenerated: false,
  setHasAiGenerated: (has: boolean) => set({ hasAiGenerated: has }),

  isCriticModalOpen: false,
  setIsCriticModalOpen: (open: boolean) => set({ isCriticModalOpen: open }),
  openCriticModal: () => set({ isCriticModalOpen: true }),
  closeCriticModal: () => set({ isCriticModalOpen: false }),
})
