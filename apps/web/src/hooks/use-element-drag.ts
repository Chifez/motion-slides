import { useRef, useCallback, useEffect } from 'react'
import { useEditorStore } from '@/store/editor-store'
import { DRAG_THRESHOLD_PX, DRAG_RESET_DELAY_MS } from '@/constants/animation'
import { suppressNextWindowClick } from '@/hooks/use-connection-drag'
import { type SceneElement, type LineContent, getCanvasDimensions } from '@motionslides/shared'
import type { AlignmentGuide } from '@/store/slices/canvas-slice'

interface UseElementDragOptions {
  element: SceneElement | undefined
  isReadOnly: boolean
  isEditing: boolean
  isMultiSelectMode: boolean
}

function isExternallyAnchoredLine(el: SceneElement, movingIds: Set<string>): boolean {
  if (el.type !== 'line') return false
  const content = el.content as LineContent
  if (content.startConnection?.elementId && !movingIds.has(content.startConnection.elementId)) {
    return true
  }
  if (content.endConnection?.elementId && !movingIds.has(content.endConnection.elementId)) {
    return true
  }
  if (content.branches?.some((b) => b.connection?.elementId && !movingIds.has(b.connection.elementId))) {
    return true
  }
  return false
}


export function useElementDrag({ element, isReadOnly, isEditing, isMultiSelectMode }: UseElementDragOptions) {

  const setSelectedElement = useEditorStore(s => s.setSelectedElement)
  const setSelectedElements = useEditorStore(s => s.setSelectedElements)
  const updateElementsBatch = useEditorStore(s => s.updateElementsBatch)
  const setIsDragging = useEditorStore(s => s.setIsDragging)
  const activeTool = useEditorStore(s => s.activeTool)


  const isDragging = useRef(false)
  const dragStartCoords = useRef<Record<string, { x: number, y: number }>>({})
  const dragStartPointer = useRef({ x: 0, y: 0 })
  const lastDx = useRef(0)
  const lastDy = useRef(0)
  const lastSnapDx = useRef(0)
  const lastSnapDy = useRef(0)

  const cleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    return () => cleanupRef.current?.()
  }, [])

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if (e.button !== 0 || !element || isReadOnly || isEditing || activeTool !== 'select') return
    const targetEl = e.target as HTMLElement
    if (targetEl.closest('.resize-handle') || targetEl.closest('.rotate-handle') || targetEl.closest('.rotate-zone')) return
    e.stopPropagation()

    cleanupRef.current?.()

    if (!element.locked) {
      const currentSelected = useEditorStore.getState().selectedElementIds
      if (!currentSelected.includes(element.id)) {
        if (element.groupId && !(e.shiftKey || isMultiSelectMode)) {
          const slide = useEditorStore.getState().activeProject()?.slides[useEditorStore.getState().activeSlideIndex]
          const groupIds = slide?.elements.filter(el => el.groupId === element.groupId).map(el => el.id) || [element.id]
          setSelectedElements(groupIds)
        } else {
          setSelectedElement(element.id, e.shiftKey || isMultiSelectMode)
        }
      }
    }

    isDragging.current = false
    dragStartPointer.current = { x: e.clientX, y: e.clientY }
    lastSnapDx.current = 0
    lastSnapDy.current = 0

    const currentSelectedIds = useEditorStore.getState().selectedElementIds
    let targetIds = currentSelectedIds.includes(element.id) ? currentSelectedIds : [element.id]

    const slide = useEditorStore.getState().activeProject()?.slides[useEditorStore.getState().activeSlideIndex]
    if (slide) {
      dragStartCoords.current = {}
      targetIds.forEach(id => {
        const el = slide.elements.find(e => e.id === id)
        if (el) dragStartCoords.current[id] = { x: el.position.x, y: el.position.y }
      })
    }

    const el = e.currentTarget as HTMLElement

    const onMove = (ev: PointerEvent) => {
      if (element.locked) return
      let dx = ev.clientX - dragStartPointer.current.x
      let dy = ev.clientY - dragStartPointer.current.y

      if (!isDragging.current) {
        if (Math.abs(dx) <= DRAG_THRESHOLD_PX && Math.abs(dy) <= DRAG_THRESHOLD_PX) {
          return
        }
        isDragging.current = true
        setIsDragging(true)
        document.body.style.cursor = 'grabbing'

        // Alt-drag duplication
        if (ev.altKey && !element.locked) {
          const project = useEditorStore.getState().projects.find(p => p.id === useEditorStore.getState().activeProjectId)
          const activeSlide = project?.slides[useEditorStore.getState().activeSlideIndex]
          if (activeSlide) {
            const newDuplicates: SceneElement[] = []
            const newDupIds: string[] = []

            targetIds.forEach(id => {
              const itemEl = activeSlide.elements.find(item => item.id === id)
              if (itemEl) {
                const dupContent = itemEl.type === 'line'
                  ? {
                      ...(itemEl.content as LineContent),
                      startConnection: undefined,
                      endConnection: undefined,
                      branches: (itemEl.content as LineContent).branches?.map((b) => ({
                        ...b,
                        connection: undefined,
                      })),
                    }
                  : itemEl.content

                const newId = `el-${Math.random().toString(36).substr(2, 9)}`
                const dupElement: SceneElement = {
                  ...itemEl,
                  id: newId,
                  zIndex: itemEl.zIndex + 1,
                  content: dupContent,
                }
                newDuplicates.push(dupElement)
                newDupIds.push(newId)

                // Save starting coordinates for the duplicates
                dragStartCoords.current[newId] = { x: itemEl.position.x, y: itemEl.position.y }
              }
            })

            // Add duplicates and select them
            newDuplicates.forEach(dup => {
              useEditorStore.getState().addElement(dup)
            })
            setSelectedElements(newDupIds)
            targetIds = newDupIds
          }
        }
      }

      // Shift-drag axis constraint
      if (ev.shiftKey) {
        if (Math.abs(dx) > Math.abs(dy)) {
          dy = 0
        } else {
          dx = 0
        }
      }

      lastDx.current = dx
      lastDy.current = dy

      const canvasBoard = el.parentElement
      const scale = canvasBoard ? canvasBoard.getBoundingClientRect().width / canvasBoard.offsetWidth : 1

      // Smart Snapping Guides Calculation
      let snapDx = 0
      let snapDy = 0
      const guides: AlignmentGuide[] = []

      const activeSlide = useEditorStore.getState().activeSlide()
      const movingSet = new Set(targetIds)
      const movableIds = activeSlide
        ? targetIds.filter((id) => {
            const targetEl = activeSlide.elements.find((item) => item.id === id)
            return targetEl ? !isExternallyAnchoredLine(targetEl, movingSet) : true
          })
        : targetIds

      if (movableIds.length === 0) return

      const otherElements = activeSlide?.elements.filter(item => !targetIds.includes(item.id)) ?? []

      if (otherElements.length > 0 && movableIds.length > 0 && isDragging.current) {
        const draggedElements = movableIds.map(id => {
          const el = activeSlide?.elements.find(e => e.id === id)
          const startX = dragStartCoords.current[id]?.x ?? 0
          const startY = dragStartCoords.current[id]?.y ?? 0
          const currentX = startX + dx / scale
          const currentY = startY + dy / scale
          return el ? { id, x: currentX, y: currentY, w: el.size.width, h: el.size.height } : null
        }).filter(Boolean) as { id: string; x: number; y: number; w: number; h: number }[]

        if (draggedElements.length > 0) {
          const minX = Math.min(...draggedElements.map(e => e.x))
          const maxX = Math.max(...draggedElements.map(e => e.x + e.w))
          const dragW = maxX - minX
          const dragCenterX = minX + dragW / 2

          const minY = Math.min(...draggedElements.map(e => e.y))
          const maxY = Math.max(...draggedElements.map(e => e.y + e.h))
          const dragH = maxY - minY
          const dragCenterY = minY + dragH / 2

          const SNAP_THRESHOLD = 5

          // 1. Vertical alignment checks (Aligns X axis boundaries/centers)
          let bestDiffX = SNAP_THRESHOLD
          let bestTargetX = 0
          let matchedElX: any = null
          let snapTypeX: 'left' | 'center' | 'right' = 'left'

          otherElements.forEach(item => {
            const elLeft = item.position.x
            const elRight = item.position.x + item.size.width
            const elCenterX = elLeft + item.size.width / 2

            const candidates = [
              { val: minX, target: elLeft, type: 'left' as const },
              { val: minX, target: elCenterX, type: 'left' as const },
              { val: minX, target: elRight, type: 'left' as const },
              { val: dragCenterX, target: elLeft, type: 'center' as const },
              { val: dragCenterX, target: elCenterX, type: 'center' as const },
              { val: dragCenterX, target: elRight, type: 'center' as const },
              { val: maxX, target: elLeft, type: 'right' as const },
              { val: maxX, target: elCenterX, type: 'right' as const },
              { val: maxX, target: elRight, type: 'right' as const },
            ]

            candidates.forEach(c => {
              const diff = Math.abs(c.val - c.target)
              if (diff < bestDiffX) {
                bestDiffX = diff
                bestTargetX = c.target
                matchedElX = item
                snapTypeX = c.type
              }
            })
          })

          if (matchedElX) {
            if (snapTypeX === 'left') {
              snapDx = bestTargetX - minX
            } else if (snapTypeX === 'center') {
              snapDx = bestTargetX - dragCenterX
            } else {
              snapDx = bestTargetX - maxX
            }
            
            guides.push({
              type: 'v',
              coord: bestTargetX,
              start: Math.min(minY, matchedElX.position.y),
              end: Math.max(maxY, matchedElX.position.y + matchedElX.size.height)
            })
          }

          // 2. Horizontal alignment checks (Aligns Y axis boundaries/centers)
          let bestDiffY = SNAP_THRESHOLD
          let bestTargetY = 0
          let matchedElY: any = null
          let snapTypeY: 'top' | 'middle' | 'bottom' = 'top'

          otherElements.forEach(item => {
            const elTop = item.position.y
            const elBottom = item.position.y + item.size.height
            const elCenterY = elTop + item.size.height / 2

            const candidates = [
              { val: minY, target: elTop, type: 'top' as const },
              { val: minY, target: elCenterY, type: 'top' as const },
              { val: minY, target: elBottom, type: 'top' as const },
              { val: dragCenterY, target: elTop, type: 'middle' as const },
              { val: dragCenterY, target: elCenterY, type: 'middle' as const },
              { val: dragCenterY, target: elBottom, type: 'middle' as const },
              { val: maxY, target: elTop, type: 'bottom' as const },
              { val: maxY, target: elCenterY, type: 'bottom' as const },
              { val: maxY, target: elBottom, type: 'bottom' as const },
            ]

            candidates.forEach(c => {
              const diff = Math.abs(c.val - c.target)
              if (diff < bestDiffY) {
                bestDiffY = diff
                bestTargetY = c.target
                matchedElY = item
                snapTypeY = c.type
              }
            })
          })

          if (matchedElY) {
            if (snapTypeY === 'top') {
              snapDy = bestTargetY - minY
            } else if (snapTypeY === 'middle') {
              snapDy = bestTargetY - dragCenterY
            } else {
              snapDy = bestTargetY - maxY
            }

            guides.push({
              type: 'h',
              coord: bestTargetY,
              start: Math.min(minX, matchedElY.position.x),
              end: Math.max(maxX, matchedElY.position.x + matchedElY.size.width)
            })
          }
        }
      }

      lastSnapDx.current = snapDx
      lastSnapDy.current = snapDy
      useEditorStore.getState().setAlignmentGuides(guides)

      const updates = movableIds.map(id => {
        const startX = dragStartCoords.current[id]?.x ?? 0
        const startY = dragStartCoords.current[id]?.y ?? 0
        return {
          id,
          changes: { position: { x: startX + dx / scale + snapDx, y: startY + dy / scale + snapDy } }
        }
      })

      updateElementsBatch(updates, { silent: true })

      // Canvas border expansion logic (preserving aspect ratio)
      const state = useEditorStore.getState()
      const slide = state.activeSlide()
      const { playbackSettings, customCanvasWidth, customCanvasHeight, setCustomCanvasDimensions } = state
      const { width: defaultW, height: defaultH } = getCanvasDimensions(playbackSettings.aspectRatio)
      const currentCanvasW = customCanvasWidth ?? defaultW
      const currentCanvasH = customCanvasHeight ?? defaultH

      let maxRight = currentCanvasW
      let maxBottom = currentCanvasH

      updates.forEach(upd => {
        const changes = upd.changes as any
        const el = slide?.elements.find(e => e.id === upd.id)
        if (el && changes.position) {
          const right = changes.position.x + el.size.width
          const bottom = changes.position.y + el.size.height
          if (right > maxRight - 50) {
            maxRight = right + 200
          }
          if (bottom > maxBottom - 50) {
            maxBottom = bottom + 200
          }
        }
      })

      if (maxRight > currentCanvasW || maxBottom > currentCanvasH) {
        const ratio = defaultW / defaultH
        const nextWByRight = maxRight
        const nextHByRight = nextWByRight / ratio

        const nextHByBottom = maxBottom
        const nextWByBottom = nextHByBottom * ratio

        const nextW = Math.max(nextWByRight, nextWByBottom)
        const nextH = nextW / ratio

        setCustomCanvasDimensions(nextW, nextH)
      }
    }

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      document.body.style.cursor = ''
      useEditorStore.getState().setAlignmentGuides([])
      cleanupRef.current = null
      if (isDragging.current) {
        setIsDragging(false)
      }
    }

    const onUp = () => {
      const wasDragging = isDragging.current
      cleanup()

      if (wasDragging) {
        const dx = lastDx.current
        const dy = lastDy.current
        const snapDx = lastSnapDx.current
        const snapDy = lastSnapDy.current
        const canvasBoard = el.parentElement
        const scale = canvasBoard ? canvasBoard.getBoundingClientRect().width / canvasBoard.offsetWidth : 1

        const slideNow = useEditorStore.getState().activeSlide()
        const movingSet = new Set(targetIds)
        const movableIds = slideNow
          ? targetIds.filter((id) => {
              const targetEl = slideNow.elements.find((item) => item.id === id)
              return targetEl ? !isExternallyAnchoredLine(targetEl, movingSet) : true
            })
          : targetIds

        if (movableIds.length > 0) {
          const updates = movableIds.map(id => {
            const startX = dragStartCoords.current[id]?.x ?? 0
            const startY = dragStartCoords.current[id]?.y ?? 0
            return {
              id,
              changes: { position: { x: startX + dx / scale + snapDx, y: startY + dy / scale + snapDy } }
            }
          })
          updateElementsBatch(updates, { silent: false })
        }

        suppressNextWindowClick()
        setTimeout(() => { isDragging.current = false }, DRAG_RESET_DELAY_MS)
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    cleanupRef.current = cleanup
  }, [element, isReadOnly, isEditing, isMultiSelectMode, setSelectedElement, setSelectedElements, updateElementsBatch, setIsDragging, activeTool])

  return { onPointerDown, isDragging: isDragging.current }
}
