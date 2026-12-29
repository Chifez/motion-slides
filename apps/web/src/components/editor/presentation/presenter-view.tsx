'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Maximize2,
  Minus,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Check,
  X,
} from 'lucide-react'
import type { PlaybackSettings, Project, Slide, SlideTransition } from '@motionslides/shared'
import { getCanvasDimensions } from '@motionslides/shared'
import { getSlideBackgroundStyle } from '@/lib/canvas-background'
import { useEditorStore } from '@/store/editor-store'
import { MotionStage } from '../motion-stage'
import { StaticSlidePreview } from '../static-slide-preview'

interface PresenterViewProps {
  project: Project
  slide: Slide
  previousSlide: Slide | null
  nextSlide: Slide | null
  slideIndex: number
  totalSlides: number
  stageEpoch: number
  playbackSettings: PlaybackSettings
  activeTransition: SlideTransition | null
  onPrev: () => void
  onNext: () => void
  onJumpToSlide: (index: number) => void
  onSwitchToStandard: () => void
  onClose: () => void
}

function formatElapsed(seconds: number): string {
  const hrs = Math.floor(seconds / 3600)
  const mins = Math.floor((seconds % 3600) / 60)
  const secs = seconds % 60
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function formatWallClock(date: Date): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export function PresenterView({
  project,
  slide,
  previousSlide,
  nextSlide,
  slideIndex,
  totalSlides,
  stageEpoch,
  playbackSettings,
  activeTransition,
  onPrev,
  onNext,
  onJumpToSlide,
  onSwitchToStandard,
  onClose,
}: PresenterViewProps) {
  const updateSlide = useEditorStore((s) => s.updateSlide)

  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [timerRunning, setTimerRunning] = useState(true)
  const [wallClock, setWallClock] = useState(() => formatWallClock(new Date()))
  const [notesFontSize, setNotesFontSize] = useState(18)
  const [editingSlideId, setEditingSlideId] = useState<string | null>(null)
  const [draftNotes, setDraftNotes] = useState(slide.script ?? '')
  const [audiencePoppedOut, setAudiencePoppedOut] = useState(false)

  const editingNotes = editingSlideId === slide.id

  const stageHostRef = useRef<HTMLDivElement>(null)
  const [stageScale, setStageScale] = useState(0.5)

  const defaultDims = getCanvasDimensions(playbackSettings.aspectRatio)
  const canvasW = slide.customWidth ?? defaultDims.width
  const canvasH = slide.customHeight ?? defaultDims.height

  // Live elapsed timer
  useEffect(() => {
    if (!timerRunning) return
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1)
    }, 1000)
    return () => window.clearInterval(id)
  }, [timerRunning])

  // Wall clock updater (every 15s is plenty for HH:MM)
  useEffect(() => {
    const id = window.setInterval(() => {
      setWallClock(formatWallClock(new Date()))
    }, 15_000)
    return () => window.clearInterval(id)
  }, [])

  // Fit live current slide canvas cleanly inside left stage container
  useLayoutEffect(() => {
    const host = stageHostRef.current
    if (!host) return
    const resize = () => {
      const { clientWidth: w, clientHeight: h } = host
      if (w > 0 && h > 0) {
        setStageScale(Math.min(w / canvasW, h / canvasH))
      }
    }
    resize()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(resize)
    ro.observe(host)
    return () => ro.disconnect()
  }, [canvasW, canvasH])

  function handleToggleEditNotes() {
    if (editingNotes) {
      updateSlide({ script: draftNotes.trim() || null })
      setEditingSlideId(null)
    } else {
      setDraftNotes(slide.script ?? '')
      setEditingSlideId(slide.id)
    }
  }

  function handleSlideJump(targetIndex: number) {
    if (editingNotes) {
      updateSlide({ script: draftNotes.trim() || null })
      setEditingSlideId(null)
    }
    onJumpToSlide(targetIndex)
  }

  function handleOpenAudienceWindow() {
    if (typeof window === 'undefined') return
    const url = new URL(`/p/${project.id}`, window.location.origin)
    url.searchParams.set('mode', 'present')
    if (project.shareKey) url.searchParams.set('key', project.shareKey)
    const popup = window.open(url.toString(), `ms-audience-${project.id}`, 'width=1280,height=720')
    if (popup) {
      setAudiencePoppedOut(true)
    }
  }

  const displayedNotes = slide.script?.trim() || ''

  return (
    <div
      className="fixed inset-0 z-(--z-modal) flex flex-col bg-[#09090B] text-zinc-100 select-none"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top Studio Header Bar */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-[#111216] px-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400">
            <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Presenter View
          </span>
          <span className="truncate text-xs font-medium text-zinc-300 max-w-[200px] sm:max-w-[300px]">
            {project.name}
          </span>
          <span className="hidden sm:inline text-xs tabular-nums text-zinc-500">
            Slide {slideIndex + 1} / {totalSlides}
          </span>
        </div>

        {/* Center Elapsed Timer & Wall Clock */}
        <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/40 px-3 py-1">
          <span className="font-mono text-sm font-semibold tabular-nums text-white" aria-label="Presentation timer">
            {formatElapsed(elapsedSeconds)}
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setTimerRunning((running) => !running)}
              title={timerRunning ? 'Pause timer' : 'Resume timer'}
              aria-label={timerRunning ? 'Pause timer' : 'Resume timer'}
              className="flex size-6 cursor-pointer items-center justify-center rounded border-none bg-transparent text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              {timerRunning ? <Pause size={12} /> : <Play size={12} fill="currentColor" />}
            </button>
            <button
              type="button"
              onClick={() => setElapsedSeconds(0)}
              title="Reset timer"
              aria-label="Reset timer"
              className="flex size-6 cursor-pointer items-center justify-center rounded border-none bg-transparent text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <RotateCcw size={12} />
            </button>
          </div>
          <div className="mx-1 h-4 w-px bg-white/10 hidden md:block" />
          <span className="hidden md:inline-flex items-center gap-1 font-mono text-xs tabular-nums text-zinc-400">
            <Clock size={11} />
            {wallClock}
          </span>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleOpenAudienceWindow}
            title="Open synced audience window on a second screen"
            className="hidden sm:inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10"
          >
            <ExternalLink size={12} className="text-blue-400" />
            <span>{audiencePoppedOut ? 'Audience Synced' : 'Audience Window'}</span>
          </button>

          <button
            type="button"
            onClick={onSwitchToStandard}
            title="Switch to full-screen view (P)"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10"
          >
            <Maximize2 size={12} />
            <span className="hidden md:inline">Full Screen</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Exit presentation"
            title="Exit presentation (Esc)"
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-red-500/20 hover:border-red-500/40 hover:text-red-200"
          >
            <X size={14} />
            <span className="hidden sm:inline">Exit</span>
          </button>
        </div>
      </header>

      {/* Main Split Presenter Stage */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1.55fr)_minmax(340px,1fr)]">
        {/* Left: Live Current Slide + Controls + Filmstrip */}
        <div className="flex min-h-0 min-w-0 flex-col justify-between gap-4 border-b border-white/10 bg-[#09090B] p-5 lg:border-r lg:border-b-0">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-zinc-500">
            <span className="font-semibold text-zinc-300">Current Slide — {slide.name || `Slide ${slideIndex + 1}`}</span>
            <span className="font-mono tabular-nums">{canvasW} × {canvasH}</span>
          </div>

          <div
            ref={stageHostRef}
            onClick={() => { if (!editingNotes) onNext() }}
            className="relative flex min-h-[240px] flex-1 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-black shadow-2xl"
          >
            <div
              data-canvas-board
              className="absolute overflow-hidden"
              style={{
                left: '50%',
                top: '50%',
                width: canvasW,
                height: canvasH,
                transform: `translate(-50%, -50%) scale(${stageScale})`,
                transformOrigin: 'center center',
                ...getSlideBackgroundStyle(slide.background),
              }}
            >
              <MotionStage
                key={stageEpoch}
                mode="presentation"
                slide={slide}
                previousSlide={activeTransition ? previousSlide : null}
                settings={playbackSettings}
                activeTransition={activeTransition}
              />
            </div>
          </div>

          {/* Transport + Slide Filmstrip */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={slideIndex === 0}
                  onClick={() => {
                    if (editingNotes) handleToggleEditNotes()
                    onPrev()
                  }}
                  aria-label="Previous slide"
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 text-xs font-medium text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ChevronLeft size={15} />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={slideIndex >= totalSlides - 1 && !playbackSettings.loop}
                  onClick={() => {
                    if (editingNotes) handleToggleEditNotes()
                    onNext()
                  }}
                  aria-label="Next slide"
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border-none bg-blue-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <span>Next</span>
                  <ChevronRight size={15} />
                </button>
              </div>

              <span className="text-[11px] text-zinc-500 hidden sm:inline">
                Use <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">←</kbd>{' '}
                <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">→</kbd> or{' '}
                <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">Space</kbd>
              </span>
            </div>

            <div className="custom-scrollbar flex gap-2 overflow-x-auto pb-1">
              {project.slides.map((s, idx) => {
                const isCurrent = idx === slideIndex
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSlideJump(idx)}
                    className={`relative w-24 shrink-0 cursor-pointer overflow-hidden rounded-lg border-2 p-0 transition-all ${
                      isCurrent
                        ? 'border-blue-500 ring-2 ring-blue-500/25'
                        : 'border-white/10 opacity-65 hover:border-white/30 hover:opacity-100'
                    }`}
                  >
                    <StaticSlidePreview slide={s} />
                    <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1 py-px text-[9px] font-semibold text-white">
                      {idx + 1}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Right: Next Slide Preview + Speaker Notes */}
        <aside className="flex min-h-0 flex-col bg-[#111216]">
          {/* Next Slide Preview */}
          <div className="shrink-0 border-b border-white/10 p-5">
            <div className="mb-2.5 flex items-center justify-between gap-2 text-[11px] uppercase tracking-wider">
              <span className="font-semibold text-zinc-400">Next Slide</span>
              <span className="truncate text-zinc-500">
                {nextSlide ? nextSlide.name || `Slide ${slideIndex + 2}` : 'End of deck'}
              </span>
            </div>

            {nextSlide ? (
              <div
                onClick={() => handleSlideJump(slideIndex + 1)}
                className="cursor-pointer overflow-hidden rounded-xl border border-white/10 bg-black shadow-lg transition-colors hover:border-blue-500/50"
              >
                <StaticSlidePreview slide={nextSlide} />
              </div>
            ) : (
              <div className="flex aspect-video w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-white/15 bg-black/30 text-zinc-500">
                <span className="text-xs font-medium text-zinc-400">End of presentation</span>
                <span className="text-[11px]">Click Exit or press Esc when finished</span>
              </div>
            )}
          </div>

          {/* Speaker Notes */}
          <div className="flex min-h-0 flex-1 flex-col p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Speaker Notes
              </span>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setNotesFontSize((sz) => Math.max(13, sz - 2))}
                  title="Decrease notes text size"
                  aria-label="Decrease notes text size"
                  className="flex size-6 cursor-pointer items-center justify-center rounded border border-white/10 bg-white/5 text-zinc-300 transition-colors hover:bg-white/10"
                >
                  <Minus size={11} />
                </button>
                <span className="w-8 text-center font-mono text-[10px] tabular-nums text-zinc-400">
                  {notesFontSize}px
                </span>
                <button
                  type="button"
                  onClick={() => setNotesFontSize((sz) => Math.min(30, sz + 2))}
                  title="Increase notes text size"
                  aria-label="Increase notes text size"
                  className="flex size-6 cursor-pointer items-center justify-center rounded border border-white/10 bg-white/5 text-zinc-300 transition-colors hover:bg-white/10"
                >
                  <Plus size={11} />
                </button>
                <button
                  type="button"
                  onClick={handleToggleEditNotes}
                  className={`ml-1.5 inline-flex h-6 cursor-pointer items-center gap-1 rounded border px-2 text-[11px] font-medium transition-colors ${
                    editingNotes
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                      : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                  }`}
                >
                  {editingNotes ? <Check size={11} /> : <Pencil size={11} />}
                  <span>{editingNotes ? 'Save' : 'Edit'}</span>
                </button>
              </div>
            </div>

            {editingNotes ? (
              <textarea
                value={draftNotes}
                onChange={(e) => setDraftNotes(e.target.value)}
                onFocus={(e) => {
                  const len = e.currentTarget.value.length
                  e.currentTarget.setSelectionRange(len, len)
                }}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="Write talking points for this slide…"
                autoFocus
                className="custom-scrollbar min-h-0 flex-1 resize-none rounded-xl border border-blue-500/40 bg-black/40 p-3.5 text-zinc-100 placeholder:text-zinc-500 focus:outline-none select-text"
                style={{ fontSize: `${notesFontSize}px`, lineHeight: 1.55 }}
              />
            ) : (
              <div
                className="custom-scrollbar min-h-0 flex-1 overflow-y-auto rounded-xl border border-white/8 bg-black/25 p-4 select-text"
                style={{ fontSize: `${notesFontSize}px`, lineHeight: 1.6 }}
              >
                {displayedNotes ? (
                  <p className="m-0 whitespace-pre-wrap text-zinc-200">{displayedNotes}</p>
                ) : (
                  <p className="m-0 text-sm text-zinc-500">
                    No speaker notes for this slide yet. Click <span className="text-zinc-300">Edit</span> above or ask Copilot to generate speaker notes.
                  </p>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
