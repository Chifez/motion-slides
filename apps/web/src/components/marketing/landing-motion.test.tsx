// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'

let mockReducedMotion = false

vi.mock('framer-motion', async () => {
  const actual = await vi.importActual<typeof import('framer-motion')>('framer-motion')
  return {
    ...actual,
    useReducedMotion: () => mockReducedMotion,
  }
})

import { LandingNavbar } from '../landing-navbar'
import { LandingShowcase } from './landing-showcase'
import { LandingPillars } from './landing-pillars'
import { LandingAIStudioFeature } from './landing-ai-studio-feature'
import { LandingGitDiffFeature } from './landing-git-diff-feature'
import { LandingExportOffline } from './landing-export-offline'
import { LandingComparison } from './landing-comparison'

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    children,
    ...rest
  }: {
    to: string
    children: React.ReactNode
    [key: string]: unknown
  }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}))

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

class MockIntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return []
  }
}

function mockMatchMedia({ largeDesktop = true, desktop = true, reducedMotion = false } = {}) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: query.includes('1024px')
        ? largeDesktop
        : query.includes('768px')
          ? desktop
          : query.includes('prefers-reduced-motion')
            ? reducedMotion
            : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
}

describe('Landing page scrollytelling & choreographed reveals', () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView

  beforeEach(() => {
    mockReducedMotion = false
    vi.stubGlobal('ResizeObserver', MockResizeObserver)
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver)
    Element.prototype.scrollIntoView = vi.fn()
    mockMatchMedia({ largeDesktop: true, desktop: true, reducedMotion: false })
  })

  afterEach(() => {
    cleanup()
    Element.prototype.scrollIntoView = originalScrollIntoView
    vi.unstubAllGlobals()
  })

  it('renders split scrollytelling beats without tabs or progress bar on large desktop', () => {
    const { container } = render(<LandingShowcase />)
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(container.querySelector('.lg\\:sticky')).not.toBeNull()

    expect(screen.getByRole('button', { name: /Text Animation/i })).toBeDefined()
    expect(screen.getByRole('button', { name: /Architecture Diagrams/i })).toBeDefined()
    expect(screen.getByRole('button', { name: /Magic Move/i })).toBeDefined()
    expect(screen.getByRole('button', { name: /Code Animation/i })).toBeDefined()
    expect(screen.getByRole('button', { name: /Token-Level Diffs/i })).toBeDefined()

    const codeBeat = screen.getByRole('button', { name: /Code Animation/i })
    fireEvent.click(codeBeat)
    expect(codeBeat.getAttribute('aria-current')).toBe('step')
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/Slide 4 \/ 5 · Code Animation/i)).toBeDefined()
  })

  it('disables sticky pinning under prefers-reduced-motion and renders active beat callout above canvas', () => {
    mockReducedMotion = true
    mockMatchMedia({ largeDesktop: true, desktop: true, reducedMotion: true })
    const { container } = render(<LandingShowcase />)
    expect(container.querySelector('.lg\\:sticky')).toBeNull()
    expect(screen.getByRole('button', { name: /Play/i })).toBeDefined()
    expect(screen.getByRole('heading', { name: /Text Animation/i })).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: /04 Code Animation/i }))
    expect(screen.getByText(/Slide 4 \/ 5 · Code Animation/i)).toBeDefined()
  })

  it('renders sticky index and toggles MagicMoveVisual and PrototypeFlowVisual in LandingPillars', () => {
    const { container } = render(<LandingPillars />)
    expect(container.querySelector('.lg\\:sticky')).not.toBeNull()
    expect(screen.getByRole('navigation', { name: /Engine capabilities/i })).toBeDefined()

    const slide02 = screen.getByRole('tab', { name: /Slide 02/i })
    fireEvent.click(slide02)
    expect(slide02.getAttribute('aria-selected')).toBe('true')

    const deepDive = screen.getByRole('button', { name: /04 Deep Dive/i })
    fireEvent.click(deepDive)
    expect(screen.getByText(/Hotspot → Slide 04/i)).toBeDefined()
  })

  it('switches LandingAIStudioFeature to Audit & Choreograph and renders 96/100 readout', async () => {
    render(<LandingAIStudioFeature />)
    fireEvent.click(screen.getByRole('button', { name: /Audit & Choreograph/i }))
    expect(await screen.findByText(/96\/100/)).toBeDefined()
  })

  it('switches LandingGitDiffFeature Before/After, LandingExportOffline tabs, and renders all LandingComparison rows', async () => {
    render(
      <>
        <LandingGitDiffFeature />
        <LandingExportOffline />
        <LandingComparison />
      </>,
    )
    const beforeTab = screen.getByRole('tab', { name: /Before/i })
    fireEvent.click(beforeTab)
    expect(beforeTab.getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText(/Original function signature/i)).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: /Social Presets/i }))
    expect(await screen.findByText(/Multi-platform delivery ratios/i)).toBeDefined()

    expect(screen.getByText(/Identity-based Magic Move & spring physics/i)).toBeDefined()
    expect(screen.getByText(/Local-first offline editing/i)).toBeDefined()
  })

  it('toggles mobile navigation drawer in LandingNavbar', () => {
    render(<LandingNavbar />)
    const toggle = screen.getByRole('button', { name: /Open navigation menu/i })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(toggle)
    expect(screen.getByRole('navigation', { name: /Mobile navigation/i })).toBeDefined()
    expect(screen.getByRole('button', { name: /Close navigation menu/i }).getAttribute('aria-expanded')).toBe('true')
  })
})
