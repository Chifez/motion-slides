import { describe, expect, it } from 'vitest'
import { dominantSwatches, normalizeTasteProfile, TasteProfileExtractionSchema, TasteProfileSchema } from './taste-extractor'
import { contrastRatio } from './brand-compiler'
import { diffPreferenceSignals, type SlideFingerprint } from './preference-signals'

describe('taste extraction and preference learning', () => {
  it('counts sampled pixel area and ignores transparent pixels', () => {
    const pixels = new Uint8ClampedArray([
      245, 245, 245, 255, 245, 245, 245, 255, 15, 25, 35, 255, 255, 0, 0, 0,
    ])
    const swatches = dominantSwatches(pixels)
    expect(swatches[0]).toEqual({ hex: '#F5F5F5', share: 0.667 })
    expect(swatches).toHaveLength(2)
  })
  it('requires repeated edits within the same genre before proposing a rule', () => {
    const base: SlideFingerprint[] = [1, 2, 3].map(id => ({ id: `${id}`, genre: id === 3 ? 'technical' : 'product', direction: 'minimal', layout: 'split', headingFont: 'Inter', words: 30, cornerRadius: 24 }))
    const changed = base.map(item => ({ ...item, headingFont: 'Space Grotesk', cornerRadius: 4 }))
    const signals = diffPreferenceSignals(base, changed)
    expect(signals.map(signal => [signal.genre, signal.rule, signal.count])).toEqual([
      ['product', 'Prefer Space Grotesk for headings', 2],
      ['product', 'Prefer crisper card corners', 2],
    ])
  })
  it('normalizes dark saturated reference colors to accessible text tokens', () => {
    const profile = normalizeTasteProfile({
      version: 1, name: 'Editorial', applicableGenres: ['editorial'],
      tokens: { canvas: '#6D1E36', surface: '#7B3046', ink: '#813B52', muted: '#9F6073', accent: '#EC4899', accentInk: '#FFFFFF', secondary: '#F2D6DF', border: '#8E5063', headingFont: 'Playfair Display', bodyFont: 'Inter' },
      geometry: { cornerStyle: 'sharp', surfaceTreatment: 'flat-hairline', borderWeight: 'hairline-1px', whitespaceTarget: 'airy', alignmentBias: 'editorial-columns' },
      typography: { displayScale: 'editorial', kickerStyle: 'uppercase-tracked', maxWordsPerSlide: 45 },
      preferredLayouts: ['hero', 'statement', 'quote-portrait'], doRules: [], avoidRules: [],
    })
    expect(contrastRatio(profile.tokens.ink, profile.tokens.canvas)).toBeGreaterThanOrEqual(7)
    expect(contrastRatio(profile.tokens.muted, profile.tokens.surface)).toBeGreaterThanOrEqual(4.5)
  })
  it('preserves clean generic rules and name while stripping quoted copy and URLs and keeping the non-copy rule', () => {
    const profile = normalizeTasteProfile({
      version: 1,
      name: 'Warm Studio Print',
      applicableGenres: ['product', 'editorial'],
      tokens: {
        canvas: '#FAF7F2', surface: '#EFEAE0', ink: '#1D1C19', muted: '#5F5A50', accent: '#B93829',
        accentInk: '#FFFFFF', secondary: '#E0D6C6', border: '#D1C7B6', headingFont: 'Playfair Display', bodyFont: 'Inter',
      },
      geometry: { cornerStyle: 'sharp', surfaceTreatment: 'flat-hairline', borderWeight: 'hairline-1px', whitespaceTarget: 'airy', alignmentBias: 'editorial-columns' },
      typography: { displayScale: 'editorial', kickerStyle: 'uppercase-tracked', maxWordsPerSlide: 45 },
      preferredLayouts: ['hero', 'statement', 'quote-portrait'],
      doRules: [
        'Use generous margins around serif headlines.',
        'Include "Acme Corp" tagline from https://acme.example.com',
        'Contact design@acme.example.com before publishing',
      ],
      avoidRules: [
        'Avoid stacked heavy drop shadows.',
        'Do not mention "Old Competitor"',
      ],
    })
    expect(profile.name).toBe('Warm Studio Print')
    expect(profile.doRules).toEqual(['Use generous margins around serif headlines.'])
    expect(profile.avoidRules).toEqual([
      'Avoid stacked heavy drop shadows.',
      'Avoid copying words, logos, or imagery from the reference screenshots.',
    ])
  })
  it('clamps and normalizes the exact gpt-4o Tech Flow response that violated maxWordsPerSlide >= 25', () => {
    const parsed = TasteProfileExtractionSchema.parse({
      version: 1,
      name: 'Tech Flow',
      applicableGenres: ['technical', 'editorial'],
      tokens: {
        canvas: '#000000',
        surface: '#131134',
        ink: '#FEFEFE',
        muted: '#03030B',
        accent: '#16343A',
        accentInk: '#FEFEFE',
        secondary: '#08083A',
        border: '#03030B',
        headingFont: 'Outfit',
        bodyFont: 'Space Grotesk',
      },
      geometry: {
        cornerStyle: 'rounded',
        surfaceTreatment: 'solid-color-block',
        borderWeight: 'none',
        whitespaceTarget: 'balanced',
        alignmentBias: 'asymmetric-left',
      },
      typography: {
        displayScale: 'editorial',
        kickerStyle: 'none',
        maxWordsPerSlide: 15,
      },
      preferredLayouts: ['timeline', 'roadmap', 'section', 'statement'],
      doRules: [
        'Use a dark canvas to create contrast with light text.',
        'Incorporate accent colors for highlights and emphasis.',
        'Maintain a balanced whitespace to ensure readability.',
      ],
      avoidRules: [
        'Avoid using multiple fonts; stick to one for headings and one for body text.',
        "Don't overcrowd slides with text; keep information concise.",
      ],
    })
    const profile = TasteProfileSchema.parse(normalizeTasteProfile(parsed))
    expect(profile.typography.maxWordsPerSlide).toBe(25)
    expect(contrastRatio(profile.tokens.ink, profile.tokens.canvas)).toBeGreaterThanOrEqual(7)
    expect(contrastRatio(profile.tokens.muted, profile.tokens.surface)).toBeGreaterThanOrEqual(4.5)
  })
  it('normalizes 3-char/unprefixed hex colors, empty genres, short layout lists, and oversized rules', () => {
    const longRule = 'Maintain clear typographic hierarchy across every slide by limiting each card to one short headline, a concise label, and balanced vertical whitespace without visual clutter or dense paragraphs.'
    const parsed = TasteProfileExtractionSchema.parse({
      version: 1,
      name: 'Swiss Precision',
      applicableGenres: [],
      tokens: {
        canvas: 'fff',
        surface: '#eee',
        ink: '111111',
        muted: '666',
        accent: '254fc5',
        accentInk: '#fff',
        secondary: 'abc',
        border: '#ccc',
        headingFont: 'Inter',
        bodyFont: 'Inter',
      },
      geometry: {
        cornerStyle: 'crisp',
        surfaceTreatment: 'flat-hairline',
        borderWeight: 'hairline-1px',
        whitespaceTarget: 'balanced',
        alignmentBias: 'swiss-grid',
      },
      typography: {
        displayScale: 'restrained',
        kickerStyle: 'sentence-subtle',
        maxWordsPerSlide: 120.4,
      },
      preferredLayouts: ['split'],
      doRules: [
        longRule,
        'Rule two',
        'Rule three',
        'Rule four',
        'Rule five',
        'Rule six should be dropped',
      ],
      avoidRules: [],
    })
    const profile = TasteProfileSchema.parse(normalizeTasteProfile(parsed))
    expect(profile.applicableGenres).toEqual(['general'])
    expect(profile.typography.maxWordsPerSlide).toBe(85)
    expect(profile.preferredLayouts).toEqual(['split', 'hero', 'statement'])
    expect(profile.doRules).toHaveLength(5)
    expect(profile.doRules[0].length).toBeLessThanOrEqual(140)
    expect(profile.tokens.secondary).toBe('#AABBCC')
  })
})
