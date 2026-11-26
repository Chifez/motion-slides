import type { Project, SlideTransition } from '@motionslides/shared'
import { recalcLinesOnSlide } from '@/lib/connection-geometry'
import { uuid } from '@/lib/uuid'
import type {
  ToolContext,
  ToolDraftState,
  ToolEffect,
  ToolInput,
  ToolOutcome,
  ToolResult,
  ToolStateUpdate,
  ToolStore,
  ToolUiPatch,
} from './types'

const UI_KEYS = ['selectedElementIds', 'selectedTransitionId', 'isEditingId'] as const

/**
 * A ToolSession runs ONE tool call against an immutable input project.
 * All internal mutation goes through a session-local draft; the input is never touched
 * and no global state is read or written.
 */
export function createToolSession(input: ToolInput) {
  const activeProjectId = input.project.id
  const startIndex = input.activeSlideIndex

  let draft: ToolDraftState = {
    projects: [input.project],
    activeProjectId,
    activeSlideIndex: startIndex,
  }
  const effects: ToolEffect[] = []
  const uiPatch: ToolUiPatch = {}
  let snapshotRequested = false

  const getProject = () => draft.projects.find((p) => p.id === activeProjectId)

  const setDraft = (update: ToolStateUpdate | ToolDraftState) => {
    const { projects, activeSlideIndex } = update as Partial<ToolDraftState>
    if (projects) draft = { ...draft, projects }
    if (activeSlideIndex !== undefined) draft = { ...draft, activeSlideIndex }
    for (const key of UI_KEYS) {
      if (key in update) (uiPatch as Record<string, unknown>)[key] = (update as Record<string, unknown>)[key]
    }
  }

  const mapProject = (fn: (p: Project) => Project) => {
    draft = { ...draft, projects: draft.projects.map((p) => (p.id === activeProjectId ? fn(p) : p)) }
  }

  const store: ToolStore = {
    activeProjectId,
    activeSlideIndex: startIndex,
    activeProject: () => getProject(),
    activeSlide: () => getProject()?.slides[draft.activeSlideIndex],
    pushSnapshot: () => {
      snapshotRequested = true
      return ''
    },
    recalculateLines: (targetSlideIndex) => {
      const idx = targetSlideIndex ?? draft.activeSlideIndex
      mapProject((p) => ({
        ...p,
        slides: p.slides.map((sl, i) => {
          if (i !== idx) return sl
          const next = recalcLinesOnSlide(sl.elements)
          return next === sl.elements ? sl : { ...sl, elements: next }
        }),
      }))
    },
    deleteSlide: (index) => {
      const project = getProject()
      if (!project) return
      const slides = project.slides.filter((_, i) => i !== index)
      mapProject((p) => ({ ...p, slides, updatedAt: Date.now(), synced: false }))
      draft = { ...draft, activeSlideIndex: Math.max(0, Math.min(draft.activeSlideIndex, slides.length - 1)) }
    },
    setActiveSlide: (index) => {
      draft = { ...draft, activeSlideIndex: index }
    },
    addTransition: (data) => {
      const transition = { id: uuid(), ...data } as SlideTransition
      mapProject((p) => ({
        ...p,
        transitions: [...p.transitions, transition],
        updatedAt: Date.now(),
        synced: false,
      }))
    },
    updateTransition: (id, updates) => {
      mapProject((p) => ({
        ...p,
        transitions: p.transitions.map((t) => (t.id === id ? { ...t, ...updates } : t)),
        updatedAt: Date.now(),
        synced: false,
      }))
    },
    startPresentation: (options) => {
      effects.push({ type: 'startPresentation', autoplay: options?.autoplay, timing: 'after-commit' })
    },
    commitLocally: (message) => {
      effects.push({ type: 'commitLocally', message, timing: 'before-commit' })
    },
  }

  const ctx: ToolContext = {
    store,
    setState: (updater) => {
      const update = typeof updater === 'function' ? updater(draft) : updater
      setDraft(update)
    },
    pushEffect: (effect) => {
      effects.push(effect)
    },
  }

  const finish = (result: ToolResult): ToolOutcome => ({
    project: getProject() ?? input.project,
    activeSlideIndex: draft.activeSlideIndex,
    result,
    effects,
    uiPatch,
    snapshotRequested,
  })

  return { ctx, finish }
}
