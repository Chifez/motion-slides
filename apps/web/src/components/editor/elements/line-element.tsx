import React, { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import type {
  LineContent,
  LineFlowAnimation,
  LineFlowSpeed,
  SceneElement,
} from '@motionslides/shared'
import { useMotionContext } from '@/context/motion-context'
import { usePermissions } from '@/context/permission-context'
import { useEditorStore } from '@/store/editor-store'
import { CODE_PHASE } from '@/lib/motion-engine'
import { useLineEditing } from '@/hooks/use-line-editing'
import { LineMarkers } from './line-markers'
import { LabelGroup } from './label-group'
import {
  toSafeNum,
  hasValidCoordinates,
  buildElbowPoints,
  getPathMidpoint,
  getLabelPosition,
  buildLinePath,
  buildRoundedPath,
} from './line-helpers'

interface Props {
  element: SceneElement
  isSelected?: boolean
}

const FLOW_PERIOD_MS: Record<LineFlowSpeed, number> = {
  slow: 2000,
  normal: 1000,
  fast: 500,
}

function buildRoutedPath(content: LineContent, element: SceneElement, radius = 6): string | null {
  if (!content.routedPoints || content.routedPoints.length < 2) return null
  const points = content.routedPoints.map(point => ({
    x: point.x - element.position.x,
    y: point.y - element.position.y,
  }))
  let path = `M ${points[0].x} ${points[0].y}`
  for (let index = 1; index < points.length - 1; index++) {
    const previous = points[index - 1]
    const current = points[index]
    const next = points[index + 1]
    const incomingLength = Math.hypot(current.x - previous.x, current.y - previous.y)
    const outgoingLength = Math.hypot(next.x - current.x, next.y - current.y)
    const corner = Math.min(radius, incomingLength / 2, outgoingLength / 2)
    if (corner <= 0) {
      path += ` L ${current.x} ${current.y}`
      continue
    }
    const before = {
      x: current.x - ((current.x - previous.x) / incomingLength) * corner,
      y: current.y - ((current.y - previous.y) / incomingLength) * corner,
    }
    const after = {
      x: current.x + ((next.x - current.x) / outgoingLength) * corner,
      y: current.y + ((next.y - current.y) / outgoingLength) * corner,
    }
    path += ` L ${before.x} ${before.y} Q ${current.x} ${current.y} ${after.x} ${after.y}`
  }
  const end = points.at(-1)!
  return `${path} L ${end.x} ${end.y}`
}

interface AnimatedConnectorPathProps {
  d: string
  color: string
  strokeWidth: number
  style?: 'solid' | 'dashed' | 'dotted'
  markerEnd?: string
  markerStart?: string
  flowAnimation?: LineFlowAnimation
  flowSpeed?: LineFlowSpeed
  isTransitioning: boolean
  transition: Record<string, unknown>
}

function AnimatedConnectorPath({
  d,
  color,
  strokeWidth,
  style,
  markerEnd,
  markerStart,
  flowAnimation = 'none',
  flowSpeed = 'normal',
  isTransitioning,
  transition,
}: AnimatedConnectorPathProps) {
  const pathRef = useRef<SVGPathElement>(null)
  const haloRef = useRef<SVGCircleElement>(null)
  const orbRef = useRef<SVGCircleElement>(null)

  const isDashFlow =
    flowAnimation === 'forward' ||
    flowAnimation === 'reverse' ||
    flowAnimation === 'dash-and-packet'
  const hasPacket = flowAnimation === 'packet' || flowAnimation === 'dash-and-packet'
  const isReverse = flowAnimation === 'reverse'

  const dashPeriod = style === 'dotted' ? 8 : 16
  const strokeDasharray = isDashFlow
    ? style === 'dotted'
      ? '2 6'
      : '10 6'
    : style === 'dashed'
      ? '8 5'
      : style === 'dotted'
        ? '2 4'
        : undefined

  useEffect(() => {
    const pathEl = pathRef.current
    if (!pathEl || flowAnimation === 'none') {
      if (pathEl) pathEl.style.strokeDashoffset = ''
      return
    }

    const periodMs = FLOW_PERIOD_MS[flowSpeed] ?? FLOW_PERIOD_MS.normal
    const dashShift = dashPeriod * 3
    let rafId = 0

    const updateFrame = () => {
      const now = performance.now()
      const progress = (now % periodMs) / periodMs

      if (isDashFlow && pathRef.current) {
        const offset = (isReverse ? 1 : -1) * progress * dashShift
        pathRef.current.style.strokeDashoffset = `${offset}`
      }

      if (hasPacket && pathRef.current) {
        try {
          const totalLen = pathRef.current.getTotalLength()
          if (totalLen > 0) {
            const pt = pathRef.current.getPointAtLength(progress * totalLen)
            if (haloRef.current) {
              haloRef.current.setAttribute('cx', `${pt.x}`)
              haloRef.current.setAttribute('cy', `${pt.y}`)
            }
            if (orbRef.current) {
              orbRef.current.setAttribute('cx', `${pt.x}`)
              orbRef.current.setAttribute('cy', `${pt.y}`)
            }
          }
        } catch {
          // Ignore transient invalid path geometry during intermediate renders
        }
      }

      rafId = requestAnimationFrame(updateFrame)
    }

    updateFrame()
    return () => {
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [flowAnimation, flowSpeed, dashPeriod, isDashFlow, hasPacket, isReverse, d])

  return (
    <>
      {isTransitioning ? (
        <motion.path
          ref={pathRef}
          d={d}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={strokeDasharray}
          strokeLinecap="round"
          strokeLinejoin="round"
          markerEnd={markerEnd}
          markerStart={markerStart}
          animate={{ d, stroke: color, strokeWidth }}
          transition={transition}
        />
      ) : (
        <path
          ref={pathRef}
          d={d}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={strokeDasharray}
          strokeLinecap="round"
          strokeLinejoin="round"
          markerEnd={markerEnd}
          markerStart={markerStart}
        />
      )}
      {hasPacket && (
        <g style={{ pointerEvents: 'none' }}>
          <circle
            ref={haloRef}
            r={Math.max(5.5, strokeWidth * 2.6)}
            fill={color}
            opacity={0.28}
          />
          <circle
            ref={orbRef}
            r={Math.max(2.8, strokeWidth * 1.35)}
            fill="#ffffff"
            stroke={color}
            strokeWidth={1.5}
          />
        </g>
      )}
    </>
  )
}

function ConnectorHighlightHalo({
  d,
  strokeWidth,
  mode,
}: {
  d: string
  strokeWidth: number
  mode: 'hover' | 'selected'
}) {
  if (mode === 'selected') {
    return (
      <g style={{ pointerEvents: 'none' }}>
        <path
          d={d}
          fill="none"
          stroke="rgba(59, 130, 246, 0.28)"
          strokeWidth={strokeWidth + 10}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={d}
          fill="none"
          stroke="rgba(24, 160, 251, 0.78)"
          strokeWidth={strokeWidth + 4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    )
  }

  return (
    <path
      d={d}
      fill="none"
      stroke="rgba(24, 160, 251, 0.45)"
      strokeWidth={strokeWidth + 8}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ pointerEvents: 'none' }}
    />
  )
}

export function LineElement({ element, isSelected }: Props) {
  const content = element.content as LineContent
  const { isTransitioning, durationSec, isTimelinePreview } = useMotionContext()
  const { isReadOnly } = usePermissions()
  const isPresenting = useEditorStore((s) => s.isPresenting)
  const [isHovered, setIsHovered] = useState(false)
  const EASE_IN_OUT: [number, number, number, number] = [0.37, 0, 0.63, 1]

  const { isEditing, inputRef, handleBlur, handleKeyDown } = useLineEditing(element.id, content)

  if (!hasValidCoordinates(content) && !content.customPath && !content.routedPoints?.length) {
    return (
      <div className="absolute inset-0 flex items-center justify-center opacity-0">
      </div>
    )
  }

  const isInteractive =
    !isReadOnly &&
    !isPresenting &&
    !isTimelinePreview &&
    !isTransitioning &&
    element.id !== 'temp-conn-line'
  const highlightMode: 'selected' | 'hover' | null = !isInteractive
    ? null
    : isSelected
      ? 'selected'
      : isHovered && !element.locked
        ? 'hover'
        : null

  const pathTransition = isTransitioning
    ? {
        d: { duration: durationSec, ease: EASE_IN_OUT },
        stroke: { duration: durationSec * 0.6, ease: EASE_IN_OUT },
        strokeWidth: { duration: durationSec, ease: EASE_IN_OUT },
      }
    : { duration: 0 }

  const w = element.size.width
  const h = element.size.height

  const uniqueColors = Array.from(new Set([
    content.color,
    ...(content.branches?.map(b => b.color).filter(Boolean) as string[] || [])
  ]))

  const sanitizeId = (c: string) => c.replace(/[^a-zA-Z0-9]/g, '')
  const isFork = content.lineType === 'branching'
  const mainD = buildRoutedPath(content, element) || content.customPath || buildLinePath(w, h, { ...content, branches: undefined })
  const labelPos = getLabelPosition(w, h, content)

  return (
    <svg
      viewBox={`-50 -50 ${w + 100} ${h + 100}`}
      style={{
        position: 'absolute',
        left: -50,
        top: -50,
        width: w + 100,
        height: h + 100,
        overflow: 'visible',
        pointerEvents: 'none',
      }}
    >
      <LineMarkers uniqueColors={uniqueColors} sanitizeId={sanitizeId} />

      {!isFork && (
        <>
          <path
            d={mainD}
            fill="none"
            stroke="transparent"
            strokeWidth={Math.max(24, content.strokeWidth * 4)}
            style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
            onPointerEnter={isInteractive && !element.locked ? () => setIsHovered(true) : undefined}
            onPointerLeave={isInteractive ? () => setIsHovered(false) : undefined}
          />
          {highlightMode && (
            <ConnectorHighlightHalo
              d={mainD}
              strokeWidth={content.strokeWidth}
              mode={highlightMode}
            />
          )}
          <AnimatedConnectorPath
            d={mainD}
            color={content.color}
            strokeWidth={content.strokeWidth}
            style={content.style}
            markerEnd={content.arrow !== 'none' ? `url(#arrow-end-${sanitizeId(content.color)})` : undefined}
            markerStart={content.arrow === 'both' ? `url(#arrow-start-${sanitizeId(content.color)})` : undefined}
            flowAnimation={content.flowAnimation}
            flowSpeed={content.flowSpeed}
            isTransitioning={isTransitioning}
            transition={pathTransition}
          />
          {isEditing ? (
            <foreignObject
              x={labelPos.x - 60}
              y={labelPos.y - 15}
              width={120}
              height={30}
              style={{ overflow: 'visible' }}
            >
              <input
                ref={inputRef}
                defaultValue={content.label ?? ''}
                onBlur={handleBlur}
                onKeyDown={handleKeyDown}
                onClick={e => e.stopPropagation()}
                onMouseDown={e => e.stopPropagation()}
                onPointerDown={e => e.stopPropagation()}
                style={{
                  width: '100%',
                  fontSize: 10,
                  color: '#fff',
                  background: '#1a1a1a',
                  border: '1px solid #3b82f6',
                  borderRadius: 4,
                  padding: '2px 4px',
                  textAlign: 'center',
                  outline: 'none',
                  pointerEvents: 'auto',
                }}
              />
            </foreignObject>
          ) : (
            content.label && (
              <LabelGroup
                text={content.label}
                x={labelPos.x}
                y={labelPos.y}
                fontSize={content.labelFontSize || 10}
              />
            )
          )}
        </>
      )}

      {isFork && content.branches?.map((b, i) => {
        const bx = toSafeNum(b.x) * w
        const by = toSafeNum(b.y) * h
        const x1 = toSafeNum(content.x1) * w
        const y1 = toSafeNum(content.y1) * h

        const branchContent: LineContent = {
          ...content,
          startConnection: content.startConnection,
          endConnection: b.connection
        }
        const branchPoints = buildElbowPoints(x1, y1, bx, by, branchContent)
        const branchD = buildRoundedPath(branchPoints, 16)

        const branchColor = b.color || content.color
        const branchStyle = b.style || content.style
        const hasArrow = b.arrow === 'end' || (b.arrow === undefined && content.arrow !== 'none')
        const branchFlow = b.flowAnimation ?? content.flowAnimation
        const branchSpeed = b.flowSpeed ?? content.flowSpeed

        const branchMid = getPathMidpoint(branchPoints)
        const lx = branchMid.x
        const ly = branchMid.y

        return (
          <React.Fragment key={b.id ?? i}>
            <path
              d={branchD}
              fill="none"
              stroke="transparent"
              strokeWidth={Math.max(24, content.strokeWidth * 4)}
              style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
              onPointerEnter={isInteractive && !element.locked ? () => setIsHovered(true) : undefined}
              onPointerLeave={isInteractive ? () => setIsHovered(false) : undefined}
            />
            {highlightMode && (
              <ConnectorHighlightHalo
                d={branchD}
                strokeWidth={content.strokeWidth}
                mode={highlightMode}
              />
            )}
            <AnimatedConnectorPath
              d={branchD}
              color={branchColor}
              strokeWidth={content.strokeWidth}
              style={branchStyle}
              markerEnd={hasArrow ? `url(#arrow-end-${sanitizeId(branchColor)})` : undefined}
              flowAnimation={branchFlow}
              flowSpeed={branchSpeed}
              isTransitioning={isTransitioning}
              transition={pathTransition}
            />
            {b.label && (
              <LabelGroup
                text={b.label}
                x={lx}
                y={ly}
                fontSize={b.labelFontSize || content.labelFontSize || 10}
              />
            )}
          </React.Fragment>
        )
      })}
    </svg>
  )
}

export { CODE_PHASE }
