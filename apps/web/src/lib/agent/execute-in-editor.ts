import { useEditorStore } from '@/store/editor-store'
import { saveEvaluationReport } from './evaluation/evaluation-history-store'
import { applyAgentTool, type AgentToolName, type ToolResult } from './tools'
import { saveGeneratedDesignBaseline, saveRecomposedDesignBaseline } from './design/preference-signals-client'
import { inferDesignGenre } from './design/preference-signals'
import { contrastRatio } from './design/brand-compiler'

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

  if (toolName === 'composeDeck' || toolName === 'updateDesignSystem') {
    const target = toolName === 'composeDeck' ? args.brief as Record<string, unknown> | undefined : args
    if (toolName === 'composeDeck' && target && !target.brandKit && !target.brandKitId && target.useTasteProfile !== false) {
      const response = await fetch('/api/design/memory').catch(() => null)
      if (response?.ok) {
        const memory = await response.json()
        const pinnedProfileId = memory.preferences?.projectProfiles?.[project.id]
        const selectedProfileId = pinnedProfileId ?? memory.preferences?.defaultProfileId
        const profile = memory.profiles?.find((item: { id: string }) => item.id === selectedProfileId)?.profileJson
        const genre = inferDesignGenre(`${target.audience ?? ''} ${target.purpose ?? ''}`)
        const shouldApplyProfile = Boolean(
          profile && (pinnedProfileId || profile.applicableGenres?.includes(genre) || profile.applicableGenres?.includes('general')),
        )
        if (shouldApplyProfile && profile) {
          const palette = profile.tokens
          args = { ...args, brief: { ...target, brandKit: { name: profile.name, primaryHex: palette.accent, secondaryHex: palette.secondary, canvasHex: palette.canvas, mode: contrastRatio('#FFFFFF', palette.canvas) > contrastRatio('#000000', palette.canvas) ? 'dark' : 'light', headingFont: palette.headingFont, bodyFont: palette.bodyFont } } }
        }
      }
    }
    const resolvedTarget = toolName === 'composeDeck' ? args.brief as Record<string, unknown> | undefined : args
    if (resolvedTarget?.brandKitId && !resolvedTarget.brandKit) {
      const response = await fetch('/api/design/brand-kits')
      if (!response.ok) return { success: false, error: 'Could not load saved brand kit.' }
      const kits = (await response.json()).kits as Array<Record<string, unknown>>
      const kit = kits.find(item => item.id === resolvedTarget.brandKitId)
      if (!kit) return { success: false, error: 'Saved brand kit not found.' }
      const { name, primaryHex, secondaryHex, canvasHex, mode, headingFont, bodyFont, logoAssetId } = kit
      const brandKit = { name, primaryHex, secondaryHex: secondaryHex ?? undefined, canvasHex: canvasHex ?? undefined, mode, headingFont, bodyFont, logoAssetId: logoAssetId ?? undefined }
      args = toolName === 'composeDeck' ? { ...args, brief: { ...resolvedTarget, brandKit } } : { ...args, brandKit }
    }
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

  if (toolName === 'composeDeck' && outcome.result.success && outcome.project.slides.length > 0) {
    void saveGeneratedDesignBaseline(outcome.project).catch(() => {})
    const sceneGraph = { project: outcome.project, playbackSettings: useEditorStore.getState().playbackSettings }
    void fetch('/api/design/visual-review', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sceneGraph, model: useEditorStore.getState().selectedModel }),
    }).then(async response => {
      if (!response.ok) return
      const data = await response.json()
      if (data.repairedProject && useEditorStore.getState().activeProject() === outcome.project) {
        useEditorStore.getState().pushSnapshot()
        useEditorStore.setState(state => ({ projects: state.projects.map(p => p.id === outcome.project.id ? data.repairedProject : p) }))
      }
      if (data.report) await saveEvaluationReport(outcome.project.id, data.report)
    }).catch(() => {})
  }
  if (toolName === 'recomposeSlide' && outcome.result.success) {
    void saveRecomposedDesignBaseline(outcome.project, outcome.activeSlideIndex).catch(() => {})
  }

  return outcome.result
}
