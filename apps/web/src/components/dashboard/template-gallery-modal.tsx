'use client'

import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Layers,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import type { Project } from '@motionslides/shared'
import { DESIGN_DIRECTIONS } from '@/lib/agent/design/directions'
import {
  DECK_TEMPLATES,
  TEMPLATE_CATEGORIES,
  compileTemplateDeck,
  type DeckTemplateMeta,
  type TemplateCategory,
} from '@/lib/templates/template-catalog'
import { StaticSlidePreview } from '@/components/editor/static-slide-preview'
import { TemplateCard } from './template-card'

interface TemplateGalleryModalProps {
  isOpen: boolean
  previewTemplate: DeckTemplateMeta | null
  creatingTemplateId: string | null
  onSelectPreview: (template: DeckTemplateMeta | null) => void
  onClose: () => void
  onUseTemplate: (template: DeckTemplateMeta) => void
}

export function TemplateGalleryModal({
  isOpen,
  previewTemplate,
  creatingTemplateId,
  onSelectPreview,
  onClose,
  onUseTemplate,
}: TemplateGalleryModalProps) {
  const [selectedCategory, setSelectedCategory] = useState<'All' | TemplateCategory>('All')
  const [searchQuery, setSearchQuery] = useState('')
  const [previewDeck, setPreviewDeck] = useState<{ id: string; project: Project } | null>(null)
  const [previewSlideIndex, setPreviewSlideIndex] = useState(0)

  const activeDeck = previewTemplate && previewDeck?.id === previewTemplate.id ? previewDeck.project : null
  const loadingPreview = Boolean(isOpen && previewTemplate && !activeDeck)

  // Compile full deck when entering preview mode
  useEffect(() => {
    if (!isOpen || !previewTemplate) return
    let ignore = false
    compileTemplateDeck(previewTemplate.id)
      .then((deck) => {
        if (!ignore) {
          setPreviewDeck({ id: previewTemplate.id, project: deck })
        }
      })
      .catch(() => {})
    return () => {
      ignore = true
    }
  }, [isOpen, previewTemplate])

  function openPreview(template: DeckTemplateMeta | null) {
    setPreviewSlideIndex(0)
    onSelectPreview(template)
  }

  // Keyboard shortcuts: Escape closes (or returns to gallery), Left/Right steps through preview slides
  useEffect(() => {
    if (!isOpen) return
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (previewTemplate) {
          setPreviewSlideIndex(0)
          onSelectPreview(null)
        } else {
          onClose()
        }
      } else if (activeDeck && e.key === 'ArrowRight') {
        setPreviewSlideIndex((idx) => Math.min(activeDeck.slides.length - 1, idx + 1))
      } else if (activeDeck && e.key === 'ArrowLeft') {
        setPreviewSlideIndex((idx) => Math.max(0, idx - 1))
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, previewTemplate, activeDeck, onSelectPreview, onClose])

  const normalizedQuery = searchQuery.trim().toLowerCase()
  const filteredTemplates = DECK_TEMPLATES.filter((t) => {
    if (selectedCategory !== 'All' && t.category !== selectedCategory) return false
    if (!normalizedQuery) return true
    return (
      t.title.toLowerCase().includes(normalizedQuery) ||
      t.subtitle.toLowerCase().includes(normalizedQuery) ||
      t.description.toLowerCase().includes(normalizedQuery) ||
      t.category.toLowerCase().includes(normalizedQuery) ||
      t.tags.some((tag) => tag.toLowerCase().includes(normalizedQuery))
    )
  })

  const previewDirection = previewTemplate ? DESIGN_DIRECTIONS[previewTemplate.direction] : null
  const clampedSlideIndex = activeDeck ? Math.min(previewSlideIndex, activeDeck.slides.length - 1) : 0
  const activeSlide = activeDeck?.slides[clampedSlideIndex] ?? null

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-100 flex items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Templates gallery"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="relative z-10 flex h-[86vh] max-h-[820px] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-(--ms-border-strong) bg-(--ms-bg-surface) shadow-2xl"
          >
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-(--ms-border) px-5 py-3.5">
              {previewTemplate ? (
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => openPreview(null)}
                    className="ms-focus-ring inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-(--ms-border) bg-(--ms-bg-elevated) px-2.5 py-1.5 text-xs font-medium text-(--ms-text-secondary) transition-colors hover:border-(--ms-border-strong) hover:text-(--ms-text-primary)"
                  >
                    <ArrowLeft size={13} />
                    <span>All templates</span>
                  </button>
                  <h2 className="truncate text-sm font-semibold text-(--ms-text-primary)">
                    {previewTemplate.title}
                  </h2>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Sparkles size={15} className="text-blue-400" />
                  <h2 className="text-sm font-semibold text-(--ms-text-primary)">Templates Gallery</h2>
                  <span className="rounded-full border border-(--ms-border) bg-(--ms-bg-base) px-2 py-0.5 text-[11px] text-(--ms-text-muted)">
                    {DECK_TEMPLATES.length}
                  </span>
                </div>
              )}

              <div className="flex items-center gap-2">
                {!previewTemplate && (
                  <div className="relative hidden sm:block">
                    <Search
                      size={13}
                      className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-(--ms-text-muted)"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search templates…"
                      aria-label="Search templates"
                      className="h-8 w-52 rounded-lg border border-(--ms-border) bg-(--ms-bg-base) pr-3 pl-8 text-xs text-(--ms-text-primary) placeholder:text-(--ms-text-muted) focus:border-blue-500/60 focus:outline-none"
                    />
                  </div>
                )}

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close templates gallery"
                  className="ms-focus-ring flex size-8 cursor-pointer items-center justify-center rounded-lg border-none bg-transparent text-(--ms-text-muted) transition-colors hover:bg-(--ms-bg-elevated) hover:text-(--ms-text-primary)"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {previewTemplate ? (
              /* ── Interactive Multi-Slide Preview View ─────────────────────── */
              <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
                <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-(--ms-bg-base) p-5">
                  {/* Main 16:9 Stage */}
                  <div className="relative flex flex-1 items-center justify-center">
                    <div className="relative w-full max-w-[680px] overflow-hidden rounded-xl border border-(--ms-border-strong) shadow-2xl">
                      {loadingPreview || !activeSlide ? (
                        <div
                          className="flex aspect-video w-full items-center justify-center"
                          style={{ backgroundColor: previewDirection?.canvas ?? '#09090B' }}
                        >
                          <Loader2 size={22} className="animate-spin text-(--ms-text-muted)" />
                        </div>
                      ) : (
                        <StaticSlidePreview slide={activeSlide} />
                      )}
                    </div>

                    {activeDeck && activeDeck.slides.length > 1 && (
                      <>
                        <button
                          type="button"
                          disabled={clampedSlideIndex === 0}
                          onClick={() => setPreviewSlideIndex((i) => Math.max(0, i - 1))}
                          aria-label="Previous slide"
                          className="ms-focus-ring absolute left-1 flex size-9 cursor-pointer items-center justify-center rounded-full border border-(--ms-border-strong) bg-(--ms-bg-surface)/90 text-(--ms-text-primary) shadow-md backdrop-blur-md transition-[transform,opacity] hover:bg-(--ms-bg-elevated) active:scale-95 disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <ChevronLeft size={16} />
                        </button>
                        <button
                          type="button"
                          disabled={clampedSlideIndex === activeDeck.slides.length - 1}
                          onClick={() =>
                            setPreviewSlideIndex((i) => Math.min(activeDeck.slides.length - 1, i + 1))
                          }
                          aria-label="Next slide"
                          className="ms-focus-ring absolute right-1 flex size-9 cursor-pointer items-center justify-center rounded-full border border-(--ms-border-strong) bg-(--ms-bg-surface)/90 text-(--ms-text-primary) shadow-md backdrop-blur-md transition-[transform,opacity] hover:bg-(--ms-bg-elevated) active:scale-95 disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <ChevronRight size={16} />
                        </button>
                      </>
                    )}
                  </div>

                  {/* Bottom Slide Filmstrip */}
                  {activeDeck && (
                    <div className="mt-4 flex flex-col gap-2">
                      <div className="flex items-center justify-between text-[11px] text-(--ms-text-muted)">
                        <span className="truncate font-medium text-(--ms-text-secondary)">
                          {activeSlide?.name || `Slide ${clampedSlideIndex + 1}`}
                        </span>
                        <span className="tabular-nums">
                          Slide {clampedSlideIndex + 1} of {activeDeck.slides.length}
                        </span>
                      </div>
                      <div className="custom-scrollbar flex gap-2.5 overflow-x-auto pb-1">
                        {activeDeck.slides.map((slide, idx) => {
                          const isSelected = idx === clampedSlideIndex
                          return (
                            <button
                              key={slide.id}
                              type="button"
                              onClick={() => setPreviewSlideIndex(idx)}
                              className={`ms-focus-ring relative w-28 shrink-0 cursor-pointer overflow-hidden rounded-lg border-2 p-0 transition-[border-color,transform] duration-150 ${
                                isSelected
                                  ? 'border-blue-500 ring-2 ring-blue-500/20'
                                  : 'border-(--ms-border) opacity-75 hover:border-(--ms-border-strong) hover:opacity-100'
                              }`}
                            >
                              <StaticSlidePreview slide={slide} />
                              <span className="absolute right-1 bottom-1 rounded bg-black/65 px-1 py-px text-[9px] font-semibold text-white">
                                {idx + 1}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Right Metadata & CTA Rail */}
                <div className="flex w-full shrink-0 flex-col justify-between gap-5 border-t border-(--ms-border) bg-(--ms-bg-surface) p-5 lg:w-72 lg:border-t-0 lg:border-l">
                  <div className="flex flex-col gap-4">
                    <div>
                      <span className="inline-flex items-center gap-1 rounded-full border border-(--ms-border) bg-(--ms-bg-base) px-2 py-0.5 text-[10px] font-medium text-(--ms-text-secondary)">
                        {previewTemplate.category}
                      </span>
                      <h3 className="mt-2 text-base font-semibold text-(--ms-text-primary)">
                        {previewTemplate.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-5 text-(--ms-text-secondary)">
                        {previewTemplate.description}
                      </p>
                    </div>

                    {previewDirection && (
                      <div className="rounded-xl border border-(--ms-border) bg-(--ms-bg-base) p-3">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-(--ms-text-muted)">Visual Direction</span>
                          <span className="font-medium text-(--ms-text-primary)">{previewDirection.name}</span>
                        </div>
                        <div className="mt-2.5 flex items-center gap-2">
                          {[
                            { label: 'Canvas', hex: previewDirection.canvas },
                            { label: 'Surface', hex: previewDirection.surface },
                            { label: 'Accent', hex: previewDirection.accent },
                            { label: 'Secondary', hex: previewDirection.secondary },
                          ].map((swatch) => (
                            <div key={swatch.label} className="flex flex-col items-center gap-1">
                              <span
                                title={`${swatch.label}: ${swatch.hex}`}
                                className="size-6 rounded-md border border-white/15 shadow-xs"
                                style={{ backgroundColor: swatch.hex }}
                              />
                            </div>
                          ))}
                        </div>
                        <div className="mt-2.5 flex items-center justify-between text-[11px] text-(--ms-text-muted)">
                          <span>Typography</span>
                          <span className="text-(--ms-text-secondary)">
                            {previewDirection.headingFont} · {previewDirection.bodyFont}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-md border border-(--ms-border) bg-(--ms-bg-base) px-2 py-0.5 text-[11px] text-(--ms-text-secondary)">
                        <Layers size={11} />
                        {previewTemplate.slideCount} slides
                      </span>
                      {previewTemplate.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md border border-(--ms-border) bg-(--ms-bg-base) px-2 py-0.5 text-[11px] text-(--ms-text-secondary)"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={creatingTemplateId === previewTemplate.id}
                      onClick={() => onUseTemplate(previewTemplate)}
                      className="ms-focus-ring flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border-none bg-blue-600 px-4 text-xs font-semibold text-white shadow-sm transition-[transform,background-color] duration-150 hover:bg-blue-500 active:scale-[0.98] disabled:opacity-60"
                    >
                      {creatingTemplateId === previewTemplate.id ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>Creating deck…</span>
                        </>
                      ) : (
                        <span>Use this template</span>
                      )}
                    </button>
                    <p className="text-center text-[10px] text-(--ms-text-muted)">
                      100% editable · Magic Move transitions included · 0 AI tokens used
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              /* ── Browse Grid View ─────────────────────────────────────────── */
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-(--ms-border) px-5 py-3">
                  {(['All', ...TEMPLATE_CATEGORIES] as const).map((cat) => {
                    const isActive = selectedCategory === cat
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`ms-focus-ring cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors duration-150 ${
                          isActive
                            ? 'border-blue-500/50 bg-blue-600/15 text-blue-400'
                            : 'border-(--ms-border) bg-transparent text-(--ms-text-secondary) hover:border-(--ms-border-strong) hover:text-(--ms-text-primary)'
                        }`}
                      >
                        {cat}
                      </button>
                    )
                  })}
                </div>

                <div className="custom-scrollbar flex-1 overflow-y-auto p-5">
                  {filteredTemplates.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-2 py-16 text-(--ms-text-muted)">
                      <Search size={20} className="opacity-50" />
                      <p className="text-xs">No templates match “{searchQuery}”.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {filteredTemplates.map((template) => (
                        <TemplateCard
                          key={template.id}
                          template={template}
                          isCreating={creatingTemplateId === template.id}
                          onPreview={(t) => openPreview(t)}
                          onUse={onUseTemplate}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
