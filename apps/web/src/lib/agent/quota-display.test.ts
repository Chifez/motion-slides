import { describe, expect, it } from 'vitest'
import { formatCompactTokens, getQuotaDisplayState, type UserQuotaInfo } from './quota-display'

function baseQuota(overrides: Partial<UserQuotaInfo> = {}): UserQuotaInfo {
  return {
    tokenQuota: 100_000,
    tokenBalance: 84_200,
    hasOpenAIKey: false,
    hasAnthropicKey: false,
    ...overrides,
  }
}

describe('formatCompactTokens', () => {
  it('formats token counts cleanly', () => {
    expect(formatCompactTokens(0)).toBe('0')
    expect(formatCompactTokens(850)).toBe('850')
    expect(formatCompactTokens(12_400)).toBe('12.4k')
    expect(formatCompactTokens(100_000)).toBe('100k')
    expect(formatCompactTokens(1_500_000)).toBe('1.5M')
  })
})

describe('getQuotaDisplayState', () => {
  it('shows compact remaining balance in normal Auto mode', () => {
    const state = getQuotaDisplayState(baseQuota(), { id: 'auto', provider: 'auto' })
    expect(state.footerLabel).toBe('84.2k left')
    expect(state.tone).toBe('muted')
    expect(state.percentRemaining).toBeCloseTo(84.2, 1)
  })

  it('highlights low quota (<= 20%) in warning tone', () => {
    const state = getQuotaDisplayState(baseQuota({ tokenBalance: 15_000 }), { id: 'gpt-4.1', provider: 'cloud' })
    expect(state.footerLabel).toBe('15k left')
    expect(state.tone).toBe('warning')
  })

  it('explains Free tier fallback when depleted on Auto vs danger on manual Premium', () => {
    const autoState = getQuotaDisplayState(baseQuota({ tokenBalance: 0 }), { id: 'auto', provider: 'auto' })
    expect(autoState.footerLabel).toBe('0 left · Free')
    expect(autoState.tone).toBe('warning')

    const manualState = getQuotaDisplayState(baseQuota({ tokenBalance: 0 }), { id: 'gpt-4.1', provider: 'cloud' })
    expect(manualState.footerLabel).toBe('0 left')
    expect(manualState.tone).toBe('danger')
  })

  it('shows BYOK unlimited when personal API key matches the active model', () => {
    const state = getQuotaDisplayState(baseQuota({ hasAnthropicKey: true }), { id: 'auto', provider: 'auto' })
    expect(state.footerLabel).toBe('BYOK')
    expect(state.isBYOKActive).toBe(true)
    expect(state.tone).toBe('unlimited')
  })

  it('shows Free tier when manually pinned to a Groq model', () => {
    const state = getQuotaDisplayState(baseQuota(), { id: 'openai/gpt-oss-120b', provider: 'local' })
    expect(state.footerLabel).toBe('Free tier')
    expect(state.tone).toBe('muted')
  })

  it('flags BYOK-only Claude models when user has not added an Anthropic key', () => {
    const missing = getQuotaDisplayState(baseQuota({ hasAnthropicKey: false }), {
      id: 'claude-haiku-5-5',
      provider: 'byok',
    })
    expect(missing.footerLabel).toBe('BYOK key needed')
    expect(missing.tone).toBe('warning')
    expect(missing.isBYOKActive).toBe(false)

    const configured = getQuotaDisplayState(baseQuota({ hasAnthropicKey: true }), {
      id: 'claude-haiku-5-5',
      provider: 'byok',
    })
    expect(configured.footerLabel).toBe('BYOK')
    expect(configured.tone).toBe('unlimited')
    expect(configured.isBYOKActive).toBe(true)
  })
})
