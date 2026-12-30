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
   * Optional explicit platform OpenAI premium model ID (e.g. "gpt-4.1", "gpt-4.1-mini", or "gpt-5.4-mini")
   * via `process.env.AUTO_PREMIUM_MODEL`. Defaults to `gpt-4.1` when platform OpenAI is configured.
   * Claude is strictly BYOK-only and is never routed onto a platform key.
   */
  autoPremiumModel?: string
}

export interface AutoModelRouteResult {
  resolvedModel: string
  isAuto: boolean
  reason: string
}

const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b'
const DEFAULT_CHEAP_ANTHROPIC_MODEL = 'claude-haiku-5-5'
const DEFAULT_DESIGN_ANTHROPIC_MODEL = 'claude-sonnet-5-6'
const DEFAULT_BYOK_OPENAI_MODEL = 'gpt-4.1'

const LEGACY_MODEL_ALIASES: Record<string, string> = {
  'claude-3-5-sonnet': DEFAULT_CHEAP_ANTHROPIC_MODEL,
  'claude-sonnet-4-5-20250929': DEFAULT_DESIGN_ANTHROPIC_MODEL,
  'claude-opus-4-1-20250805': DEFAULT_DESIGN_ANTHROPIC_MODEL,
  'gpt-5': 'gpt-5.4',
  'gpt-4o': 'gpt-4.1-mini',
}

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
  if (!input.hasPlatformOpenAI) return null
  const configured = input.autoPremiumModel?.trim()
  if (configured && !configured.startsWith('claude')) {
    return configured
  }
  return DEFAULT_BYOK_OPENAI_MODEL
}

/**
 * Deterministic 0ms server-side router for the `Auto` model choice.
 *
 * Priority:
 * 1. User BYOK key (Anthropic -> OpenAI): cost-tiered to protect credits
 *    (Anthropic uses `claude-haiku-5-5` for quick edits and `claude-sonnet-5-6` for heavy decks/docs;
 *    OpenAI uses `gpt-4.1`).
 * 2. Task complexity & size check: attached docs, >6k chars, 6+ turns, `deck` mode,
 *    or multi-slide deck intent route to configured platform Premium model (when
 *    user has Premium `tokenBalance > 0`).
 * 3. Fast & Free Groq (`openai/gpt-oss-120b`): handles quick edits, short prompts,
 *    or graceful fallback when Premium quota is exhausted — never burns user Premium quota.
 */
export function resolveAutoModel(input: AutoModelRouteInput): AutoModelRouteResult {
  const requested = input.requestedModel.trim() || 'auto'
  if (requested !== 'auto') {
    const normalized = LEGACY_MODEL_ALIASES[requested] ?? requested
    return { resolvedModel: normalized, isAuto: false, reason: 'explicit' }
  }

  // Inspect payload size, attachments, thread depth, and task complexity (0ms)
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

  // 1. User BYOK keys always take precedence (cost-tiered so Claude credits last much longer)
  if (input.userHasAnthropicKey) {
    return {
      resolvedModel: needsPremium ? DEFAULT_DESIGN_ANTHROPIC_MODEL : DEFAULT_CHEAP_ANTHROPIC_MODEL,
      isAuto: true,
      reason: needsPremium ? 'byok-anthropic-heavy' : 'byok-anthropic',
    }
  }
  if (input.userHasOpenAIKey) {
    return { resolvedModel: DEFAULT_BYOK_OPENAI_MODEL, isAuto: true, reason: 'byok-openai' }
  }

  // 2. Route heavy decks / docs / long threads to platform Premium tier when quota allows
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
