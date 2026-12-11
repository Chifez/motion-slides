import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { generateObject } from 'ai'
import { createOpenAI } from '@ai-sdk/openai'
import { createAnthropic } from '@ai-sdk/anthropic'
import { eq, sql } from 'drizzle-orm'
import type { ExportProject, Project } from '@motionslides/shared'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { user } from '@/lib/db/schema'
import { decrypt } from '@/lib/encryption'
import { isDevelopmentQuotaBypass } from '@/lib/development-quota'
import { VisualCritiqueReportSchema, mergeVisualReview, requestRenderedSnapshots, repairClippedText, repairImageScrim, recomposeSafely, splitMultiMetricSafely } from '@/lib/agent/critique/visual-critic'
import { ComposedSlideSchema } from '@/lib/agent/design/composed-schema'
import { evaluateStaticDeck } from '@/lib/agent/evaluation/static-evaluator'

export const Route = createFileRoute('/api/design/visual-review')({
  server: { handlers: { POST: async ({ request }) => {
    const origin = request.headers.get('origin')
    if (origin && origin !== new URL(request.url).origin) return Response.json({ error: 'Invalid origin.' }, { status: 403 })
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session?.user?.id) return Response.json({ error: 'Sign in to review slides.' }, { status: 401 })
    const body = await request.json().catch(() => null) as { sceneGraph?: ExportProject; model?: string } | null
    const sceneGraph = body?.sceneGraph
    if (!sceneGraph?.project?.id || !Array.isArray(sceneGraph.project.slides) || sceneGraph.project.slides.length < 1 || sceneGraph.project.slides.length > 30 || !sceneGraph.playbackSettings) {
      return Response.json({ error: 'Expected a deck with 1–30 slides.' }, { status: 400 })
    }
    const project = sceneGraph.project as unknown as Project
    const fallback = evaluateStaticDeck(project)
    const deadline = AbortSignal.timeout(30000)
    const snapshot = await requestRenderedSnapshots(sceneGraph, deadline)
    if (!snapshot) return Response.json({ report: fallback, renderReviewed: false })
    const account = await db.query.user.findFirst({ where: eq(user.id, session.user.id) })
    const selectedModel = typeof body?.model === 'string' && /^(claude-[a-z0-9.-]{1,60}|gpt-4o|gpt-4\.1|gpt-5(?:-[a-z0-9.-]+)?)$/.test(body.model) ? body.model : 'gpt-4.1'
    const anthropic = selectedModel.startsWith('claude-')
    const personalKey = anthropic
      ? account?.encryptedAnthropicKey ? decrypt(account.encryptedAnthropicKey) : ''
      : account?.encryptedOpenAIKey ? decrypt(account.encryptedOpenAIKey) : ''
    const key = personalKey || (anthropic ? process.env.ANTHROPIC_API_KEY : process.env.OPENAI_API_KEY)
    if (!key || (!personalKey && !isDevelopmentQuotaBypass() && (account?.tokenBalance ?? 0) <= 0)) {
      return Response.json({ report: fallback, renderReviewed: false, reason: 'Vision model or token quota unavailable.' })
    }
    try {
      const visionModel = anthropic ? createAnthropic({ apiKey: key })(selectedModel) : createOpenAI({ apiKey: key })(selectedModel)
      const chargeUsage = async (usage: { inputTokens?: number; outputTokens?: number }) => {
        if (personalKey || isDevelopmentQuotaBypass()) return
        const tokens = (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0)
        if (tokens > 0) await db.update(user).set({ tokenBalance: sql`greatest(0, ${user.tokenBalance} - ${tokens})` }).where(eq(user.id, session.user.id))
      }
      const { object, usage } = await generateObject({
        model: visionModel,
        schema: VisualCritiqueReportSchema,
        abortSignal: deadline,
        messages: [{ role: 'user', content: [
          { type: 'text', text: `Critique this ${sceneGraph.project.slides.length}-slide contact sheet. Focus on rendered visual hierarchy, crowded text, image readability, weak rhythm, and awkward whitespace. DOM telemetry: ${JSON.stringify(snapshot.telemetry.map(t => ({ slideIndex: t.slideIndex, overflowNodes: t.overflowNodes, brokenImages: t.brokenImages, collisions: t.collisions })))}. Use zero-based slide indices. Do not infer missing data or rewrite user quotes.` },
          { type: 'image', image: Buffer.from(snapshot.contactSheetBase64, 'base64'), mediaType: 'image/webp' },
        ] }],
      })
      await chargeUsage(usage)
      let reviewedProject = project
      let reviewedSnapshot = snapshot
      const mustFix = [...new Set([
        ...object.slideCritiques.filter(item => item.severity === 'must-fix' && item.issue === 'text-clipping').map(item => item.slideIndex),
        ...snapshot.telemetry.filter(item => item.overflowNodes.length > 0).map(item => item.slideIndex),
      ])]
      const scrimFix = object.slideCritiques.filter(item => item.severity === 'must-fix' && item.issue === 'low-contrast-over-image').map(item => item.slideIndex)
      const repairTargets = [...new Set(object.slideCritiques.filter(item =>
        item.severity === 'must-fix' && (item.repairAction === 'recomposeSlide' || item.repairAction === 'adjustImageCrop')
      ).map(item => item.slideIndex))].slice(0, 3).filter(index => {
        const spec = project.slides[index]?.design?.sourceSpec
        return typeof spec === 'string' && spec.length < 8000
      })
      const splitTargets = [...new Set(object.slideCritiques.filter(item =>
        item.severity === 'must-fix' && item.repairAction === 'splitSlide'
      ).map(item => item.slideIndex))].sort((a, b) => b - a).slice(0, 3)
      let modelRepairAttempted = false
      for (let pass = 0; pass < 2; pass++) {
        const clipped = repairClippedText(reviewedProject, reviewedSnapshot, mustFix)
        let repaired = repairImageScrim(clipped, scrimFix)
        if (!modelRepairAttempted && repairTargets.length && !deadline.aborted) {
          modelRepairAttempted = true
          try {
            const candidates = await generateObject({
              model: visionModel,
              schema: z.object({ repairs: z.array(z.object({ slideIndex: z.number().int().min(0), slide: ComposedSlideSchema })).max(3) }),
              abortSignal: deadline,
              messages: [{ role: 'user', content: [
                { type: 'text', text: `Propose visual repairs only for these zero-based slide indices: ${repairTargets.join(', ')}. Preserve every title, quote, metric, source, item, graph node, edge, and image source exactly. You may change layout, custom-grid coordinates, or image focalPoint. No new facts or omitted evidence. Existing validated composition specs: ${JSON.stringify(repairTargets.map(index => ({ slideIndex: index, spec: project.slides[index].design!.sourceSpec })))}. Critique: ${JSON.stringify(object.slideCritiques.filter(item => repairTargets.includes(item.slideIndex)))}.` },
                { type: 'image', image: Buffer.from(reviewedSnapshot.contactSheetBase64, 'base64'), mediaType: 'image/webp' },
              ] }],
            })
            await chargeUsage(candidates.usage)
            for (const candidate of candidates.object.repairs) {
              if (!repairTargets.includes(candidate.slideIndex)) continue
              repaired = await recomposeSafely(repaired, candidate.slideIndex, candidate.slide)
            }
          } catch (error) {
            console.warn('[Visual review] Bounded recomposition skipped:', error)
          }
        }
        const appliedSplits: number[] = []
        if (pass === 0) for (const index of splitTargets) {
          const split = await splitMultiMetricSafely(repaired, index)
          if (split === repaired) continue
          repaired = split
          appliedSplits.push(index)
        }
        if (repaired === reviewedProject) break
        const next = await requestRenderedSnapshots({ ...sceneGraph, project: repaired as unknown as ExportProject['project'] }, deadline)
        if (!next) break
        reviewedProject = repaired
        reviewedSnapshot = next
        for (const index of appliedSplits) object.slideCritiques = object.slideCritiques.map(item => item.slideIndex > index ? { ...item, slideIndex: item.slideIndex + 1 } : item)
        if (appliedSplits.length) break
        if (!next.telemetry.some(item => mustFix.includes(item.slideIndex) && item.overflowNodes.length)) break
      }
      return Response.json({ report: mergeVisualReview(reviewedProject, reviewedSnapshot, object), critique: object, renderReviewed: true, repairedProject: reviewedProject === project ? null : reviewedProject })
    } catch (error) {
      console.error('[Visual review]', error)
      return Response.json({ report: fallback, renderReviewed: false, reason: 'Vision critique unavailable.' })
    }
  } } },
})
