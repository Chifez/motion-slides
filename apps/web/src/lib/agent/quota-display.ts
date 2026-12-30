export interface UserQuotaInfo {
  tokenQuota: number
  tokenBalance: number
  hasOpenAIKey: boolean
  hasAnthropicKey: boolean
}

export type QuotaTone = 'muted' | 'accent' | 'warning' | 'danger' | 'unlimited'

export interface QuotaDisplayState {
  /** Compact inline label shown beside "Editing slide N" */
  footerLabel: string
  /** Full hover title explaining current quota status */
  tooltip: string
  /** Visual emphasis tone */
  tone: QuotaTone
  /** Remaining percentage (0-100) for the dropdown progress bar */
  percentRemaining: number
  /** Whether the user is currently bypassing platform quota via BYOK */
  isBYOKActive: boolean
  /** Formatted remaining / total strings for the dropdown bar */
  formattedBalance: string
  formattedQuota: string
  /** One-line subtitle inside the model dropdown quota block */
  dropdownHint: string
}

export function formatCompactTokens(tokens: number): string {
  const safe = Math.max(0, Math.round(tokens))
  if (safe >= 1_000_000) {
    const val = safe / 1_000_000
    return `${val >= 10 ? Math.round(val) : Number(val.toFixed(1))}M`
  }
  if (safe >= 1_000) {
    const val = safe / 1_000
    return `${val >= 100 ? Math.round(val) : Number(val.toFixed(1))}k`
  }
  return String(safe)
}

export function getQuotaDisplayState(
  quota: UserQuotaInfo,
  activeModel: { id: string; provider: 'auto' | 'cloud' | 'byok' | 'local' | 'ollama' },
): QuotaDisplayState {
  const safeQuota = Math.max(1, quota.tokenQuota)
  const safeBalance = Math.max(0, quota.tokenBalance)
  const percentRemaining = Math.max(0, Math.min(100, (safeBalance / safeQuota) * 100))
  const formattedBalance = formatCompactTokens(safeBalance)
  const formattedQuota = formatCompactTokens(safeQuota)
  const exactSummary = `${safeBalance.toLocaleString()} / ${safeQuota.toLocaleString()}`

  const hasAnyBYOK = quota.hasOpenAIKey || quota.hasAnthropicKey
  const isModelBYOK =
    (activeModel.id === 'auto' && hasAnyBYOK) ||
    (activeModel.id.startsWith('claude') && quota.hasAnthropicKey) ||
    (activeModel.provider === 'cloud' && !activeModel.id.startsWith('claude') && quota.hasOpenAIKey)

  if (activeModel.provider === 'ollama') {
    return {
      footerLabel: 'Local',
      tooltip: `Running locally on Ollama — does not use your Premium quota (${exactSummary} remaining).`,
      tone: 'muted',
      percentRemaining,
      isBYOKActive: false,
      formattedBalance,
      formattedQuota,
      dropdownHint: 'Local Ollama runs on your machine and never uses quota.',
    }
  }

  if (isModelBYOK) {
    const providers = [
      quota.hasAnthropicKey ? 'Anthropic' : null,
      quota.hasOpenAIKey ? 'OpenAI' : null,
    ]
      .filter(Boolean)
      .join(' & ')
    return {
      footerLabel: 'BYOK',
      tooltip: `Using your personal ${providers} API key — unlimited usage.`,
      tone: 'unlimited',
      percentRemaining: 100,
      isBYOKActive: true,
      formattedBalance,
      formattedQuota,
      dropdownHint: `Using your personal ${providers} API key.`,
    }
  }

  if (activeModel.provider === 'byok' && !quota.hasAnthropicKey) {
    return {
      footerLabel: 'BYOK key needed',
      tooltip: 'Claude models are BYOK only. Add your Anthropic API key in Settings or switch to Auto / OpenAI.',
      tone: 'warning',
      percentRemaining,
      isBYOKActive: false,
      formattedBalance,
      formattedQuota,
      dropdownHint: 'Claude is BYOK only — add your Anthropic API key in Settings.',
    }
  }

  if (activeModel.provider === 'local') {
    return {
      footerLabel: 'Free tier',
      tooltip: `Groq free tier does not deduct from your Premium quota (${exactSummary} remaining).`,
      tone: 'muted',
      percentRemaining,
      isBYOKActive: false,
      formattedBalance,
      formattedQuota,
      dropdownHint: 'Free tier (Groq) never deducts from this quota.',
    }
  }

  if (safeBalance <= 0) {
    if (activeModel.id === 'auto') {
      return {
        footerLabel: '0 left · Free',
        tooltip: `Monthly Premium quota used (${exactSummary}). Auto is using Free tier (Groq). Add an API key in Settings for unlimited Premium.`,
        tone: 'warning',
        percentRemaining: 0,
        isBYOKActive: false,
        formattedBalance,
        formattedQuota,
        dropdownHint: 'Exhausted — Auto continues on Free tier (Groq).',
      }
    }
    return {
      footerLabel: '0 left',
      tooltip: `Monthly Premium quota used (${exactSummary}). Switch to Auto or add an API key in Settings.`,
      tone: 'danger',
      percentRemaining: 0,
      isBYOKActive: false,
      formattedBalance,
      formattedQuota,
      dropdownHint: 'Switch to Auto or add your own API key in Settings.',
    }
  }

  const isLow = percentRemaining <= 20
  return {
    footerLabel: `${formattedBalance} left`,
    tooltip: `${exactSummary} Premium tokens remaining this month. Free tier (Groq) never uses this quota.`,
    tone: isLow ? 'warning' : 'muted',
    percentRemaining,
    isBYOKActive: false,
    formattedBalance,
    formattedQuota,
    dropdownHint: 'Free tier (Groq) never deducts from this quota.',
  }
}
