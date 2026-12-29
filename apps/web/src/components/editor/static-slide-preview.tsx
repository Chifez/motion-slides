'use client'

import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { Slide } from '@motionslides/shared'
import { getSlideBackgroundStyle } from '@/lib/canvas-background'

const LazyStaticSlideCanvas = lazy(() => import('./static-slide-canvas'))

interface StaticSlidePreviewProps {
  slide: Slide | null
  className?: string
}

/**
 * Scales any MotionSlides `Slide` accurately into an `aspect-video` container
 * without importing editor renderers on the server.
 */
export function StaticSlidePreview({ slide, className = '' }: StaticSlidePreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [containerWidth, setContainerWidth] = useState(0)
  const [isClient, setIsClient] = useState(false)

  useEffect(() => {
    setIsClient(true)
    const node = containerRef.current
    if (!node) return

    const update = () => {
      const rect = node.getBoundingClientRect()
      if (rect.width > 0) setContainerWidth(rect.width)
    }

    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const nativeWidth = slide?.customWidth ?? 1280
  const nativeHeight = slide?.customHeight ?? 720
  const scale = containerWidth > 0 ? containerWidth / nativeWidth : 0

  return (
    <div
      ref={containerRef}
      className={`relative aspect-video w-full overflow-hidden select-none pointer-events-none ${className}`}
      style={slide ? getSlideBackgroundStyle(slide.background) : undefined}
    >
      {slide && isClient && scale > 0 && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: nativeWidth,
            height: nativeHeight,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          <Suspense fallback={null}>
            <LazyStaticSlideCanvas slide={slide} width={nativeWidth} height={nativeHeight} />
          </Suspense>
        </div>
      )}
    </div>
  )
}
