import { expect, it } from 'vitest'
import { repairClippedText, repairImageScrim, recomposeSafely, splitMultiMetricSafely, type SnapshotResponse } from './visual-critic'
import type { Project, TextContent } from '@motionslides/shared'
import { applyAgentTool } from '../tools'
import { designFixture } from '../design/fixtures'

it('repairs clipped text in two bounded passes without changing copy or graph edges', () => {
  const project = {
    id: 'p', name: 'Deck', description: '', transitions: [], prototypeLayout: {}, createdAt: 1, updatedAt: 1, synced: true, shareKey: 'k', visibility: 'private',
    slides: [{ id: 's', name: 'Slide', background: '#fff', elements: [
      { id: 'title', type: 'text', position: { x: 10, y: 10 }, size: { width: 100, height: 40 }, rotation: 0, opacity: 1, zIndex: 1, content: { value: 'Measured revenue 42%', fontSize: 44, fontFamily: 'Inter', color: '#000' } },
      { id: 'edge', type: 'line', position: { x: 0, y: 0 }, size: { width: 1, height: 1 }, rotation: 0, opacity: 1, zIndex: 1, content: { from: 'a', to: 'b', label: 'Request' } },
    ] }],
  } as unknown as Project
  const snapshot: SnapshotResponse = { contactSheetBase64: '', flaggedSlidePngs: [], telemetry: [{ slideIndex: 0, fontsReady: true, brokenImages: [], overflowNodes: ['title'] }] }
  const repaired = repairClippedText(project, snapshot, [0])
  expect((repaired.slides[0].elements[0].content as TextContent).fontSize).toBeLessThan(44)
  expect((repaired.slides[0].elements[0].content as TextContent).value).toBe('Measured revenue 42%')
  expect(repaired.slides[0].elements[1]).toEqual(project.slides[0].elements[1])
  expect(project.slides[0].elements[0].content).toMatchObject({ fontSize: 44 })
})

it('strengthens a full-bleed image scrim without replacing the image or text', () => {
  const project = { id: 'p', slides: [{ id: 's', design: { layout: 'full-bleed-image' }, elements: [
    { id: 'hero-image', type: 'image', content: { src: '/api/uploads/photo.webp' } },
    { id: 'hero-scrim', type: 'shape', opacity: 0.9, content: { fill: '#101B2C' } },
    { id: 'hero-title', type: 'text', content: { value: 'Original quote' } },
  ] }] } as unknown as Project
  const updated = repairImageScrim(project, [0])
  expect(updated.slides[0].elements[1].opacity).toBe(1)
  expect(updated.slides[0].elements[0]).toEqual(project.slides[0].elements[0])
  expect(updated.slides[0].elements[2]).toEqual(project.slides[0].elements[2])
})

it('accepts a focal crop repair but rejects changed evidence', async () => {
  const fixture = designFixture('editorial')
  const original = { id: 'p', name: 'Deck', slides: [], transitions: [], prototypeLayout: {}, createdAt: 1, updatedAt: 1, synced: true } as unknown as Project
  const fullBleed = fixture.slides.find(slide => slide.layout === 'full-bleed-image')!
  const composed = await applyAgentTool({ project: original, activeSlideIndex: 0 }, 'composeDeck', { ...fixture, slides: [fullBleed] })
  expect(composed.result.success).toBe(true)
  const project = composed.project
  const source = JSON.parse(project.slides[0].design!.sourceSpec!)
  const candidate = { ...source, image: { ...source.image, focalPoint: { x: 0.75, y: 0.5 } } }
  const repaired = await recomposeSafely(project, 0, candidate)
  expect(repaired).not.toBe(project)
  expect(repaired.slides[0].id).toBe(project.slides[0].id)
  expect(repaired.slides[0].elements.filter(el => el.type === 'text').map(el => (el.content as TextContent).value))
    .toEqual(project.slides[0].elements.filter(el => el.type === 'text').map(el => (el.content as TextContent).value))
  expect(await recomposeSafely(project, 0, { ...candidate, title: 'Invented claim' })).toBe(project)
  expect(await recomposeSafely(project, 0, { ...candidate, source: 'Invented source' })).toBe(project)
})

it('splits four metrics into two native slides and preserves the outgoing transition', async () => {
  const fixture = designFixture('editorial')
  const scoreboard = fixture.slides.find(slide => slide.layout === 'multi-metric')!
  scoreboard.items!.push({ heading: 'Retention', value: '76%', body: 'Illustrative only' })
  const closing = fixture.slides.find(slide => slide.layout === 'closing')!
  const original = { id: 'p', name: 'Deck', slides: [], transitions: [], prototypeLayout: {}, createdAt: 1, updatedAt: 1, synced: true } as unknown as Project
  const composed = await applyAgentTool({ project: original, activeSlideIndex: 0 }, 'composeDeck', { ...fixture, slides: [scoreboard, closing] })
  expect(composed.result.success).toBe(true)
  const project = composed.project
  const split = await splitMultiMetricSafely(project, 0)
  expect(split.slides).toHaveLength(3)
  expect(split.slides[0].id).toBe(project.slides[0].id)
  expect(split.slides[2].id).toBe(project.slides[1].id)
  expect(split.transitions.find(t => t.fromSlideId === split.slides[0].id)?.toSlideId).toBe(split.slides[1].id)
  expect(split.transitions.find(t => t.fromSlideId === split.slides[1].id)?.toSlideId).toBe(split.slides[2].id)
  const text = split.slides.slice(0, 2).flatMap(slide => slide.elements.filter(el => el.type === 'text').map(el => (el.content as TextContent).value))
  expect(text).toEqual(expect.arrayContaining(['82%', '3.2×', '91%', '76%']))
  expect(await splitMultiMetricSafely(split, 0)).toBe(split)
})
