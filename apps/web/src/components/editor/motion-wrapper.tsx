import { memo } from 'react'
import { motion, useIsPresent } from 'framer-motion'
import { useMotionContext } from '@/context/motion-context'
import { useEditorStore } from '@/store/editor-store'
import { SELECTED_Z_INDEX } from '@/constants/export'
import type { SceneElement } from '@motionslides/shared'
import { EASE_IN_OUT, getTransitionStates } from '@/lib/motion-shared'

interface Props {
  element: SceneElement
  isSelected: boolean
  isReadOnly: boolean
  isContinuing: boolean
  hasFocalElements?: boolean
  children: React.ReactNode
  onPointerDown: (e: React.PointerEvent) => void
  onDoubleClick: (e: React.MouseEvent) => void
  onClick: (e: React.MouseEvent) => void
  ref?: React.Ref<HTMLDivElement>
}

export const MotionWrapper = memo(function MotionWrapper({
  element, isSelected, isReadOnly, isContinuing, hasFocalElements: propHasFocalElements, children,
  onPointerDown, onDoubleClick, onClick, ref
}: Props) {
  const isPresent = useIsPresent()
  const { isTransitioning, durationSec, ease, transitionAnimation, newElementIds, matchingIdMap } = useMotionContext()
  const selectedCount = useEditorStore(s => (isReadOnly || !isSelected ? 0 : s.selectedElementIds.length))
  const isMultiSelected = isSelected && selectedCount > 1

  const slide = useEditorStore(s => (propHasFocalElements !== undefined ? null : s.activeSlide()))
  const hasFocalElements = propHasFocalElements ?? (slide?.elements.some(el => el.isFocal || el.isHotspot) ?? false)
  const isFocal = element.isFocal || element.isHotspot

  let targetZIndex = element.zIndex ?? 0
  if (isSelected) {
    targetZIndex = SELECTED_Z_INDEX
  }
  if (hasFocalElements) {
    if (isFocal) {
      targetZIndex = 5000 + (isSelected ? SELECTED_Z_INDEX : (element.zIndex ?? 0))
    } else {
      targetZIndex = element.zIndex ?? 0
    }
  }

  const isCircle = element.type === 'shape' && (element.content as any).shapeType === 'circle'

  const commonStyle = {
    position: 'absolute' as const,
    left: element.position.x,
    top: element.position.y,
    width: element.size.width,
    height: element.size.height,
    rotate: element.rotation,
    zIndex: targetZIndex,
    cursor: isReadOnly ? 'default' : 'grab',
    overflow: element.type === 'line' ? 'visible' : undefined,
    pointerEvents: element.type === 'line' ? ('none' as const) : undefined,
  }

  const staggerIndex = Array.from(newElementIds).indexOf(element.id)
  const delay = staggerIndex >= 0 ? staggerIndex * 0.03 : 0
  const states = getTransitionStates(transitionAnimation, element.opacity)
  const matchedId = matchingIdMap[element.id] || element.id
  const layoutId = isPresent && isTransitioning && isContinuing ? matchedId : undefined
  const layout = isPresent && isTransitioning && isContinuing ? true : undefined

  const style = {
    ...commonStyle,
    ...(isTransitioning && !isContinuing ? states.style : {}),
    pointerEvents: !isPresent ? ('none' as const) : commonStyle.pointerEvents,
  }

  const initial = isTransitioning && !isContinuing ? states.initial : false

  const animate = isTransitioning
    ? (isContinuing ? { opacity: element.opacity } : states.animate)
    : { opacity: element.opacity, x: 0, y: 0, scale: 1 }

  const exitDuration = Math.max(0.15, durationSec * 0.3)
  const exit = {
    ...states.exit,
    transition: { duration: exitDuration, ease: EASE_IN_OUT },
  }

  let transition: any
  if (!isTransitioning) {
    transition = { layout: { duration: 0 }, default: { duration: 0 } }
  } else if (isContinuing) {
    transition = {
      layout: { duration: durationSec, ease },
      opacity: { duration: durationSec * 0.4, ease: 'easeInOut' },
    }
  } else {
    transition = {
      duration: durationSec * 0.5,
      ease: EASE_IN_OUT,
      delay,
    }
  }

  return (
    <motion.div
      ref={ref}
      layoutId={layoutId}
      layout={layout}
      className={`canvas-element ${element.type === 'line' ? 'canvas-element--line' : ''} ${isReadOnly ? 'canvas-element--readonly' : ''} ${isSelected ? 'selected' : ''} ${isMultiSelected ? 'multi-selected' : ''} ${element.locked ? 'locked' : ''}`}
      data-element-id={element.id}
      data-element-type={element.type}
      style={style}
      initial={initial}
      animate={animate}
      exit={exit}
      transition={transition}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onPointerDown={onPointerDown}
    >
      {element.pulseEffect && !isSelected && (
        <div className="ripple-ring" style={{ borderRadius: isCircle ? '50%' : undefined }} />
      )}
      {children}
    </motion.div>
  )
})
