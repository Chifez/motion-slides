import { useEditorStore } from '@/store/editor-store'
import { saveEvaluationReport } from './evaluation/evaluation-history-store'
import { applyAgentTool, type AgentToolName, type ToolResult } from './tools'
import { saveGeneratedDesignBaseline, saveRecomposedDesignBaseline } from './design/preference-signals-client'
import { inferDesignGenre } from './design/preference-signals'
import { contrastRatio } from './design/brand-compiler'
import { DESIGN_DIRECTION_IDS, type DesignDirectionId } from './design/directions'

const MAX_ACCENT_IMAGE_BATCH = 12
const DIRECTION_SET = new Set<string>(DESIGN_DIRECTION_IDS)

function asDirectionId(value: unknown): DesignDirectionId | undefined {
  return typeof value === 'string' && DIRECTION_SET.has(value) ? (value as DesignDirectionId) : undefined
}

function brandKitGeometryFromTaste(geometry: unknown): {
  cardStyle?: 'glass' | 'elevated' | 'hairline' | 'brutalist'
  cardRadius?: number
} {
  if (!geometry || typeof geometry !== 'object') return {}
  const g = geometry as { cornerStyle?: string; surfaceTreatment?: string; borderWeight?: string }
  const radiusMap: Record<string, number> = { sharp: 2, crisp: 10, rounded: 18, pill: 24 }
  const cardRadius = typeof g.cornerStyle === 'string' ? radiusMap[g.cornerStyle] : undefined
  let cardStyle: 'glass' | 'elevated' | 'hairline' | 'brutalist' | undefined
  if (g.surfaceTreatment === 'flat-hairline' || g.surfaceTreatment === 'minimal-unboxed') {
    cardStyle = 'hairline'
  } else if (g.surfaceTreatment === 'tinted-card') {
    cardStyle = 'glass'
  } else if (g.surfaceTreatment === 'solid-color-block') {
    cardStyle = g.borderWeight === 'structural-2px' ? 'brutalist' : 'elevated'
  }
  return {
    ...(cardStyle ? { cardStyle } : {}),
    ...(cardRadius !== undefined ? { cardRadius } : {}),
  }
}

interface PendingAccentTarget {
  index: number
  query: string
  orientation: 'landscape' | 'portrait'
  direction?: DesignDirectionId
}

function collectPendingAccentTargets(
  slides: unknown[],
  direction?: DesignDirectionId,
): PendingAccentTarget[] {
  const pending: PendingAccentTarget[] = []
  slides.forEach((rawSlide, index) => {
    if (!rawSlide || typeof rawSlide !== 'object') return
    const accent = (rawSlide as { accentImage?: unknown }).accentImage
    if (!accent || typeof accent !== 'object') return
    const record = accent as Record<string, unknown>
    const src = typeof record.src === 'string' ? record.src.trim() : ''
    const query = typeof record.query === 'string' ? record.query.trim() : ''
    if (src || !query) return
    const pos = record.position
    const orientation = pos === 'left' || pos === 'right' ? 'portrait' : 'landscape'
    pending.push({ index, query, orientation, direction })
  })
  return pending
}

function applyResolvedSlideAccent(
  rawSlide: unknown,
  resolved: { src: string; alt: string; attribution: string } | null | undefined,
): unknown {
  if (!rawSlide || typeof rawSlide !== 'object') return rawSlide
  const slide = rawSlide as Record<string, unknown>
  const accent = slide.accentImage
  if (!accent || typeof accent !== 'object') return rawSlide
  const record = accent as Record<string, unknown>
  const existingSrc = typeof record.src === 'string' ? record.src.trim() : ''
  if (existingSrc) return rawSlide
  if (!resolved || typeof resolved.src !== 'string' || !resolved.src.trim()) {
    const { accentImage: _dropped, ...rest } = slide
    return rest
  }
  const existingAlt = typeof record.alt === 'string' ? record.alt.trim() : ''
  const existingAttribution = typeof record.attribution === 'string' ? record.attribution.trim() : ''
  return {
    ...slide,
    accentImage: {
      ...record,
      src: resolved.src,
      alt: existingAlt || resolved.alt,
      attribution: existingAttribution || resolved.attribution,
    },
  }
}

async function resolveBrowserAccentImages(
  toolName: AgentToolName,
  args: Record<string, unknown>,
  fallbackDirection?: DesignDirectionId,
): Promise<Record<string, unknown>> {
  if (toolName !== 'composeDeck' && toolName !== 'recomposeSlide') return args

  const slides = toolName === 'composeDeck'
    ? (Array.isArray(args.slides) ? args.slides : [])
    : (args.slide && typeof args.slide === 'object' ? [args.slide] : [])
  if (slides.length === 0) return args

  const direction = toolName === 'composeDeck'
    ? asDirectionId((args.brief as Record<string, unknown> | undefined)?.direction) ?? fallbackDirection
    : asDirectionId(args.direction) ?? fallbackDirection

  const pending = collectPendingAccentTargets(slides, direction)
  if (pending.length === 0) return args

  const batch = pending.slice(0, MAX_ACCENT_IMAGE_BATCH)
  let results: Array<{ src: string; alt: string; attribution: string } | null> = []
  try {
    const response = await fetch('/api/media/resolve-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: batch.map(({ query, orientation, direction: dir }) => ({
          query,
          orientation,
          ...(dir ? { direction: dir } : {}),
        })),
      }),
    })
    if (response.ok) {
      const payload = await response.json() as { results?: unknown }
      if (Array.isArray(payload.results)) {
        results = payload.results as Array<{ src: string; alt: string; attribution: string } | null>
      }
    }
  } catch {
    results = []
  }

  const resolvedByIndex = new Map<number, { src: string; alt: string; attribution: string } | null>()
  batch.forEach((item, batchIdx) => {
    resolvedByIndex.set(item.index, results[batchIdx] ?? null)
  })

  const nextSlides = slides.map((slide, idx) => applyResolvedSlideAccent(slide, resolvedByIndex.get(idx)))
  return toolName === 'composeDeck'
    ? { ...args, slides: nextSlides }
    : { ...args, slide: nextSlides[0] }
}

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
          const geometry = brandKitGeometryFromTaste(profile.geometry)
          args = { ...args, brief: { ...target, brandKit: { name: profile.name, primaryHex: palette.accent, secondaryHex: palette.secondary, canvasHex: palette.canvas, mode: contrastRatio('#FFFFFF', palette.canvas) > contrastRatio('#000000', palette.canvas) ? 'dark' : 'light', headingFont: palette.headingFont, bodyFont: palette.bodyFont, ...geometry } } }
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

  if (toolName === 'composeDeck' || toolName === 'recomposeSlide') {
    const targetIndex = typeof args.slideIndex === 'number' ? args.slideIndex : store.activeSlideIndex
    const fallbackDirection =
      asDirectionId(project.slides[targetIndex]?.design?.direction) ??
      asDirectionId(project.slides.find(s => s.design?.direction)?.design?.direction)
    args = await resolveBrowserAccentImages(toolName, args, fallbackDirection)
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
    // Stagger background visual review so it never collides with the immediate Copilot wrap-up
    // /api/chat turn and project DB sync on the same Cloudflare Worker isolate.
    setTimeout(() => {
      if (useEditorStore.getState().activeProject() !== outcome.project) return
      void fetch('/api/design/visual-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sceneGraph, model: useEditorStore.getState().selectedModel }),
      }).then(async response => {
        if (!response.ok) return
        const data = await response.json()
        if (data.repairedProject && useEditorStore.getState().activeProject() === outcome.project) {
          useEditorStore.getState().pushSnapshot()
          useEditorStore.setState(state => ({ projects: state.projects.map(p => p.id === outcome.project.id ? data.repairedProject : p) }))
        }
        if (data.report) await saveEvaluationReport(outcome.project.id, data.report)
      }).catch(() => {})
    }, 3000)
  }
  if (toolName === 'recomposeSlide' && outcome.result.success) {
    void saveRecomposedDesignBaseline(outcome.project, outcome.activeSlideIndex).catch(() => {})
  }

  return outcome.result
}
