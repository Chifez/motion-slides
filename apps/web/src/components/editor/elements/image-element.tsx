import { useState } from 'react'
import type React from 'react'
import { ImageOff } from 'lucide-react'
import type { ImageContent, ImageMask } from '@motionslides/shared'
import { validateImageSrc } from '@/lib/image-validation'

interface ImageElementProps {
  content: ImageContent
}

function resolveMaskRadius(mask: ImageMask | undefined, cornerRadius: number | undefined): string | number {
  if (mask === 'circle' || mask === 'pill') return 9999
  if (mask === 'arch') return '999px 999px 20px 20px'
  if (mask === 'rounded') return cornerRadius ?? 20
  return cornerRadius ?? 0
}

export function ImageElement({ content }: ImageElementProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  const check = validateImageSrc(content.src ?? '')
  const isBroken = !check.valid || failedSrc === content.src

  const focalX = Math.min(1, Math.max(0, content.focalPoint?.x ?? 0.5))
  const focalY = Math.min(1, Math.max(0, content.focalPoint?.y ?? 0.5))
  const borderRadius = resolveMaskRadius(content.mask ?? 'rounded', content.cornerRadius)
  const footerLabel = content.caption || content.attribution

  const containerStyle: React.CSSProperties = {
    borderRadius,
  }

  return (
    <div
      style={containerStyle}
      className="relative w-full h-full overflow-hidden select-none bg-zinc-900/20"
    >
      {isBroken ? (
        <div
          role="img"
          aria-label={content.decorative ? undefined : content.alt || 'Unavailable image'}
          className="w-full h-full flex flex-col items-center justify-center gap-2 px-4 text-center border border-zinc-500/25 bg-zinc-900/40 text-zinc-400"
          style={containerStyle}
        >
          <ImageOff size={24} className="opacity-70" />
          <span className="text-xs font-medium leading-snug max-w-[220px] truncate">
            {content.alt || 'Image unavailable'}
          </span>
        </div>
      ) : (
        <img
          src={check.src}
          alt={content.decorative ? '' : content.alt}
          aria-hidden={content.decorative ? true : undefined}
          draggable={false}
          onError={() => setFailedSrc(content.src)}
          style={{
            objectFit: content.objectFit ?? 'cover',
            objectPosition: `${Math.round(focalX * 100)}% ${Math.round(focalY * 100)}%`,
          }}
          className="w-full h-full block pointer-events-none select-none"
        />
      )}

      {footerLabel && !isBroken && (
        <div className="absolute inset-x-3 bottom-3 pointer-events-none flex justify-start">
          <span className="inline-block max-w-full truncate rounded-md bg-black/65 backdrop-blur-xs px-2.5 py-1 text-[11px] font-medium text-white/90">
            {footerLabel}
          </span>
        </div>
      )}
    </div>
  )
}
