import { z } from 'zod'
import { tool } from 'ai'
import type { ToolContext, ToolResult, ToolStore } from '../engine/types'
import type {
  AnimationType,
  TransitionAnimation,
  LineContent,
  LineFlowAnimation,
  LineFlowSpeed,
  ShapeContent,
  TableContent,
} from '@motionslides/shared'

export const motionToolSchemas = {
  choreographFlow: tool({
    description: 'Choreograph a step-by-step causal execution sequence (e.g. Client -> API -> Queue -> Worker -> DB) with synchronized node entrance delays, line draw animations, and continuous directional flow.',
    inputSchema: z.object({
      flowSequence: z.array(z.string()).describe('Ordered array of element IDs along the execution path'),
      stepDelay: z.number().min(0.1).max(3).optional().default(0.4).describe('Delay between consecutive steps in seconds (default: 0.4)'),
      nodeAnimation: z.enum(['fade-in', 'slide-up', 'slide-left', 'zoom-in', 'pop', 'none']).optional().default('fade-in'),
      lineAnimation: z.enum(['draw', 'fade-in', 'none']).optional().default('draw'),
      flowAnimation: z.enum(['none', 'forward', 'reverse', 'packet', 'dash-and-packet']).optional().default('forward').describe('Continuous directional flow animation on connectors along the path'),
      flowSpeed: z.enum(['slow', 'normal', 'fast']).optional().default('normal'),
      slideIndex: z.number().optional().describe('Optional target 0-based slide index'),
    }),
  }),

  setLineFlow: tool({
    description: 'Configure continuous directional flow animations (marching dashes, reverse flow, packet orb pulse) and speed on connector lines.',
    inputSchema: z.object({
      flowAnimation: z.enum(['none', 'forward', 'reverse', 'packet', 'dash-and-packet']).describe('Flow animation style'),
      flowSpeed: z.enum(['slow', 'normal', 'fast']).optional().default('normal'),
      style: z.enum(['solid', 'dashed', 'dotted']).optional().describe('Optional stroke style update'),
      elementIds: z.array(z.string()).optional().describe('Specific line element IDs to update'),
      fromElementId: z.string().optional().describe('Optional source element ID filter'),
      toElementId: z.string().optional().describe('Optional target element ID filter'),
      applyTo: z.enum(['slide', 'all-slides']).optional().default('slide'),
      slideIndex: z.number().optional().describe('Optional target 0-based slide index when applyTo="slide"'),
    }),
  }),

  optimizeMagicMove: tool({
    description: 'Scan consecutive slides, reconcile shared entity IDs (shapes and tables), and configure seamless Magic Move morph transitions across the presentation deck.',
    inputSchema: z.object({
      autoReconcileIds: z.boolean().optional().default(true).describe('Automatically align IDs of elements with matching labels/titles across adjacent slides'),
      setTransitions: z.boolean().optional().default(true).describe('Automatically set transition type to magic-move between consecutive slides'),
      duration: z.number().min(0.2).max(3).optional().default(0.7).describe('Magic move transition duration in seconds'),
    }),
  }),

  setSlideTimingAndTransitions: tool({
    description: 'Configure slide transition types, animation durations, and pacing across the entire presentation deck or specific slide ranges.',
    inputSchema: z.object({
      transitionType: z.enum(['magic-move', 'slide-left', 'slide-right', 'slide-up', 'slide-down', 'fade', 'zoom', 'flip']).describe('Transition animation'),
      duration: z.number().min(0.1).max(5).optional().default(0.6).describe('Transition duration in seconds'),
      trigger: z.enum(['click', 'auto']).optional().default('click'),
      autoDelay: z.number().optional().describe('Delay before auto-advancing (seconds) if trigger is auto'),
      applyTo: z.enum(['all-slides', 'active-slide']).optional().default('all-slides'),
      slideIndex: z.number().optional(),
    }),
  }),
}

export type MotionToolName = keyof typeof motionToolSchemas

export async function executeMotionTool(ctx: ToolContext, toolName: MotionToolName,
  args: Record<string, unknown>
): Promise<{ success: boolean; data?: unknown; error?: string }> {
  const store = ctx.store
  const activeProjectId = store.activeProjectId
  const project = store.activeProject()

  if (!activeProjectId || !project) {
    return { success: false, error: 'No active project found.' }
  }

  switch (toolName) {
    case 'choreographFlow': {
      const {
        flowSequence,
        stepDelay = 0.4,
        nodeAnimation = 'fade-in',
        lineAnimation = 'draw',
        flowAnimation = 'forward',
        flowSpeed = 'normal',
        slideIndex,
      } = args as {
        flowSequence: string[]
        stepDelay?: number
        nodeAnimation?: AnimationType
        lineAnimation?: AnimationType
        flowAnimation?: LineFlowAnimation
        flowSpeed?: LineFlowSpeed
        slideIndex?: number
      }

      if (!Array.isArray(flowSequence) || flowSequence.length === 0) {
        return { success: false, error: 'flowSequence must contain at least one element ID.' }
      }

      const targetSlide = slideIndex !== undefined ? project.slides[slideIndex] : store.activeSlide()
      if (!targetSlide) {
        return { success: false, error: `Slide ${slideIndex ?? 'active'} not found.` }
      }

      const sequenceSet = new Set(flowSequence)
      const sequenceIndexMap = new Map<string, number>()
      flowSequence.forEach((id, idx) => sequenceIndexMap.set(id, idx))

      let choreographedNodeCount = 0
      let choreographedLineCount = 0

      // Update slide elements with calculated timing delays
      const updatedElements = targetSlide.elements.map((el) => {
        // If element is a node in the sequence
        if (sequenceSet.has(el.id)) {
          const idx = sequenceIndexMap.get(el.id) ?? 0
          choreographedNodeCount++
          return {
            ...el,
            animation: nodeAnimation,
            animationDelay: parseFloat((idx * stepDelay).toFixed(2)),
          }
        }

        // If element is a line connecting two adjacent nodes in the sequence
        if (el.type === 'line') {
          const lc = el.content as LineContent
          const startId = lc.startConnection?.elementId
          const endId = lc.endConnection?.elementId

          if (startId && endId && sequenceSet.has(startId) && sequenceSet.has(endId)) {
            const startIdx = sequenceIndexMap.get(startId) ?? 0
            const endIdx = sequenceIndexMap.get(endId) ?? 0

            // If connecting consecutive nodes
            if (Math.abs(endIdx - startIdx) === 1) {
              const minIdx = Math.min(startIdx, endIdx)
              choreographedLineCount++
              return {
                ...el,
                animation: lineAnimation,
                animationDelay: parseFloat((minIdx * stepDelay + stepDelay / 2).toFixed(2)),
                content: {
                  ...lc,
                  flowAnimation,
                  flowSpeed,
                },
              }
            }
          }
        }

        return el
      })

      store.pushSnapshot()
      ctx.setState((s) => ({
        projects: s.projects.map((p) =>
          p.id !== activeProjectId
            ? p
            : {
                ...p,
                slides: p.slides.map((sl) => (sl.id === targetSlide.id ? { ...sl, elements: updatedElements } : sl)),
                updatedAt: Date.now(),
              }
        ),
      }))

      const totalDuration = parseFloat(((flowSequence.length - 1) * stepDelay + 0.6).toFixed(2))

      return {
        success: true,
        data: {
          slideName: targetSlide.name,
          choreographedNodes: choreographedNodeCount,
          choreographedLines: choreographedLineCount,
          flowAnimation,
          totalDuration,
          message: `Choreographed causal flow across ${choreographedNodeCount} nodes and ${choreographedLineCount} lines with step delay ${stepDelay}s (total sequence duration: ${totalDuration}s).`,
        },
      }
    }

    case 'setLineFlow': {
      const {
        flowAnimation,
        flowSpeed = 'normal',
        style,
        elementIds,
        fromElementId,
        toElementId,
        applyTo = 'slide',
        slideIndex,
      } = args as {
        flowAnimation: LineFlowAnimation
        flowSpeed?: LineFlowSpeed
        style?: LineContent['style']
        elementIds?: string[]
        fromElementId?: string
        toElementId?: string
        applyTo?: 'slide' | 'all-slides'
        slideIndex?: number
      }

      const targetSlideIdx = slideIndex !== undefined ? slideIndex : store.activeSlideIndex
      if (applyTo === 'slide' && !project.slides[targetSlideIdx]) {
        return { success: false, error: `Slide ${slideIndex ?? 'active'} not found.` }
      }

      const idSet = elementIds?.length ? new Set(elementIds) : null
      let updatedCount = 0

      const nextSlides = project.slides.map((sl, sIdx) => {
        if (applyTo === 'slide' && sIdx !== targetSlideIdx) return sl

        return {
          ...sl,
          elements: sl.elements.map((el) => {
            if (el.type !== 'line') return el
            const lc = el.content as LineContent
            if (idSet && !idSet.has(el.id)) return el
            if (fromElementId && lc.startConnection?.elementId !== fromElementId) return el
            if (toElementId && lc.endConnection?.elementId !== toElementId) return el

            updatedCount++
            return {
              ...el,
              content: {
                ...lc,
                flowAnimation,
                flowSpeed,
                ...(style ? { style } : {}),
              },
            }
          }),
        }
      })

      if (updatedCount === 0) {
        return { success: false, error: 'No matching connector lines found to update.' }
      }

      store.pushSnapshot()
      ctx.setState((s) => ({
        projects: s.projects.map((p) =>
          p.id !== activeProjectId ? p : { ...p, slides: nextSlides, updatedAt: Date.now() }
        ),
      }))

      return {
        success: true,
        data: {
          updatedLines: updatedCount,
          flowAnimation,
          flowSpeed,
          message: `Updated ${updatedCount} connector line(s) to flow "${flowAnimation}" (${flowSpeed}).`,
        },
      }
    }

    case 'optimizeMagicMove': {
      const {
        autoReconcileIds = true,
        setTransitions = true,
        duration = 0.7,
      } = args as {
        autoReconcileIds?: boolean
        setTransitions?: boolean
        duration?: number
      }

      if (project.slides.length < 2) {
        return { success: false, error: 'Project must contain at least 2 slides to optimize Magic Move transitions.' }
      }

      let totalMatchedNodes = 0
      let totalReconciledNodes = 0
      // copy each slide: reconciliation below reassigns slide.elements and must not touch the input
      const updatedSlides = project.slides.map((sl) => ({ ...sl }))

      // Walk adjacent slide pairs
      for (let i = 0; i < updatedSlides.length - 1; i++) {
        const slideA = updatedSlides[i]
        const slideB = updatedSlides[i + 1]

        const nodesA = slideA.elements.filter((e) => e.type === 'shape' || e.type === 'table')
        const nodesB = slideB.elements.filter((e) => e.type === 'shape' || e.type === 'table')

        const idsA = new Set(nodesA.map((n) => n.id))

        const getEntityMatchKey = (el: (typeof nodesA)[number]): string => {
          if (el.type === 'table') {
            return ((el.content as TableContent).title || '').trim().toLowerCase()
          }
          return ((el.content as ShapeContent).label || '').trim().toLowerCase()
        }

        // Check matched IDs
        nodesB.forEach((nb) => {
          if (idsA.has(nb.id)) {
            totalMatchedNodes++
          } else if (autoReconcileIds) {
            const labelB = getEntityMatchKey(nb)

            if (labelB) {
              const matchedNodeA = nodesA.find((na) => {
                if (na.type !== nb.type) return false
                const labelA = getEntityMatchKey(na)
                return labelA && labelA === labelB
              })

              if (matchedNodeA) {
                const oldId = nb.id
                const newId = matchedNodeA.id

                // Reconcile ID in slideB elements
                slideB.elements = slideB.elements.map((el) => {
                  if (el.id === oldId) return { ...el, id: newId }
                  if (el.type === 'line') {
                    const lc = el.content as LineContent
                    let changed = false
                    const startConn = lc.startConnection
                      ? lc.startConnection.elementId === oldId
                        ? ((changed = true), { ...lc.startConnection, elementId: newId })
                        : lc.startConnection
                      : undefined
                    const endConn = lc.endConnection
                      ? lc.endConnection.elementId === oldId
                        ? ((changed = true), { ...lc.endConnection, elementId: newId })
                        : lc.endConnection
                      : undefined
                    const nextBranches = lc.branches?.map((b) => {
                      const conn = b.connection
                      if (conn && conn.elementId === oldId) {
                        changed = true
                        return { ...b, connection: { ...conn, elementId: newId } }
                      }
                      return b
                    })
                    return changed
                      ? { ...el, content: { ...lc, startConnection: startConn, endConnection: endConn, branches: nextBranches } }
                      : el
                  }
                  return el
                })

                totalReconciledNodes++
                totalMatchedNodes++
              }
            }
          }
        })
      }

      // Configure slide transitions to magic-move
      let updatedTransitions = [...project.transitions]
      if (setTransitions) {
        for (let i = 0; i < updatedSlides.length - 1; i++) {
          const fromSlide = updatedSlides[i]
          const toSlide = updatedSlides[i + 1]
          const existingIdx = updatedTransitions.findIndex(
            (t) => t.fromSlideId === fromSlide.id && t.toSlideId === toSlide.id
          )

          if (existingIdx !== -1) {
            updatedTransitions[existingIdx] = {
              ...updatedTransitions[existingIdx],
              animation: 'magic-move' as any,
              duration,
            }
          } else {
            updatedTransitions.push({
              id: `trans-${i + 1}`,
              fromSlideId: fromSlide.id,
              toSlideId: toSlide.id,
              animation: 'magic-move' as any,
              duration,
              trigger: 'click',
              ease: { x1: 0.4, y1: 0, x2: 0.2, y2: 1 },
            } as any)
          }
        }
      }

      store.pushSnapshot()
      ctx.setState((s) => ({
        projects: s.projects.map((p) =>
          p.id !== activeProjectId
            ? p
            : {
                ...p,
                slides: updatedSlides,
                transitions: updatedTransitions,
                updatedAt: Date.now(),
              }
        ),
      }))

      return {
        success: true,
        data: {
          totalMatchedNodes,
          totalReconciledNodes,
          slideTransitionsCount: updatedTransitions.length,
          message: `Optimized Magic Move across ${updatedSlides.length} slides (${totalMatchedNodes} shared entities matched, ${totalReconciledNodes} IDs reconciled).`,
        },
      }
    }

    case 'setSlideTimingAndTransitions': {
      const {
        transitionType,
        duration = 0.6,
        trigger = 'click',
        autoDelay,
        applyTo = 'all-slides',
        slideIndex,
      } = args as {
        transitionType: TransitionAnimation
        duration?: number
        trigger?: 'click' | 'auto'
        autoDelay?: number
        applyTo?: 'all-slides' | 'active-slide'
        slideIndex?: number
      }

      let updatedTransitions = [...project.transitions]

      if (applyTo === 'all-slides') {
        for (let i = 0; i < project.slides.length - 1; i++) {
          const fromSlide = project.slides[i]
          const toSlide = project.slides[i + 1]
          const existingIdx = updatedTransitions.findIndex(
            (t) => t.fromSlideId === fromSlide.id && t.toSlideId === toSlide.id
          )

          if (existingIdx !== -1) {
            updatedTransitions[existingIdx] = {
              ...updatedTransitions[existingIdx],
              animation: transitionType,
              duration,
              trigger,
              autoDelay,
            }
          } else {
            updatedTransitions.push({
              id: `trans-${i + 1}`,
              fromSlideId: fromSlide.id,
              toSlideId: toSlide.id,
              animation: transitionType,
              duration,
              trigger,
              autoDelay,
              ease: { x1: 0.4, y1: 0, x2: 0.2, y2: 1 },
            } as any)
          }
        }
      } else {
        const targetIdx = slideIndex !== undefined ? slideIndex : store.activeSlideIndex
        const fromSlide = project.slides[targetIdx]
        const toSlide = project.slides[targetIdx + 1]

        if (!fromSlide || !toSlide) {
          return { success: false, error: `No destination slide found after slide index ${targetIdx}.` }
        }

        const existingIdx = updatedTransitions.findIndex(
          (t) => t.fromSlideId === fromSlide.id && t.toSlideId === toSlide.id
        )

        if (existingIdx !== -1) {
          updatedTransitions[existingIdx] = {
            ...updatedTransitions[existingIdx],
            animation: transitionType,
            duration,
            trigger,
            autoDelay,
          }
        } else {
          updatedTransitions.push({
            id: `trans-${targetIdx + 1}`,
            fromSlideId: fromSlide.id,
            toSlideId: toSlide.id,
            animation: transitionType,
            duration,
            trigger,
            autoDelay,
            ease: { x1: 0.4, y1: 0, x2: 0.2, y2: 1 },
          } as any)
        }
      }

      store.pushSnapshot()
      ctx.setState((s) => ({
        projects: s.projects.map((p) =>
          p.id !== activeProjectId
            ? p
            : {
                ...p,
                transitions: updatedTransitions,
                updatedAt: Date.now(),
              }
        ),
      }))

      return {
        success: true,
        data: {
          transitionType,
          duration,
          trigger,
          transitionsConfigured: updatedTransitions.length,
          message: `Configured transition "${transitionType}" (duration: ${duration}s) for ${applyTo === 'all-slides' ? 'all slides' : 'active slide'}.`,
        },
      }
    }

    default:
      return { success: false, error: `Unknown motion tool: ${toolName}` }
  }
}
