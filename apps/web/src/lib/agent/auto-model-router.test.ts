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
  it('passes through explicitly selected models untouched', () => {
    const res = resolveAutoModel(baseInput({ requestedModel: 'claude-opus-4-1-20250805' }))
    expect(res).toEqual({
      resolvedModel: 'claude-opus-4-1-20250805',
      isAuto: false,
      reason: 'explicit',
    })
  })

  it('always routes Auto to user BYOK keys when configured', () => {
    const anthropic = resolveAutoModel(baseInput({ userHasAnthropicKey: true, userHasOpenAIKey: true }))
    expect(anthropic.resolvedModel).toBe('claude-sonnet-4-5-20250929')
    expect(anthropic.reason).toBe('byok-anthropic')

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

  it('stays safely on Groq when AUTO_PREMIUM_MODEL is not enabled yet', () => {
    const res = resolveAutoModel(baseInput({ requestedMode: 'deck', autoPremiumModel: undefined }))
    expect(res.resolvedModel).toBe('openai/gpt-oss-120b')
    expect(res.reason).toBe('groq-platform-default')
  })
})
