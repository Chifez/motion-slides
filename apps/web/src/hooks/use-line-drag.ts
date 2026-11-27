import { useCallback, useRef, useEffect } from 'react'
import type React from 'react'
import { useEditorStore } from '@/store/editor-store'
import { getConnectionPos } from '@/store/slices/element-slice'
import { findConnectionSnapTarget } from '@/lib/table-geometry'
import { getCanvasBoardMetrics, suppressNextWindowClick } from '@/hooks/use-connection-drag'
import type { SceneElement, LineContent } from '@motionslides/shared'

/**
 * useLineDrag — Encapsulates the complex line-node drag interaction.
 *
 * Extracted from BoundingBox's 136-line inline closure to keep the component
 * focused on rendering. Handles:
 * - Start/end/branch node dragging
 * - Snap detection to nearby shape & table row anchors
 * - Bounding box recalculation with branch awareness
 * - Connection resolution (attaching/detaching line endpoints to shapes/tables)
 * - Cleanup of native DOM listeners on unmount
 */

export function useLineDrag(
  element: SceneElement,
  updateElement: (id: string, updates: Partial<SceneElement>) => void,
) {
  const cleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    return () => cleanupRef.current?.()
  }, [])

  const startNodeDrag = useCallback(
    (nodeType: 'start' | 'end' | 'branch', branchIndex?: number) =>
      (e: React.PointerEvent) => {
        e.preventDefault()
        e.stopPropagation()

        cleanupRef.current?.()

        const initialMetrics = getCanvasBoardMetrics()
        if (!initialMetrics) return

        const initialSlide = useEditorStore.getState().activeSlide()
        const latestEl = initialSlide?.elements.find((el) => el.id === element.id) ?? element
        const latestContent = latestEl.content as LineContent
        const initialElements = initialSlide?.elements ?? []

        const initialStart =
          (latestContent.startConnection
            ? getConnectionPos(latestContent.startConnection, initialElements)
            : null) ?? {
            x: latestEl.position.x + latestContent.x1 * latestEl.size.width,
            y: latestEl.position.y + latestContent.y1 * latestEl.size.height,
          }

        const initialEnd =
          (latestContent.endConnection
            ? getConnectionPos(latestContent.endConnection, initialElements)
            : null) ?? {
            x: latestEl.position.x + latestContent.x2 * latestEl.size.width,
            y: latestEl.position.y + latestContent.y2 * latestEl.size.height,
          }

        const excludedIds = new Set([element.id, 'temp-conn-line'])

        const onMove = (ev: PointerEvent) => {
          const metrics = getCanvasBoardMetrics() ?? initialMetrics
          let currentAbsX = (ev.clientX - metrics.boardRect.left) / metrics.scale
          let currentAbsY = (ev.clientY - metrics.boardRect.top) / metrics.scale

          const slide = useEditorStore.getState().activeSlide()
          const excludedAnchor =
            nodeType === 'start'
              ? latestContent.endConnection
              : latestContent.startConnection

          const snapped = slide
            ? findConnectionSnapTarget(
                currentAbsX,
                currentAbsY,
                excludedIds,
                slide.elements,
                30,
                excludedAnchor,
              )
            : null

          if (snapped) {
            currentAbsX = snapped.pos.x
            currentAbsY = snapped.pos.y
          }

          const slideElements = slide?.elements ?? []
          const absStart =
            nodeType === 'start'
              ? { x: currentAbsX, y: currentAbsY }
              : (latestContent.startConnection
                  ? getConnectionPos(latestContent.startConnection, slideElements)
                  : null) ?? initialStart

          const absEnd =
            nodeType === 'end'
              ? { x: currentAbsX, y: currentAbsY }
              : (latestContent.endConnection
                  ? getConnectionPos(latestContent.endConnection, slideElements)
                  : null) ?? initialEnd

          const resolvedBranchPoints = (latestContent.branches ?? []).map((b, i) => {
            if (nodeType === 'branch' && branchIndex === i) {
              return { x: currentAbsX, y: currentAbsY }
            }
            if (b.connection) {
              const p = getConnectionPos(b.connection, slideElements)
              if (p) return p
            }
            return {
              x: latestEl.position.x + b.x * latestEl.size.width,
              y: latestEl.position.y + b.y * latestEl.size.height,
            }
          })

          const isBranching = latestContent.lineType === 'branching'
          const bboxPoints = [absStart]
          if (isBranching) {
            bboxPoints.push(...resolvedBranchPoints)
          } else {
            bboxPoints.push(absEnd)
          }

          const minX = Math.min(...bboxPoints.map((p) => p.x))
          const minY = Math.min(...bboxPoints.map((p) => p.y))
          const maxX = Math.max(...bboxPoints.map((p) => p.x))
          const maxY = Math.max(...bboxPoints.map((p) => p.y))

          const newWidth = Math.max(1, maxX - minX)
          const newHeight = Math.max(1, maxY - minY)

          const nx1 = (absStart.x - minX) / newWidth
          const ny1 = (absStart.y - minY) / newHeight
          const nx2 = (absEnd.x - minX) / newWidth
          const ny2 = (absEnd.y - minY) / newHeight

          const newBranches = latestContent.branches?.map((b, i) => {
            const isTarget = nodeType === 'branch' && branchIndex === i
            const conn = isTarget
              ? snapped
                ? { elementId: snapped.elementId, handleId: snapped.handleId }
                : undefined
              : b.connection
            const pt = resolvedBranchPoints[i]
            return {
              ...b,
              x: (pt.x - minX) / newWidth,
              y: (pt.y - minY) / newHeight,
              connection: conn,
            }
          })

          let newStartConn = latestContent.startConnection
          let newEndConn = latestContent.endConnection

          if (nodeType === 'start') {
            newStartConn = snapped
              ? { elementId: snapped.elementId, handleId: snapped.handleId }
              : undefined
          } else if (nodeType === 'end') {
            newEndConn = snapped
              ? { elementId: snapped.elementId, handleId: snapped.handleId }
              : undefined
          }

          updateElement(element.id, {
            position: { x: minX, y: minY },
            size: { width: newWidth, height: newHeight },
            content: {
              ...latestContent,
              x1: nx1,
              y1: ny1,
              x2: nx2,
              y2: ny2,
              branches: latestContent.branches ? newBranches : undefined,
              startConnection: newStartConn,
              endConnection: newEndConn,
              customPath: undefined,
            },
          })
        }

        const cleanup = () => {
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', onUp)
          window.removeEventListener('pointercancel', onUp)
          cleanupRef.current = null
        }

        const onUp = () => {
          cleanup()
          suppressNextWindowClick()
        }

        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', onUp)
        window.addEventListener('pointercancel', onUp)
        cleanupRef.current = cleanup
      },
    [element, updateElement],
  )

  return { startNodeDrag }
}
