import { describe, expect, it } from 'vitest'
import { DECK_TEMPLATES, compileTemplateCover, compileTemplateDeck } from './template-catalog'
import { evaluateSlideAccessibility, evaluateSlideGeometry } from '@/lib/agent/evaluation/static-evaluator'

describe('DECK_TEMPLATES catalog', () => {
  it('covers all 6 design directions with unique IDs and accurate slide counts', () => {
    const ids = new Set(DECK_TEMPLATES.map((t) => t.id))
    expect(ids.size).toBe(DECK_TEMPLATES.length)
    expect(DECK_TEMPLATES.length).toBeGreaterThanOrEqual(8)

    const directions = new Set(DECK_TEMPLATES.map((t) => t.direction))
    expect(directions).toEqual(new Set(['editorial', 'vibrant', 'studio', 'botanical', 'technical', 'minimal']))
  })

  it.each(DECK_TEMPLATES)('compiles template "$id" cleanly with zero geometry or contrast issues', async (meta) => {
    const cover = await compileTemplateCover(meta.id)
    expect(cover).not.toBeNull()
    expect(cover!.elements.length).toBeGreaterThan(0)

    const project = await compileTemplateDeck(meta.id, { freshClone: true, ownerId: 'u1', localAuthorId: 'l1' })
    expect(project.slides).toHaveLength(meta.slideCount)
    expect(project.transitions).toHaveLength(meta.slideCount - 1)
    expect(project.ownerId).toBe('u1')
    expect(project.synced).toBe(false)

    // Verify freshClone produces independent project IDs
    const second = await compileTemplateDeck(meta.id, { freshClone: true })
    expect(second.id).not.toBe(project.id)
    expect(second.shareKey).not.toBe(project.shareKey)

    // Check every non-technical slide against WCAG AA contrast and geometry evaluators
    for (let i = 0; i < project.slides.length; i++) {
      const slide = project.slides[i]
      const layout = slide.design?.layout
      if (!['architecture', 'chart', 'table', 'code'].includes(layout ?? '')) {
        expect(evaluateSlideAccessibility(slide, i).issues, `${meta.id} slide ${i + 1} (${slide.name})`).toEqual([])
        expect(evaluateSlideGeometry(slide, i).issues, `${meta.id} slide ${i + 1} (${slide.name})`).toEqual([])
      }
    }
  })
})
