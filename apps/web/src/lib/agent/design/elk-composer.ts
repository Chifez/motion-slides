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

/** Validates diagram topology and compiles an Eraser-grade ELK diagram into a bounded slide box. */
export async function compileElkArchitectureElements(input: CompileElkArchitectureInput): Promise<SceneElement[]> {
  const { title, nodes, edges, sections = [], bounds, theme, diagramGroupId } = input
  const direction = input.direction ?? 'LR'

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

  const nodeLayers = new Set(nodes.flatMap(node => (node.layer ? [node.layer] : [])))
  const sectionLayers = sections.map(section => section.layer)
  if (new Set(sectionLayers).size !== sectionLayers.length) {
    throw new Error(`Slide "${title}" defines the same section layer more than once.`)
  }
  const unusedSection = sections.find(section => !nodeLayers.has(section.layer))
  if (unusedSection) {
    throw new Error(`Slide "${title}" defines section "${unusedSection.label}" but no node uses layer "${unusedSection.layer}".`)
  }

  const laidOut = await layoutDiagramWithElk({
    nodes,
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
        zIndex: 1,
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
    const isExplicitIcon = node.shapeType === 'aws-icon' || node.shapeType === 'gcp-icon' || node.shapeType === 'icon'
    if (input.enforceMinNodeSize && !isExplicitIcon && (width < 110 || height < 64)) {
      throw new Error(`Slide "${title}": diagram nodes are too small. Use a focused subgraph on additional slides without inventing connections.`)
    }
    const resolvedIcon = isExplicitIcon
      ? resolveIconPathString(node.label || node.sublabel || node.shapeType)
      : undefined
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
        stroke: isExplicitIcon ? 'transparent' : theme.accent,
        strokeWidth: isExplicitIcon ? 0 : 1.5,
        textColor: theme.ink,
        labelFontSize: width < 130 ? 13 : 16,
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
