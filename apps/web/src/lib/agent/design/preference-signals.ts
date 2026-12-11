import type { Project, Slide, TextContent, ShapeContent } from '@motionslides/shared'

export interface SlideFingerprint { id: string; genre: string; direction: string; layout: string; headingFont: string; words: number; cornerRadius: number }
export interface PreferenceSignal { rule: string; genre: string; count: number; observedAt: number }

export function inferDesignGenre(cue: string): string {
  cue = cue.toLowerCase()
  if (/engineer|technical|developer|architecture/.test(cue)) return 'technical'
  if (/investor|fundrais|pitch/.test(cue)) return 'pitch'
  if (/market|launch|consumer/.test(cue)) return 'marketing'
  if (/product/.test(cue)) return 'product'
  if (/culture|editorial|education/.test(cue)) return 'editorial'
  return 'general'
}
function genreFor(slide: Slide): string {
  return inferDesignGenre(`${slide.design?.audience ?? ''} ${slide.design?.purpose ?? ''}`)
}

export function fingerprintProject(project: Project): SlideFingerprint[] {
  return project.slides.filter(slide => !!slide.design).map(slide => {
    const text = slide.elements.filter(element => element.type === 'text').map(element => element.content as TextContent)
    const heading = [...text].sort((a, b) => b.fontSize - a.fontSize)[0]
    const shapes = slide.elements.filter(element => element.type === 'shape').map(element => element.content as ShapeContent)
    const radii = shapes.map(shape => shape.cornerRadius).filter((n): n is number => typeof n === 'number')
    return {
      id: slide.id, genre: genreFor(slide), direction: slide.design!.direction, layout: slide.design!.layout,
      headingFont: heading?.fontFamily ?? 'Inter',
      words: text.reduce((sum, item) => sum + item.value.trim().split(/\s+/).filter(Boolean).length, 0),
      cornerRadius: radii.length ? Math.round(radii.reduce((a, b) => a + b, 0) / radii.length) : 0,
    }
  })
}

/** Only repeated, same-genre edits become candidate signals. They require user confirmation. */
export function diffPreferenceSignals(before: SlideFingerprint[], after: SlideFingerprint[]): PreferenceSignal[] {
  const oldById = new Map(before.map(slide => [slide.id, slide]))
  const counts = new Map<string, { rule: string; genre: string; count: number }>()
  const note = (genre: string, rule: string) => {
    const key = `${genre}:${rule}`
    const current = counts.get(key) ?? { genre, rule, count: 0 }
    current.count++; counts.set(key, current)
  }
  for (const slide of after) {
    const old = oldById.get(slide.id)
    if (!old || old.genre !== slide.genre) continue
    if (old.headingFont !== slide.headingFont) note(slide.genre, `Prefer ${slide.headingFont} for headings`)
    if (old.cornerRadius - slide.cornerRadius >= 8) note(slide.genre, 'Prefer crisper card corners')
    if (old.words >= 20 && slide.words <= old.words * 0.7) note(slide.genre, 'Prefer concise slide copy')
    if (old.layout !== slide.layout) note(slide.genre, `Prefer ${slide.layout} layouts`)
  }
  return [...counts.values()].filter(signal => signal.count >= 2).map(signal => ({ ...signal, observedAt: Date.now() }))
}
