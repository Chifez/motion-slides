import { useState } from 'react'
import { ListTree, Plus, Sparkles, Trash2, X } from 'lucide-react'

export type OutlineSlideKind = 'Narrative' | 'Architecture Diagram' | 'Capacity & Metrics'
export type OutlineTextDensity = 'Concise' | 'Balanced' | 'Detailed'
export type OutlineVisualStyle = 'Auto Images' | 'Diagrams Only'

export interface OutlineSlideDraft {
  id: string
  title: string
  kind: OutlineSlideKind
}

const SLIDE_KINDS: OutlineSlideKind[] = ['Narrative', 'Architecture Diagram', 'Capacity & Metrics']
const TEXT_DENSITIES: OutlineTextDensity[] = ['Concise', 'Balanced', 'Detailed']
const VISUAL_STYLES: OutlineVisualStyle[] = ['Auto Images', 'Diagrams Only']

const INITIAL_SLIDES: OutlineSlideDraft[] = [
  { id: 'outline-1', title: 'Executive Overview & Goals', kind: 'Narrative' },
  { id: 'outline-2', title: 'End-to-End System Topology', kind: 'Architecture Diagram' },
  { id: 'outline-3', title: 'Scale & Capacity Estimates', kind: 'Capacity & Metrics' },
]

interface Props {
  onClose: () => void
  onGenerate: (prompt: string) => void
  disabled?: boolean
}

export function buildOutlinePrompt(
  topic: string,
  slides: OutlineSlideDraft[],
  textDensity: OutlineTextDensity,
  visualStyle: OutlineVisualStyle,
): string {
  const slideLines = slides
    .map((slide, index) => `${index + 1}. "${slide.title.trim() || `Slide ${index + 1}`}" [${slide.kind}]`)
    .join('\n')

  const densityInstruction =
    textDensity === 'Concise'
      ? 'Concise — keep headlines crisp, cards punchy, and copy ultra-scannable.'
      : textDensity === 'Detailed'
        ? 'Detailed — include richer technical explanations, supporting bullets, and concrete trade-offs.'
        : 'Balanced — pair crisp headlines with clear, structured supporting detail.'

  const visualInstruction =
    visualStyle === 'Diagrams Only'
      ? 'Diagrams Only — favor ELK architecture diagrams, charts, tables, and structured blocks; avoid stock photography.'
      : 'Auto Images — combine Gamma-style blocks with fitting accent imagery alongside ELK architecture and metric slides.'

  return [
    `Replace the deck using \`composeDeck\` for this topic/goal: ${topic.trim()}`,
    '',
    'Slide outline (follow this exact sequence and slide kinds):',
    slideLines,
    '',
    `Text Density: ${densityInstruction}`,
    `Visual Style: ${visualInstruction}`,
    '',
    'Use Gamma-style composable `blocks` for Narrative slides, ELK `architecture` (with layered sections and connectors) for Architecture Diagram slides, and `multi-metric` or `blocks` stat/progress cards (with honest source labels) for Capacity & Metrics slides.',
  ].join('\n')
}

export function DeckOutlineCard({ onClose, onGenerate, disabled = false }: Props) {
  const [topic, setTopic] = useState('')
  const [slides, setSlides] = useState<OutlineSlideDraft[]>(INITIAL_SLIDES)
  const [textDensity, setTextDensity] = useState<OutlineTextDensity>('Balanced')
  const [visualStyle, setVisualStyle] = useState<OutlineVisualStyle>('Auto Images')
  const [nextIndex, setNextIndex] = useState(4)

  const canGenerate = Boolean(topic.trim()) && slides.length > 0 && !disabled

  function handleAddSlide() {
    setSlides((prev) => [
      ...prev,
      { id: `outline-${nextIndex}`, title: `Slide ${prev.length + 1}`, kind: 'Narrative' },
    ])
    setNextIndex((n) => n + 1)
  }

  function handleRemoveSlide(id: string) {
    setSlides((prev) => (prev.length <= 1 ? prev : prev.filter((slide) => slide.id !== id)))
  }

  function handleUpdateSlide(id: string, patch: Partial<OutlineSlideDraft>) {
    setSlides((prev) => prev.map((slide) => (slide.id === id ? { ...slide, ...patch } : slide)))
  }

  function handleGenerate() {
    if (!canGenerate) return
    const prompt = buildOutlinePrompt(topic, slides, textDensity, visualStyle)
    onGenerate(prompt)
    onClose()
  }

  return (
    <section
      aria-label="Deck outline builder"
      className="mx-3 mb-2 rounded-xl border border-(--ms-border-strong) bg-(--ms-bg-elevated) p-3 shadow-lg"
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <ListTree size={13} className="text-(--ms-accent)" />
          <span className="text-[11px] font-semibold tracking-wider text-(--ms-text-primary) uppercase">
            Outline Builder
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close outline builder"
          className="ms-focus-ring flex size-6 cursor-pointer items-center justify-center rounded-md border-none bg-transparent text-(--ms-text-muted) transition-colors hover:bg-(--ms-bg-surface) hover:text-(--ms-text-primary)"
        >
          <X size={13} />
        </button>
      </div>

      <div className="space-y-3">
        <div>
          <label
            htmlFor="outline-topic"
            className="mb-1 block text-[10px] font-semibold tracking-wider text-(--ms-text-muted) uppercase"
          >
            Deck Topic / Goal
          </label>
          <input
            id="outline-topic"
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="e.g. Netflix global streaming architecture & capacity math"
            className="w-full rounded-md border border-(--ms-border) bg-(--ms-bg-base)/60 px-2.5 py-1.5 text-xs text-(--ms-text-primary) placeholder:text-(--ms-text-muted) focus:border-(--ms-accent) focus:outline-none"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[10px] font-semibold tracking-wider text-(--ms-text-muted) uppercase">
              Slides ({slides.length})
            </span>
            <button
              type="button"
              onClick={handleAddSlide}
              className="ms-focus-ring inline-flex cursor-pointer items-center gap-1 rounded border border-(--ms-border) bg-(--ms-bg-base)/50 px-1.5 py-0.5 text-[10px] font-medium text-(--ms-text-secondary) transition-colors hover:border-(--ms-border-strong) hover:text-(--ms-text-primary)"
            >
              <Plus size={10} />
              <span>Add slide</span>
            </button>
          </div>

          <div className="custom-scrollbar max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
            {slides.map((slide, index) => (
              <div
                key={slide.id}
                className="flex items-center gap-1.5 rounded-md border border-(--ms-border) bg-(--ms-bg-base)/45 p-1.5"
              >
                <span className="w-4 shrink-0 text-center text-[10px] font-semibold tabular-nums text-(--ms-text-muted)">
                  {index + 1}
                </span>
                <input
                  type="text"
                  aria-label={`Slide ${index + 1} title`}
                  value={slide.title}
                  onChange={(e) => handleUpdateSlide(slide.id, { title: e.target.value })}
                  placeholder={`Slide ${index + 1} title`}
                  className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1.5 py-0.5 text-xs text-(--ms-text-primary) focus:border-(--ms-border) focus:bg-(--ms-bg-base) focus:outline-none"
                />
                <select
                  aria-label={`Slide ${index + 1} kind`}
                  value={slide.kind}
                  onChange={(e) => handleUpdateSlide(slide.id, { kind: e.target.value as OutlineSlideKind })}
                  className="max-w-[120px] shrink-0 cursor-pointer rounded border border-(--ms-border) bg-(--ms-bg-surface) px-1.5 py-0.5 text-[10px] font-medium text-(--ms-text-secondary) focus:border-(--ms-accent) focus:outline-none"
                >
                  {SLIDE_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {kind}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleRemoveSlide(slide.id)}
                  disabled={slides.length <= 1}
                  aria-label={`Remove slide ${index + 1}`}
                  className="ms-focus-ring flex size-5 shrink-0 cursor-pointer items-center justify-center rounded border-none bg-transparent text-(--ms-text-muted) transition-colors hover:bg-(--ms-bg-surface) hover:text-rose-400 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Trash2 size={11} />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <span className="mb-1 block text-[10px] font-semibold tracking-wider text-(--ms-text-muted) uppercase">
              Text Density
            </span>
            <div className="grid grid-cols-3 gap-1">
              {TEXT_DENSITIES.map((density) => {
                const isActive = textDensity === density
                return (
                  <button
                    key={density}
                    type="button"
                    onClick={() => setTextDensity(density)}
                    className={`cursor-pointer rounded border px-1.5 py-1 text-[10px] font-medium transition-colors ${
                      isActive
                        ? 'border-blue-500 bg-blue-500/10 text-(--ms-text-primary)'
                        : 'border-(--ms-border) bg-(--ms-bg-base)/45 text-(--ms-text-secondary) hover:text-(--ms-text-primary)'
                    }`}
                  >
                    {density}
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <span className="mb-1 block text-[10px] font-semibold tracking-wider text-(--ms-text-muted) uppercase">
              Visual Style
            </span>
            <div className="grid grid-cols-2 gap-1">
              {VISUAL_STYLES.map((style) => {
                const isActive = visualStyle === style
                return (
                  <button
                    key={style}
                    type="button"
                    onClick={() => setVisualStyle(style)}
                    className={`cursor-pointer rounded border px-1.5 py-1 text-[10px] font-medium transition-colors ${
                      isActive
                        ? 'border-blue-500 bg-blue-500/10 text-(--ms-text-primary)'
                        : 'border-(--ms-border) bg-(--ms-bg-base)/45 text-(--ms-text-secondary) hover:text-(--ms-text-primary)'
                    }`}
                  >
                    {style}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={!canGenerate}
          className={`flex w-full items-center justify-center gap-1.5 rounded-lg border-none py-1.5 text-xs font-semibold transition-all ${
            canGenerate
              ? 'cursor-pointer bg-(--ms-accent) text-white hover:brightness-110 active:scale-[0.99]'
              : 'cursor-not-allowed bg-(--ms-bg-surface) text-(--ms-text-muted)'
          }`}
        >
          <Sparkles size={12} />
          <span>Generate Deck</span>
        </button>
      </div>
    </section>
  )
}
