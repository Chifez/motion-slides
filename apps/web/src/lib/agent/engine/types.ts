import type { Project, SlideTransition } from '@motionslides/shared'

/**
 * Pure tool-engine contract shared by the in-app Copilot (browser) and any
 * server-side agent surface (MCP). Nothing in `lib/agent/engine` or
 * `lib/agent/tools/*` may import the browser editor store.
 */

export type ToolResult = { success: boolean; [key: string]: unknown }

/**
 * Side effects a tool wants the host to perform. The engine never performs them.
 * `before-commit` effects run against the host's state *before* the new project is applied.
 */
export type ToolEffect =
  | { type: 'commitLocally'; message: string; timing: 'before-commit' }
  | { type: 'startPresentation'; autoplay?: boolean; timing: 'after-commit' }
  | { type: 'saveEvaluationReport'; projectId: string; report: unknown; timing: 'after-commit' }

/** UI-only state a tool wants reset (selection etc.). Hosts without a UI ignore it. */
export interface ToolUiPatch {
  selectedElementIds?: string[]
  selectedTransitionId?: string | null
  isEditingId?: string | null
}

export interface ToolInput {
  project: Project
  activeSlideIndex: number
}

export interface ToolOutcome {
  /** The next immutable project. Same reference as input when nothing changed. */
  project: Project
  activeSlideIndex: number
  result: ToolResult
  effects: ToolEffect[]
  uiPatch: ToolUiPatch
  /** True when the tool mutated anything and the host should record an undo point first. */
  snapshotRequested: boolean
}

/** Draft state a tool executor sees inside `ctx.setState` updaters. */
export interface ToolDraftState {
  projects: Project[]
  activeProjectId: string
  activeSlideIndex: number
}

export type ToolStateUpdate = Partial<ToolDraftState> & ToolUiPatch

export interface ToolStore {
  /** Fixed for the lifetime of one tool call. */
  readonly activeProjectId: string
  /** Snapshot taken at call start (like a zustand getState() read). */
  readonly activeSlideIndex: number
  activeProject(): Project | undefined
  activeSlide(): Project['slides'][number] | undefined
  pushSnapshot(): string
  recalculateLines(targetSlideIndex?: number): void
  deleteSlide(index: number): void
  setActiveSlide(index: number): void
  addTransition(data: Omit<SlideTransition, 'id'> & { id?: string }): void
  updateTransition(id: string, updates: Partial<SlideTransition>): void
  startPresentation(options?: { autoplay?: boolean }): void
  commitLocally(message: string): void
}

export interface ToolContext {
  store: ToolStore
  setState(updater: ToolStateUpdate | ((s: ToolDraftState) => ToolStateUpdate | ToolDraftState)): void
  pushEffect(effect: ToolEffect): void
}
