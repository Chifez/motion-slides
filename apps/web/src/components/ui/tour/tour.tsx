import { useEffect, useState, useRef, createContext, useContext, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronRight, ChevronLeft, X, Sparkles } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { DASHBOARD_STEPS, EDITOR_STEPS, type TourStep } from '@/store/slices/onboarding-slice'

const isSSR = typeof window === 'undefined'

interface TourContextValue {
  steps: TourStep[]
  activeStep: number
  activeStepData: TourStep
  nextStep: () => void
  prevStep: () => void
  skipTour: () => void
  targetRect: DOMRect | null
}

const TourContext = createContext<TourContextValue | null>(null)

/**
 * Custom hook to safely consume the Tour context.
 * Delegates to useContext for standard cross-React-version compatibility.
 */
export function useTour() {
  const context = useContext(TourContext)
  if (!context) {
    throw new Error('Tour subcomponents must be rendered inside a Tour.Root Provider')
  }
  return context
}

interface RootProps {
  children?: ReactNode
}

function TourRoot({ children }: RootProps) {
  const isOnboardingActive = useEditorStore((s) => s.isOnboardingActive)
  const onboardingStep = useEditorStore((s) => s.onboardingStep)
  const onboardingTourType = useEditorStore((s) => s.onboardingTourType)
  const nextOnboardingStep = useEditorStore((s) => s.nextOnboardingStep)
  const prevOnboardingStep = useEditorStore((s) => s.prevOnboardingStep)
  const completeOnboarding = useEditorStore((s) => s.completeOnboarding)

  const [targetRect, setTargetRect] = useState<DOMRect | null>(null)

  const steps = onboardingTourType === 'dashboard' ? DASHBOARD_STEPS : onboardingTourType === 'editor' ? EDITOR_STEPS : []
  const activeStepData = steps[onboardingStep]

  useEffect(() => {
    if (!isOnboardingActive || isSSR) {
      setTargetRect(null)
      return
    }

    const currentSteps = onboardingTourType === 'dashboard' ? DASHBOARD_STEPS : onboardingTourType === 'editor' ? EDITOR_STEPS : []
    const stepData = currentSteps[onboardingStep]

    if (!stepData?.selector) {
      setTargetRect(null)
      return
    }

    const element = document.querySelector(stepData.selector)
    if (!element) {
      setTargetRect(null)
      return
    }

    const updateRect = () => {
      setTargetRect(element.getBoundingClientRect())
    }

    updateRect()
    element.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })
    const settleTimer = window.setTimeout(updateRect, 280)

    const observer = new ResizeObserver(updateRect)
    observer.observe(element)
    observer.observe(document.documentElement)

    const handleScroll = () => {
      updateRect()
    }
    window.addEventListener('scroll', handleScroll, { capture: true, passive: true })
    window.addEventListener('resize', updateRect, { passive: true })

    return () => {
      window.clearTimeout(settleTimer)
      observer.disconnect()
      window.removeEventListener('scroll', handleScroll, { capture: true })
      window.removeEventListener('resize', updateRect)
    }
  }, [isOnboardingActive, onboardingStep, onboardingTourType])

  if (isOnboardingActive && steps.length === 0 && onboardingTourType) {
    console.warn(`[Tour] Active onboarding tour type "${onboardingTourType}" returned 0 steps. Check your onboardingSlice configuration.`)
  }

  const shouldRender = isOnboardingActive && steps.length > 0

  const contextValue: TourContextValue = {
    steps,
    activeStep: onboardingStep,
    activeStepData,
    nextStep: nextOnboardingStep,
    prevStep: prevOnboardingStep,
    skipTour: completeOnboarding,
    targetRect,
  }

  return (
    <TourContext.Provider value={contextValue}>
      <AnimatePresence>
        {shouldRender && (
          <div className="fixed inset-0 z-[8000] pointer-events-none">
            <TourSpotlight />
            <TourContent />
            {children}
          </div>
        )}
      </AnimatePresence>
    </TourContext.Provider>
  )
}

function TourSpotlight() {
  const { targetRect, skipTour } = useTour()

  if (!targetRect) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-black/60 backdrop-blur-[2px] pointer-events-auto"
        onClick={skipTour}
      />
    )
  }

  const pad = 8
  const x = targetRect.left - pad
  const y = targetRect.top - pad
  const w = targetRect.width + pad * 2
  const h = targetRect.height + pad * 2
  const r = 8

  const S = 10000
  const path = `
    M 0 0
    h ${S}
    v ${S}
    h ${-S}
    z
    M ${x + r} ${y}
    h ${w - r * 2}
    a ${r} ${r} 0 0 1 ${r} ${r}
    v ${h - r * 2}
    a ${r} ${r} 0 0 1 ${-r} ${r}
    h ${-(w - r * 2)}
    a ${r} ${r} 0 0 1 ${-r} ${-r}
    v ${-(h - r * 2)}
    a ${r} ${r} 0 0 1 ${r} ${-r}
    z
  `

  return (
    <>
      <svg
        className="absolute inset-0 w-full h-full pointer-events-auto"
        onClick={skipTour}
        style={{ filter: 'drop-shadow(0 0 12px rgba(59, 130, 246, 0.2))' }}
      >
        <motion.path
          d={path}
          fill="rgba(0, 0, 0, 0.65)"
          fillRule="evenodd"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
        />
      </svg>
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{
          opacity: [0.4, 1, 0.4],
          scale: [0.98, 1.02, 0.98],
        }}
        transition={{
          repeat: Infinity,
          duration: 2.5,
          ease: "easeInOut",
        }}
        style={{
          position: 'absolute',
          left: x - 2,
          top: y - 2,
          width: w + 4,
          height: h + 4,
          border: '2px solid rgba(59, 130, 246, 0.6)',
          borderRadius: `${r + 2}px`,
          pointerEvents: 'none',
        }}
      />
    </>
  )
}

function TourContent() {
  const { steps, activeStep, activeStepData, nextStep, prevStep, skipTour, targetRect } = useTour()
  const [cardSize, setCardSize] = useState({ width: 320, height: 180 })
  const cardRef = useRef<HTMLDivElement>(null)



  useEffect(() => {
    const cardEl = cardRef.current
    if (!cardEl) return

    const observer = new ResizeObserver(() => {
      setCardSize({
        width: cardEl.offsetWidth || 320,
        height: cardEl.offsetHeight || 180,
      })
    })
    observer.observe(cardEl)
    return () => observer.disconnect()
  }, [])

  if (!activeStepData) return null

  const positionStyle = (() => {
    const vw = isSSR ? 1024 : window.innerWidth
    const vh = isSSR ? 768 : window.innerHeight
    const pad = 16

    if (vw < 768) {
      return {
        left: `${pad}px`,
        bottom: `${pad}px`,
        position: 'fixed' as const,
        width: `calc(100% - ${pad * 2}px)`,
      }
    }

    const cardWidth = Math.min(cardSize.width, vw - pad * 2)
    const cardHeight = cardSize.height
    const clampLeft = (val: number) => Math.max(pad, Math.min(val, vw - cardWidth - pad))
    const clampTop = (val: number) => Math.max(pad, Math.min(val, vh - cardHeight - pad))

    if (!targetRect) {
      return {
        left: `${clampLeft((vw - cardWidth) / 2)}px`,
        top: `${clampTop((vh - cardHeight) / 2)}px`,
        position: 'fixed' as const,
      }
    }

    const isSidebarOrStage = targetRect.height > vh * 0.6

    if (isSidebarOrStage) {
      const targetCenter = targetRect.left + targetRect.width / 2
      const isLeft = targetCenter < vw / 2

      if (activeStepData.selector === '#tour-canvas-stage') {
        return {
          left: `${clampLeft(targetRect.left + (targetRect.width - cardWidth) / 2)}px`,
          top: `${clampTop(targetRect.top + pad)}px`,
          position: 'fixed' as const,
        }
      }

      if (isLeft) {
        return {
          left: `${clampLeft(targetRect.right + pad)}px`,
          top: `${clampTop(targetRect.top + pad)}px`,
          position: 'fixed' as const,
        }
      }

      return {
        left: `${clampLeft(targetRect.left - cardWidth - pad)}px`,
        top: `${clampTop(targetRect.top + pad)}px`,
        position: 'fixed' as const,
      }
    }

    let top = targetRect.bottom + pad
    if (top + cardHeight > vh - pad) {
      top = targetRect.top - cardHeight - pad
    }

    return {
      left: `${clampLeft(targetRect.left + (targetRect.width - cardWidth) / 2)}px`,
      top: `${clampTop(top)}px`,
      position: 'fixed' as const,
    }
  })()

  const isLast = activeStep === steps.length - 1

  return (
    <motion.div
      ref={cardRef}
      initial={{ opacity: 0, y: 12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 10, scale: 0.97 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      style={positionStyle}
      className="w-full max-w-xs md:max-w-sm pointer-events-auto rounded-2xl border border-(--ms-border-strong) bg-(--ms-bg-elevated)/90 backdrop-blur-xl shadow-2xl p-5 select-none overflow-hidden transition-[left,top] duration-200 ease-out"
    >
      <div className="absolute -top-12 -left-12 w-24 h-24 rounded-full bg-blue-500/10 blur-xl pointer-events-none" />
      <div className="absolute -bottom-12 -right-12 w-24 h-24 rounded-full bg-purple-500/10 blur-xl pointer-events-none" />

      <button
        type="button"
        onClick={skipTour}
        aria-label="Skip Tour"
        className="absolute top-4 right-4 z-20 p-1 rounded-md text-(--ms-text-muted) hover:text-(--ms-text-primary) hover:bg-(--ms-border)/60 transition-colors border-none bg-transparent cursor-pointer"
        title="Skip Tour"
      >
        <X size={15} />
      </button>

      <div className="flex flex-col gap-3 relative z-10">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeStep}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.14, ease: 'easeOut' }}
            className="flex flex-col gap-3"
          >
            <header className="flex items-center gap-2 pr-7">
              {!targetRect && (
                <div className="w-6 h-6 rounded-lg bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 shrink-0">
                  <Sparkles size={13} />
                </div>
              )}
              <h3 className="text-sm font-bold text-(--ms-text-primary) tracking-tight">
                {activeStepData.title}
              </h3>
            </header>

            <p className="text-xs text-(--ms-text-secondary) leading-relaxed">
              {activeStepData.content}
            </p>
          </motion.div>
        </AnimatePresence>

        <footer className="flex items-center justify-between mt-4 pt-3 border-t border-(--ms-border)">
          <div className="text-[10px] font-semibold text-(--ms-text-muted) tracking-wider uppercase">
            {activeStep + 1} of {steps.length}
          </div>

          <div className="flex items-center gap-2">
            {activeStep > 0 && (
              <button
                type="button"
                onClick={prevStep}
                className="flex items-center gap-1 text-[11px] font-medium text-(--ms-text-secondary) hover:text-(--ms-text-primary) px-2.5 py-1.5 rounded-lg hover:bg-white/5 transition-colors border-none bg-transparent cursor-pointer"
              >
                <ChevronLeft size={12} /> Back
              </button>
            )}

            <button
              type="button"
              onClick={nextStep}
              className="flex items-center gap-1 bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold px-3 py-1.5 rounded-lg shadow-md shadow-blue-600/15 hover:shadow-blue-600/25 transition cursor-pointer border-none"
            >
              {isLast ? 'Get Started' : 'Next'} <ChevronRight size={12} />
            </button>
          </div>
        </footer>
      </div>
    </motion.div>
  )
}

export const Tour = {
  Root: TourRoot,
  Spotlight: TourSpotlight,
  Content: TourContent,
}
