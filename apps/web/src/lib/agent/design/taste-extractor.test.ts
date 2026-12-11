import { describe, expect, it } from 'vitest'
import { dominantSwatches, normalizeTasteProfile } from './taste-extractor'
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
})
