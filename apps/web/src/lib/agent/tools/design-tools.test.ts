import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import type { ChartContent, ImageContent, LineContent, Project, SectionContent, ShapeContent, TableContent, TextContent } from '@motionslides/shared'
import { applyAgentTool, agentToolSchemas } from '../tools'
import { ComposedSlideSchema } from '../design/composed-schema'
import { DESIGN_DIRECTIONS, DESIGN_DIRECTION_IDS } from '../design/directions'
import { designFixture } from '../design/fixtures'
import { evaluateSlideAccessibility, evaluateSlideGeometry, getContrastRatio } from '../evaluation/static-evaluator'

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
  it.each(DESIGN_DIRECTION_IDS)('compiles all 20 layouts in %s as editable content with one undo point', async direction => {
    const { outcome } = await compose(designFixture(direction))
    expect(outcome.result.success, JSON.stringify(outcome.result)).toBe(true)
    expect(outcome.snapshotRequested).toBe(true)
    expect(outcome.project.synced).toBe(false)
    expect(outcome.project.slides).toHaveLength(20)
    expect(outcome.project.slides.every(s => s.customWidth === 1280 && s.customHeight === 720)).toBe(true)
    expect(outcome.project.transitions).toHaveLength(19)
    const theme = DESIGN_DIRECTIONS[direction]
    const isDarkTheme = getContrastRatio('#FFFFFF', theme.canvas) > getContrastRatio('#000000', theme.canvas)
    // Dark directions render atmospheric canvases (texture over the canvas token) and elevated section
    // surfaces; light directions keep a flat paper canvas and a bold accent section slide.
    if (isDarkTheme) {
      expect(outcome.project.slides[0].background).toContain(theme.canvas)
      expect(outcome.project.slides[1].background).toBe(theme.surface)
    } else {
      expect(outcome.project.slides[0].background).toBe(theme.canvas)
      expect(outcome.project.slides[1].background).toBe(theme.accent)
    }
    expect(outcome.project.slides.every(s => s.design?.direction === direction)).toBe(true)
    const native = outcome.project.slides.flatMap(s => s.elements)
    expect(outcome.project.slides.find(s => s.design?.layout === 'full-bleed-image')?.elements.find(el => el.type === 'image')?.content).toMatchObject({ mask: 'none' })
    expect(native.some(el => el.type === 'chart')).toBe(true)
    expect(native.some(el => el.type === 'table')).toBe(true)
    expect(native.some(el => el.type === 'code')).toBe(true)
    expect(native.filter(el => el.type === 'text').some(el => (el.content as TextContent).value.includes('IN PROGRESS'))).toBe(false)
    const chart = native.find(el => el.type === 'chart')!.content as ChartContent
    expect(chart.data.map(point => point.value)).toEqual([12, 8])
    expect(chart.textColor).toBe(DESIGN_DIRECTIONS[direction].ink)
    const table = native.find(el => el.type === 'table')!.content as TableContent
    expect(table.backgroundColor).toBe(DESIGN_DIRECTIONS[direction].surface)
    expect(table.textColor).toBe(DESIGN_DIRECTIONS[direction].ink)
    expect(table.accentColor).toBe(DESIGN_DIRECTIONS[direction].accent)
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
    for (const name of [
      'composeDeck',
      'recomposeSlide',
      'updateDesignSystem',
      'addImageElement',
      'updateImageElement',
      'getDesignGuidance',
      'requestDesignInput',
    ] as const) {
      expect(() => z.toJSONSchema(agentToolSchemas[name].inputSchema as z.ZodType, { unrepresentable: 'any' })).not.toThrow()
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

  it('supports image-led compositions and rejects unsafe or alt-less images atomically', async () => {
    const fixture = designFixture('editorial')
    const sampleImg = {
      src: '/api/uploads/sample-hero.webp',
      alt: 'Editorial workspace study',
      mask: 'arch' as const,
      focalPoint: { x: 0.4, y: 0.3 },
      caption: 'Field study in Copenhagen',
    }
    fixture.slides[0] = { ...fixture.slides[0], image: sampleImg } as any
    fixture.slides[3] = { ...fixture.slides[3], image: { ...sampleImg, mask: 'rounded' } } as any

    const { outcome } = await compose(fixture)
    expect(outcome.result.success, JSON.stringify(outcome.result)).toBe(true)
    const heroImage = outcome.project.slides[0].elements.find(el => el.type === 'image')
    expect(heroImage).toBeDefined()
    expect(heroImage!.content).toMatchObject({
      src: '/api/uploads/sample-hero.webp',
      alt: 'Editorial workspace study',
      mask: 'arch',
      focalPoint: { x: 0.4, y: 0.3 },
    })
    expect(evaluateSlideAccessibility(outcome.project.slides[0], 0).issues).toEqual([])
    expect(evaluateSlideGeometry(outcome.project.slides[0], 0).issues).toEqual([])

    const badSrcFixture = designFixture('editorial')
    badSrcFixture.slides[0] = {
      ...badSrcFixture.slides[0],
      image: { src: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', alt: 'Blocked SVG' },
    } as any
    const badSrcRes = await compose(badSrcFixture)
    expect(badSrcRes.outcome.result.success).toBe(false)
    expect(badSrcRes.outcome.project).toBe(badSrcRes.original)

    const missingAltFixture = designFixture('editorial')
    missingAltFixture.slides[0] = {
      ...missingAltFixture.slides[0],
      image: { src: '/api/uploads/photo.png', decorative: false },
    } as any
    const missingAltRes = await compose(missingAltFixture)
    expect(missingAltRes.outcome.result.success).toBe(false)
    expect(missingAltRes.outcome.project).toBe(missingAltRes.original)
  })

  it('recomposes a single slide in place while preserving slide ID, neighbors, and transitions', async () => {
    const { outcome: initial } = await compose(designFixture('studio'))
    const frozenDeck = freeze(initial.project)
    const originalSlideId = frozenDeck.slides[2].id
    const originalTransitions = frozenDeck.transitions

    const recomposed = await applyAgentTool(
      { project: frozenDeck, activeSlideIndex: 2 },
      'recomposeSlide',
      {
        slideIndex: 2,
        slide: {
          id: 'principle',
          layout: 'bento',
          title: 'Three concrete operating habits',
          items: [
            { heading: 'Write the brief', body: 'Align on audience before drawing boxes.' },
            { heading: 'Show real data', body: 'Keep charts and tables natively editable.' },
            { heading: 'Verify renders', body: 'Inspect typography and contrast on canvas.' },
          ],
        },
      },
    )

    expect(recomposed.result.success, JSON.stringify(recomposed.result)).toBe(true)
    expect(recomposed.snapshotRequested).toBe(true)
    expect(recomposed.project.slides).toHaveLength(20)
    expect(recomposed.project.slides[2].id).toBe(originalSlideId)
    expect(recomposed.project.slides[2].design?.layout).toBe('bento')
    expect(recomposed.project.slides[2].design?.direction).toBe('studio')
    expect(recomposed.project.slides[0]).toEqual(frozenDeck.slides[0])
    expect(recomposed.project.slides[11]).toEqual(frozenDeck.slides[11])
    expect(recomposed.project.transitions).toEqual(originalTransitions)
  })

  it('switches an entire deck coherently across directions via updateDesignSystem while preserving diagram topology', async () => {
    const { outcome: techOutcome } = await compose(designFixture('technical'))
    const techDeck = freeze(techOutcome.project)
    const archIdx = techDeck.slides.findIndex(s => s.design?.layout === 'architecture')
    const beforeLines = techDeck.slides[archIdx].elements
      .filter(el => el.type === 'line')
      .map(el => {
        const c = el.content as LineContent
        return [el.id, c.startConnection, c.endConnection, c.label]
      })

    const switched = await applyAgentTool(
      { project: techDeck, activeSlideIndex: 0 },
      'updateDesignSystem',
      { direction: 'editorial', rationale: 'Executive board readout on warm paper.' },
    )

    expect(switched.result.success, JSON.stringify(switched.result)).toBe(true)
    expect(switched.snapshotRequested).toBe(true)
    expect(switched.project.slides.every(s => s.design?.direction === 'editorial')).toBe(true)
    expect(switched.project.slides[0].background).toBe(DESIGN_DIRECTIONS.editorial.canvas)
    expect(switched.project.slides[1].background).toBe(DESIGN_DIRECTIONS.editorial.accent)

    const afterTable = switched.project.slides
      .flatMap(s => s.elements)
      .find(el => el.type === 'table')!.content as TableContent
    expect(afterTable.backgroundColor).toBe(DESIGN_DIRECTIONS.editorial.surface)
    expect(afterTable.textColor).toBe(DESIGN_DIRECTIONS.editorial.ink)

    const afterLines = switched.project.slides[archIdx].elements
      .filter(el => el.type === 'line')
      .map(el => {
        const c = el.content as LineContent
        return [el.id, c.startConnection, c.endConnection, c.label]
      })
    expect(afterLines).toEqual(beforeLines)
  })

  it('adds, updates, and audits native image elements via element tools', async () => {
    const base = freeze(project())
    const added = await applyAgentTool(
      { project: base, activeSlideIndex: 0 },
      'addImageElement',
      {
        id: 'hero-photo',
        src: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=1200',
        alt: 'Circuit board macro photography',
        mask: 'pill',
        focalPoint: { x: 0.25, y: 0.75 },
        x: 640,
        y: 120,
        width: 480,
        height: 360,
      },
    )

    expect(added.result.success, JSON.stringify(added.result)).toBe(true)
    const imgEl = added.project.slides[0].elements.find(el => el.id === 'hero-photo')
    expect(imgEl?.type).toBe('image')
    expect(imgEl?.content).toMatchObject({
      alt: 'Circuit board macro photography',
      mask: 'pill',
      focalPoint: { x: 0.25, y: 0.75 },
    })

    const updated = await applyAgentTool(
      { project: freeze(added.project), activeSlideIndex: 0 },
      'updateImageElement',
      {
        elementId: 'hero-photo',
        mask: 'circle',
        objectFit: 'contain',
        caption: 'Figure 1 — Hardware substrate',
      },
    )
    expect(updated.result.success, JSON.stringify(updated.result)).toBe(true)
    const updatedContent = updated.project.slides[0].elements[0].content as ImageContent
    expect(updatedContent.mask).toBe('circle')
    expect(updatedContent.objectFit).toBe('contain')
    expect(updatedContent.caption).toBe('Figure 1 — Hardware substrate')

    // Evaluator catches missing alt or invalid src on raw corrupted slides
    const corruptedSlide = {
      ...updated.project.slides[0],
      elements: [
        {
          ...updated.project.slides[0].elements[0],
          content: { src: 'http://localhost/private.png', alt: '', decorative: false } as ImageContent,
        },
      ],
    }
    const audit = evaluateSlideAccessibility(corruptedSlide, 0)
    expect(audit.issues.map(i => i.id)).toEqual([
      'image-src-issue-hero-photo',
      'image-alt-issue-hero-photo',
    ])
  })

  it('promotes per-item source to top-level slide source and handles realistic metric calculation decks', async () => {
    const base = freeze(project())
    const itemSourcedMetric = {
      documentTitle: 'System Scale Metrics',
      brief: designFixture('technical').brief,
      slides: [
        {
          id: 'scale-metric',
          layout: 'metric',
          title: 'Peak Streaming Throughput',
          items: [
            {
              value: '~100,000 req / sec',
              heading: 'Global edge requests',
              body: 'Peak concurrent API requests handled across regional gateways.',
              source: 'Illustrative back-of-the-envelope estimate',
            },
          ],
        },
      ],
    }

    const promoted = await applyAgentTool({ project: base, activeSlideIndex: 0 }, 'composeDeck', itemSourcedMetric)
    expect(promoted.result.success, JSON.stringify(promoted.result)).toBe(true)
    expect(promoted.project.slides[0].design?.source).toBe('Illustrative back-of-the-envelope estimate')
    expect(evaluateSlideAccessibility(promoted.project.slides[0], 0).issues).toEqual([])
    expect(evaluateSlideGeometry(promoted.project.slides[0], 0).issues).toEqual([])

    const unsourcedMetric = {
      ...itemSourcedMetric,
      slides: [
        {
          id: 'scale-metric-missing-source',
          layout: 'metric',
          title: 'Scalability Decisions',
          items: [
            {
              value: '~100,000 req / sec',
              heading: 'Global edge requests',
              body: 'Peak concurrent API requests handled across regional gateways.',
            },
          ],
        },
      ],
    }
    const rejected = await applyAgentTool({ project: base, activeSlideIndex: 0 }, 'composeDeck', unsourcedMetric)
    expect(rejected.result.success).toBe(false)
    expect(String(rejected.result.error)).toContain('top-level `source` field on the slide')
    expect(rejected.project).toBe(base)

    const multiDeck = await compose({
      documentTitle: 'Netflix Architecture & Capacity Estimates',
      brief: {
        ...designFixture('technical').brief,
        brandKit: {
          name: 'Sleek Milestone',
          primaryHex: '#16343A',
          secondaryHex: '#08083A',
          canvasHex: '#000000',
          mode: 'dark',
          headingFont: 'Space Grotesk',
          bodyFont: 'Inter',
        },
      },
      slides: [
        {
          id: 'intro',
          layout: 'hero',
          kicker: 'System Architecture',
          title: 'Netflix Global Streaming Architecture',
          subtitle: 'Key scalability decisions and capacity estimates',
        },
        {
          id: 'control-plane',
          layout: 'architecture',
          title: 'Control Plane & Playback Flow',
          subtitle: 'Stateless edge routing into regional microservices',
          nodes: [
            { id: 'client', shapeType: 'client', label: 'Client App', layer: 'Edge' },
            { id: 'zuul', shapeType: 'server', label: 'API Gateway', layer: 'Control Plane' },
            { id: 'playback', shapeType: 'server', label: 'Playback Svc', layer: 'Control Plane' },
          ],
          edges: [
            { from: 'client', to: 'zuul', label: 'HTTPS' },
            { from: 'zuul', to: 'playback', label: 'Route' },
          ],
        },
        {
          id: 'single-metric',
          layout: 'metric',
          title: 'Edge Cache Hit Rate',
          source: 'Illustrative back-of-the-envelope estimate',
          items: [
            {
              value: '~100,000 req / sec',
              heading: 'Control-plane peak QPS',
              body: 'Estimated peak requests handled before edge caching absorbs static playback metadata.',
            },
          ],
        },
        {
          id: 'capacity-math',
          layout: 'multi-metric',
          title: 'Back-of-the-Envelope Capacity Estimates',
          subtitle: 'Peak streaming demand and storage footprint assumptions',
          source: 'Illustrative back-of-the-envelope estimate',
          items: [
            { value: '~100K req/sec', heading: 'API Peak QPS', body: 'Daily peak request rate across edge gateways.', featured: true },
            { value: '~50 Tbps', heading: 'Video Egress', body: 'Estimated aggregate bitrate at 10M concurrent streams.' },
            { value: '~2.5 PB', heading: 'Catalog Storage', body: 'Multi-bitrate encoded titles replicated across edge POPs.' },
            { value: '< 50 ms', heading: 'Startup Latency', body: 'Target manifest and license fetch budget from regional nodes.' },
          ],
        },
      ],
    })
    expect(multiDeck.outcome.result.success, JSON.stringify(multiDeck.outcome.result)).toBe(true)
    expect(multiDeck.outcome.project.slides).toHaveLength(4)
    for (const [index, slide] of multiDeck.outcome.project.slides.entries()) {
      expect(evaluateSlideAccessibility(slide, index).issues, slide.name).toEqual([])
      if (slide.design?.layout !== 'architecture') {
        expect(evaluateSlideGeometry(slide, index).issues, slide.name).toEqual([])
      }
    }
  })

  it('compiles nested parentLayer container hierarchies, semantic tier strokes, and AWS icons in architecture slides', async () => {
    const { outcome } = await compose({
      documentTitle: 'AWS Nested Topology',
      brief: designFixture('technical').brief,
      slides: [
        {
          id: 'aws-nested',
          layout: 'architecture',
          title: 'Multi-Tier AWS VPC Architecture',
          subtitle: 'Nested region and subnet containers with semantic node roles',
          sections: [
            { layer: 'AWS', label: 'AWS Cloud (us-east-1)' },
            { layer: 'Private Subnet', label: 'Private Subnet' },
          ],
          nodes: [
            { id: 'client', shapeType: 'client', label: 'Web Client' },
            { id: 'api', shapeType: 'server', label: 'API Service', layer: 'Private Subnet', parentLayer: 'AWS' },
            { id: 'db', shapeType: 'database', label: 'Primary RDS', layer: 'Private Subnet', parentLayer: 'AWS' },
            { id: 'fn', shapeType: 'aws-icon', label: 'Lambda', layer: 'Private Subnet', parentLayer: 'AWS' },
          ],
          edges: [
            { from: 'client', to: 'api', label: 'HTTPS' },
            { from: 'api', to: 'db', label: 'SQL' },
            { from: 'api', to: 'fn', label: 'Invoke' },
          ],
        },
      ],
    })

    expect(outcome.result.success, JSON.stringify(outcome.result)).toBe(true)
    const slide = outcome.project.slides[0]
    expect(slide.background).toContain('radial-gradient(')
    expect(slide.background).toContain(DESIGN_DIRECTIONS.technical.canvas)

    const sections = slide.elements.filter(el => el.type === 'section')
    expect(sections.length).toBeGreaterThanOrEqual(2)
    const awsSection = sections.find(s => (s.content as SectionContent).label === 'AWS Cloud (us-east-1)')
    const subnetSection = sections.find(s => (s.content as SectionContent).label === 'Private Subnet')
    expect(awsSection).toBeDefined()
    expect(subnetSection).toBeDefined()
    expect(awsSection!.size.width).toBeGreaterThan(subnetSection!.size.width)
    expect(awsSection!.size.height).toBeGreaterThan(subnetSection!.size.height)
    expect(awsSection!.zIndex).toBeLessThan(subnetSection!.zIndex)

    const clientShape = slide.elements.find(el => el.id === 'client')?.content as ShapeContent
    const apiShape = slide.elements.find(el => el.id === 'api')?.content as ShapeContent
    const dbShape = slide.elements.find(el => el.id === 'db')?.content as ShapeContent
    const fnShape = slide.elements.find(el => el.id === 'fn')?.content as ShapeContent

    expect(clientShape.stroke).toBe(DESIGN_DIRECTIONS.technical.border)
    expect(apiShape.stroke).toBe(DESIGN_DIRECTIONS.technical.accent)
    expect(dbShape.stroke).toBe(DESIGN_DIRECTIONS.technical.ink)
    expect(new Set([clientShape.stroke, apiShape.stroke, dbShape.stroke]).size).toBe(3)
    expect(fnShape.iconPath).toContain('Lambda')
    expect(evaluateSlideAccessibility(slide, 0).issues).toEqual([])
  })

  it('auto-orients dense 12-node architecture diagrams as TB within bounds and passes verifyArchitecture', async () => {
    const nodes = [
      { id: 'web', shapeType: 'client', label: 'Web App', layer: 'Clients' },
      { id: 'mobile', shapeType: 'user', label: 'Mobile App', layer: 'Clients' },
      { id: 'cdn', shapeType: 'cloud', label: 'CloudFront', layer: 'Edge' },
      { id: 'waf', shapeType: 'cloud', label: 'Edge WAF', layer: 'Edge' },
      { id: 'gw', shapeType: 'server', label: 'API Gateway', layer: 'Compute' },
      { id: 'auth', shapeType: 'server', label: 'Auth Service', layer: 'Compute' },
      { id: 'play', shapeType: 'server', label: 'Playback Svc', layer: 'Compute' },
      { id: 'bill', shapeType: 'server', label: 'Billing Svc', layer: 'Compute' },
      { id: 'cache', shapeType: 'database', label: 'Redis Cache', layer: 'Data' },
      { id: 'db', shapeType: 'database', label: 'Primary DB', layer: 'Data' },
      { id: 'bus', shapeType: 'queue', label: 'Event Bus', layer: 'Data' },
      { id: 's3', shapeType: 'bucket', label: 'Media Store', layer: 'Data' },
    ]
    const edges = [
      { from: 'web', to: 'cdn' },
      { from: 'mobile', to: 'waf' },
      { from: 'cdn', to: 'gw' },
      { from: 'cdn', to: 'auth' },
      { from: 'waf', to: 'play' },
      { from: 'waf', to: 'bill' },
      { from: 'gw', to: 'cache' },
      { from: 'auth', to: 'cache' },
      { from: 'play', to: 'db' },
      { from: 'play', to: 's3' },
      { from: 'bill', to: 'bus' },
    ]

    const { outcome } = await compose({
      documentTitle: 'Dense 12-Node Topology',
      brief: designFixture('technical').brief,
      slides: [
        {
          id: 'dense-arch',
          layout: 'architecture',
          title: '12-Node Distributed Pipeline',
          subtitle: 'Auto-oriented top-to-bottom layout for dense topologies',
          nodes,
          edges,
        },
      ],
    })

    expect(outcome.result.success, JSON.stringify(outcome.result)).toBe(true)
    const slide = outcome.project.slides[0]
    const shapes = slide.elements.filter(el => el.type === 'shape')
    expect(shapes).toHaveLength(12)
    for (const shape of shapes) {
      expect(shape.position.x).toBeGreaterThanOrEqual(0)
      expect(shape.position.y).toBeGreaterThanOrEqual(0)
      expect(shape.position.x + shape.size.width).toBeLessThanOrEqual(1280)
      expect(shape.position.y + shape.size.height).toBeLessThanOrEqual(720)
      const content = shape.content as ShapeContent
      expect(content.labelFontSize).toBeGreaterThanOrEqual(12)
      expect(content.labelFontSize).toBeLessThanOrEqual(16)
    }

    const lines = slide.elements.filter(el => el.type === 'line')
    expect(lines).toHaveLength(11)
    for (const line of lines) {
      const lc = line.content as LineContent
      expect(lc.startConnection?.handleId).toBe('bottom')
      expect(lc.endConnection?.handleId).toBe('top')
    }
    expect(evaluateSlideAccessibility(slide, 0).issues).toEqual([])
  })

  it('falls back verbose hero titles to 56px and supports accentImage on hero/statement presets when schema includes accentImage', async () => {
    const { outcome: fallbackOutcome } = await compose({
      documentTitle: 'Hero Fallback',
      // Light directions keep the 790px headline frame beside the color field, which exercises the 56px fallback.
      brief: designFixture('minimal').brief,
      slides: [
        {
          id: 'hero-verbose',
          layout: 'hero',
          kicker: 'System Design',
          title: 'Global Streaming Architecture and Regional Failover Engineering Decisions',
          subtitle: 'Multi-region edge routing and back-of-the-envelope capacity estimates.',
        },
      ],
    })

    expect(fallbackOutcome.result.success, JSON.stringify(fallbackOutcome.result)).toBe(true)
    const fallbackSlide = fallbackOutcome.project.slides[0]
    const fallbackTitle = fallbackSlide.elements.find(el => el.id.endsWith('-title'))?.content as TextContent
    expect(fallbackTitle.fontSize).toBe(56)
    expect(evaluateSlideAccessibility(fallbackSlide, 0).issues).toEqual([])
    expect(evaluateSlideGeometry(fallbackSlide, 0).issues).toEqual([])

    if ('accentImage' in ComposedSlideSchema.shape) {
      const { outcome } = await compose({
        documentTitle: 'Accent Image Presets',
        brief: designFixture('technical').brief,
        slides: [
          {
            id: 'hero-accent',
            layout: 'hero',
            kicker: 'System Design',
            title: 'Global Streaming Architecture and Regional Failover Engineering Decisions',
            subtitle: 'Multi-region edge routing and back-of-the-envelope capacity estimates.',
            accentImage: {
              position: 'right',
              src: '/images/library/technical-contours.webp',
              alt: 'Technical contour visualization',
            },
          },
          {
            id: 'statement-bg',
            layout: 'statement',
            title: 'Resilience begins at the edge.',
            subtitle: 'Every regional gateway sheds load gracefully before upstream saturation.',
            accentImage: {
              position: 'background',
              src: '/images/library/technical-contours.webp',
              alt: 'Background contour texture',
            },
          },
        ],
      })

      expect(outcome.result.success, JSON.stringify(outcome.result)).toBe(true)
      const heroSlide = outcome.project.slides[0]
      const heroImg = heroSlide.elements.find(el => el.type === 'image')
      const heroTitle = heroSlide.elements.find(el => el.id.endsWith('-title'))?.content as TextContent
      expect(heroImg).toBeDefined()
      expect((heroImg!.content as ImageContent).src).toBe('/images/library/technical-contours.webp')
      expect(heroTitle.fontSize).toBe(56)
      expect(evaluateSlideAccessibility(heroSlide, 0).issues).toEqual([])
      expect(evaluateSlideGeometry(heroSlide, 0).issues).toEqual([])

      const stmtSlide = outcome.project.slides[1]
      const stmtBgImg = stmtSlide.elements.find(el => el.type === 'image')
      expect(stmtBgImg).toBeDefined()
      expect(stmtBgImg!.designRole).toBe('background')
      expect(evaluateSlideAccessibility(stmtSlide, 1).issues).toEqual([])
      expect(evaluateSlideGeometry(stmtSlide, 1).issues).toEqual([])
    }
  })

  it('attaches accentImage to extended layouts such as multi-metric during composeDeck', async () => {
    const fixture = designFixture('studio')
    const baseMultiMetric = fixture.slides.find(s => s.layout === 'multi-metric')!
    const { outcome } = await compose({
      documentTitle: 'Multi-Metric Accent Image',
      brief: fixture.brief,
      slides: [
        {
          ...baseMultiMetric,
          id: 'multi-metric-accent',
          accentImage: {
            position: 'right',
            src: '/images/library/technical-contours.webp',
            alt: 'Metric illustration',
          },
        },
      ],
    })

    expect(outcome.result.success, JSON.stringify(outcome.result)).toBe(true)
    const slide = outcome.project.slides[0]
    const img = slide.elements.find(el => el.type === 'image')
    expect(img).toBeDefined()
    expect((img!.content as ImageContent).src).toBe('/images/library/technical-contours.webp')
    expect(evaluateSlideAccessibility(slide, 0).issues).toEqual([])
    expect(evaluateSlideGeometry(slide, 0).issues).toEqual([])
  })
})
