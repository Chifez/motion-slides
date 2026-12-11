import { useRef, useEffect } from 'react'
import { motion, type Transition } from 'framer-motion'
import type { ShapeContent } from '@motionslides/shared'
import { UI_ICON_PATHS, type UiIconId } from '@/lib/generation/ui-icons'
import { useMotionContext } from '@/context/motion-context'
import { useEditorStore } from '@/store/editor-store'

interface Props { content: ShapeContent; elementId: string; isSurface?: boolean }

interface ShapeProps {
  fill: string
  stroke: string
  transition: object
  iconPath?: string
  cornerRadius?: number
}

function RectangleShape({ fill, stroke, transition }: ShapeProps) {
  return (
    <motion.rect
      x="1" y="1" width="98" height="98"
      animate={{ fill, stroke }}
      transition={transition}
      strokeWidth="2"
    />
  )
}

function RoundedRectangleShape({ fill, stroke, transition, cornerRadius }: ShapeProps) {
  return (
    <motion.rect
      x="1" y="1" width="98" height="98" rx={Math.max(0, Math.min(40, cornerRadius ?? 12))}
      animate={{ fill, stroke }}
      transition={transition}
      strokeWidth="2"
    />
  )
}

function CircleShape({ fill, stroke, transition }: ShapeProps) {
  return (
    <motion.circle
      cx="50" cy="50" r="48"
      animate={{ fill, stroke }}
      transition={transition}
      strokeWidth="2"
    />
  )
}

function CylinderShape({ fill, stroke, transition }: ShapeProps) {
  return (
    <>
      <motion.ellipse cx="50" cy="15" rx="48" ry="12" animate={{ fill, stroke }} transition={transition} strokeWidth="2" />
      <motion.rect x="2" y="15" width="96" height="70" animate={{ fill }} transition={transition} stroke="none" />
      <motion.path d="M2 15 L2 85 A48 12 0 0 0 98 85 L98 15" fill="none" animate={{ stroke }} transition={transition} strokeWidth="2" />
      <motion.ellipse cx="50" cy="85" rx="48" ry="12" animate={{ fill, stroke }} transition={transition} strokeWidth="2" />
    </>
  )
}

function HexagonShape({ fill, stroke, transition }: ShapeProps) {
  return (
    <motion.polygon
      points="50,2 95,25 95,75 50,98 5,75 5,25"
      animate={{ fill, stroke }}
      transition={transition}
      strokeWidth="2"
    />
  )
}

function DatabaseShape({ fill, stroke, transition }: ShapeProps) {
  return (
    <>
      <motion.ellipse cx="50" cy="20" rx="40" ry="12" animate={{ fill, stroke }} transition={transition} strokeWidth="2" />
      <motion.rect x="10" y="20" width="80" height="60" animate={{ fill }} transition={transition} stroke="none" />
      <motion.ellipse cx="50" cy="80" rx="40" ry="12" animate={{ fill, stroke }} transition={transition} strokeWidth="2" />
      <motion.line x1="10" y1="20" x2="10" y2="80" animate={{ stroke }} transition={transition} strokeWidth="2" />
      <motion.line x1="90" y1="20" x2="90" y2="80" animate={{ stroke }} transition={transition} strokeWidth="2" />
    </>
  )
}

function ServerShape({ fill, stroke, transition }: ShapeProps) {
  return (
    <>
      <motion.rect x="8" y="10" width="84" height="22" rx="3" animate={{ fill, stroke }} transition={transition} strokeWidth="2" />
      <motion.rect x="8" y="39" width="84" height="22" rx="3" animate={{ fill, stroke }} transition={transition} strokeWidth="2" />
      <motion.rect x="8" y="68" width="84" height="22" rx="3" animate={{ fill, stroke }} transition={transition} strokeWidth="2" />
      <motion.circle cx="80" cy="21" r="4" animate={{ fill: stroke }} transition={transition} />
      <motion.circle cx="80" cy="50" r="4" animate={{ fill: stroke }} transition={transition} />
      <motion.circle cx="80" cy="79" r="4" animate={{ fill: stroke }} transition={transition} />
    </>
  )
}

function CloudShape({ fill, stroke, transition }: ShapeProps) {
  return (
    <motion.path
      d="M25 70 Q10 70 10 55 Q10 42 22 40 Q20 20 40 18 Q55 10 68 25 Q80 18 88 30 Q100 30 95 45 Q98 58 85 65 Q82 72 70 72 Z"
      animate={{ fill, stroke }}
      transition={transition}
      strokeWidth="2"
      transform="scale(0.95) translate(3,3)"
    />
  )
}

function ClientShape({ fill, stroke, transition }: ShapeProps) {
  return (
    <>
      <motion.rect x="10" y="8" width="80" height="55" rx="4" animate={{ fill, stroke }} transition={transition} strokeWidth="2" />
      <motion.rect x="30" y="63" width="40" height="8" animate={{ fill, stroke }} transition={transition} strokeWidth="2" />
      <motion.rect x="20" y="71" width="60" height="5" rx="2" animate={{ fill, stroke }} transition={transition} strokeWidth="2" />
      <motion.rect x="15" y="14" width="70" height="42" rx="2" animate={{ fill: stroke }} transition={transition} fillOpacity="0.15" />
    </>
  )
}

function DiamondShape({ fill, stroke, transition }: ShapeProps) {
  return (
    <motion.polygon
      points="50,5 95,50 50,95 5,50"
      animate={{ fill, stroke }}
      transition={transition}
      strokeWidth="2"
    />
  )
}

function UserShape({ fill, stroke, transition }: ShapeProps) {
  return (
    <>
      <motion.circle cx="50" cy="28" r="18" animate={{ fill, stroke }} transition={transition} strokeWidth="2" />
      <motion.path d="M15 90 Q15 60 50 60 Q85 60 85 90" animate={{ fill, stroke }} transition={transition} strokeWidth="2" strokeLinecap="round" />
    </>
  )
}

function BucketShape({ fill, stroke, transition }: ShapeProps) {
  return (
    <>
      <motion.path d="M20 30 L30 80 L70 80 L80 30 Z" animate={{ fill, stroke }} transition={transition} strokeWidth="2" />
      <motion.ellipse cx="50" cy="30" rx="30" ry="10" animate={{ fill, stroke }} transition={transition} strokeWidth="2" />
    </>
  )
}

function QueueShape({ fill, stroke, transition }: ShapeProps) {
  return (
    <>
      <motion.rect x="6" y="30" width="56" height="22" rx="4" animate={{ fill, stroke }} transition={transition} strokeWidth="2" />
      <motion.path d="M62 38 L78 41 L62 52" animate={{ fill, stroke }} transition={transition} strokeWidth="2" strokeLinejoin="round" />
      <motion.line x1="20" y1="38" x2="48" y2="38" animate={{ stroke }} transition={transition} strokeWidth="2" strokeLinecap="round" />
      <motion.line x1="20" y1="44" x2="48" y2="44" animate={{ stroke }} transition={transition} strokeWidth="2" strokeLinecap="round" />
    </>
  )
}

function DocumentShape({ fill, stroke, transition }: ShapeProps) {
  return (
    <>
      <motion.path d="M15 5 L75 5 L75 75 Q50 90 15 75 Z" animate={{ fill, stroke }} transition={transition} strokeWidth="2" />
      <motion.path d="M15 75 Q35 88 75 75" fill="none" animate={{ stroke }} transition={transition} strokeWidth="2" />
      <motion.line x1="25" y1="25" x2="65" y2="25" animate={{ stroke }} transition={transition} strokeWidth="1.5" strokeLinecap="round" />
      <motion.line x1="25" y1="38" x2="65" y2="38" animate={{ stroke }} transition={transition} strokeWidth="1.5" strokeLinecap="round" />
      <motion.line x1="25" y1="51" x2="50" y2="51" animate={{ stroke }} transition={transition} strokeWidth="1.5" strokeLinecap="round" />
    </>
  )
}

function AwsIconShape({ iconPath }: ShapeProps) {
  const actualPath = iconPath
  if (!actualPath || typeof actualPath !== 'string') return null
  const cleanPath = actualPath.startsWith('/') ? actualPath.slice(1) : actualPath
  return (
    <foreignObject x="0" y="0" width="100" height="100">
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <img
          src={`/${cleanPath}`}
          alt="Icon"
          style={{ maxWidth: '90%', maxHeight: '90%', objectFit: 'contain', pointerEvents: 'none' }}
        />
      </div>
    </foreignObject>
  )
}

const shapeMap: Record<string, React.ComponentType<ShapeProps>> = {
  rectangle: RectangleShape,
  'rounded-rectangle': RoundedRectangleShape,
  circle: CircleShape,
  cylinder: CylinderShape,
  hexagon: HexagonShape,
  database: DatabaseShape, server: ServerShape,
  cloud: CloudShape, client: ClientShape, diamond: DiamondShape,
  user: UserShape, bucket: BucketShape, queue: QueueShape, document: DocumentShape,
  'aws-icon': AwsIconShape,
  'gcp-icon': AwsIconShape,
  icon: AwsIconShape,
}

export function ShapeElement({ content, elementId, isSurface = false }: Props) {
  const { isTransitioning, durationSec } = useMotionContext()
  const colorTransition: Transition = isTransitioning ? { duration: durationSec, ease: [0.37, 0, 0.63, 1] } : { duration: 0 }
  const ShapeSVG = shapeMap[content.shapeType] || RectangleShape

  const isEditingId = useEditorStore(state => state.isEditingId)
  const setEditingId = useEditorStore(state => state.setEditingId)
  const updateElement = useEditorStore(state => state.updateElement)

  const isEditing = isEditingId === elementId
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [isEditing])

  const handleBlur = () => {
    if (inputRef.current) {
      updateElement(elementId, {
        content: { ...content, label: inputRef.current.value }
      })
    }
    setEditingId(null)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      inputRef.current?.blur()
    }
    if (e.key === 'Escape') {
      setEditingId(null)
    }
  }

  const isIcon = content.shapeType === 'aws-icon' || content.shapeType === 'gcp-icon' || content.shapeType === 'icon'
  const shapeFill = content.fill || (content as any).backgroundColor || (isIcon ? 'transparent' : 'rgba(59, 130, 246, 0.25)')
  const shapeStroke = content.stroke || (content as any).borderColor || (isIcon ? 'transparent' : '#60a5fa')
  const shadowByWeight: Record<NonNullable<ShapeContent['shadow']>, string> = {
    none: 'none',
    sm: '0 6px 16px rgba(0,0,0,0.18)',
    md: '0 14px 30px rgba(0,0,0,0.28)',
    lg: '0 24px 56px rgba(0,0,0,0.38)',
    glow: `0 0 34px ${content.accentColor ?? shapeStroke}38`,
  }
  const accentColor = content.accentColor ?? shapeStroke

  // Composition surfaces and icon badges render crisp CSS borders, gradients, shadows, and accent strips.
  // Diagram symbols retain their existing SVG aspect ratio and anchored geometry.
  const uiIconPaths = content.uiIcon ? UI_ICON_PATHS[content.uiIcon as UiIconId] : undefined
  if (uiIconPaths) {
    const iconColor = content.textColor ?? shapeStroke
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: shapeFill,
          borderRadius: content.cornerRadius ?? 10,
          border: content.strokeWidth ? `${content.strokeWidth}px solid ${shapeStroke}` : undefined,
          boxShadow: shadowByWeight[content.shadow ?? 'none'],
          boxSizing: 'border-box',
        }}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke={iconColor} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" style={{ width: '56%', height: '56%' }}>
          {uiIconPaths.map((d, i) => <path key={i} d={d} />)}
        </svg>
      </div>
    )
  }

  if (isSurface && !content.label && ['rectangle', 'rounded-rectangle'].includes(content.shapeType)) {
    const isGradientFill = shapeFill.includes('gradient(')
    const accentInset = accentColor
    return (
      <motion.div
        initial={false}
        animate={isGradientFill ? { borderColor: shapeStroke } : { backgroundColor: shapeFill, borderColor: shapeStroke }}
        transition={colorTransition}
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          ...(isGradientFill ? { background: shapeFill } : {}),
          borderRadius: content.cornerRadius ?? 0,
          borderStyle: content.strokeWidth ? 'solid' : 'none',
          borderWidth: content.strokeWidth ?? 0,
          boxSizing: 'border-box',
          backdropFilter: content.glass ? `blur(${content.backdropBlur ?? 12}px) saturate(135%)` : undefined,
          WebkitBackdropFilter: content.glass ? `blur(${content.backdropBlur ?? 12}px) saturate(135%)` : undefined,
          boxShadow: content.glass
            ? `inset 0 1px 1px rgba(255,255,255,0.14), ${shadowByWeight[content.shadow ?? 'sm']}`
            : shadowByWeight[content.shadow ?? 'none'],
          overflow: 'hidden',
        }}
      >
        {content.accentBar === 'left' ? (
          <span aria-hidden="true" style={{ position: 'absolute', inset: '0 auto 0 0', width: 4, background: accentInset }} />
        ) : null}
        {content.accentBar === 'top' ? (
          <span aria-hidden="true" style={{ position: 'absolute', inset: '0 0 auto 0', height: 4, background: accentInset }} />
        ) : null}
      </motion.div>
    )
  }

  if (!isSurface && !isIcon && !content.isCluster && ['rectangle', 'rounded-rectangle'].includes(content.shapeType) && content.label) {
    const isGradientFill = shapeFill.includes('gradient(')
    const cardRadius = content.cornerRadius ?? (content.shapeType === 'rounded-rectangle' ? 12 : 8)
    const borderWidth = content.strokeWidth ?? 1.5
    return (
      <motion.div
        initial={false}
        animate={isGradientFill ? { borderColor: shapeStroke } : { backgroundColor: shapeFill, borderColor: shapeStroke }}
        transition={colorTransition}
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '6px 10px',
          ...(isGradientFill ? { background: shapeFill } : {}),
          borderRadius: cardRadius,
          borderStyle: borderWidth > 0 ? 'solid' : 'none',
          borderWidth,
          boxSizing: 'border-box',
          backdropFilter: content.glass ? `blur(${content.backdropBlur ?? 12}px) saturate(135%)` : undefined,
          WebkitBackdropFilter: content.glass ? `blur(${content.backdropBlur ?? 12}px) saturate(135%)` : undefined,
          boxShadow: content.glass
            ? `inset 0 1px 1px rgba(255,255,255,0.15), ${shadowByWeight[content.shadow ?? 'sm']}`
            : shadowByWeight[content.shadow ?? 'none'],
          overflow: 'hidden',
        }}
      >
        {content.accentBar === 'left' ? (
          <span aria-hidden="true" style={{ position: 'absolute', inset: '0 auto 0 0', width: 3, background: accentColor, zIndex: 2 }} />
        ) : null}
        {content.accentBar === 'top' ? (
          <span aria-hidden="true" style={{ position: 'absolute', inset: '0 0 auto 0', height: 3, background: accentColor, zIndex: 2 }} />
        ) : null}
        {isEditing ? (
          <input
            ref={inputRef}
            defaultValue={content.label ?? ''}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            onClick={e => e.stopPropagation()}
            style={{
              fontSize: 11,
              color: '#fff',
              background: 'var(--ms-bg-elevated, #222)',
              border: '1px solid var(--ms-border, #444)',
              borderRadius: 4,
              padding: '2px 4px',
              width: '85%',
              textAlign: 'center',
              outline: 'none',
            }}
          />
        ) : (
          <span style={{ fontSize: content.labelFontSize ?? 13, color: content.textColor ?? '#ffffff', fontWeight: 600, textAlign: 'center', userSelect: 'none', lineHeight: 1.25 }}>
            {content.label}
            {content.sublabel && <span style={{ display: 'block', fontSize: Math.max(11, (content.labelFontSize ?? 13) - 2), fontWeight: 400, opacity: 0.8 }}>{content.sublabel}</span>}
          </span>
        )}
      </motion.div>
    )
  }

  return (
    <div style={{
      width: '100%',
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: content.label ? 4 : 0,
      position: 'relative',
      borderRadius: content.cornerRadius ?? (content.shapeType === 'rounded-rectangle' ? 12 : undefined),
      backdropFilter: content.glass ? `blur(${content.backdropBlur ?? 12}px) saturate(135%)` : undefined,
      WebkitBackdropFilter: content.glass ? `blur(${content.backdropBlur ?? 12}px) saturate(135%)` : undefined,
      boxShadow: content.glass
        ? `inset 0 1px 1px rgba(255,255,255,0.15), ${shadowByWeight[content.shadow ?? 'md']}`
        : shadowByWeight[content.shadow ?? 'none'],
      overflow: content.accentBar && content.accentBar !== 'none' ? 'hidden' : undefined,
    }}>
      {content.accentBar === 'left' ? (
        <span aria-hidden="true" style={{ position: 'absolute', inset: '0 auto 0 0', width: 3, background: accentColor, zIndex: 2 }} />
      ) : null}
      {content.accentBar === 'top' ? (
        <span aria-hidden="true" style={{ position: 'absolute', inset: '0 0 auto 0', height: 3, background: accentColor, zIndex: 2 }} />
      ) : null}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio={content.shapeType === 'rectangle' ? 'none' : 'xMidYMid meet'}
        style={{ flex: 1, overflow: 'hidden', display: 'block', width: '100%', height: '100%' }}
      >
        <ClusterWrapper content={content} transition={colorTransition}>
          <ShapeSVG fill={shapeFill} stroke={shapeStroke} transition={colorTransition} iconPath={content.iconPath} cornerRadius={content.cornerRadius} />
        </ClusterWrapper>
      </svg>
      {isEditing ? (
        <input
          ref={inputRef}
          defaultValue={content.label ?? ''}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          onClick={e => e.stopPropagation()}
          style={{
            fontSize: 11,
            color: '#fff',
            background: 'var(--ms-bg-elevated, #222)',
            border: '1px solid var(--ms-border, #444)',
            borderRadius: 4,
            padding: '2px 4px',
            width: '85%',
            textAlign: 'center',
            outline: 'none',
          }}
        />
      ) : (
        content.label && (
          <span style={{ fontSize: content.labelFontSize ?? 11, color: content.textColor ?? '#ffffff', fontWeight: 600, textAlign: 'center', userSelect: 'none', lineHeight: 1.25 }}>
            {content.label}
            {content.sublabel && <span style={{ display: 'block', fontSize: Math.max(11, (content.labelFontSize ?? 13) - 2), fontWeight: 400, opacity: 0.8 }}>{content.sublabel}</span>}
          </span>
        )
      )}
    </div>
  )
}

function ClusterWrapper({ children, content, transition }: { children: React.ReactNode, content: ShapeContent, transition: any }) {
  if (!content.isCluster) return <>{children}</>
  
  const count = Math.min(content.clusterCount || 3, 3)
  const offset = 6
  const dir = content.stackDirection || 'right'
  
  return (
    <>
      {Array.from({ length: count - 1 }, (_, i) => {
        const d = count - 1 - i
        const dx = dir === 'right' ? d * offset : 0
        const dy = dir === 'down' ? d * offset : 0
        
        return (
          <g key={i} transform={`translate(${dx}, ${dy})`} opacity={0.3 + i * 0.2}>
            {children}
          </g>
        )
      })}
      <g transform="translate(0,0)">
        {children}
      </g>
      {content.clusterCount && content.clusterCount > 1 && (
         <g transform="translate(85, 15)">
            <circle r="12" fill="var(--ms-accent, #3b82f6)" />
            <text textAnchor="middle" dy=".3em" fontSize="10" fill="white" fontWeight="bold">
               {content.clusterCount > 6 ? '7+' : `x${content.clusterCount}`}
            </text>
         </g>
      )}
    </>
  )
}
