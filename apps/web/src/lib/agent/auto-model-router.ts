export type CopilotIntentMode = 'auto' | 'deck' | 'diagram'

export interface AutoModelRouteInput {
  requestedModel: string
  requestedMode: CopilotIntentMode
  rawMessages: unknown[]
  userHasAnthropicKey: boolean
  userHasOpenAIKey: boolean
  hasPlatformOpenAI: boolean
  hasPlatformAnthropic: boolean
  hasGroq: boolean
  tokenBalance: number
  quotaBypassed: boolean
  /**
   * Optional explicit platform premium model ID (e.g. "gpt-4.1" or "claude-sonnet-4-5-20250929")
   * enabled via `process.env.AUTO_PREMIUM_MODEL` once platform billing credits are funded.
   * When unset, `Auto` prefers Groq on the platform tier so an unfunded OpenAI key never breaks prod.
   */
  autoPremiumModel?: string
}

export interface AutoModelRouteResult {
  resolvedModel: string
  isAuto: boolean
  reason: string
}

const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b'
const DEFAULT_BYOK_ANTHROPIC_MODEL = 'claude-sonnet-4-5-20250929'
const DEFAULT_BYOK_OPENAI_MODEL = 'gpt-4.1'

const HEAVY_PROMPT_CHAR_THRESHOLD = 6_000
const DEEP_THREAD_MESSAGE_THRESHOLD = 6
const HEAVY_DECK_INTENT_REGEX =
  /\b(?:(?:[5-9]|[1-9]\d)\s*-?\s*slides?|pitch\s+deck|full\s+(?:architecture\s+)?(?:deck|presentation)|comprehensive\s+(?:deck|presentation)|redesign\s+(?:the\s+)?(?:entire|whole)\s+deck)\b/i

function extractMessageText(message: unknown): string {
  if (!message || typeof message !== 'object') return ''
  const rec = message as { content?: unknown; parts?: unknown }
  if (typeof rec.content === 'string') return rec.content
  if (Array.isArray(rec.parts)) {
    return rec.parts
      .map((part) => {
        if (!part || typeof part !== 'object') return ''
        const p = part as { type?: unknown; text?: unknown }
        return p.type === 'text' && typeof p.text === 'string' ? p.text : ''
      })
      .join('\n')
  }
  return ''
}

function getLatestUserText(rawMessages: unknown[]): string {
  for (let i = rawMessages.length - 1; i >= 0; i--) {
    const msg = rawMessages[i]
    if (msg && typeof msg === 'object' && (msg as { role?: unknown }).role === 'user') {
      return extractMessageText(msg)
    }
  }
  return ''
}

function resolveConfiguredPremiumModel(input: AutoModelRouteInput): string | null {
  const configured = input.autoPremiumModel?.trim()
  if (configured) {
    if (configured.startsWith('claude') && input.hasPlatformAnthropic) return configured
    if (!configured.startsWith('claude') && input.hasPlatformOpenAI) return configured
  }
  // If Groq isn't configured at all, fall back to whichever platform frontier key exists
  if (!input.hasGroq) {
    if (input.hasPlatformAnthropic) return DEFAULT_BYOK_ANTHROPIC_MODEL
    if (input.hasPlatformOpenAI) return DEFAULT_BYOK_OPENAI_MODEL
  }
  return null
}

/**
 * Deterministic 0ms server-side router for the `Auto` model choice.
 *
 * Priority:
 * 1. User BYOK key (Anthropic -> OpenAI): always highest quality, $0 platform cost.
 * 2. Task complexity & size check: attached docs, >6k chars, 6+ turns, `deck` mode,
 *    or multi-slide deck intent route to configured platform Premium model (when
 *    `AUTO_PREMIUM_MODEL` is enabled and user has Premium `tokenBalance > 0`).
 * 3. Fast & Free Groq (`openai/gpt-oss-120b`): handles quick edits, short prompts,
 *    or graceful fallback when Premium quota is exhausted — never burns user Premium quota.
 */
export function resolveAutoModel(input: AutoModelRouteInput): AutoModelRouteResult {
  const requested = input.requestedModel.trim() || 'auto'
  if (requested !== 'auto') {
    const normalized = requested === 'claude-3-5-sonnet' ? DEFAULT_BYOK_ANTHROPIC_MODEL : requested
    return { resolvedModel: normalized, isAuto: false, reason: 'explicit' }
  }

  // 1. User BYOK keys always take precedence (unlimited, best design quality)
  if (input.userHasAnthropicKey) {
    return { resolvedModel: DEFAULT_BYOK_ANTHROPIC_MODEL, isAuto: true, reason: 'byok-anthropic' }
  }
  if (input.userHasOpenAIKey) {
    return { resolvedModel: DEFAULT_BYOK_OPENAI_MODEL, isAuto: true, reason: 'byok-openai' }
  }

  // 2. Inspect payload size, attachments, thread depth, and task complexity (0ms)
  const allTexts = input.rawMessages.map(extractMessageText)
  const totalChars = allTexts.reduce((sum, text) => sum + text.length, 0)
  const latestUserText = getLatestUserText(input.rawMessages)
  const hasAttachedDocument = allTexts.some((text) => text.includes('<document name='))
  const isHeavyDeckIntent =
    input.requestedMode === 'deck' || HEAVY_DECK_INTENT_REGEX.test(latestUserText)
  const needsPremium =
    hasAttachedDocument ||
    totalChars > HEAVY_PROMPT_CHAR_THRESHOLD ||
    input.rawMessages.length >= DEEP_THREAD_MESSAGE_THRESHOLD ||
    isHeavyDeckIntent

  const hasPremiumQuota = input.quotaBypassed || input.tokenBalance > 0
  const platformPremiumModel = resolveConfiguredPremiumModel(input)

  if (needsPremium && hasPremiumQuota && platformPremiumModel) {
    const reason = hasAttachedDocument
      ? 'premium-document'
      : totalChars > HEAVY_PROMPT_CHAR_THRESHOLD || input.rawMessages.length >= DEEP_THREAD_MESSAGE_THRESHOLD
        ? 'premium-long-context'
        : 'premium-deck'
    return { resolvedModel: platformPremiumModel, isAuto: true, reason }
  }

  // 3. Fast & free Groq tier (quick edits, short prompts, or graceful quota step-down)
  if (input.hasGroq) {
    const reason = needsPremium && !hasPremiumQuota
      ? 'groq-quota-fallback'
      : needsPremium
        ? 'groq-platform-default'
        : 'groq-fast-edit'
    return { resolvedModel: DEFAULT_GROQ_MODEL, isAuto: true, reason }
  }

  // 4. Last-resort platform frontier fallback when Groq is not configured
  if (platformPremiumModel) {
    return { resolvedModel: platformPremiumModel, isAuto: true, reason: 'platform-fallback' }
  }

  return { resolvedModel: DEFAULT_GROQ_MODEL, isAuto: true, reason: 'ollama-fallback' }
}
