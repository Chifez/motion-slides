import { useEffect, useRef, useSyncExternalStore } from 'react'
import { animate, motion, useInView, useMotionValue, useReducedMotion, useTransform } from 'framer-motion'

export const EASE_OUT = [0.23, 1, 0.32, 1] as const
export const MAGIC_SPRING = { type: 'spring', duration: 0.48, bounce: 0 } as const
export const TAB_SPRING = { type: 'spring', duration: 0.34, bounce: 0 } as const

const DESKTOP_MEDIA_QUERY = '(min-width: 768px)'
const LARGE_DESKTOP_MEDIA_QUERY = '(min-width: 1024px)'

function createMediaQueryHook(query: string) {
  function subscribe(callback: () => void) {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return () => {}
    }
    const mq = window.matchMedia(query)
    mq.addEventListener('change', callback)
    return () => mq.removeEventListener('change', callback)
  }

  function getSnapshot() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false
    }
    return window.matchMedia(query).matches
  }

  function getServerSnapshot() {
    return false
  }

  return function useMediaQuery(): boolean {
    return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  }
}

export const useIsDesktop = createMediaQueryHook(DESKTOP_MEDIA_QUERY)
export const useIsLargeDesktop = createMediaQueryHook(LARGE_DESKTOP_MEDIA_QUERY)

interface MaskedLineRevealProps {
  lines: readonly string[]
  className?: string
  lineClassName?: string
  delay?: number
}

export function MaskedLineReveal({
  lines,
  className = '',
  lineClassName = '',
  delay = 0,
}: MaskedLineRevealProps) {
  const shouldReduceMotion = useReducedMotion()

  return (
    <span className={`block ${className}`}>
      {lines.map((line, idx) => (
        <span
          key={line}
          className="block overflow-hidden pb-[0.08em] -mb-[0.08em]"
        >
          <motion.span
            className={`block ${lineClassName}`}
            initial={
              shouldReduceMotion
                ? { opacity: 0 }
                : { y: '108%', opacity: 0 }
            }
            animate={
              shouldReduceMotion
                ? { opacity: 1 }
                : { y: '0%', opacity: 1 }
            }
            transition={{
              duration: shouldReduceMotion ? 0.25 : 0.52,
              delay: shouldReduceMotion ? 0 : delay + idx * 0.06,
              ease: EASE_OUT,
            }}
          >
            {line}
            {idx < lines.length - 1 ? ' ' : null}
          </motion.span>
        </span>
      ))}
    </span>
  )
}

interface NumberTickerProps {
  value: number
  prefix?: string
  suffix?: string
  className?: string
}

export function NumberTicker({
  value,
  prefix = '',
  suffix = '',
  className = '',
}: NumberTickerProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const shouldReduceMotion = useReducedMotion()
  const isInView = useInView(ref, { once: true, amount: 0.4 })
  const motionValue = useMotionValue(shouldReduceMotion ? value : 0)
  const formatted = useTransform(motionValue, (latest) => `${prefix}${Math.round(latest)}${suffix}`)

  useEffect(() => {
    if (shouldReduceMotion) {
      motionValue.set(value)
      return
    }
    const shouldStart = isInView || typeof IntersectionObserver === 'undefined'
    if (!shouldStart) return
    const controls = animate(motionValue, value, {
      duration: 0.65,
      ease: EASE_OUT,
    })
    return () => controls.stop()
  }, [isInView, motionValue, shouldReduceMotion, value])

  const finalLabel = `${prefix}${value}${suffix}`

  if (shouldReduceMotion) {
    return <span ref={ref} className={`tabular-nums ${className}`}>{finalLabel}</span>
  }

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      <span className="sr-only">{finalLabel}</span>
      <motion.span aria-hidden="true">{formatted}</motion.span>
    </span>
  )
}

interface ScrollRevealProps {
  children: React.ReactNode
  className?: string
  delay?: number
  y?: number
  scale?: number
  duration?: number
  amount?: number
  clip?: boolean
}

export function ScrollReveal({
  children,
  className = '',
  delay = 0,
  y = 44,
  scale = 0.96,
  duration = 0.6,
  amount = 0.2,
  clip = false,
}: ScrollRevealProps) {
  const shouldReduceMotion = useReducedMotion()

  const initial = shouldReduceMotion
    ? { opacity: 0 }
    : {
        opacity: 0,
        y,
        scale,
        ...(clip ? { clipPath: 'inset(0 0 8% 0 round 16px)' } : {}),
      }

  const target = shouldReduceMotion
    ? { opacity: 1 }
    : {
        opacity: 1,
        y: 0,
        scale: 1,
        ...(clip ? { clipPath: 'inset(0 0 0% 0 round 16px)' } : {}),
      }

  return (
    <motion.div
      initial={initial}
      whileInView={target}
      viewport={{ once: true, amount }}
      transition={{
        duration: shouldReduceMotion ? 0.2 : duration,
        delay: shouldReduceMotion ? 0 : delay,
        ease: EASE_OUT,
      }}
      className={className}
    >
      {children}
    </motion.div>
  )
}
