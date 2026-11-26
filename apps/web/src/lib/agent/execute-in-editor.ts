import { useEditorStore } from '@/store/editor-store'
import { saveEvaluationReport } from './evaluation/evaluation-history-store'
import { applyAgentTool, type AgentToolName, type ToolResult } from './tools'

/**
 * Browser host for the pure tool engine: reads the active project from the editor store,
 * runs the tool, then commits the outcome (undo point, project, effects) back to the store.
 */
export async function executeAgentTool(
  toolName: AgentToolName,
  args: Record<string, unknown>,
): Promise<ToolResult> {
  const store = useEditorStore.getState()
  const project = store.activeProject()
  if (!store.activeProjectId || !project) {
    return { success: false, error: 'No active project found.' }
  }

  const outcome = await applyAgentTool(
    { project, activeSlideIndex: store.activeSlideIndex },
    toolName,
    args,
  )

  // 1. Effects that must observe the pre-tool project (e.g. a git commit of the old state)
  for (const effect of outcome.effects) {
    if (effect.type === 'commitLocally') useEditorStore.getState().commitLocally(effect.message)
  }

  // 2. Undo point
  if (outcome.snapshotRequested) useEditorStore.getState().pushSnapshot()

  // 3. Commit the new project when it changed
  if (outcome.project !== project) {
    useEditorStore.setState((s) => ({
      projects: s.projects.map((p) => (p.id === project.id ? outcome.project : p)),
    }))
  }
  if (Object.keys(outcome.uiPatch).length > 0) useEditorStore.setState(outcome.uiPatch)
  if (outcome.activeSlideIndex !== store.activeSlideIndex) {
    useEditorStore.getState().setActiveSlide(outcome.activeSlideIndex)
  }

  // 4. Post-commit effects
  for (const effect of outcome.effects) {
    if (effect.type === 'startPresentation') {
      useEditorStore.getState().startPresentation({ autoplay: effect.autoplay })
    } else if (effect.type === 'saveEvaluationReport') {
      await saveEvaluationReport(effect.projectId, effect.report as Parameters<typeof saveEvaluationReport>[1])
    }
  }

  return outcome.result
}
