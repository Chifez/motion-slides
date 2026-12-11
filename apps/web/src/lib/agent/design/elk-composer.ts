import type {
  ConnectionHandleId,
  LineContent,
  SceneElement,
  SectionContent,
  ShapeContent,
} from '@motionslides/shared'
import { resolveIconPathString } from '@/lib/generation/icon-resolver'
import type { ComposedSlide } from './composed-schema'
import type { DesignDirection } from './directions'
import { layoutDiagramWithElk, type DiagramLayoutRect } from '../tools/diagram-layout'

export interface CompileElkArchitectureInput {
  title: string
  nodes: ComposedSlide['nodes']
  edges: ComposedSlide['edges']
  sections?: ComposedSlide['sections']
  direction?: 'LR' | 'TB' | 'RL' | 'BT'
  bounds: DiagramLayoutRect
  theme: DesignDirection
  diagramGroupId: string
  enforceMinNodeSize?: boolean
}

const ICON_ELIGIBLE_SHAPES = new Set([
  'rectangle',
  'aws-icon',
  'gcp-icon',
  'icon',
  'server',
  'database',
  'cloud',
  'bucket',
  'queue',
])

const EXPLICIT_ICON_SHAPES = new Set(['aws-icon', 'gcp-icon', 'icon'])

function collectNodeLayerNames(nodes: ComposedSlide['nodes']): Set<string> {
  const layers = new Set<string>()
  for (const node of nodes) {
    if (node.layer) {
      layers.add(node.layer)
      for (const segment of node.layer.split('/').map(part => part.trim()).filter(Boolean)) {
        layers.add(segment)
      }
    }
    if (node.parentLayer) {
      layers.add(node.parentLayer)
      for (const segment of node.parentLayer.split('/').map(part => part.trim()).filter(Boolean)) {
        layers.add(segment)
      }
    }
    if (node.parentLayer && node.layer) {
      const normalized = [node.parentLayer, node.layer]
        .flatMap(part => part.split('/').map(seg => seg.trim()).filter(Boolean))
        .join(' / ')
      layers.add(normalized)
      layers.add(`${node.parentLayer}/${node.layer}`)
    }
  }
  return layers
}

/** Returns a subtle, theme-coherent semantic border color for a diagram node role. */
export function tierAccentBorder(
  node: { shapeType: string; label?: string; sublabel?: string; layer?: string },
  theme: DesignDirection,
): string {
  const shape = node.shapeType
  const text = `${node.label ?? ''} ${node.sublabel ?? ''} ${node.layer ?? ''}`

  if (shape === 'client' || shape === 'user') return theme.border
  if (shape === 'database' || shape === 'cylinder' || shape === 'bucket' || shape === 'document') return theme.ink
  if (shape === 'queue' || shape === 'diamond') return theme.muted
  if (shape === 'cloud') return theme.secondary

  if (/\b(client|user|browser|mobile|device|viewer)\b/i.test(text) && shape !== 'server') return theme.border
  if (/\b(edge|cdn|cloudfront|waf|dns|route53|gateway|ingress|load balancer|elb|alb)\b/i.test(text)) return theme.secondary
  if (/\b(queue|sqs|sns|kafka|kinesis|pubsub|event|stream|bus|broker|msk)\b/i.test(text)) return theme.muted
  if (/\b(db|database|rds|aurora|dynamo|dynamodb|postgres|mysql|redis|cache|evcache|cassandra|s3|bucket|storage|store|warehouse|bigquery|spanner|firestore)\b/i.test(text)) return theme.ink

  return theme.accent
}

function computeLabelFontSize(width: number, height: number): number {
  if (width >= 135 && height >= 64) return 16
  if (width >= 115 && height >= 56) return 15
  if (width >= 96 && height >= 48) return 14
  if (width >= 82 && height >= 42) return 13
  return 12
}

/** Validates diagram topology and compiles an Eraser-grade ELK diagram into a bounded slide box. */
export async function compileElkArchitectureElements(input: CompileElkArchitectureInput): Promise<SceneElement[]> {
  const { title, nodes, edges, sections = [], bounds, theme, diagramGroupId } = input
  const direction = input.direction ?? (nodes.length > 8 ? 'TB' : 'LR')

  if (nodes.length < 2 || edges.length === 0) {
    throw new Error(`Slide "${title}": provide native architecture content.`)
  }

  const nodeIds = new Set<string>()
  for (const node of nodes) {
    if (nodeIds.has(node.id)) {
      throw new Error(`Slide "${title}" contains duplicate element ID "${node.id}".`)
    }
    nodeIds.add(node.id)
  }

  const edgeKeys = new Set<string>()
  for (const edge of edges) {
    if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) {
      throw new Error(`Slide "${title}" has an edge ${edge.from} → ${edge.to} that does not reference existing node IDs.`)
    }
    if (edge.from === edge.to) {
      throw new Error(`Slide "${title}" has a self-referencing edge on "${edge.from}". Use two distinct nodes.`)
    }
    const edgeKey = `${edge.from}\u0000${edge.to}`
    if (edgeKeys.has(edgeKey)) {
      throw new Error(`Slide "${title}" contains duplicate edges from "${edge.from}" to "${edge.to}".`)
    }
    edgeKeys.add(edgeKey)
  }

  const nodeLayers = collectNodeLayerNames(nodes)
  const sectionLayers = sections.map(section => section.layer)
  if (new Set(sectionLayers).size !== sectionLayers.length) {
    throw new Error(`Slide "${title}" defines the same section layer more than once.`)
  }
  const unusedSection = sections.find(section => !nodeLayers.has(section.layer))
  if (unusedSection) {
    throw new Error(`Slide "${title}" defines section "${unusedSection.label}" but no node uses layer "${unusedSection.layer}".`)
  }

  const laidOut = await layoutDiagramWithElk({
    nodes: nodes.map(node => ({
      ...node,
      parentLayer: node.parentLayer,
    })),
    edges,
    sections,
    direction,
    bounds,
  })

  const elements: SceneElement[] = []

  laidOut.containers
    .sort((a, b) => b.width * b.height - a.width * a.height)
    .forEach((container, index) => {
      elements.push({
        id: container.id ?? `${diagramGroupId}-sec-${index}`,
        type: 'section',
        diagramGroupId,
        position: { x: Math.round(container.x), y: Math.round(container.y) },
        size: { width: Math.max(40, Math.round(container.width)), height: Math.max(40, Math.round(container.height)) },
        rotation: 0,
        opacity: 1,
        zIndex: container.layer.includes(' / ') ? 2 : 1,
        animation: 'fade-in',
        animationDelay: 0.05,
        content: {
          label: container.label,
          layer: container.layer,
          labelFontSize: 14,
          backgroundColor: theme.surface,
          borderColor: theme.border,
          borderStyle: 'dashed',
          borderWidth: 1,
          cornerRadius: 14,
        } satisfies SectionContent,
      })
    })

  nodes.forEach((node, index) => {
    const rect = laidOut.nodes.get(node.id)
    if (!rect) return
    const width = Math.round(rect.width)
    const height = Math.round(rect.height)
    const isExplicitIcon = EXPLICIT_ICON_SHAPES.has(node.shapeType)
    if (input.enforceMinNodeSize && !isExplicitIcon && (width < 72 || height < 38)) {
      throw new Error(`Slide "${title}": diagram nodes are too small (${width}x${height}). Use a focused subgraph on additional slides without inventing connections.`)
    }
    const candidateIcon = ICON_ELIGIBLE_SHAPES.has(node.shapeType)
      ? resolveIconPathString(node.label || node.sublabel || node.shapeType)
      : undefined
    const resolvedIcon = isExplicitIcon ? candidateIcon : undefined
    const stroke = isExplicitIcon ? 'transparent' : tierAccentBorder(node, theme)
    elements.push({
      id: node.id,
      type: 'shape',
      layer: node.layer,
      diagramGroupId,
      position: { x: Math.round(rect.x), y: Math.round(rect.y) },
      size: { width, height },
      rotation: 0,
      opacity: 1,
      zIndex: 4,
      animation: 'fade-in',
      animationDelay: 0.1 + index * 0.03,
      content: {
        shapeType: node.shapeType,
        label: node.label,
        sublabel: node.sublabel,
        ...(resolvedIcon ? { iconPath: resolvedIcon } : {}),
        layer: node.layer,
        fill: isExplicitIcon ? 'transparent' : theme.surface,
        stroke,
        strokeWidth: isExplicitIcon ? 0 : 1.5,
        textColor: theme.ink,
        labelFontSize: computeLabelFontSize(width, height),
        cornerRadius: 14,
        shadow: isExplicitIcon ? 'none' : 'sm',
      } satisfies ShapeContent,
    })
  })

  const startHandle: ConnectionHandleId =
    direction === 'TB' ? 'bottom'
      : direction === 'BT' ? 'top'
        : direction === 'RL' ? 'left'
          : 'right'
  const endHandle: ConnectionHandleId =
    direction === 'TB' ? 'top'
      : direction === 'BT' ? 'bottom'
        : direction === 'RL' ? 'right'
          : 'left'

  laidOut.edges.forEach(({ input: edge, points }, index) => {
    if (points.length < 2) return
    const minX = Math.min(...points.map(point => point.x))
    const minY = Math.min(...points.map(point => point.y))
    const maxX = Math.max(...points.map(point => point.x))
    const maxY = Math.max(...points.map(point => point.y))
    const spanX = Math.max(1, maxX - minX)
    const spanY = Math.max(1, maxY - minY)

    elements.push({
      id: `${diagramGroupId}-edge-${edge.from.length}-${edge.from}-${edge.to.length}-${edge.to}`,
      type: 'line',
      diagramGroupId,
      position: { x: Math.round(minX), y: Math.round(minY) },
      size: { width: Math.max(1, Math.round(spanX)), height: Math.max(1, Math.round(spanY)) },
      rotation: 0,
      opacity: 1,
      zIndex: 3,
      animation: 'draw',
      animationDelay: 0.16 + index * 0.04,
      content: {
        lineType: 'elbow',
        x1: (points[0].x - minX) / spanX,
        y1: (points[0].y - minY) / spanY,
        x2: (points.at(-1)!.x - minX) / spanX,
        y2: (points.at(-1)!.y - minY) / spanY,
        style: edge.style ?? 'solid',
        arrow: edge.arrow ?? 'end',
        color: theme.accent,
        strokeWidth: 1.5,
        label: edge.label,
        labelFontSize: 13,
        flowAnimation: edge.flowAnimation,
        flowSpeed: edge.flowSpeed,
        startConnection: { elementId: edge.from, handleId: startHandle },
        endConnection: { elementId: edge.to, handleId: endHandle },
        routedPoints: points,
      } satisfies LineContent,
    })
  })

  return elements
}
