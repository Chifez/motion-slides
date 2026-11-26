import { useCallback, useRef, useEffect } from 'react'
import { useEditorStore } from '@/store/editor-store'
import { uuid } from '@/lib/uuid'
import type { ConnectionHandleId, LineContent, SceneElement } from '@motionslides/shared'
import { getConnectionPos } from '@/store/slices/element-slice'
import { findConnectionSnapTarget, type ConnectionSnapResult } from '@/lib/table-geometry'

function getCanvasScale(): number {
  const board = document.querySelector('[data-canvas-board]')
  if (!board) return 1
  return board.getBoundingClientRect().width / (board as HTMLElement).offsetWidth
}

export function useConnectionDrag(
  sourceElement: SceneElement,
) {
  const addElement = useEditorStore(s => s.addElement)
  const deleteElement = useEditorStore(s => s.deleteElement)
  const updateElement = useEditorStore(s => s.updateElement)
  const cleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    return () => cleanupRef.current?.()
  }, [])

  const startConnectionDrag = useCallback(
    (handleId: ConnectionHandleId) => (e: React.MouseEvent) => {
      e.preventDefault()
      e.stopPropagation()

      const scale = getCanvasScale()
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

      addElement(tempLine)

      const board = document.querySelector('[data-canvas-board]')
      if (!board) return
      const boardRect = board.getBoundingClientRect()

      let finalSnap: ConnectionSnapResult | null = null
      let lastCx = fx
      let lastCy = fy
      const excludedIds = new Set([sourceElement.id, tempId])

      const onMove = (ev: MouseEvent) => {
        const cx = (ev.clientX - boardRect.left) / scale
        const cy = (ev.clientY - boardRect.top) / scale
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
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
        cleanupRef.current = null
      }

      const onUp = () => {
        cleanup()
        deleteElement(tempId)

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
      }

      // Capture mouse drag moves
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
      cleanupRef.current = cleanup
    },
    [sourceElement, addElement, deleteElement, updateElement]
  )

  return { startConnectionDrag }
}
