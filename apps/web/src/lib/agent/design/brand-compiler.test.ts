import { describe, expect, it } from 'vitest'
import { compileBrandTokens, contrastRatio } from './brand-compiler'
import { applyAgentTool } from '../tools'
import { designFixture } from './fixtures'
import type { Project } from '@motionslides/shared'
import { evaluateSlideAccessibility } from '../evaluation/static-evaluator'

describe('brand token compilation', () => {
  it.each(['#FACC15', '#0F172A', '#EC4899'])('keeps %s legible in light and dark modes', (primaryHex) => {
    for (const mode of ['light', 'dark'] as const) {
      const d = compileBrandTokens({ name: 'Test', primaryHex, mode, headingFont: 'Inter', bodyFont: 'Inter' })
      for (const bg of [d.canvas, d.surface]) {
        expect(contrastRatio(d.ink, bg)).toBeGreaterThanOrEqual(7)
        expect(contrastRatio(d.muted, bg)).toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(d.accent, bg)).toBeGreaterThanOrEqual(4.5)
      }
      expect(contrastRatio(d.accentInk, d.accent)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it.each(['#FACC15', '#0F172A', '#EC4899'])('applies %s to all curated layouts', async primaryHex => {
    const fixture = designFixture('minimal')
    const brandKit = { name: 'Custom', primaryHex, mode: 'light', headingFont: 'Outfit', bodyFont: 'Inter' } as const
    const project: Project = { id: 'p', name: 'Deck', description: '', slides: [], transitions: [], prototypeLayout: {}, createdAt: 1, updatedAt: 1, synced: true, shareKey: 'key', visibility: 'private' }
    const result = await applyAgentTool({ project, activeSlideIndex: 0 }, 'composeDeck', { ...fixture, brief: { ...fixture.brief, brandKit } })
    expect(result.result.success, JSON.stringify(result.result)).toBe(true)
    expect(result.project.slides).toHaveLength(20)
    expect(result.project.slides.every(slide => slide.design?.brandKit?.name === 'Custom')).toBe(true)
    for (const [index, slide] of result.project.slides.entries()) {
      if (['architecture', 'chart', 'table', 'code'].includes(slide.design?.layout ?? '')) continue
      expect(evaluateSlideAccessibility(slide, index).issues, slide.name).toEqual([])
    }
  })

  it.each(['#FACC15', '#0F172A', '#EC4899'])('keeps a branded custom grid accessible with %s', async primaryHex => {
    const fixture = designFixture('minimal')
    const project: Project = { id: 'p', name: 'Grid', description: '', slides: [], transitions: [], prototypeLayout: {}, createdAt: 1, updatedAt: 1, synced: true, shareKey: 'key', visibility: 'private' }
    const result = await applyAgentTool({ project, activeSlideIndex: 0 }, 'composeDeck', {
      ...fixture,
      brief: { ...fixture.brief, brandKit: { name: 'Custom', primaryHex, mode: 'dark', headingFont: 'Inter', bodyFont: 'Inter' } },
      slides: [{ id: 'custom', layout: 'custom-grid', title: 'A balanced composition', grid: { cells: [
        { id: 'statement', colStart: 1, colSpan: 6, rowStart: 1, rowSpan: 4, surface: 'card', slot: { kind: 'text', role: 'heading', text: 'One clear argument' } },
        { id: 'evidence', colStart: 7, colSpan: 6, rowStart: 1, rowSpan: 4, surface: 'accent', slot: { kind: 'stat', value: '82%', label: 'Sourced measure' } },
      ] } }],
    })
    expect(result.result.success, JSON.stringify(result.result)).toBe(true)
    expect(evaluateSlideAccessibility(result.project.slides[0], 0).issues).toEqual([])
  })

  it.each([
    ['#0F172A', '#FACC15', 'dark'],
    ['#EC4899', '#EAF5FF', 'light'],
    ['#FACC15', '#0F172A', 'light'],
  ] as const)('keeps three-color brand %s/%s accessible in %s mode', async (primaryHex, secondaryHex, mode) => {
    const fixture = designFixture('minimal')
    const project: Project = { id: 'p', name: 'Deck', description: '', slides: [], transitions: [], prototypeLayout: {}, createdAt: 1, updatedAt: 1, synced: true, shareKey: 'key', visibility: 'private' }
    const result = await applyAgentTool({ project, activeSlideIndex: 0 }, 'composeDeck', { ...fixture, brief: { ...fixture.brief, brandKit: { name: 'Three colors', primaryHex, secondaryHex, mode, headingFont: 'Inter', bodyFont: 'Inter' } } })
    expect(result.result.success, JSON.stringify(result.result)).toBe(true)
    for (const [index, slide] of result.project.slides.entries()) {
      if (['architecture', 'chart', 'table', 'code'].includes(slide.design?.layout ?? '')) continue
      expect(evaluateSlideAccessibility(slide, index).issues, slide.name).toEqual([])
    }
  })

  it('keeps diverse seeded brand palettes readable across composed layouts', async () => {
    let seed = 87123
    const color = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return `#${(seed & 0xffffff).toString(16).padStart(6, '0')}`
    }
    const fixture = designFixture('minimal')
    const project: Project = { id: 'p', name: 'Deck', description: '', slides: [], transitions: [], prototypeLayout: {}, createdAt: 1, updatedAt: 1, synced: true, shareKey: 'key', visibility: 'private' }
    for (let i = 0; i < 100; i++) {
      const brandKit = { name: `Seed ${i}`, primaryHex: color(), secondaryHex: color(), canvasHex: color(), mode: i % 2 ? 'dark' : 'light', headingFont: 'Inter', bodyFont: 'Inter' }
      const result = await applyAgentTool({ project, activeSlideIndex: 0 }, 'composeDeck', { ...fixture, brief: { ...fixture.brief, brandKit } })
      expect(result.result.success, JSON.stringify({ brandKit, result: result.result })).toBe(true)
      for (const [index, slide] of result.project.slides.entries()) {
        if (['architecture', 'chart', 'table', 'code'].includes(slide.design?.layout ?? '')) continue
        expect(evaluateSlideAccessibility(slide, index).issues, `${brandKit.name}: ${slide.name}`).toEqual([])
      }
    }
  })

  it('lifts dark-on-dark surfaces so cards remain visibly distinct from pure black canvas', () => {
    const d = compileBrandTokens({
      name: 'Sleek Milestone',
      primaryHex: '#16343A',
      secondaryHex: '#08083A',
      canvasHex: '#000000',
      mode: 'dark',
      headingFont: 'Space Grotesk',
      bodyFont: 'Inter',
    })
    expect(contrastRatio(d.surface, d.canvas)).toBeGreaterThanOrEqual(1.15)
    for (const bg of [d.canvas, d.surface]) {
      expect(contrastRatio(d.ink, bg)).toBeGreaterThanOrEqual(7)
      expect(contrastRatio(d.muted, bg)).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(d.accent, bg)).toBeGreaterThanOrEqual(4.5)
    }
    expect(contrastRatio(d.accentInk, d.accent)).toBeGreaterThanOrEqual(4.5)
  })
})
