import { useCallback, useRef, useEffect } from 'react'
import type React from 'react'
import { useEditorStore } from '@/store/editor-store'
import { uuid } from '@/lib/uuid'
import type { ConnectionHandleId, LineContent, SceneElement } from '@motionslides/shared'
import { getConnectionPos } from '@/store/slices/element-slice'
import { findConnectionSnapTarget, type ConnectionSnapResult } from '@/lib/table-geometry'

export function getCanvasBoardMetrics(): { boardRect: DOMRect; scale: number } | null {
  const board = document.querySelector('[data-canvas-board]')
  if (!board) return null
  const boardRect = board.getBoundingClientRect()
  const offsetW = (board as HTMLElement).offsetWidth
  const scale = offsetW > 0 ? boardRect.width / offsetW : 1
  return { boardRect, scale }
}

/**
 * Prevents the synthetic `click` synthesized immediately after `pointerup`
 * on `window` from reaching CanvasStage.handleStageClick and clearing selection.
 */
export function suppressNextWindowClick(): void {
  let timeoutId: number | null = null
  const handleClick = (ev: MouseEvent) => {
    ev.stopPropagation()
    ev.preventDefault()
    window.removeEventListener('click', handleClick, true)
    if (timeoutId !== null) window.clearTimeout(timeoutId)
  }
  window.addEventListener('click', handleClick, true)
  timeoutId = window.setTimeout(() => {
    window.removeEventListener('click', handleClick, true)
  }, 100)
}

export function useConnectionDrag(
  sourceElement: SceneElement,
) {
  const addElement = useEditorStore(s => s.addElement)
  const deleteElement = useEditorStore(s => s.deleteElement)
  const updateElement = useEditorStore(s => s.updateElement)
  const setSelectedElement = useEditorStore(s => s.setSelectedElement)
  const cleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    return () => cleanupRef.current?.()
  }, [])

  const startConnectionDrag = useCallback(
    (handleId: ConnectionHandleId) => (e: React.PointerEvent) => {
      e.preventDefault()
      e.stopPropagation()

      cleanupRef.current?.()

      const initialMetrics = getCanvasBoardMetrics()
      const resolvedStart = getConnectionPos(
        { elementId: sourceElement.id, handleId },
        [sourceElement],
      )
      const fx = resolvedStart?.x ?? sourceElement.position.x + sourceElement.size.width / 2
      const fy = resolvedStart?.y ?? sourceElement.position.y + sourceElement.size.height / 2

      // 2. Add Temporary Line to slides store
      const tempId = 'temp-conn-line'
      const tempLine: SceneElement = {
        id: tempId,
        type: 'line',
        position: { x: fx, y: fy },
        size: { width: 1, height: 1 },
        rotation: 0,
        opacity: 0.6,
        zIndex: 100,
        animation: undefined,
        animationDelay: undefined,
        content: {
          lineType: 'elbow',
          x1: 0, y1: 0,
          x2: 1, y2: 1,
          style: 'dashed',
          arrow: 'end',
          color: '#3b82f6',
          strokeWidth: 2,
          startConnection: { elementId: sourceElement.id, handleId },
        } as LineContent
      }

      if (!initialMetrics) return
      addElement(tempLine)

      let finalized = false
      let finalSnap: ConnectionSnapResult | null = null
      let lastCx = fx
      let lastCy = fy
      const excludedIds = new Set([sourceElement.id, tempId])

      const onMove = (ev: PointerEvent) => {
        const metrics = getCanvasBoardMetrics() ?? initialMetrics
        const cx = (ev.clientX - metrics.boardRect.left) / metrics.scale
        const cy = (ev.clientY - metrics.boardRect.top) / metrics.scale
        lastCx = cx
        lastCy = cy

        const slide = useEditorStore.getState().activeSlide()
        finalSnap = slide
          ? findConnectionSnapTarget(cx, cy, excludedIds, slide.elements)
          : null

        const tx = finalSnap ? finalSnap.pos.x : cx
        const ty = finalSnap ? finalSnap.pos.y : cy

        const minX = Math.min(fx, tx)
        const minY = Math.min(fy, ty)
        const newW = Math.max(1, Math.abs(tx - fx))
        const newH = Math.max(1, Math.abs(ty - fy))

        const nx1 = (fx - minX) / newW
        const ny1 = (fy - minY) / newH
        const nx2 = (tx - minX) / newW
        const ny2 = (ty - minY) / newH

        updateElement(tempId, {
          position: { x: minX, y: minY },
          size: { width: newW, height: newH },
          content: {
            ...(tempLine.content as LineContent),
            x1: nx1, y1: ny1,
            x2: nx2, y2: ny2,
            endConnection: finalSnap
              ? { elementId: finalSnap.elementId, handleId: finalSnap.handleId }
              : undefined,
          }
        })
      }

      const cleanup = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onCancel)
        cleanupRef.current = null
        if (!finalized) {
          deleteElement(tempId)
        }
      }

      const onCancel = () => {
        cleanup()
      }

      const onUp = () => {
        finalized = true
        cleanup()
        deleteElement(tempId)
        suppressNextWindowClick()

        if (!finalSnap && Math.hypot(lastCx - fx, lastCy - fy) < 6) {
          return
        }

        // Create the actual connection line
        const tx = finalSnap ? finalSnap.pos.x : lastCx
        const ty = finalSnap ? finalSnap.pos.y : lastCy

        const minX = Math.min(fx, tx)
        const minY = Math.min(fy, ty)
        const newW = Math.max(1, Math.abs(tx - fx))
        const newH = Math.max(1, Math.abs(ty - fy))

        const nx1 = (fx - minX) / newW
        const ny1 = (fy - minY) / newH
        const nx2 = (tx - minX) / newW
        const ny2 = (ty - minY) / newH

        const realLine: SceneElement = {
          id: `line-${uuid()}`,
          type: 'line',
          position: { x: minX, y: minY },
          size: { width: newW, height: newH },
          rotation: 0,
          opacity: 1,
          zIndex: 5,
          animation: 'draw',
          animationDelay: 0,
          content: {
            lineType: 'elbow',
            x1: nx1, y1: ny1,
            x2: nx2, y2: ny2,
            style: 'solid',
            arrow: 'end',
            color: 'rgba(255,255,255,0.6)',
            strokeWidth: 2,
            startConnection: { elementId: sourceElement.id, handleId },
            endConnection: finalSnap
              ? { elementId: finalSnap.elementId, handleId: finalSnap.handleId }
              : undefined,
          } as LineContent
        }

        addElement(realLine)
        setSelectedElement(realLine.id)
      }

      // Capture pointer drag moves
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onCancel)
      cleanupRef.current = cleanup
    },
    [sourceElement, addElement, deleteElement, updateElement, setSelectedElement]
  )

  return { startConnectionDrag }
}
