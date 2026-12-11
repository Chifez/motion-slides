import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import type { Project } from '@motionslides/shared'
import { applyAgentTool, agentToolSchemas } from '../tools'
import { DESIGN_DIRECTION_IDS } from './directions'
import { designFixture } from './fixtures'
import { evaluateSlideAccessibility, evaluateSlideGeometry } from '../evaluation/static-evaluator'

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
})
