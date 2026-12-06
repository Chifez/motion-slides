import { Logo } from '@/components/ui/logo'

interface EmbedPreviewControlsProps {
  totalSlides: number
  activeSlideIndex: number
  showControls: boolean
  theme: 'dark' | 'light'
  onSelectSlide: (idx: number) => void
}

export function EmbedPreviewControls({
  totalSlides,
  activeSlideIndex,
  showControls,
  theme,
  onSelectSlide,
}: EmbedPreviewControlsProps) {
  return (
    <>
      <div className="absolute top-4 right-4 z-50 pointer-events-none opacity-60">
        <Logo size={16} />
      </div>

      {showControls && (
        <div
          role="tablist"
          aria-label="Slide navigation"
          className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 z-50"
        >
          {Array.from({ length: totalSlides }).map((_, idx) => (
            <button
              key={idx}
              type="button"
              role="tab"
              aria-selected={idx === activeSlideIndex}
              aria-label={`Go to slide ${idx + 1}`}
              onClick={() => onSelectSlide(idx)}
              className={`w-2 h-2 rounded-full p-0 border-none cursor-pointer transition-transform duration-150 ease-out active:scale-[0.92] ${
                idx === activeSlideIndex
                  ? 'bg-blue-600 scale-125'
                  : theme === 'light'
                    ? 'bg-zinc-400/80 hover:bg-zinc-600'
                    : 'bg-zinc-600/80 hover:bg-zinc-400'
              }`}
              title={`Go to slide ${idx + 1}`}
            />
          ))}
        </div>
      )}
    </>
  )
}
