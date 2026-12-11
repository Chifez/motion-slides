import { z } from 'zod'
import type { ExportProject, Project, TextContent } from '@motionslides/shared'
import { evaluateStaticDeck } from '../evaluation/static-evaluator'
import type { DeckEvaluationReport, EvaluationIssue } from '../evaluation/evaluation-types'
import { ComposedSlideSchema, type ComposedSlide } from '../design/composed-schema'
import { applyAgentTool } from '../tools'

export const VisualCritiqueReportSchema = z.object({
  overallVisualScore: z.number().min(0).max(100),
  pass: z.boolean(),
  slideCritiques: z.array(z.object({
    slideIndex: z.number().int().min(0),
    severity: z.enum(['must-fix', 'polish', 'ok']),
    issue: z.enum(['text-clipping', 'orphan-headline-wrap', 'visual-monotony', 'cramped-density', 'awkward-whitespace', 'low-contrast-over-image', 'broken-image']),
    observation: z.string().max(280),
    repairAction: z.enum(['recomposeSlide', 'adjustImageCrop', 'splitSlide', 'none']),
  })).max(30),
})
export type VisualCritiqueReport = z.infer<typeof VisualCritiqueReportSchema>
export interface SnapshotResponse {
  contactSheetBase64: string
  telemetry: Array<{ slideIndex: number; fontsReady: boolean; brokenImages: string[]; overflowNodes: string[]; collisions?: Array<[string, string]> }>
  flaggedSlidePngs: Array<{ slideIndex: number; pngBase64: string }>
}

export async function requestRenderedSnapshots(sceneGraph: ExportProject, signal?: AbortSignal): Promise<SnapshotResponse | null> {
  const url = process.env.EXPORT_SERVER_URL
  const secret = process.env.EXPORT_INTERNAL_SECRET
  if (!url || !secret) return null
  try {
    const response = await fetch(new URL('/api/render/snapshots', url), {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-MotionSlides-Internal-Key': secret },
      body: JSON.stringify({ sceneGraph }), signal: signal ?? AbortSignal.timeout(25000),
    })
    if (!response.ok) return null
    return await response.json() as SnapshotResponse
  } catch { return null }
}

export function mergeVisualReview(project: Project, snapshot: SnapshotResponse, critique: VisualCritiqueReport): DeckEvaluationReport {
  const report = evaluateStaticDeck(project)
  report.evaluationMode = 'rendered-vision'
  report.overallScore = Math.min(report.overallScore, Math.round(critique.overallVisualScore))
  report.grade = report.overallScore >= 95 ? 'A+' : report.overallScore >= 85 ? 'A' : report.overallScore >= 75 ? 'B' : report.overallScore >= 65 ? 'C' : report.overallScore >= 50 ? 'D' : 'F'
  const addIssue = (slideIndex: number, message: string, severity: EvaluationIssue['severity']) => {
    const slide = report.slideReports[slideIndex]
    if (!slide) return
    const issue: EvaluationIssue = { id: `render-${slideIndex}-${slide.issues.length}`, slideIndex, dimension: 'typography', severity, message, suggestedFix: 'Recompose or resize this slide and review it again.', autoFixable: false }
    slide.issues.push(issue)
    if (severity === 'critical') report.criticalIssues.push(issue)
    else report.warningIssues.push(issue)
  }
  for (const item of snapshot.telemetry) {
    for (const id of item.overflowNodes) addIssue(item.slideIndex, `Rendered content clips in ${id}.`, 'critical')
    for (const src of item.brokenImages) addIssue(item.slideIndex, `Image failed to load: ${src}`, 'critical')
    for (const [a, b] of item.collisions ?? []) addIssue(item.slideIndex, `Rendered text overlaps: ${a} and ${b}.`, 'warning')
    if (!item.fontsReady) addIssue(item.slideIndex, 'Web fonts were not ready during snapshot capture.', 'warning')
  }
  for (const item of critique.slideCritiques) {
    if (item.severity === 'ok') continue
    if (item.issue === 'text-clipping' && !snapshot.telemetry.some(t => t.slideIndex === item.slideIndex && t.overflowNodes.length)) continue
    if (item.issue === 'low-contrast-over-image' && project.slides[item.slideIndex]?.elements.some(el => el.type === 'shape' && el.id.endsWith('-scrim') && el.opacity >= 1)) continue
    addIssue(item.slideIndex, `${item.issue}: ${item.observation}`, item.severity === 'must-fix' ? 'critical' : 'warning')
  }
  return report
}

/** Repairs only visual text sizing, preserving all copy, metrics, quotes and graph topology. */
export function repairClippedText(project: Project, snapshot: SnapshotResponse, allowedSlideIndices: number[]): Project {
  const eligible = new Set(allowedSlideIndices.slice(0, 3))
  let changed = false
  const slides = project.slides.map((slide, index) => {
    if (!eligible.has(index)) return slide
    const ids = new Set(snapshot.telemetry.find(item => item.slideIndex === index)?.overflowNodes ?? [])
    if (!ids.size) return slide
    const elements = slide.elements.map(element => {
      if (!ids.has(element.id) || element.type !== 'text') return element
      const content = element.content as TextContent
      const fontSize = Math.max(12, Math.floor(content.fontSize * 0.9))
      if (fontSize >= content.fontSize) return element
      changed = true
      return { ...element, content: { ...content, fontSize } }
    })
    return elements === slide.elements ? slide : { ...slide, elements }
  })
  return changed ? { ...project, slides, updatedAt: Date.now(), synced: false } : project
}

/** Makes the existing native image scrim opaque when the vision pass finds unreadable copy. */
export function repairImageScrim(project: Project, slideIndices: number[]): Project {
  const eligible = new Set(slideIndices.slice(0, 3))
  let changed = false
  const slides = project.slides.map((slide, index) => {
    if (!eligible.has(index) || slide.design?.layout !== 'full-bleed-image') return slide
    const elements = slide.elements.map(element => {
      if (element.type !== 'shape' || !element.id.endsWith('-scrim') || element.opacity >= 1) return element
      changed = true
      return { ...element, opacity: 1 }
    })
    return { ...slide, elements }
  })
  return changed ? { ...project, slides, updatedAt: Date.now(), synced: false } : project
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(',')}}`
  return JSON.stringify(value) ?? 'null'
}

function evidence(spec: ComposedSlide) {
  const image = spec.image ? { ...spec.image, focalPoint: undefined } : undefined
  const images = spec.images.map(item => ({ ...item, focalPoint: undefined }))
  const grid = spec.grid ? { cells: spec.grid.cells.map(cell => ({ id: cell.id, slot: cell.slot })) } : undefined
  return { ...spec, layout: undefined, grid, image, images }
}

/** Candidate repair is compiled through the normal pure tool and accepted only if evidence survives. */
export async function recomposeSafely(project: Project, slideIndex: number, rawCandidate: unknown): Promise<Project> {
  const originalSlide = project.slides[slideIndex]
  let source: unknown
  try { source = JSON.parse(originalSlide?.design?.sourceSpec ?? '') } catch { return project }
  const before = ComposedSlideSchema.safeParse(source)
  const candidate = ComposedSlideSchema.safeParse(rawCandidate)
  if (!before.success || !candidate.success) return project
  if (stable(evidence(before.data)) !== stable(evidence(candidate.data)) || stable(before.data) === stable(candidate.data)) return project
  const outcome = await applyAgentTool({ project, activeSlideIndex: slideIndex }, 'recomposeSlide', { slideIndex, slide: candidate.data })
  if (!outcome.result.success) return project
  const repaired = outcome.project.slides[slideIndex]
  const texts = (slide: typeof originalSlide) => slide.elements.filter(el => el.type === 'text').map(el => (el.content as TextContent).value.trim()).filter(Boolean)
  const newText = new Set(texts(repaired))
  if (!texts(originalSlide).every(value => newText.has(value))) return project
  const images = (slide: typeof originalSlide) => slide.elements.filter(el => el.type === 'image').map(el => (el.content as { src: string }).src)
  const newImages = new Set(images(repaired))
  if (!images(originalSlide).every(src => newImages.has(src))) return project
  const edges = (slide: typeof originalSlide) => slide.elements.filter(el => el.type === 'line').map(el => ({ id: el.id, content: el.content }))
  if (stable(edges(originalSlide)) !== stable(edges(repaired))) return project
  return outcome.project
}

/** Splits only a dense four-stat slide into two valid native two-stat slides. */
export async function splitMultiMetricSafely(project: Project, slideIndex: number): Promise<Project> {
  if (project.slides.length >= 30) return project
  const original = project.slides[slideIndex]
  let source: unknown
  try { source = JSON.parse(original?.design?.sourceSpec ?? '') } catch { return project }
  const parsed = ComposedSlideSchema.safeParse(source)
  if (!parsed.success || parsed.data.layout !== 'multi-metric' || parsed.data.items.length !== 4 || !original.design) return project
  const nextId = `${original.id}-continued`
  if (project.slides.some(slide => slide.id === nextId)) return project
  const base = parsed.data
  const first = { ...base, items: base.items.slice(0, 2) }
  const second = { ...base, id: `${base.id.slice(0, 45)}-continued`, items: base.items.slice(2) }
  const { audience, purpose, tone, direction, rationale, assumptions, brandKit } = original.design
  const compiled = await applyAgentTool({ project, activeSlideIndex: slideIndex }, 'composeDeck', {
    documentTitle: project.name || original.name,
    brief: { audience, purpose, tone, direction, rationale, assumptions, ...(brandKit ? { brandKit } : {}) },
    slides: [first, second], transitions: 'fade',
  })
  if (!compiled.result.success || compiled.project.slides.length !== 2) return project
  const firstSlide = { ...compiled.project.slides[0], id: original.id }
  const secondSlide = { ...compiled.project.slides[1], id: nextId }
  const originalText = original.elements.filter(el => el.type === 'text').map(el => (el.content as TextContent).value.trim()).filter(Boolean)
  const afterText = new Set([firstSlide, secondSlide].flatMap(slide => slide.elements.filter(el => el.type === 'text').map(el => (el.content as TextContent).value.trim()).filter(Boolean)))
  if (!originalText.every(value => afterText.has(value))) return project
  const outgoing = project.transitions.filter(transition => transition.fromSlideId === original.id)
  const transitions = project.transitions.map(transition => transition.fromSlideId === original.id ? { ...transition, fromSlideId: nextId } : transition)
  transitions.push({
    id: `visual-split-${original.id}`, fromSlideId: original.id, toSlideId: nextId,
    animation: 'fade', duration: outgoing[0]?.duration ?? 0.6,
    ease: outgoing[0]?.ease ?? { x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 }, trigger: 'click',
  })
  return {
    ...project,
    slides: [...project.slides.slice(0, slideIndex), firstSlide, secondSlide, ...project.slides.slice(slideIndex + 1)],
    transitions, updatedAt: Date.now(), synced: false,
  }
}
