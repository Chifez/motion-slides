import { useState, useEffect, useRef } from 'react'
import { Lock, FileQuestion, Layers } from 'lucide-react'
import { MotionStage } from '@/components/editor/motion-stage'
import { PermissionProvider } from '@/context/permission-context'
import { getCanvasDimensions, type Project } from '@motionslides/shared'
import { getSlideBackgroundStyle } from '@/lib/canvas-background'
import { useAutoplay } from '@/hooks/use-autoplay'
import { useEmbedProject } from '@/hooks/use-embed-project'
import { useEmbedCanvasScale } from '@/hooks/use-embed-canvas-scale'
import { EmbedPreviewControls } from './embed-preview-controls'
import { EmbedFooter } from './embed-footer'

export interface EmbedSettings {
  theme: 'dark' | 'light'
  autoplay: boolean
  loop: boolean
  controls: boolean
}

export interface EmbedContainerProps {
  project?: Project | null
  projectId?: string
  loaderProject?: Project | null
  accessDenied?: boolean
  isLoading?: boolean
  isPreview?: boolean
  previewSettings?: EmbedSettings
}

const EMBED_READONLY_ACCESS = {
  mode: 'present' as const,
  canEdit: false,
  isReadOnly: true,
  autoplay: false,
  isAuthenticated: false,
  isDenied: false,
  isPending: false,
}

function parseSearchParams(): EmbedSettings {
  if (typeof window === 'undefined') {
    return { theme: 'dark', autoplay: false, loop: true, controls: true }
  }
  try {
    const p = new URLSearchParams(window.location.search)
    return {
      theme: p.get('theme') === 'light' ? 'light' : 'dark',
      autoplay: p.get('autoplay') === 'true',
      loop: p.get('loop') !== 'false',
      controls: p.get('controls') !== 'false',
    }
  } catch {
    return { theme: 'dark', autoplay: false, loop: true, controls: true }
  }
}

function computeActiveTransitions(
  project: Project | null,
  activeSlideIndex: number,
  previousSlideIndex: number | null,
) {
  const empty = { activeTransition: null, clickTransition: null, autoTransition: null }
  if (!project) return empty

  const currentSlide = project.slides[activeSlideIndex]
  if (!currentSlide) return empty

  const prevSlide =
    previousSlideIndex !== null ? (project.slides[previousSlideIndex] ?? null) : null
  const transitions = project.transitions ?? []

  const activeTransition = prevSlide
    ? (transitions.find(
        (t) => t.fromSlideId === prevSlide.id && t.toSlideId === currentSlide.id,
      ) ?? null)
    : null

  const outgoing = transitions.filter((t) => t.fromSlideId === currentSlide.id)

  return {
    activeTransition,
    clickTransition: outgoing.find((t) => t.trigger === 'click') ?? null,
    autoTransition: outgoing.find((t) => t.trigger === 'auto') ?? null,
  }
}

function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  )
}

export function EmbedContainer({
  project: propProject,
  projectId,
  loaderProject,
  accessDenied = false,
  isLoading = false,
  isPreview = false,
  previewSettings,
}: EmbedContainerProps = {}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const settings = previewSettings ?? parseSearchParams()
  const { theme, autoplay: isAutoplay, loop: isLoop, controls: showControls } = settings

  const {
    project,
    activeSlideIndex,
    previousSlideIndex,
    playbackSettings,
    setActiveSlide,
    clearPreviousSlide,
  } = useEmbedProject({
    projectId,
    propProject,
    loaderProject,
  })

  const totalSlides = project?.slides.length ?? 0
  const activeSlide = project?.slides[activeSlideIndex] ?? null
  const previousSlide =
    previousSlideIndex !== null ? (project?.slides[previousSlideIndex] ?? null) : null

  const { activeTransition, clickTransition, autoTransition } = computeActiveTransitions(
    project,
    activeSlideIndex,
    previousSlideIndex,
  )

  const [autoplayPaused, setAutoplayPaused] = useState(false)
  const [isDocumentHidden, setIsDocumentHidden] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)

  const canFullscreen =
    !isPreview &&
    typeof document !== 'undefined' &&
    Boolean(document.fullscreenEnabled)

  const isAutoplayActive = isAutoplay && !autoplayPaused && !isDocumentHidden && totalSlides > 1

  function handleNext() {
    if (!project || totalSlides === 0) return
    if (clickTransition) {
      const idx = project.slides.findIndex((s) => s.id === clickTransition.toSlideId)
      if (idx !== -1) {
        setActiveSlide(idx)
        return
      }
    }
    if (activeSlideIndex < totalSlides - 1) {
      setActiveSlide(activeSlideIndex + 1)
    } else if (isLoop) {
      setActiveSlide(0)
    }
  }

  function handlePrev() {
    if (!project || totalSlides === 0) return
    if (activeSlideIndex > 0) {
      setActiveSlide(activeSlideIndex - 1)
    } else if (isLoop && totalSlides > 1) {
      setActiveSlide(totalSlides - 1)
    }
  }

  function handleKeyNavigation(e: KeyboardEvent | React.KeyboardEvent) {
    if (isEditableKeyboardTarget(e.target)) return
    if (e.key === 'ArrowRight' || (e.key === ' ' && !(e.target instanceof HTMLButtonElement))) {
      e.preventDefault()
      handleNext()
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      handlePrev()
    }
  }

  async function handleToggleFullscreen() {
    if (!canFullscreen || !rootRef.current) return
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
      } else {
        await rootRef.current.requestFullscreen()
      }
    } catch {
      // Host iframe sandbox or browser policy blocked fullscreen
    }
  }

  // Bind window-level keyboard navigation ONLY for standalone full-viewport embeds (never inside modal previews)
  useEffect(() => {
    if (isPreview) return
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (rootRef.current && document.activeElement && rootRef.current.contains(document.activeElement)) {
        // Handled by React onKeyDown on rootRef to avoid double-firing
        return
      }
      handleKeyNavigation(e)
    }
    window.addEventListener('keydown', onWindowKeyDown)
    return () => window.removeEventListener('keydown', onWindowKeyDown)
  })

  // Pause autoplay when tab/iframe is hidden and track fullscreen state
  useEffect(() => {
    if (typeof document === 'undefined') return
    const onVisibilityChange = () => {
      setIsDocumentHidden(document.visibilityState === 'hidden')
    }
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(rootRef.current && document.fullscreenElement === rootRef.current))
    }
    onVisibilityChange()
    document.addEventListener('visibilitychange', onVisibilityChange)
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      document.removeEventListener('fullscreenchange', onFullscreenChange)
    }
  }, [])

  const entranceDuration = activeTransition?.duration ?? playbackSettings.transitionDuration
  const configuredSlideDuration = autoTransition
    ? (autoTransition.autoDelay ?? 0)
    : playbackSettings.autoplayDelay
  const autoplayDelay = configuredSlideDuration + entranceDuration

  useAutoplay(
    isAutoplayActive,
    autoplayDelay,
    () => {
      if (!project || totalSlides === 0) return
      if (autoTransition) {
        const idx = project.slides.findIndex((s) => s.id === autoTransition.toSlideId)
        if (idx !== -1) {
          setActiveSlide(idx)
          return
        }
      }
      if (activeSlideIndex < totalSlides - 1) {
        const target = clickTransition
          ? project.slides.findIndex((s) => s.id === clickTransition.toSlideId)
          : -1
        setActiveSlide(target !== -1 ? target : activeSlideIndex + 1)
      } else if (isLoop) {
        setActiveSlide(0)
      } else {
        setAutoplayPaused(true)
      }
    },
    [activeSlideIndex, isAutoplayActive, autoTransition, clickTransition, project?.slides, totalSlides, isLoop],
  )

  useEffect(() => {
    if (previousSlideIndex === null) return
    const transitionDuration = activeTransition?.duration ?? playbackSettings.transitionDuration
    const timer = setTimeout(() => {
      clearPreviousSlide()
    }, transitionDuration + 50)
    return () => clearTimeout(timer)
  }, [activeSlideIndex, previousSlideIndex, activeTransition?.duration, playbackSettings.transitionDuration])

  const defaultDims = getCanvasDimensions(playbackSettings.aspectRatio)
  const canvasW = activeSlide?.customWidth ?? defaultDims.width
  const canvasH = activeSlide?.customHeight ?? defaultDims.height

  const { scale, containerRef } = useEmbedCanvasScale({
    canvasW,
    canvasH,
  })

  const emptySurfaceClass = `${isPreview ? 'w-full h-full' : 'w-screen h-screen'} flex flex-col items-center justify-center gap-2 px-6 text-center ${
    theme === 'light' ? 'bg-zinc-100 text-zinc-600' : 'bg-zinc-950 text-zinc-400'
  }`

  if (accessDenied) {
    return (
      <div role="status" className={emptySurfaceClass}>
        <Lock size={20} className="opacity-70" />
        <p className="text-xs font-semibold tracking-wide">
          This presentation is private or unavailable
        </p>
        <p className="text-[11px] opacity-75 max-w-xs">
          Ask the presentation owner to enable public access in Share settings.
        </p>
      </div>
    )
  }

  if (isLoading) {
    return (
      <div role="status" className={emptySurfaceClass}>
        <div className="animate-pulse text-xs font-medium uppercase tracking-wider">
          Loading Presentation...
        </div>
      </div>
    )
  }

  if (!project) {
    return (
      <div role="status" className={emptySurfaceClass}>
        <FileQuestion size={20} className="opacity-70" />
        <p className="text-xs font-semibold tracking-wide">
          Presentation not found
        </p>
      </div>
    )
  }

  if (!activeSlide) {
    return (
      <div role="status" className={emptySurfaceClass}>
        <Layers size={20} className="opacity-70" />
        <p className="text-xs font-semibold tracking-wide">
          No slides to display
        </p>
      </div>
    )
  }

  const backgroundStyle = getSlideBackgroundStyle(activeSlide.background)

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      role="region"
      aria-label={project.name ? `${project.name} presentation player` : 'Presentation player'}
      onKeyDown={handleKeyNavigation}
      className={`${isPreview ? 'w-full h-full' : 'w-screen h-screen'} flex flex-col items-center justify-between overflow-hidden select-none relative outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 focus-visible:ring-inset ${
        theme === 'light' ? 'bg-zinc-100' : 'bg-black'
      }`}
    >
      <div
        ref={containerRef}
        className="flex-1 w-full flex items-center justify-center min-h-0 overflow-hidden relative"
      >
        <div
          data-testid="embed-slide-surface"
          style={{
            width: canvasW,
            height: canvasH,
            transform: `scale(${scale})`,
            transformOrigin: 'center center',
            ...backgroundStyle,
            flexShrink: 0,
          }}
          className="relative shadow-2xl"
        >
          <PermissionProvider value={EMBED_READONLY_ACCESS}>
            <MotionStage
              mode="presentation"
              slide={activeSlide}
              previousSlide={previousSlide}
              settings={playbackSettings}
              activeTransition={activeTransition}
            />
          </PermissionProvider>

          {isPreview && (
            <EmbedPreviewControls
              totalSlides={totalSlides}
              activeSlideIndex={activeSlideIndex}
              showControls={showControls}
              theme={theme}
              onSelectSlide={setActiveSlide}
            />
          )}
        </div>
      </div>

      {!isPreview && showControls && (
        <EmbedFooter
          theme={theme}
          isAutoplay={isAutoplay}
          autoplayPaused={autoplayPaused}
          activeSlideIndex={activeSlideIndex}
          totalSlides={totalSlides}
          isLoop={isLoop}
          canFullscreen={canFullscreen}
          isFullscreen={isFullscreen}
          onToggleFullscreen={handleToggleFullscreen}
          onToggleAutoplay={() => setAutoplayPaused((p) => !p)}
          onPrev={handlePrev}
          onNext={handleNext}
        />
      )}
    </div>
  )
}
