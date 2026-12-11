import { describe, expect, it } from 'vitest'
import { applyAgentTool } from '../tools'
import { designFixture } from './fixtures'
import { evaluateSlideAccessibility, evaluateSlideGeometry } from '../evaluation/static-evaluator'

const project = { id: 'p', name: 'Grid', description: '', slides: [], transitions: [], prototypeLayout: {}, createdAt: 1, updatedAt: 1, synced: true, shareKey: 'k', visibility: 'private' } as const

function fixture(cells: unknown[]) {
  const base = designFixture('editorial')
  return { ...base, slides: [{ id: 'grid', layout: 'custom-grid', title: 'Build a clear composition', grid: { cells } }] }
}

describe('custom-grid compiler', () => {
  it('compiles distinct slots into native editable elements with stable IDs', async () => {
    const cells = [
      { id: 'copy', colStart: 1, colSpan: 6, rowStart: 1, rowSpan: 4, surface: 'card', slot: { kind: 'text', role: 'heading', text: 'One clear idea' } },
      { id: 'visual', colStart: 7, colSpan: 6, rowStart: 1, rowSpan: 4, surface: 'none', slot: { kind: 'image', image: { src: '/og-image.png', alt: 'MotionSlides graphic' } } },
      { id: 'stat', colStart: 1, colSpan: 4, rowStart: 5, rowSpan: 4, surface: 'accent', slot: { kind: 'stat', value: '82%', label: 'Illustrative measure' } },
      { id: 'list', colStart: 5, colSpan: 8, rowStart: 5, rowSpan: 4, surface: 'tinted', slot: { kind: 'list', heading: 'Three priorities', bullets: ['Observe needs', 'Test options', 'Share findings'] } },
    ]
    const result = await applyAgentTool({ project: project as any, activeSlideIndex: 0 }, 'composeDeck', fixture(cells))
    expect(result.result.success, JSON.stringify(result.result)).toBe(true)
    const slide = result.project.slides[0]
    expect(slide.elements.some(el => el.id === 'ms-compose-grid-grid-visual-image' && el.type === 'image')).toBe(true)
    expect(slide.elements.some(el => el.id === 'ms-compose-grid-grid-stat-value' && el.type === 'text')).toBe(true)
    expect(evaluateSlideAccessibility(slide, 0).issues).toEqual([])
    expect(evaluateSlideGeometry(slide, 0).issues).toEqual([])
    const restyled = await applyAgentTool({ project: result.project, activeSlideIndex: 0 }, 'updateDesignSystem', { direction: 'technical' })
    expect(restyled.result.success).toBe(true)
    expect(evaluateSlideAccessibility(restyled.project.slides[0], 0).issues).toEqual([])
  })

  it('rejects overlaps and out-of-range spans without mutating the deck', async () => {
    for (const second of [
      { id: 'overlap', colStart: 3, colSpan: 4, rowStart: 2, rowSpan: 2 },
      { id: 'edge', colStart: 11, colSpan: 3, rowStart: 1, rowSpan: 2 },
    ]) {
      const cells = [
        { id: 'first', colStart: 1, colSpan: 4, rowStart: 1, rowSpan: 3, surface: 'card', slot: { kind: 'text', role: 'body', text: 'Content' } },
        { ...second, surface: 'card', slot: { kind: 'text', role: 'body', text: 'Content' } },
      ]
      const result = await applyAgentTool({ project: project as any, activeSlideIndex: 0 }, 'composeDeck', fixture(cells))
      expect(result.result.success).toBe(false)
      expect(result.project).toBe(project)
    }
  })
})
