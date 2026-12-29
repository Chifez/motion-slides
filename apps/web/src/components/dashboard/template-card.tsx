'use client'

import { useEffect, useState } from 'react'
import { Eye, Layers, Loader2 } from 'lucide-react'
import type { Slide } from '@motionslides/shared'
import { DESIGN_DIRECTIONS } from '@/lib/agent/design/directions'
import { compileTemplateCover, type DeckTemplateMeta } from '@/lib/templates/template-catalog'
import { StaticSlidePreview } from '@/components/editor/static-slide-preview'

interface TemplateCardProps {
  template: DeckTemplateMeta
  isCreating?: boolean
  onPreview: (template: DeckTemplateMeta) => void
  onUse: (template: DeckTemplateMeta) => void
  compact?: boolean
}

export function TemplateCard({
  template,
  isCreating = false,
  onPreview,
  onUse,
  compact = false,
}: TemplateCardProps) {
  const [coverSlide, setCoverSlide] = useState<Slide | null>(null)
  const direction = DESIGN_DIRECTIONS[template.direction]

  useEffect(() => {
    let ignore = false
    compileTemplateCover(template.id)
      .then((slide) => {
        if (!ignore && slide) setCoverSlide(slide)
      })
      .catch(() => {})
    return () => {
      ignore = true
    }
  }, [template.id])

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onPreview(template)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onPreview(template)
        }
      }}
      className="ms-focus-ring group relative flex flex-col overflow-hidden rounded-xl border border-(--ms-border) bg-(--ms-bg-surface) text-left transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-(--ms-border-strong) hover:shadow-lg cursor-pointer"
    >
      <div
        className="relative aspect-video w-full overflow-hidden border-b border-(--ms-border)"
        style={{ backgroundColor: direction.canvas }}
      >
        <StaticSlidePreview slide={coverSlide} />

        {/* Subtle hover actions */}
        <div className="absolute inset-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/70 via-black/15 to-transparent p-2.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onPreview(template)
            }}
            className="ms-focus-ring inline-flex items-center gap-1 rounded-md border border-white/20 bg-black/55 px-2 py-1 text-[11px] font-medium text-white backdrop-blur-md transition-[transform,background-color] duration-150 hover:bg-black/75 active:scale-[0.97] cursor-pointer"
          >
            <Eye size={11} />
            <span>Preview</span>
          </button>

          <button
            type="button"
            disabled={isCreating}
            onClick={(e) => {
              e.stopPropagation()
              onUse(template)
            }}
            className="ms-focus-ring inline-flex items-center gap-1 rounded-md border-none bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white shadow-sm transition-[transform,background-color] duration-150 hover:bg-blue-500 active:scale-[0.97] disabled:opacity-60 cursor-pointer"
          >
            {isCreating ? <Loader2 size={11} className="animate-spin" /> : null}
            <span>Use template</span>
          </button>
        </div>

        {/* Slide count pill */}
        <div className="pointer-events-none absolute top-2 right-2 inline-flex items-center gap-1 rounded-md border border-white/15 bg-black/50 px-1.5 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur-md">
          <Layers size={9} />
          <span>{template.slideCount}</span>
        </div>
      </div>

      <div className={`flex flex-1 flex-col justify-between ${compact ? 'px-3 py-2.5' : 'px-3.5 py-3'}`}>
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="truncate text-[13px] font-semibold text-(--ms-text-primary) transition-colors group-hover:text-blue-400">
              {template.title}
            </h3>
            <span className="flex shrink-0 items-center gap-1" title={`${direction.name} palette`}>
              <span
                className="size-2.5 rounded-full border border-white/20"
                style={{ backgroundColor: direction.canvas }}
              />
              <span
                className="size-2.5 rounded-full border border-white/20"
                style={{ backgroundColor: direction.accent }}
              />
            </span>
          </div>
          <p className="mt-0.5 truncate text-[11px] text-(--ms-text-muted)">
            {template.subtitle}
          </p>
        </div>

        {!compact && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1">
            {template.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-md border border-(--ms-border) bg-(--ms-bg-base) px-1.5 py-0.5 text-[10px] font-medium text-(--ms-text-secondary)"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
