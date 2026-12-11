// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Project, Slide } from '@motionslides/shared'
import { useEditorStore } from '@/store/editor-store'
import { executeAgentTool } from '@/lib/agent/execute-in-editor'
import { LayoutSwitcher } from './layout-switcher'

vi.mock('@/lib/agent/execute-in-editor', () => ({
  executeAgentTool: vi.fn(async () => ({ success: true })),
}))

const mockedExecuteAgentTool = vi.mocked(executeAgentTool)

function setActiveSlideWithDesign(design?: Slide['design'], slideIndex = 0) {
  const slide: Slide = {
    id: 'slide-1',
    name: 'Test Slide',
    background: '#0f172a',
    elements: [],
    ...(design ? { design } : {}),
  }
  const blankSlide: Slide = {
    id: 'slide-0',
    name: 'Intro',
    background: '#0f172a',
    elements: [],
  }
  const project: Project = {
    id: 'proj-layout-test',
    name: 'Layout Test Deck',
    description: 'Test deck',
    prototypeLayout: {},
    synced: false,
    shareKey: 'share-test',
    visibility: 'private',
    createdAt: 1,
    updatedAt: 1,
    slides: slideIndex === 1 ? [blankSlide, slide] : [slide],
    transitions: [],
  }
  useEditorStore.setState({
    projects: [project],
    activeProjectId: project.id,
    activeSlideIndex: slideIndex,
  })
}

function makeDesign(sourceSpec?: string): NonNullable<Slide['design']> {
  return {
    version: 1,
    direction: 'editorial',
    layout: 'bento',
    audience: 'Engineering leaders',
    purpose: 'Explain architecture trade-offs',
    tone: 'Direct',
    rationale: 'Clean bento structure',
    assumptions: [],
    ...(sourceSpec !== undefined ? { sourceSpec } : {}),
  }
}

describe('LayoutSwitcher', () => {
  beforeEach(() => {
    mockedExecuteAgentTool.mockReset()
    mockedExecuteAgentTool.mockResolvedValue({ success: true })
  })

  afterEach(() => {
    cleanup()
  })

  it('renders nothing gracefully when design or sourceSpec is missing or malformed', () => {
    setActiveSlideWithDesign(undefined)
    const { container, rerender } = render(<LayoutSwitcher />)
    expect(container.firstChild).toBeNull()

    setActiveSlideWithDesign(makeDesign(undefined))
    rerender(<LayoutSwitcher />)
    expect(container.firstChild).toBeNull()

    setActiveSlideWithDesign(makeDesign('{bad-json'))
    rerender(<LayoutSwitcher />)
    expect(container.firstChild).toBeNull()
  })

  it('filters compatible layouts by item count for 2, 3, and 4 items', () => {
    setActiveSlideWithDesign(
      makeDesign(
        JSON.stringify({
          id: 's1',
          title: 'Two-Option Tradeoff',
          layout: 'split',
          items: [
            { heading: 'Option A', body: 'Low latency' },
            { heading: 'Option B', body: 'Lower cost' },
          ],
        }),
      ),
    )
    const { rerender } = render(<LayoutSwitcher />)
    expect(screen.getByRole('button', { name: 'Split' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Multi-Metric' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Hero' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Statement' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Closing' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Bento' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Quadrant 2x2' })).toBeNull()

    setActiveSlideWithDesign(
      makeDesign(
        JSON.stringify({
          id: 's2',
          title: 'Three Pillars',
          layout: 'bento',
          items: [
            { heading: 'Ingest', body: 'Edge PoPs' },
            { heading: 'Transcode', body: 'GPU pool' },
            { heading: 'Deliver', body: 'CDN tier' },
          ],
        }),
      ),
    )
    rerender(<LayoutSwitcher />)
    expect(screen.getByRole('button', { name: 'Bento' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Roadmap' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Timeline' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Multi-Metric' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Split' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Quadrant 2x2' })).toBeNull()

    setActiveSlideWithDesign(
      makeDesign(
        JSON.stringify({
          id: 's3',
          title: 'Four Quarters',
          layout: 'roadmap',
          items: [
            { heading: 'Q1', body: 'Foundation' },
            { heading: 'Q2', body: 'Pilot' },
            { heading: 'Q3', body: 'Scale' },
            { heading: 'Q4', body: 'Global' },
          ],
        }),
      ),
    )
    rerender(<LayoutSwitcher />)
    expect(screen.getByRole('button', { name: 'Roadmap' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Timeline' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Quadrant 2x2' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Multi-Metric' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Bento' })).toBeNull()
  })

  it('invokes executeAgentTool("recomposeSlide", ...) when clicking a compatible layout pill', async () => {
    setActiveSlideWithDesign(
      makeDesign(
        JSON.stringify({
          id: 's-bento',
          title: 'Streaming Pipeline',
          layout: 'bento',
          items: [
            { heading: 'Edge', body: 'Global routing' },
            { heading: 'Origin', body: 'Object store' },
            { heading: 'Analytics', body: 'Telemetry' },
          ],
        }),
      ),
      1,
    )

    render(<LayoutSwitcher />)
    fireEvent.click(screen.getByRole('button', { name: 'Timeline' }))

    await waitFor(() => {
      expect(mockedExecuteAgentTool).toHaveBeenCalledTimes(1)
    })

    expect(mockedExecuteAgentTool).toHaveBeenCalledWith('recomposeSlide', {
      slideIndex: 1,
      slide: expect.objectContaining({
        id: 's-bento',
        title: 'Streaming Pipeline',
        layout: 'timeline',
        items: [
          { heading: 'Edge', body: 'Global routing', value: '01' },
          { heading: 'Origin', body: 'Object store', value: '02' },
          { heading: 'Analytics', body: 'Telemetry', value: '03' },
        ],
      }),
    })
  })

  it('clears items when switching to hero/statement/closing and updates or removes accentImage cleanly', async () => {
    setActiveSlideWithDesign(
      makeDesign(
        JSON.stringify({
          id: 's-split',
          title: 'Architecture Decisions',
          layout: 'split',
          items: [
            { heading: 'Push CDN', body: 'Predictable hot objects' },
            { heading: 'Pull Cache', body: 'Long-tail efficiency' },
          ],
          accentImage: {
            position: 'right',
            src: '/api/uploads/cdn-plate.png',
            alt: 'Global network nodes',
          },
        }),
      ),
    )

    render(<LayoutSwitcher />)

    fireEvent.click(screen.getByRole('button', { name: 'Full Bg' }))
    await waitFor(() => {
      expect(mockedExecuteAgentTool).toHaveBeenCalledTimes(1)
    })
    expect(mockedExecuteAgentTool).toHaveBeenLastCalledWith('recomposeSlide', {
      slideIndex: 0,
      slide: expect.objectContaining({
        layout: 'split',
        accentImage: {
          position: 'background',
          src: '/api/uploads/cdn-plate.png',
          alt: 'Global network nodes',
        },
      }),
    })

    fireEvent.click(screen.getByRole('button', { name: 'None' }))
    await waitFor(() => {
      expect(mockedExecuteAgentTool).toHaveBeenCalledTimes(2)
    })
    const noneCallArg = mockedExecuteAgentTool.mock.calls[1]?.[1] as { slide: Record<string, unknown> }
    expect(noneCallArg.slide.accentImage).toBeUndefined()

    fireEvent.click(screen.getByRole('button', { name: 'Hero' }))
    await waitFor(() => {
      expect(mockedExecuteAgentTool).toHaveBeenCalledTimes(3)
    })
    const heroCallArg = mockedExecuteAgentTool.mock.calls[2]?.[1] as { slide: Record<string, unknown> }
    expect(heroCallArg.slide.layout).toBe('hero')
    expect(heroCallArg.slide.items).toEqual([])
  })

  it('strips mutually exclusive fields (blocks, axes, item values) when switching layouts', async () => {
    setActiveSlideWithDesign(
      makeDesign(
        JSON.stringify({
          id: 's-quad',
          title: 'Decision Matrix',
          layout: 'quadrant-2x2',
          axes: { xLow: 'Low Cost', xHigh: 'High Cost', yLow: 'Low Impact', yHigh: 'High Impact' },
          items: [
            { heading: 'A', body: 'One' },
            { heading: 'B', body: 'Two' },
            { heading: 'C', body: 'Three' },
            { heading: 'D', body: 'Four' },
          ],
        }),
      ),
    )

    render(<LayoutSwitcher />)
    fireEvent.click(screen.getByRole('button', { name: 'Multi-Metric' }))

    await waitFor(() => {
      expect(mockedExecuteAgentTool).toHaveBeenCalledTimes(1)
    })

    const metricArg = mockedExecuteAgentTool.mock.calls[0]?.[1] as { slide: Record<string, unknown> }
    expect(metricArg.slide.layout).toBe('multi-metric')
    expect(metricArg.slide.axes).toBeUndefined()
    expect(metricArg.slide.source).toBe('Slide summary')
    expect((metricArg.slide.items as Array<{ value?: string }>).every((i) => Boolean(i.value))).toBe(true)
  })

  it('populates accentImage.query from slide title when no accentImage.src exists yet', async () => {
    setActiveSlideWithDesign(
      makeDesign(
        JSON.stringify({
          id: 's-no-img',
          title: 'Global Edge Network',
          layout: 'multi-metric',
          source: 'Telemetry',
          items: [
            { heading: 'Latency', body: 'P99', value: '18ms' },
            { heading: 'Availability', body: 'Annual', value: '99.99%' },
          ],
        }),
      ),
    )

    render(<LayoutSwitcher />)
    fireEvent.click(screen.getByRole('button', { name: 'Right' }))

    await waitFor(() => {
      expect(mockedExecuteAgentTool).toHaveBeenCalledTimes(1)
    })

    expect(mockedExecuteAgentTool).toHaveBeenCalledWith('recomposeSlide', {
      slideIndex: 0,
      slide: expect.objectContaining({
        layout: 'multi-metric',
        accentImage: {
          position: 'right',
          query: 'Global Edge Network',
        },
      }),
    })
  })
})
