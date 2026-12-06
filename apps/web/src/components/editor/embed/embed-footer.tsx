import { Link } from '@tanstack/react-router'
import { Play, Pause, ChevronRight, ChevronLeft, Maximize2, Minimize2 } from 'lucide-react'
import { Logo } from '@/components/ui/logo'

interface EmbedFooterProps {
  theme: 'dark' | 'light'
  isAutoplay: boolean
  autoplayPaused: boolean
  onToggleAutoplay: () => void
  onPrev: () => void
  onNext: () => void
  activeSlideIndex: number
  totalSlides: number
  isLoop: boolean
  canFullscreen?: boolean
  isFullscreen?: boolean
  onToggleFullscreen?: () => void
}

export function EmbedFooter({
  theme,
  isAutoplay,
  autoplayPaused,
  onToggleAutoplay,
  onPrev,
  onNext,
  activeSlideIndex,
  totalSlides,
  isLoop,
  canFullscreen = false,
  isFullscreen = false,
  onToggleFullscreen,
}: EmbedFooterProps) {
  const embedThemeClass = theme === 'light'
    ? 'bg-zinc-50 border-zinc-200 text-zinc-800'
    : 'bg-[#09090b] border-zinc-900 text-zinc-200'

  const buttonToneClass = theme === 'light'
    ? 'hover:bg-zinc-200/60 text-zinc-600 hover:text-zinc-900'
    : 'hover:bg-zinc-800/60 text-zinc-400 hover:text-white'

  const isPrevDisabled = !isLoop && activeSlideIndex === 0
  const isNextDisabled = !isLoop && activeSlideIndex >= totalSlides - 1

  return (
    <div
      className={`w-full h-[44px] border-t backdrop-blur-md flex items-center justify-between px-4 z-50 transition-colors flex-shrink-0 ${embedThemeClass}`}
    >
      <div className="flex items-center gap-2">
        {isAutoplay && (
          <button
            type="button"
            onClick={onToggleAutoplay}
            aria-label={autoplayPaused ? 'Resume autoplay' : 'Pause autoplay'}
            className={`p-1.5 rounded-lg border-none bg-transparent cursor-pointer transition-transform duration-150 ease-out active:scale-[0.97] ${buttonToneClass}`}
            title={autoplayPaused ? 'Resume autoplay' : 'Pause autoplay'}
          >
            {autoplayPaused ? <Play size={15} /> : <Pause size={15} />}
          </button>
        )}

        <button
          type="button"
          onClick={onPrev}
          disabled={isPrevDisabled}
          aria-label="Previous slide"
          className={`p-1.5 rounded-lg border-none bg-transparent transition-transform duration-150 ease-out ${
            isPrevDisabled
              ? 'opacity-30 cursor-not-allowed'
              : `cursor-pointer active:scale-[0.97] ${buttonToneClass}`
          }`}
          title="Previous slide"
        >
          <ChevronLeft size={15} />
        </button>

        <span
          aria-live="polite"
          className="text-[10px] font-bold min-w-9 text-center select-none text-zinc-500 tabular-nums"
        >
          {activeSlideIndex + 1} / {totalSlides}
        </span>

        <button
          type="button"
          onClick={onNext}
          disabled={isNextDisabled}
          aria-label="Next slide"
          className={`p-1.5 rounded-lg border-none bg-transparent transition-transform duration-150 ease-out ${
            isNextDisabled
              ? 'opacity-30 cursor-not-allowed'
              : `cursor-pointer active:scale-[0.97] ${buttonToneClass}`
          }`}
          title="Next slide"
        >
          <ChevronRight size={15} />
        </button>
      </div>

      <div className="flex items-center gap-3">
        {canFullscreen && onToggleFullscreen && (
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            className={`p-1.5 rounded-lg border-none bg-transparent cursor-pointer transition-transform duration-150 ease-out active:scale-[0.97] ${buttonToneClass}`}
            title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        )}

        <Link
          to="/"
          target="_blank"
          className="flex items-center gap-1.5 no-underline opacity-80 hover:opacity-100 transition-opacity"
        >
          <Logo size={18} />
          <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-500">
            MotionSlides
          </span>
        </Link>
      </div>
    </div>
  )
}
