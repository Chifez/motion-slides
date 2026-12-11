import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StockCandidate } from './stock-images'

const mocks = vi.hoisted(() => ({
  searchStockImages: vi.fn<
    (query: string, orientation?: 'landscape' | 'portrait' | 'squarish', direction?: string) => Promise<StockCandidate[]>
  >(),
  importStockImage: vi.fn<
    (assetRef: string, request?: Request) => Promise<{
      src: string
      assetId: string
      alt: string
      attribution: string
      sourceUrl: string
    }>
  >(),
  getSession: vi.fn(),
  applyAgentTool: vi.fn(),
  activeProject: null as { id: string; name: string; slides: Array<Record<string, unknown>> } | null,
}))

vi.mock('./stock-images', () => ({
  searchStockImages: mocks.searchStockImages,
  importStockImage: mocks.importStockImage,
}))

vi.mock('@/lib/auth', () => ({
  auth: {
    api: {
      getSession: mocks.getSession,
    },
  },
}))

vi.mock('@/lib/agent/tools', () => ({
  applyAgentTool: mocks.applyAgentTool,
}))

vi.mock('@/lib/agent/design/preference-signals-client', () => ({
  saveGeneratedDesignBaseline: vi.fn(async () => {}),
  saveRecomposedDesignBaseline: vi.fn(async () => {}),
}))

vi.mock('@/lib/agent/evaluation/evaluation-history-store', () => ({
  saveEvaluationReport: vi.fn(async () => {}),
}))

vi.mock('@/store/editor-store', () => ({
  useEditorStore: {
    getState: () => ({
      activeProjectId: mocks.activeProject?.id ?? null,
      activeProject: () => mocks.activeProject,
      activeSlideIndex: 0,
      playbackSettings: {},
      selectedModel: 'gpt-4.1',
      commitLocally: vi.fn(),
      pushSnapshot: vi.fn(),
      setActiveSlide: vi.fn(),
      startPresentation: vi.fn(),
    }),
    setState: vi.fn(),
  },
}))

import { resolveAccentImages, resolveToolAccentImages } from './resolve-accent-images'
import { Route as ResolveBatchRoute } from '@/routes/api/media/resolve-batch'
import { executeAgentTool } from '@/lib/agent/execute-in-editor'

function makeCandidate(id: string, provider: 'pexels' | 'library' = 'library'): StockCandidate {
  return {
    id,
    assetRef: `${provider}:${id}`,
    provider,
    previewUrl: `/images/library/${id}.webp`,
    width: 1280,
    height: 720,
    alt: `Alt for ${id}`,
    attribution: `Attribution for ${id}`,
    sourceUrl: `/images/library/${id}.webp`,
    dominantColor: '#101B2C',
  }
}

type RoutePostHandler = (ctx: { request: Request }) => Promise<Response>

function getResolveBatchPost(): RoutePostHandler {
  const server = (ResolveBatchRoute.options as unknown as {
    server?: { handlers?: { POST?: RoutePostHandler } }
  }).server
  const post = server?.handlers?.POST
  if (!post) throw new Error('Expected POST handler on /api/media/resolve-batch route')
  return post
}

describe('resolveAccentImages', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.activeProject = {
      id: 'proj-1',
      name: 'Deck',
      slides: [{ id: 's1', name: 'Slide 1', elements: [], background: '#101B2C', design: { direction: 'technical' } }],
    }
    mocks.applyAgentTool.mockResolvedValue({
      project: mocks.activeProject,
      activeSlideIndex: 0,
      effects: [],
      snapshotRequested: false,
      uiPatch: {},
      result: { success: true },
    })
    mocks.importStockImage.mockImplementation(async (assetRef: string) => {
      const id = assetRef.split(':')[1] ?? assetRef
      return {
        src: `/api/uploads/${id}.webp`,
        assetId: assetRef,
        alt: `Imported ${id}`,
        attribution: `Credit ${id}`,
        sourceUrl: `/api/uploads/${id}.webp`,
      }
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('resolves a batch in parallel, passing orientation and direction, capped at 12 items', async () => {
    mocks.searchStockImages.mockImplementation(async (query, orientation) => [
      makeCandidate(`${query}-${orientation}`),
    ])

    const items = Array.from({ length: 14 }, (_, idx) => ({
      query: `topic-${idx}`,
      orientation: idx % 2 === 0 ? ('portrait' as const) : ('landscape' as const),
      direction: 'technical' as const,
    }))

    const request = new Request('http://localhost:3000/api/media/resolve-batch')
    const results = await resolveAccentImages(items, request)

    expect(results).toHaveLength(12)
    expect(mocks.searchStockImages).toHaveBeenCalledTimes(12)
    expect(mocks.searchStockImages).toHaveBeenNthCalledWith(1, 'topic-0', 'portrait', 'technical')
    expect(mocks.searchStockImages).toHaveBeenNthCalledWith(2, 'topic-1', 'landscape', 'technical')
    expect(mocks.importStockImage).toHaveBeenCalledTimes(12)
    expect(mocks.importStockImage).toHaveBeenCalledWith('library:topic-0-portrait', request)
    expect(results[0]).toEqual({
      src: '/api/uploads/topic-0-portrait.webp',
      alt: 'Imported topic-0-portrait',
      attribution: 'Credit topic-0-portrait',
    })
  })

  it('deduplicates repeated candidate assetRefs across consecutive queries when multiple candidates exist', async () => {
    const sharedCandidates = [
      makeCandidate('technical-orbit'),
      makeCandidate('technical-arches'),
      makeCandidate('technical-steps'),
    ]
    mocks.searchStockImages.mockResolvedValue(sharedCandidates)

    const results = await resolveAccentImages([
      { query: 'distributed systems', orientation: 'portrait', direction: 'technical' },
      { query: 'distributed systems', orientation: 'portrait', direction: 'technical' },
      { query: 'distributed systems', orientation: 'portrait', direction: 'technical' },
      { query: 'distributed systems', orientation: 'portrait', direction: 'technical' },
    ])

    expect(results.slice(0, 3).map(r => r?.src)).toEqual([
      '/api/uploads/technical-orbit.webp',
      '/api/uploads/technical-arches.webp',
      '/api/uploads/technical-steps.webp',
    ])
    // Falls back to first candidate once all unique candidates are exhausted
    expect(results[3]?.src).toBe('/api/uploads/technical-orbit.webp')
  })

  it('isolates search and import failures per item so other slides still resolve', async () => {
    mocks.searchStockImages.mockImplementation(async (query) => {
      if (query === 'search-throws') throw new Error('Network error')
      if (query === 'empty-results') return []
      return [makeCandidate(query)]
    })
    mocks.importStockImage.mockImplementation(async (assetRef) => {
      if (assetRef === 'library:import-throws') throw new Error('Download failed')
      const id = assetRef.split(':')[1]
      return {
        src: `/api/uploads/${id}.webp`,
        assetId: assetRef,
        alt: `Imported ${id}`,
        attribution: `Credit ${id}`,
        sourceUrl: `/api/uploads/${id}.webp`,
      }
    })

    const results = await resolveAccentImages([
      { query: 'ok-one' },
      { query: 'search-throws' },
      { query: 'empty-results' },
      { query: 'import-throws' },
      { query: '   ' },
      { query: 'ok-two' },
    ])

    expect(results).toEqual([
      { src: '/api/uploads/ok-one.webp', alt: 'Imported ok-one', attribution: 'Credit ok-one' },
      null,
      null,
      null,
      null,
      { src: '/api/uploads/ok-two.webp', alt: 'Imported ok-two', attribution: 'Credit ok-two' },
    ])
  })
})

describe('resolveToolAccentImages (server host helper)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.searchStockImages.mockImplementation(async (query, orientation) => [
      makeCandidate(`${query.replace(/\s+/g, '-')}-${orientation}`),
    ])
    mocks.importStockImage.mockImplementation(async (assetRef) => {
      const id = assetRef.split(':')[1]
      return {
        src: `/api/uploads/${id}.webp`,
        assetId: assetRef,
        alt: `Alt ${id}`,
        attribution: `Attr ${id}`,
        sourceUrl: `/api/uploads/${id}.webp`,
      }
    })
  })

  it('resolves query-only accentImages on composeDeck and drops failed ones cleanly', async () => {
    mocks.searchStockImages.mockImplementation(async (query, orientation) => {
      if (query === 'broken') return []
      return [makeCandidate(`${query}-${orientation}`)]
    })

    const resolved = await resolveToolAccentImages('composeDeck', {
      brief: { direction: 'studio' },
      slides: [
        { id: 's1', title: 'Left', accentImage: { position: 'left', query: 'server' } },
        { id: 's2', title: 'Top', accentImage: { position: 'top', query: 'broken' } },
        { id: 's3', title: 'Existing', accentImage: { position: 'background', src: '/existing.webp', alt: 'Keep' } },
      ],
    })

    const slides = resolved.slides as Array<Record<string, unknown>>
    expect(mocks.searchStockImages).toHaveBeenCalledTimes(2)
    expect(mocks.searchStockImages).toHaveBeenNthCalledWith(1, 'server', 'portrait', 'studio')
    expect(mocks.searchStockImages).toHaveBeenNthCalledWith(2, 'broken', 'landscape', 'studio')
    expect(slides[0].accentImage).toEqual({
      position: 'left',
      query: 'server',
      src: '/api/uploads/server-portrait.webp',
      alt: 'Alt server-portrait',
      attribution: 'Attr server-portrait',
    })
    expect(slides[1]).not.toHaveProperty('accentImage')
    expect(slides[2].accentImage).toEqual({ position: 'background', src: '/existing.webp', alt: 'Keep' })
  })

  it('resolves accentImage on recomposeSlide', async () => {
    const resolved = await resolveToolAccentImages('recomposeSlide', {
      slideIndex: 0,
      direction: 'editorial',
      slide: { id: 's1', title: 'Recomposed', accentImage: { position: 'right', query: 'arch' } },
    })
    expect(mocks.searchStockImages).toHaveBeenCalledWith('arch', 'portrait', 'editorial')
    expect((resolved.slide as { accentImage: unknown }).accentImage).toEqual({
      position: 'right',
      query: 'arch',
      src: '/api/uploads/arch-portrait.webp',
      alt: 'Alt arch-portrait',
      attribution: 'Attr arch-portrait',
    })
  })
})

describe('POST /api/media/resolve-batch', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } })
    mocks.searchStockImages.mockResolvedValue([makeCandidate('technical-orbit')])
    mocks.importStockImage.mockResolvedValue({
      src: '/images/library/technical-orbit.webp',
      assetId: 'library:technical-orbit',
      alt: 'Orbit illustration',
      attribution: 'MotionSlides editorial library',
      sourceUrl: '/images/library/technical-orbit.webp',
    })
  })

  it('rejects cross-origin requests with 403 and unauthenticated requests with 401', async () => {
    const post = getResolveBatchPost()

    const badOrigin = await post({
      request: new Request('http://localhost:3000/api/media/resolve-batch', {
        method: 'POST',
        headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
        body: JSON.stringify({ items: [{ query: 'cloud' }] }),
      }),
    })
    expect(badOrigin.status).toBe(403)

    mocks.getSession.mockResolvedValueOnce(null)
    const unauth = await post({
      request: new Request('http://localhost:3000/api/media/resolve-batch', {
        method: 'POST',
        headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
        body: JSON.stringify({ items: [{ query: 'cloud' }] }),
      }),
    })
    expect(unauth.status).toBe(401)
  })

  it('validates items bounds (1..12) and returns results with Cache-Control: no-store', async () => {
    const post = getResolveBatchPost()

    const emptyItems = await post({
      request: new Request('http://localhost:3000/api/media/resolve-batch', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ items: [] }),
      }),
    })
    expect(emptyItems.status).toBe(400)

    const tooManyItems = await post({
      request: new Request('http://localhost:3000/api/media/resolve-batch', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          items: Array.from({ length: 13 }, (_, idx) => ({ query: `q-${idx}` })),
        }),
      }),
    })
    expect(tooManyItems.status).toBe(400)

    const validRes = await post({
      request: new Request('http://localhost:3000/api/media/resolve-batch', {
        method: 'POST',
        headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
        body: JSON.stringify({
          items: [{ query: 'network topology', direction: 'technical', orientation: 'portrait' }],
        }),
      }),
    })
    expect(validRes.status).toBe(200)
    expect(validRes.headers.get('Cache-Control')).toBe('no-store')
    const json = await validRes.json()
    expect(json).toEqual({
      results: [
        {
          src: '/images/library/technical-orbit.webp',
          alt: 'Orbit illustration',
          attribution: 'MotionSlides editorial library',
        },
      ],
    })
  })
})

describe('executeAgentTool browser host integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.activeProject = {
      id: 'proj-1',
      name: 'Test Deck',
      slides: [{ id: 's1', name: 'Slide 1', elements: [], background: '#101B2C', design: { direction: 'technical' } }],
    }
    mocks.applyAgentTool.mockResolvedValue({
      project: mocks.activeProject,
      activeSlideIndex: 0,
      effects: [],
      snapshotRequested: false,
      uiPatch: {},
      result: { success: true },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('batches /api/media/resolve-batch for composeDeck and forwards taste geometry into brandKit', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/design/memory') {
        return Response.json({
          preferences: { defaultProfileId: 'prof-1', projectProfiles: {} },
          profiles: [
            {
              id: 'prof-1',
              profileJson: {
                name: 'Editorial Glass',
                applicableGenres: ['general'],
                tokens: {
                  accent: '#254FC5',
                  secondary: '#C9D8FF',
                  canvas: '#FFFFFF',
                  headingFont: 'Inter',
                  bodyFont: 'Inter',
                },
                geometry: {
                  cornerStyle: 'rounded',
                  surfaceTreatment: 'tinted-card',
                  borderWeight: 'hairline-1px',
                },
              },
            },
          ],
        })
      }
      if (url === '/api/media/resolve-batch') {
        const body = JSON.parse(String(init?.body))
        expect(body.items).toEqual([
          { query: 'datacenter rack', orientation: 'portrait', direction: 'technical' },
          { query: 'global fiber map', orientation: 'landscape', direction: 'technical' },
        ])
        return Response.json({
          results: [
            { src: '/api/uploads/rack.webp', alt: 'Rack', attribution: 'Pexels' },
            null,
          ],
        })
      }
      throw new Error(`Unexpected fetch: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await executeAgentTool('composeDeck', {
      documentTitle: 'Cloud',
      brief: { audience: 'Engineers', purpose: 'Architecture', tone: 'Direct', direction: 'technical', rationale: 'Fit' },
      slides: [
        { id: 's1', title: 'Intro', accentImage: { position: 'left', query: 'datacenter rack' } },
        { id: 's2', title: 'Global', accentImage: { position: 'background', query: 'global fiber map' } },
      ],
    })

    expect(result.success).toBe(true)
    expect(mocks.applyAgentTool).toHaveBeenCalledOnce()
    const passedArgs = mocks.applyAgentTool.mock.calls[0][2] as Record<string, unknown>
    expect((passedArgs.brief as Record<string, unknown>).brandKit).toMatchObject({
      name: 'Editorial Glass',
      cardStyle: 'glass',
      cardRadius: 18,
    })
    const passedSlides = passedArgs.slides as Array<Record<string, unknown>>
    expect(passedSlides[0].accentImage).toEqual({
      position: 'left',
      query: 'datacenter rack',
      src: '/api/uploads/rack.webp',
      alt: 'Rack',
      attribution: 'Pexels',
    })
    expect(passedSlides[1]).not.toHaveProperty('accentImage')
  })

  it('drops unresolved accentImage cleanly when /api/media/resolve-batch fails or is offline', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === '/api/design/memory') return new Response(null, { status: 401 })
      if (url === '/api/media/resolve-batch') throw new Error('Offline')
      throw new Error(`Unexpected fetch: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await executeAgentTool('composeDeck', {
      documentTitle: 'Offline Deck',
      brief: { audience: 'Team', purpose: 'Sync', tone: 'Clear', direction: 'minimal', rationale: 'Clean' },
      slides: [
        { id: 's1', title: 'Hero', accentImage: { position: 'top', query: 'mountain sunrise' } },
      ],
    })

    expect(result.success).toBe(true)
    const passedArgs = mocks.applyAgentTool.mock.calls[0][2] as Record<string, unknown>
    const passedSlides = passedArgs.slides as Array<Record<string, unknown>>
    expect(passedSlides[0]).not.toHaveProperty('accentImage')
  })
})
