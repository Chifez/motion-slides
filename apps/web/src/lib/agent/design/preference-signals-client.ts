import { get, set } from 'idb-keyval'
import type { Project } from '@motionslides/shared'
import { fingerprintProject, type SlideFingerprint } from './preference-signals'

const key = (id: string) => `ms_design_baseline_${id}`

export async function saveGeneratedDesignBaseline(project: Project) {
  await set(key(project.id), fingerprintProject(project))
}

export async function saveRecomposedDesignBaseline(project: Project, slideIndex: number) {
  const existing = await get<SlideFingerprint[]>(key(project.id)) ?? []
  const id = project.slides[slideIndex]?.id
  const replacement = fingerprintProject(project).find(slide => slide.id === id)
  if (!replacement) return
  await set(key(project.id), [...existing.filter(slide => slide.id !== id), replacement])
}

export async function recordMaturedPreferenceSignals(project: Project) {
  const before = await get<SlideFingerprint[]>(key(project.id))
  if (!before?.length) return
  const after = fingerprintProject(project)
  await fetch('/api/design/signals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ before, after }) })
}
