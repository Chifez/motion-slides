import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import type { ChartContent, LineContent, Project, TextContent } from '@motionslides/shared'
import { applyAgentTool, agentToolSchemas } from '../tools'
import { DESIGN_DIRECTIONS, DESIGN_DIRECTION_IDS } from '../design/directions'
import { designFixture } from '../design/fixtures'
import { evaluateSlideAccessibility, evaluateSlideGeometry } from '../evaluation/static-evaluator'

function project(): Project {
  return { id: 'p', name: 'Original', description: '', slides: [{ id: 'original', name: 'Original', elements: [], background: '#fff' }], transitions: [], prototypeLayout: {}, createdAt: 1, updatedAt: 1, synced: true, shareKey: 'k', visibility: 'private' }
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') { Object.freeze(value); Object.values(value).forEach(freeze) }
  return value
}
async function compose(payload: Record<string, unknown>) {
  const original = freeze(project())
  return { original, outcome: await applyAgentTool({ project: original, activeSlideIndex: 0 }, 'composeDeck', payload) }
}

describe('design-directed deck composition', () => {
  it.each(DESIGN_DIRECTION_IDS)('compiles all 12 layouts in %s as editable content with one undo point', async direction => {
    const { outcome } = await compose(designFixture(direction))
    expect(outcome.result.success, JSON.stringify(outcome.result)).toBe(true)
    expect(outcome.snapshotRequested).toBe(true)
    expect(outcome.project.synced).toBe(false)
    expect(outcome.project.slides).toHaveLength(12)
    expect(outcome.project.slides.every(s => s.customWidth === 1280 && s.customHeight === 720)).toBe(true)
    expect(outcome.project.transitions).toHaveLength(11)
    expect(outcome.project.slides[0].background).toBe(DESIGN_DIRECTIONS[direction].canvas)
    expect(outcome.project.slides[1].background).toBe(DESIGN_DIRECTIONS[direction].accent)
    expect(outcome.project.slides.every(s => s.design?.direction === direction)).toBe(true)
    const native = outcome.project.slides.flatMap(s => s.elements)
    expect(native.some(el => el.type === 'chart')).toBe(true)
    expect(native.some(el => el.type === 'table')).toBe(true)
    expect(native.some(el => el.type === 'code')).toBe(true)
    expect(native.filter(el => el.type === 'text').some(el => (el.content as TextContent).value.includes('IN PROGRESS'))).toBe(false)
    const chart = native.find(el => el.type === 'chart')!.content as ChartContent
    expect(chart.data.map(point => point.value)).toEqual([12, 8])
    expect(chart.textColor).toBe(DESIGN_DIRECTIONS[direction].ink)
    for (const slide of outcome.project.slides.filter(s => !['architecture', 'chart', 'table', 'code'].includes(s.design!.layout))) {
      expect(evaluateSlideAccessibility(slide, 0).issues, slide.name).toEqual([])
      expect(evaluateSlideGeometry(slide, 0).issues, slide.name).toEqual([])
    }
  })

  it('preserves directed topology, labels, ports, node identity and membership across directions and walkthrough steps', async () => {
    const graph = designFixture('technical').slides.find(s => s.layout === 'architecture')!
    graph.nodes![0].id = 'title-client' // Header cleanup must not remove a node with a title-like ID.
    graph.edges![0].from = 'title-client'
    const payload = { ...designFixture('technical'), slides: [graph, { ...graph, id: 'step-two' }], transitions: 'magic-move' }
    const { outcome } = await compose(payload)
    expect(outcome.result.success, JSON.stringify(outcome.result)).toBe(true)
    const signatures = outcome.project.slides.map(slide => slide.elements.filter(el => el.type === 'line').map(el => {
      const c = el.content as LineContent
      return [el.id, c.startConnection, c.endConnection, c.label, c.arrow]
    }))
    expect(signatures[0]).toEqual(signatures[1])
    expect(signatures[0].map(s => [s[1], s[2], s[3], s[4]])).toEqual([
      [{ elementId: 'title-client', handleId: 'right' }, { elementId: 'api', handleId: 'left' }, 'Request', 'end'],
      [{ elementId: 'api', handleId: 'right' }, { elementId: 'store', handleId: 'left' }, 'Read', 'end'],
    ])
    expect(outcome.project.slides[0].elements.find(el => el.id === 'api')?.layer).toBe('Services')
    const light = await compose({ ...payload, brief: { ...payload.brief, direction: 'editorial' } })
    expect(light.outcome.result.success).toBe(true)
    expect(light.outcome.project.slides[0].elements.filter(el => el.type === 'line').map(el => {
      const c = el.content as LineContent
      return [el.id, c.startConnection, c.endConnection, c.label, c.arrow]
    })).toEqual(signatures[0])
  })

  it('supports an explicit cycle without changing its edges', async () => {
    const fixture = designFixture('technical')
    const graph = fixture.slides.find(s => s.layout === 'architecture')!
    graph.edges!.push({ from: 'store', to: 'api', label: 'Response' })
    const { outcome } = await compose({ ...fixture, slides: [graph] })
    expect(outcome.result.success, JSON.stringify(outcome.result)).toBe(true)
    expect(outcome.project.slides[0].elements.filter(el => el.type === 'line')).toHaveLength(3)
  })

  it.each(['overflow', 'missing-source', 'duplicate-slide', 'missing-edge-endpoint', 'discarded-content', 'parallel-edge', 'self-loop', 'bad-code-highlight', 'dense-code', 'unsupported-series'])(
    'rejects %s atomically without requesting undo or effects', async failure => {
      const fixture = designFixture('vibrant')
      if (failure === 'overflow') fixture.slides[0].title = 'W'.repeat(120)
      if (failure === 'missing-source') fixture.slides.find(s => s.layout === 'metric')!.source = undefined
      if (failure === 'duplicate-slide') fixture.slides[1].id = fixture.slides[0].id
      if (failure === 'missing-edge-endpoint') fixture.slides.find(s => s.layout === 'architecture')!.edges![0].to = 'missing'
      if (failure === 'discarded-content') fixture.slides[0].nodes = [{ id: 'extra', shapeType: 'server', label: 'Cannot silently drop this', layer: 'Services' }]
      if (failure === 'parallel-edge') fixture.slides.find(s => s.layout === 'architecture')!.edges!.push({ from: 'client', to: 'api', label: 'Second request' })
      if (failure === 'self-loop') fixture.slides.find(s => s.layout === 'architecture')!.edges!.push({ from: 'api', to: 'api', label: 'Loop' })
      if (failure === 'bad-code-highlight') fixture.slides.find(s => s.layout === 'code')!.codeBlocks![0].highlightLines = [99]
      if (failure === 'dense-code') fixture.slides.find(s => s.layout === 'code')!.codeBlocks![0].value = 'x\n'.repeat(25)
      if (failure === 'unsupported-series') Object.assign(fixture.slides.find(s => s.layout === 'chart')!.charts![0], { chartType: 'area', categories: ['Before', 'After'], series: [{ name: 'A', values: [1, 2] }, { name: 'B', values: [3, 4] }] })
      const { original, outcome } = await compose(fixture)
      expect(outcome.result.success).toBe(false)
      expect(outcome.project).toBe(original)
      expect(outcome.snapshotRequested).toBe(false)
      expect(outcome.effects).toEqual([])
    },
  )

  it('retains a chosen brief in context after JSON persistence', async () => {
    const { outcome } = await compose(designFixture('botanical'))
    const persisted = JSON.parse(JSON.stringify(outcome.project)) as Project
    const context = await applyAgentTool({ project: persisted, activeSlideIndex: 0 }, 'getProjectContext', {})
    expect((context.result.slides as Array<{ design: unknown }>)[0].design).toMatchObject({ direction: 'botanical', audience: 'Product and engineering teams' })
  })

  it('exposes serializable schemas and read-only guidance/input for both agent hosts', async () => {
    for (const name of ['composeDeck', 'getDesignGuidance', 'requestDesignInput'] as const) {
      expect(() => z.toJSONSchema(agentToolSchemas[name].inputSchema, { unrepresentable: 'any' })).not.toThrow()
    }
    const original = project()
    const guide = await applyAgentTool({ project: original, activeSlideIndex: 0 }, 'getDesignGuidance', { direction: 'vibrant' })
    expect(guide.project).toBe(original)
    expect(guide.snapshotRequested).toBe(false)
    expect(Object.keys(guide.result.directions as object)).toEqual(['vibrant'])
    const question = await applyAgentTool({ project: original, activeSlideIndex: 0 }, 'requestDesignInput', { question: 'Who is this for?', options: ['Executives', 'Engineers'] })
    expect(question.result.status).toBe('needs_input')
    expect(question.project).toBe(original)
  })
})
