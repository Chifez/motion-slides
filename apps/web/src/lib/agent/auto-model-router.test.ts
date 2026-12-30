import { describe, expect, it } from 'vitest'
import { resolveAutoModel, type AutoModelRouteInput } from './auto-model-router'

function baseInput(overrides: Partial<AutoModelRouteInput> = {}): AutoModelRouteInput {
  return {
    requestedModel: 'auto',
    requestedMode: 'auto',
    rawMessages: [{ role: 'user', content: 'Change slide 2 title to Architecture' }],
    userHasAnthropicKey: false,
    userHasOpenAIKey: false,
    hasPlatformOpenAI: true,
    hasPlatformAnthropic: false,
    hasGroq: true,
    tokenBalance: 100_000,
    quotaBypassed: false,
    autoPremiumModel: 'gpt-4.1',
    ...overrides,
  }
}

describe('resolveAutoModel', () => {
  it('passes through explicitly selected active models and remaps retired legacy aliases', () => {
    const active = resolveAutoModel(baseInput({ requestedModel: 'claude-haiku-5-5' }))
    expect(active).toEqual({
      resolvedModel: 'claude-haiku-5-5',
      isAuto: false,
      reason: 'explicit',
    })

    const retiredOpus = resolveAutoModel(baseInput({ requestedModel: 'claude-opus-4-1-20250805' }))
    expect(retiredOpus).toEqual({
      resolvedModel: 'claude-sonnet-5-6',
      isAuto: false,
      reason: 'explicit',
    })

    const deprecatedGpt5 = resolveAutoModel(baseInput({ requestedModel: 'gpt-5' }))
    expect(deprecatedGpt5).toEqual({
      resolvedModel: 'gpt-5.4',
      isAuto: false,
      reason: 'explicit',
    })
  })

  it('cost-tiers BYOK Anthropic (Haiku 5.5 for quick edits, Sonnet 5.6 for heavy decks) and routes BYOK OpenAI', () => {
    const quickAnthropic = resolveAutoModel(baseInput({ userHasAnthropicKey: true, userHasOpenAIKey: true }))
    expect(quickAnthropic.resolvedModel).toBe('claude-haiku-5-5')
    expect(quickAnthropic.reason).toBe('byok-anthropic')

    const heavyAnthropic = resolveAutoModel(
      baseInput({ userHasAnthropicKey: true, requestedMode: 'deck' }),
    )
    expect(heavyAnthropic.resolvedModel).toBe('claude-sonnet-5-6')
    expect(heavyAnthropic.reason).toBe('byok-anthropic-heavy')

    const openai = resolveAutoModel(baseInput({ userHasOpenAIKey: true }))
    expect(openai.resolvedModel).toBe('gpt-4.1')
    expect(openai.reason).toBe('byok-openai')
  })

  it('routes short quick edits to fast/free Groq to preserve Premium quota', () => {
    const res = resolveAutoModel(baseInput())
    expect(res.resolvedModel).toBe('openai/gpt-oss-120b')
    expect(res.reason).toBe('groq-fast-edit')
  })

  it('routes heavy Deck mode, attached docs, and long prompts to configured Premium model', () => {
    const deckMode = resolveAutoModel(baseInput({ requestedMode: 'deck' }))
    expect(deckMode.resolvedModel).toBe('gpt-4.1')
    expect(deckMode.reason).toBe('premium-deck')

    const multiSlide = resolveAutoModel(
      baseInput({ rawMessages: [{ role: 'user', content: 'Build an 8-slide architecture deck for Kafka' }] }),
    )
    expect(multiSlide.resolvedModel).toBe('gpt-4.1')
    expect(multiSlide.reason).toBe('premium-deck')

    const pdfAttachment = resolveAutoModel(
      baseInput({
        rawMessages: [
          { role: 'user', content: 'Summarize\n<document name="spec.pdf" type="pdf">hello</document>' },
        ],
      }),
    )
    expect(pdfAttachment.resolvedModel).toBe('gpt-4.1')
    expect(pdfAttachment.reason).toBe('premium-document')

    const longPrompt = resolveAutoModel(
      baseInput({ rawMessages: [{ role: 'user', content: 'a'.repeat(6500) }] }),
    )
    expect(longPrompt.resolvedModel).toBe('gpt-4.1')
    expect(longPrompt.reason).toBe('premium-long-context')
  })

  it('gracefully steps down to Groq when user monthly Premium quota is exhausted', () => {
    const res = resolveAutoModel(baseInput({ requestedMode: 'deck', tokenBalance: 0 }))
    expect(res.resolvedModel).toBe('openai/gpt-oss-120b')
    expect(res.reason).toBe('groq-quota-fallback')
  })

  it('defaults platform heavy tasks to OpenAI gpt-4.1 and never routes platform tier to Claude', () => {
    const openaiDefault = resolveAutoModel(baseInput({ requestedMode: 'deck', autoPremiumModel: undefined }))
    expect(openaiDefault.resolvedModel).toBe('gpt-4.1')
    expect(openaiDefault.reason).toBe('premium-deck')

    const neverPlatformAnthropic = resolveAutoModel(
      baseInput({
        requestedMode: 'deck',
        autoPremiumModel: 'claude-haiku-5-5',
        hasPlatformOpenAI: false,
        hasPlatformAnthropic: true,
      }),
    )
    expect(neverPlatformAnthropic.resolvedModel).toBe('openai/gpt-oss-120b')
    expect(neverPlatformAnthropic.reason).toBe('groq-platform-default')
  })
})
