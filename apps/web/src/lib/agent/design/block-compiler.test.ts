import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import type { ImageContent, LineContent, Project, ShapeContent, TextContent } from '@motionslides/shared'
import { applyAgentTool, agentToolSchemas } from '../tools'
import { attachAccentImage } from './block-compiler'
import { compileBrandTokens } from './brand-compiler'
import { ComposedSlideSchema } from './composed-schema'
import { DESIGN_DIRECTIONS, DESIGN_DIRECTION_IDS } from './directions'
import { composeExtended } from './extended-layouts'
import { designFixture } from './fixtures'
import { layoutText } from './text-metrics'
import { evaluateSlideAccessibility, evaluateSlideGeometry, evaluateSlideTopology } from '../evaluation/static-evaluator'

function emptyProject(): Project {
  return {
    id: 'p-blocks',
    name: 'Blocks Test',
    description: '',
    slides: [{ id: 's0', name: 'Slide 1', elements: [], background: '#0a0a0a' }],
    transitions: [],
    prototypeLayout: {},
    createdAt: 1,
    updatedAt: 1,
    synced: true,
    shareKey: 'k',
    visibility: 'private',
  }
}

describe('Gamma-style composable block layout engine', () => {
  it('exposes valid JSON schema for composeDeck including nested blocks', () => {
    expect(() =>
      z.toJSONSchema(agentToolSchemas.composeDeck.inputSchema as z.ZodType, { unrepresentable: 'any' }),
    ).not.toThrow()
  })

  it('pairs a bounded ELK architecture diagram with right-hand decision & capacity cards cleanly', async () => {
    const result = await applyAgentTool(
      { project: emptyProject(), activeSlideIndex: 0 },
      'composeDeck',
      {
        documentTitle: 'Netflix Playback Path',
        brief: designFixture('technical').brief,
        slides: [
          {
            id: 'playback-split',
            layout: 'blocks',
            kicker: 'Control Plane',
            title: 'Regional Playback Routing & Capacity Budget',
            subtitle: 'ELK-laid architecture paired with key scalability decisions',
            source: 'Illustrative back-of-the-envelope estimate',
            blocks: {
              direction: 'row',
              gap: 'lg',
              align: 'stretch',
              children: [
                {
                  kind: 'card',
                  id: 'arch-card',
                  variant: 'bordered',
                  weight: 7,
                  children: [
                    {
                      kind: 'diagram',
                      id: 'playback-elk',
                      direction: 'LR',
                      sections: [
                        { layer: 'Edge', label: 'Edge Layer' },
                        { layer: 'Core', label: 'Core Services' },
                      ],
                      nodes: [
                        { id: 'client', shapeType: 'client', label: 'Client App', layer: 'Edge' },
                        { id: 'zuul', shapeType: 'server', label: 'API Gateway', layer: 'Core' },
                        { id: 'play', shapeType: 'server', label: 'Playback Svc', layer: 'Core' },
                      ],
                      edges: [
                        { from: 'client', to: 'zuul', label: 'TLS' },
                        { from: 'zuul', to: 'play', label: 'Route' },
                      ],
                    },
                  ],
                },
                {
                  kind: 'stack',
                  id: 'right-rail',
                  direction: 'column',
                  gap: 'md',
                  weight: 5,
                  children: [
                    {
                      kind: 'card',
                      id: 'qps-card',
                      variant: 'elevated',
                      accentBar: 'top',
                      children: [
                        {
                          kind: 'stat',
                          id: 'peak-qps',
                          value: '~100K req/s',
                          label: 'Gateway peak throughput',
                          detail: 'Sharded across multi-AZ Stateless Zuul clusters.',
                          icon: 'gauge',
                          trend: '+35% YoY',
                        },
                      ],
                    },
                    {
                      kind: 'card',
                      id: 'cache-card',
                      variant: 'elevated',
                      children: [
                        {
                          kind: 'progress',
                          id: 'evcache-hit',
                          label: 'EVCache hit ratio',
                          valueLabel: '98.5%',
                          percent: 98.5,
                          detail: 'Shields downstream Cassandra tiers during prime-time bursts.',
                        },
                      ],
                    },
                    {
                      kind: 'callout',
                      id: 'failover-note',
                      badge: 'Resilience',
                      heading: 'Active-active region evacuation',
                      body: 'DNS + Zuul traffic shifting evacuates an entire AWS region in under 6 minutes.',
                      tone: 'neutral',
                    },
                  ],
                },
              ],
            },
          },
        ],
      },
    )

    expect(result.result.success, JSON.stringify(result.result)).toBe(true)
    const slide = result.project.slides[0]
    expect(slide.elements.some(el => el.type === 'section')).toBe(true)
    expect(slide.elements.some(el => el.type === 'line')).toBe(true)
    const rightCard = slide.elements.find(el => el.id === 'ms-compose-playback-split-qps-card')
    const archCard = slide.elements.find(el => el.id === 'ms-compose-playback-split-arch-card')
    expect(rightCard).toBeDefined()
    expect(archCard).toBeDefined()
    expect(archCard!.position.x + archCard!.size.width).toBeLessThan(rightCard!.position.x)
    expect(rightCard!.size.height).toBeLessThan(260)
    expect(evaluateSlideAccessibility(slide, 0).issues).toEqual([])
    expect(evaluateSlideGeometry(slide, 0).issues).toEqual([])
  })

  it.each(DESIGN_DIRECTION_IDS)('compiles capacity calculation & icon blocks in %s with zero contrast or geometry issues', async (direction) => {
    const result = await applyAgentTool(
      { project: emptyProject(), activeSlideIndex: 0 },
      'composeDeck',
      {
        documentTitle: 'Capacity Math',
        brief: designFixture(direction).brief,
        slides: [
          {
            id: 'math-slide',
            layout: 'blocks',
            kicker: 'Scale Math',
            title: 'Back-of-the-Envelope Streaming Footprint',
            source: 'Illustrative back-of-the-envelope estimate',
            blocks: {
              direction: 'column',
              gap: 'md',
              children: [
                {
                  kind: 'stack',
                  id: 'kpi-row',
                  direction: 'row',
                  gap: 'md',
                  children: [
                    {
                      kind: 'card',
                      id: 'c1',
                      variant: 'accent',
                      children: [
                        { kind: 'stat', id: 's1', value: '50 Tbps', label: 'Peak CDN egress', icon: 'globe' },
                      ],
                    },
                    {
                      kind: 'card',
                      id: 'c2',
                      variant: 'elevated',
                      accentBar: 'top',
                      children: [
                        { kind: 'stat', id: 's2', value: '2.5 PB', label: 'Encoded master library', icon: 'hard-drive' },
                      ],
                    },
                    {
                      kind: 'card',
                      id: 'c3',
                      variant: 'elevated',
                      children: [
                        { kind: 'stat', id: 's3', value: '< 180 ms', label: 'Playback start SLA', icon: 'zap' },
                      ],
                    },
                  ],
                },
                {
                  kind: 'stack',
                  id: 'detail-row',
                  direction: 'row',
                  gap: 'md',
                  children: [
                    {
                      kind: 'card',
                      id: 'pillar-card',
                      variant: 'elevated',
                      weight: 6,
                      children: [
                        { kind: 'icon-item', id: 'ii1', icon: 'server', heading: 'Open Connect ISP caching', body: 'Pre-positions top 95% catalog titles inside ISP edge appliances overnight.' },
                        { kind: 'divider', id: 'div1' },
                        { kind: 'icon-item', id: 'ii2', icon: 'shield', heading: 'Adaptive bitrate fallback', body: 'Drops cleanly from 4K HDR to 720p under localized congestion.' },
                      ],
                    },
                    {
                      kind: 'card',
                      id: 'util-card',
                      variant: 'elevated',
                      weight: 6,
                      children: [
                        { kind: 'progress', id: 'p1', label: 'Edge offload ratio', valueLabel: '95%', percent: 95 },
                        { kind: 'progress', id: 'p2', label: 'Manifest cache hit', valueLabel: '88%', percent: 88 },
                      ],
                    },
                  ],
                },
              ],
            },
          },
        ],
      },
    )

    expect(result.result.success, JSON.stringify(result.result)).toBe(true)
    const slide = result.project.slides[0]
    expect(evaluateSlideAccessibility(slide, 0).issues).toEqual([])
    expect(evaluateSlideGeometry(slide, 0).issues).toEqual([])
  })

  it('compiles native chart, table, and code islands inside blocks and restyles cleanly across directions', async () => {
    const result = await applyAgentTool(
      { project: emptyProject(), activeSlideIndex: 0 },
      'composeDeck',
      {
        documentTitle: 'Evidence Deck',
        brief: designFixture('studio').brief,
        slides: [
          {
            id: 'evidence',
            layout: 'blocks',
            title: 'Latency Distribution & Routing Policy',
            blocks: {
              direction: 'row',
              gap: 'md',
              children: [
                {
                  kind: 'card',
                  id: 'chart-box',
                  variant: 'elevated',
                  weight: 6,
                  children: [
                    {
                      kind: 'chart',
                      id: 'lat-chart',
                      chart: {
                        title: 'P95 Start Latency (ms)',
                        chartType: 'bar',
                        data: [
                          { label: 'CDN Edge', value: 42 },
                          { label: 'Regional POP', value: 118 },
                          { label: 'Origin Fallback', value: 290 },
                        ],
                      },
                    },
                  ],
                },
                {
                  kind: 'card',
                  id: 'code-box',
                  variant: 'elevated',
                  weight: 6,
                  children: [
                    {
                      kind: 'code',
                      id: 'route-code',
                      code: {
                        title: 'steering.ts',
                        language: 'typescript',
                        value: 'export function pickPop(pops: Pop[]) {\n  return pops.filter(p => p.healthy)[0]\n}',
                        highlightLines: [2],
                      },
                    },
                    {
                      kind: 'list',
                      id: 'notes-list',
                      heading: 'Failover guarantees',
                      style: 'check',
                      bullets: ['Zero client stall under single POP outage', 'Sub-second steer recalculation'],
                    },
                  ],
                },
              ],
            },
          },
        ],
      },
    )

    expect(result.result.success, JSON.stringify(result.result)).toBe(true)
    const slide = result.project.slides[0]
    expect(slide.elements.some(el => el.type === 'chart')).toBe(true)
    expect(slide.elements.some(el => el.type === 'code')).toBe(true)

    const restyled = await applyAgentTool(
      { project: result.project, activeSlideIndex: 0 },
      'updateDesignSystem',
      { direction: 'editorial', rationale: 'Switch to light editorial paper' },
    )
    expect(restyled.result.success).toBe(true)
    expect(evaluateSlideAccessibility(restyled.project.slides[0], 0).issues).toEqual([])
  })

  it('applies per-theme personalities (cardStyle, cardRadius, canvasTexture) and custom BrandKit overrides', async () => {
    for (const direction of DESIGN_DIRECTION_IDS) {
      const d = DESIGN_DIRECTIONS[direction]
      expect(d.cardStyle).toBeDefined()
      expect(d.cardRadius).toBeGreaterThan(0)
      expect(d.canvasTexture).toBeDefined()
    }

    const techRes = await applyAgentTool(
      { project: emptyProject(), activeSlideIndex: 0 },
      'composeDeck',
      {
        documentTitle: 'Tech Personality',
        brief: designFixture('technical').brief,
        slides: [
          {
            id: 'tech-card',
            layout: 'blocks',
            title: 'Glass Card & Dot-Grid Canvas',
            blocks: {
              direction: 'column',
              children: [
                {
                  kind: 'card',
                  id: 'g-card',
                  variant: 'elevated',
                  children: [{ kind: 'heading', id: 'h1', text: 'Blueprint Layer' }],
                },
              ],
            },
          },
        ],
      },
    )
    expect(techRes.result.success, JSON.stringify(techRes.result)).toBe(true)
    const techSlide = techRes.project.slides[0]
    expect(techSlide.background).toContain('radial-gradient(circle,')
    expect(techSlide.background).toContain(DESIGN_DIRECTIONS.technical.canvas)
    const techCardShape = techSlide.elements.find(el => el.id === 'ms-compose-tech-card-g-card')!.content as ShapeContent
    expect(techCardShape.glass).toBe(true)
    expect(techCardShape.cornerRadius).toBe(DESIGN_DIRECTIONS.technical.cardRadius)

    const brutalTokens = compileBrandTokens({
      name: 'Brutalist Brand',
      primaryHex: '#E11D48',
      mode: 'light',
      headingFont: 'Space Grotesk',
      bodyFont: 'Inter',
      cardStyle: 'brutalist',
      cardRadius: 4,
      canvasTexture: 'clean',
    })
    expect(brutalTokens.cardStyle).toBe('brutalist')
    expect(brutalTokens.cardRadius).toBe(4)

    const brutalRes = await applyAgentTool(
      { project: emptyProject(), activeSlideIndex: 0 },
      'composeDeck',
      {
        documentTitle: 'Brutalist Deck',
        brief: { ...designFixture('minimal').brief, brandKit: { name: 'Brutalist Brand', primaryHex: '#E11D48', mode: 'light', headingFont: 'Space Grotesk', bodyFont: 'Inter', cardStyle: 'brutalist', cardRadius: 4, canvasTexture: 'clean' } },
        slides: [
          {
            id: 'brutal-slide',
            layout: 'blocks',
            title: 'Sharp Brutalist Surface',
            blocks: {
              direction: 'column',
              children: [
                {
                  kind: 'card',
                  id: 'b-card',
                  variant: 'elevated',
                  children: [{ kind: 'text', id: 't1', text: 'High contrast 2px ink borders with sharp corners.' }],
                },
              ],
            },
          },
        ],
      },
    )
    expect(brutalRes.result.success, JSON.stringify(brutalRes.result)).toBe(true)
    const brutalSlide = brutalRes.project.slides[0]
    const bShape = brutalSlide.elements.find(el => el.id === 'ms-compose-brutal-slide-b-card')!.content as ShapeContent
    expect(bShape.strokeWidth).toBe(2)
    expect(bShape.cornerRadius).toBe(4)
    expect(bShape.shadow).toBe('none')
    expect(evaluateSlideAccessibility(brutalSlide, 0).issues).toEqual([])
    expect(evaluateSlideGeometry(brutalSlide, 0).issues).toEqual([])
  })

  it.each(DESIGN_DIRECTION_IDS)('compiles all 4 Gamma Smart Blocks cleanly in %s with zero contrast, geometry, or topology issues', async (direction) => {
    const result = await applyAgentTool(
      { project: emptyProject(), activeSlideIndex: 0 },
      'composeDeck',
      {
        documentTitle: 'Smart Blocks Suite',
        brief: designFixture(direction).brief,
        slides: [
          {
            id: 'vs-slide',
            layout: 'blocks',
            kicker: 'Tradeoff',
            title: 'Active-Active vs Active-Passive Failover',
            blocks: {
              direction: 'column',
              children: [
                {
                  kind: 'vs-comparison',
                  id: 'failover-vs',
                  leftTitle: 'Active-Active Multi-Region',
                  leftPoints: ['Sub-second regional failover', 'Full utilization across AZs', 'Zero cold-standby capacity'],
                  rightTitle: 'Active-Passive Standby',
                  rightPoints: ['DNS TTL propagation lag', 'Idle standby compute waste', 'Cold cache on evacuation'],
                  leftTone: 'accent',
                  rightTone: 'muted',
                },
              ],
            },
          },
          {
            id: 'chevron-slide',
            layout: 'blocks',
            kicker: 'Pipeline',
            title: 'Request Steering Lifecycle',
            blocks: {
              direction: 'column',
              children: [
                {
                  kind: 'chevron-steps',
                  id: 'steer-steps',
                  steps: [
                    { label: 'DNS Resolve', detail: 'Route user to nearest healthy edge POP.' },
                    { label: 'Token Auth', detail: 'Verify playback entitlement at Zuul.' },
                    { label: 'Manifest Build', detail: 'Rank CDN OCA URLs by RTT & load.' },
                    { label: 'Stream Start', detail: 'Client fetches initial 2s segment.' },
                  ],
                },
              ],
            },
          },
          {
            id: 'pyramid-slide',
            layout: 'blocks',
            kicker: 'Caching Tiers',
            title: 'Latency & Offload Hierarchy',
            blocks: {
              direction: 'column',
              children: [
                {
                  kind: 'pyramid',
                  id: 'cache-pyr',
                  tiers: [
                    { label: 'Client Buffer', detail: 'Local MSE segments prevent micro-stalls.' },
                    { label: 'ISP Open Connect', detail: 'Serves 95% of peak video bytes inside ISP.' },
                    { label: 'Regional POP', detail: 'Long-tail catalog & manifest assembly.' },
                    { label: 'S3 Origin', detail: 'Durable master media archive across regions.' },
                  ],
                },
              ],
            },
          },
          {
            id: 'cycle-slide',
            layout: 'blocks',
            kicker: 'Flywheel',
            title: 'Adaptive Quality Feedback Loop',
            blocks: {
              direction: 'column',
              children: [
                {
                  kind: 'cycle-hub',
                  id: 'qoe-loop',
                  centerLabel: 'Playback QoE',
                  nodes: [
                    { label: 'Measure RTT', detail: 'Per-chunk throughput' },
                    { label: 'Pick Bitrate', detail: 'ABR ladder switch' },
                    { label: 'Steer CDN', detail: 'Fallback on stalls' },
                    { label: 'Emit Telemetry', detail: 'Kafka QoE stream' },
                    { label: 'Retrain Policy', detail: 'Nightly model tune' },
                  ],
                },
              ],
            },
          },
        ],
      },
    )

    expect(result.result.success, JSON.stringify(result.result)).toBe(true)
    expect(result.project.slides).toHaveLength(4)

    for (const [idx, slide] of result.project.slides.entries()) {
      expect(evaluateSlideAccessibility(slide, idx).issues, `${direction} slide ${slide.id}`).toEqual([])
      expect(evaluateSlideGeometry(slide, idx).issues, `${direction} slide ${slide.id}`).toEqual([])
      expect(evaluateSlideTopology(slide, idx).issues, `${direction} slide ${slide.id}`).toEqual([])
    }

    const vsSlide = result.project.slides[0]
    expect(vsSlide.elements.some(el => el.type === 'text' && (el.content as TextContent).value === 'VS')).toBe(true)
    expect(vsSlide.elements.some(el => el.type === 'text' && (el.content as TextContent).value.startsWith('✓ '))).toBe(true)
    expect(vsSlide.elements.some(el => el.type === 'text' && (el.content as TextContent).value.startsWith('× '))).toBe(true)

    const chevronSlide = result.project.slides[1]
    expect(chevronSlide.elements.filter(el => el.type === 'line')).toHaveLength(3)

    const pyramidSlide = result.project.slides[2]
    const tier0 = pyramidSlide.elements.find(el => el.id === 'ms-compose-pyramid-slide-cache-pyr-tier-0')!
    const tier3 = pyramidSlide.elements.find(el => el.id === 'ms-compose-pyramid-slide-cache-pyr-tier-3')!
    expect(tier0.size.width).toBeLessThan(tier3.size.width)

    const cycleSlide = result.project.slides[3]
    expect(cycleSlide.elements.filter(el => el.type === 'line')).toHaveLength(5)
    expect(cycleSlide.elements.find(el => el.id === 'ms-compose-cycle-slide-qoe-loop-hub')).toBeDefined()
  })

  it.each([3, 4, 5, 6] as const)('keeps cycle-hub symmetric and overlap-free with %d nodes', async (count) => {
    const nodes = Array.from({ length: count }, (_, i) => ({
      label: `Stage ${i + 1}`,
      detail: `Step ${i + 1} telemetry`,
    }))
    const result = await applyAgentTool(
      { project: emptyProject(), activeSlideIndex: 0 },
      'composeDeck',
      {
        documentTitle: `Cycle ${count}`,
        brief: designFixture('studio').brief,
        slides: [
          {
            id: `cycle-${count}`,
            layout: 'blocks',
            title: `${count}-Node Cycle`,
            blocks: {
              direction: 'column',
              children: [
                { kind: 'cycle-hub', id: 'hub', centerLabel: 'Core Loop', nodes },
              ],
            },
          },
        ],
      },
    )
    expect(result.result.success, JSON.stringify(result.result)).toBe(true)
    const slide = result.project.slides[0]
    expect(evaluateSlideAccessibility(slide, 0).issues).toEqual([])
    expect(evaluateSlideGeometry(slide, 0).issues).toEqual([])
    expect(evaluateSlideTopology(slide, 0).issues).toEqual([])
    expect(slide.elements.filter(el => el.type === 'line' && (el.content as LineContent).lineType === 'curved')).toHaveLength(count)
  })

  it.each(['left', 'right', 'top', 'background'] as const)('renders accentImage at position=%s and passes accessibility & geometry', async (position) => {
    const result = await applyAgentTool(
      { project: emptyProject(), activeSlideIndex: 0 },
      'composeDeck',
      {
        documentTitle: 'Accent Image Deck',
        brief: designFixture('editorial').brief,
        slides: [
          {
            id: `img-${position}`,
            layout: 'blocks',
            kicker: 'Visual Anchor',
            title: 'Edge-to-Edge Media Integration',
            subtitle: 'Reflows headers and blocks cleanly around the accent image.',
            accentImage: {
              position,
              src: '/api/uploads/sample-architecture.webp',
              alt: 'Data center fiber interconnects',
              attribution: 'Photo: MotionSlides Studio',
            },
            blocks: {
              direction: 'column',
              children: [
                {
                  kind: 'card',
                  id: 'summary-card',
                  variant: 'elevated',
                  children: [
                    { kind: 'heading', id: 'h', text: 'Regional Edge Placement' },
                    { kind: 'text', id: 'b', text: 'Keeps latency below 40ms across metro regions.' },
                  ],
                },
              ],
            },
          },
        ],
      },
    )

    expect(result.result.success, JSON.stringify(result.result)).toBe(true)
    const slide = result.project.slides[0]
    const imgEl = slide.elements.find(el => el.type === 'image')!
    expect(imgEl).toBeDefined()
    expect((imgEl.content as ImageContent).mask).toBe('none')

    const titleEl = slide.elements.find(el => el.id.endsWith('-title'))!
    if (position === 'left') {
      expect(imgEl.size).toEqual({ width: 460, height: 720 })
      expect(imgEl.position).toEqual({ x: 0, y: 0 })
      expect(titleEl.position.x).toBe(520)
      expect(titleEl.size.width).toBe(700)
    } else if (position === 'right') {
      expect(imgEl.size).toEqual({ width: 460, height: 720 })
      expect(imgEl.position).toEqual({ x: 820, y: 0 })
      expect(titleEl.position.x).toBe(72)
      expect(titleEl.size.width).toBe(700)
    } else if (position === 'top') {
      expect(imgEl.size).toEqual({ width: 1280, height: 180 })
      expect(imgEl.position).toEqual({ x: 0, y: 0 })
      expect(titleEl.position.y).toBeGreaterThanOrEqual(200)
    } else {
      expect(imgEl.size).toEqual({ width: 1280, height: 720 })
      expect(imgEl.designRole).toBe('background')
      const scrim = slide.elements.find(el => el.id.endsWith('-accent-scrim'))!
      expect(scrim).toBeDefined()
      expect(scrim.opacity).toBeGreaterThanOrEqual(0.8)
    }

    expect(evaluateSlideAccessibility(slide, 0).issues).toEqual([])
    expect(evaluateSlideGeometry(slide, 0).issues).toEqual([])
  })

  it('prevents multi-metric KPI values like 260M and 15,000 from wrapping or clipping in Studio Outfit font', async () => {
    const kpiValues = ['260M', '100B+', '15,000', '1s']
    const result = await applyAgentTool(
      { project: emptyProject(), activeSlideIndex: 0 },
      'composeDeck',
      {
        documentTitle: 'Studio KPI Scale',
        brief: designFixture('studio').brief,
        slides: [
          {
            id: 'studio-kpis',
            layout: 'multi-metric',
            title: 'Global Streaming Scale',
            source: 'Illustrative back-of-the-envelope estimate',
            items: kpiValues.map((value, idx) => ({
              value,
              heading: `Metric ${idx + 1}`,
              body: 'Sustained global delivery footprint.',
              featured: idx === 0,
            })),
          },
        ],
      },
    )

    expect(result.result.success, JSON.stringify(result.result)).toBe(true)
    const slide = result.project.slides[0]
    const studio = DESIGN_DIRECTIONS.studio
    for (let i = 0; i < kpiValues.length; i++) {
      const valEl = slide.elements.find(el => el.id === `ms-compose-studio-kpis-item-${i}-value`)!
      const tc = valEl.content as TextContent
      expect(valEl.size.width).toBeGreaterThanOrEqual(200)
      const wrapped = layoutText(tc.value, valEl.size.width, tc.fontSize, {
        fontFamily: studio.headingFont,
        bold: true,
        letterSpacingEm: -0.02,
      })
      expect(wrapped.lines).toHaveLength(1)
      expect(valEl.size.height).toBeGreaterThanOrEqual(Math.ceil(tc.fontSize * 1.25) + 12)
    }
    expect(evaluateSlideAccessibility(slide, 0).issues).toEqual([])
    expect(evaluateSlideGeometry(slide, 0).issues).toEqual([])
  })

  it.each(['left', 'right', 'top', 'background'] as const)('attachAccentImage applies %s cleanly to non-blocks layouts like multi-metric', (position) => {
    const studio = DESIGN_DIRECTIONS.studio
    const rawSlide = ComposedSlideSchema.parse({
      id: `mm-${position}`,
      layout: 'multi-metric',
      title: 'Regional Capacity Budget',
      source: 'Illustrative estimate',
      accentImage: {
        position,
        src: '/api/uploads/sample-cdn.webp',
        alt: 'Fiber network backbone',
        attribution: 'Photo: Test',
      },
      items: [
        { value: '260M', heading: 'Subscribers', body: 'Active global households.', featured: true },
        { value: '100B+', heading: 'Daily Events', body: 'Telemetry ingested per day.' },
      ],
    })
    const compiled = composeExtended(rawSlide, studio)
    const withImg = attachAccentImage(compiled, rawSlide, studio)
    const imgEl = withImg.elements.find(el => el.id === `ms-compose-mm-${position}-accent-image`)!
    expect(imgEl).toBeDefined()

    const slideObj = {
      id: `s-${position}`,
      name: rawSlide.title,
      elements: withImg.elements,
      background: withImg.background,
      design: { version: 1 as const, direction: 'studio', layout: 'multi-metric', audience: 'Eng', purpose: 'Deck', tone: 'Studio', rationale: 'Test', assumptions: [] },
    }
    if (position === 'left') {
      expect(imgEl.size).toEqual({ width: 460, height: 720 })
      expect(withImg.elements.filter(el => el.id !== imgEl.id).every(el => el.position.x >= 460)).toBe(true)
    } else if (position === 'right') {
      expect(imgEl.position).toEqual({ x: 820, y: 0 })
      expect(withImg.elements.filter(el => el.id !== imgEl.id).every(el => el.position.x + el.size.width <= 820)).toBe(true)
    } else if (position === 'top') {
      expect(imgEl.size).toEqual({ width: 1280, height: 180 })
      expect(withImg.elements.filter(el => el.id !== imgEl.id).every(el => el.position.y >= 180)).toBe(true)
    } else {
      const scrim = withImg.elements.find(el => el.id === `ms-compose-mm-${position}-accent-scrim`)!
      expect(scrim).toBeDefined()
      expect(scrim.zIndex).toBe(1)
      expect(withImg.elements.filter(el => el.id !== imgEl.id && el.id !== scrim.id).every(el => el.zIndex >= 2)).toBe(true)
    }
    expect(evaluateSlideAccessibility(slideObj, 0).issues).toEqual([])
    expect(evaluateSlideGeometry(slideObj, 0).issues).toEqual([])
  })
})
