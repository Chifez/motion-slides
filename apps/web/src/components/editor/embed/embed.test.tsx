// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import type { Project } from '@motionslides/shared'
import { useEditorStore } from '@/store/editor-store'
import { toPublicEmbedProject } from '@/lib/embed-dto'
import { useEmbedCode } from '@/hooks/use-embed-code'
import { EmbedContainer } from './embed-container'
import { EmbedCodeModal } from './embed-code-modal'

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>()
  return {
    ...actual,
    Link: ({ children, to, className, target }: { children: React.ReactNode; to: string; className?: string; target?: string }) => (
      <a href={to} className={className} target={target}>
        {children}
      </a>
    ),
  }
})

afterEach(cleanup)

function buildSampleProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'proj-alpha',
    name: 'Architecture "2026" <Review>',
    description: 'Deck description',
    ownerId: 'secret-owner-id',
    localAuthorId: 'secret-local-author',
    shareKey: 'secret-collab-share-key-999',
    visibility: 'public',
    synced: true,
    createdAt: 1000,
    updatedAt: 2000,
    prototypeLayout: { s1: { x: 120, y: 240 } },
    localCommits: [{ id: 'c1' }],
    transitions: [],
    slides: [
      {
        id: 's1',
        name: 'Opening Slide',
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
        script: 'Confidential presenter notes that must never ship to public embeds.',
        elements: [
          {
            id: 'title-1',
            type: 'text',
            position: { x: 80, y: 120 },
            size: { width: 800, height: 80 },
            rotation: 0,
            opacity: 1,
            zIndex: 1,
            content: {
              value: 'Deck Alpha Slide One',
              fontSize: 48,
              fontFamily: 'Inter',
              fontWeight: 'bold',
              fontStyle: 'normal',
              color: '#ffffff',
              align: 'left',
            },
          },
          {
            id: 'hero-img-1',
            type: 'image',
            position: { x: 720, y: 120 },
            size: { width: 420, height: 320 },
            rotation: 0,
            opacity: 1,
            zIndex: 2,
            content: {
              src: '/api/uploads/editorial-sample.webp',
              alt: 'Editorial hero frame',
              mask: 'arch',
              objectFit: 'cover',
              focalPoint: { x: 0.5, y: 0.4 },
            },
          },
        ],
      },
      {
        id: 's2',
        name: 'Second Slide',
        background: '#fbf8f3',
        elements: [
          {
            id: 'title-2',
            type: 'text',
            position: { x: 80, y: 120 },
            size: { width: 800, height: 80 },
            rotation: 0,
            opacity: 1,
            zIndex: 1,
            content: {
              value: 'Deck Alpha Slide Two',
              fontSize: 48,
              fontFamily: 'Inter',
              fontWeight: 'bold',
              fontStyle: 'normal',
              color: '#181512',
              align: 'left',
            },
          },
        ],
      },
      {
        id: 's3',
        name: 'Third Slide',
        background: '#111827',
        elements: [],
      },
    ],
    ...overrides,
  }
}

describe('embed DTO and code generation', () => {
  it('strips private metadata, shareKey, ownerId, and presenter script in toPublicEmbedProject', () => {
    const raw = buildSampleProject()
    const dto = toPublicEmbedProject(raw)

    expect(dto.ownerId).toBeUndefined()
    expect(dto.localAuthorId).toBeUndefined()
    expect(dto.localCommits).toBeUndefined()
    expect(dto.shareKey).toBe('')
    expect(dto.prototypeLayout).toEqual({})
    expect(dto.slides[0].script).toBeUndefined()
    expect(dto.slides).toHaveLength(3)
    expect(dto.slides[0].elements).toHaveLength(2)
  })

  it('generates responsive escaped iframe markup without broken .gif URLs or leaked shareKey', () => {
    const proj = buildSampleProject()
    const { result } = renderHook(() =>
      useEmbedCode({
        project: proj,
        embedTheme: 'dark',
        autoplay: false,
        loop: true,
        controls: true,
      }),
    )

    expect(result.current.iframeCode).toContain('padding-top: calc(56.25% + 44px)')
    expect(result.current.iframeCode).toContain('loading="lazy"')
    expect(result.current.iframeCode).toContain('allow="fullscreen"')
    expect(result.current.iframeCode).toContain('referrerpolicy="strict-origin-when-cross-origin"')
    expect(result.current.iframeCode).toContain('title="Architecture &quot;2026&quot; &lt;Review&gt; — MotionSlides"')
    expect(result.current.iframeCode).not.toContain(proj.shareKey)
    expect(result.current.markdownCode).not.toContain('.gif')
    expect(result.current.markdownCode).not.toContain('/api/preview/')
    expect(result.current.markdownCode).not.toContain(proj.shareKey)
  })
})

describe('isolated EmbedContainer and EmbedCodeModal', () => {
  it('operates two simultaneous players independently without mutating global useEditorStore state and renders CSS gradients + images', () => {
    const editorDeck = buildSampleProject({ id: 'editor-active-deck', name: 'Editor Active Deck' })
    useEditorStore.setState({
      projects: [editorDeck],
      activeProjectId: editorDeck.id,
      activeSlideIndex: 1,
      previousSlideIndex: 0,
    })

    const deckA = buildSampleProject({ id: 'embed-a', name: 'Embed A' })
    const deckB = buildSampleProject({
      id: 'embed-b',
      name: 'Embed B',
      slides: [
        { id: 'b1', name: 'B One', background: '#101828', elements: [] },
        { id: 'b2', name: 'B Two', background: '#1e293b', elements: [] },
      ],
    })

    render(
      <div>
        <div data-testid="host-a">
          <EmbedContainer
            project={deckA}
            previewSettings={{ theme: 'dark', autoplay: false, loop: true, controls: true }}
          />
        </div>
        <div data-testid="host-b">
          <EmbedContainer
            project={deckB}
            previewSettings={{ theme: 'light', autoplay: false, loop: false, controls: true }}
          />
        </div>
      </div>,
    )

    const hostA = screen.getByTestId('host-a')
    const hostB = screen.getByTestId('host-b')

    expect(within(hostA).getByText('1 / 3')).toBeTruthy()
    expect(within(hostB).getByText('1 / 2')).toBeTruthy()

    // Gradient background, read-only hover suppression, and native ImageElement render on Slide 1 of Deck A
    const surfaceA = within(hostA).getByTestId('embed-slide-surface')
    expect(surfaceA.style.backgroundImage).toContain('linear-gradient')
    expect(within(hostA).getByAltText('Editorial hero frame')).toBeTruthy()
    const embeddedElements = hostA.querySelectorAll('.canvas-element')
    expect(embeddedElements.length).toBeGreaterThan(0)
    embeddedElements.forEach((el) => {
      expect(el.classList.contains('canvas-element--readonly')).toBe(true)
    })

    // Advance Deck A -> Deck B and global useEditorStore remain untouched
    fireEvent.click(within(hostA).getByRole('button', { name: 'Next slide' }))
    expect(within(hostA).getByText('2 / 3')).toBeTruthy()
    expect(within(hostB).getByText('1 / 2')).toBeTruthy()
    expect(useEditorStore.getState().activeProjectId).toBe('editor-active-deck')
    expect(useEditorStore.getState().activeSlideIndex).toBe(1)
  })

  it('renders distinct UI states for accessDenied, missing project, and empty slides', () => {
    const { rerender } = render(<EmbedContainer accessDenied={true} />)
    expect(screen.getByText('This presentation is private or unavailable')).toBeTruthy()

    rerender(<EmbedContainer project={null} accessDenied={false} />)
    expect(screen.getByText('Presentation not found')).toBeTruthy()

    rerender(<EmbedContainer project={buildSampleProject({ slides: [] })} />)
    expect(screen.getByText('No slides to display')).toBeTruthy()
  })

  it('warns when embedding a private deck in EmbedCodeModal and keeps editor slide index untouched during preview navigation', () => {
    const privateDeck = buildSampleProject({ id: 'priv-1', visibility: 'private' })
    useEditorStore.setState({
      projects: [privateDeck],
      activeProjectId: privateDeck.id,
      activeSlideIndex: 2,
    })

    render(<EmbedCodeModal isOpen={true} onClose={() => {}} project={privateDeck} />)

    expect(screen.getByText(/Deck visibility is currently private/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Go to slide 2' }))
    expect(useEditorStore.getState().activeSlideIndex).toBe(2)
  })
})
