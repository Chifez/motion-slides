import { isExtendedLayout, type ComposedSlide } from './composed-schema'

const WALKTHROUGH_LAYOUTS = new Set(['architecture', 'code'])
const DENSE_LAYOUTS = new Set(['table', 'chart', 'bento', 'quadrant-2x2', 'funnel', 'pricing-tiers', 'multi-metric', 'architecture', 'code'])

/**
 * Soft pacing guidance for a whole deck. These are warnings, not failures: a deliberate run of
 * identical slides (for example a Magic Move walkthrough) is legitimate.
 */
export function deckRhythmWarnings(slides: Pick<ComposedSlide, 'layout' | 'title'>[]): string[] {
  const warnings: string[] = []
  let run = 1
  let dense = DENSE_LAYOUTS.has(slides[0]?.layout ?? '') ? 1 : 0
  for (let i = 1; i < slides.length; i++) {
    const layout = slides[i].layout
    run = layout === slides[i - 1].layout ? run + 1 : 1
    dense = DENSE_LAYOUTS.has(layout) ? dense + 1 : 0
    if (run === 3 && !WALKTHROUGH_LAYOUTS.has(layout)) {
      warnings.push(`Slides ${i - 1}–${i + 1} all use the "${layout}" layout. Vary the layout to keep the deck engaging.`)
    }
    if (dense === 4) {
      warnings.push(`Slides ${i - 2}–${i + 1} are all dense evidence layouts. Add a statement, section or image-led slide to give the audience room to breathe.`)
    }
  }
  return warnings
}

export { isExtendedLayout }
