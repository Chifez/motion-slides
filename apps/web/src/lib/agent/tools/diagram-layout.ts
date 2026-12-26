import type { ElkExtendedEdge, ElkNode, ElkPoint, ElkPort } from 'elkjs/lib/elk-api'
import type { LineFlowAnimation, LineFlowSpeed, SectionContent, ShapeType } from '@motionslides/shared'
import { getElkLayoutEngine } from './elk-runtime'

export interface ElkNodeLayoutInput {
  id: string
  label?: string
  sublabel?: string
  shapeType: ShapeType
  iconPath?: string
  layer?: string
  parentLayer?: string
  fill?: string
  stroke?: string
}

export interface ElkEdgeLayoutInput {
  id?: string
  from: string
  to: string
  label?: string
  style?: 'solid' | 'dashed' | 'dotted'
  color?: string
  strokeWidth?: number
  arrow?: 'none' | 'end' | 'both'
  flowAnimation?: LineFlowAnimation
  flowSpeed?: LineFlowSpeed
}

export interface DiagramSectionInput {
  id?: string
  label: string
  layer?: string
  backgroundColor?: string
  borderColor?: string
  borderStyle?: SectionContent['borderStyle']
  borderWidth?: number
  cornerRadius?: number
}

export interface DiagramLayoutRect {
  x: number
  y: number
  width: number
  height: number
}

export interface DiagramLayoutResult {
  nodes: Map<string, DiagramLayoutRect>
  containers: Array<DiagramLayoutRect & {
    layer: string
    label: string
    id?: string
    backgroundColor?: string
    borderColor?: string
    borderStyle?: SectionContent['borderStyle']
    borderWidth?: number
    cornerRadius?: number
  }>
  edges: Array<{ input: ElkEdgeLayoutInput; points: ElkPoint[] }>
  scale: number
}

const LAYER_PREFIX = '__layer__:'

export function estimateNodeDimensions(node: ElkNodeLayoutInput): { width: number; height: number } {
  const isIcon = node.shapeType === 'aws-icon' || node.shapeType === 'gcp-icon' || node.shapeType === 'icon'
  if (isIcon && !node.label) return { width: 64, height: 64 }
  const maxChars = Math.max(node.label?.length ?? 0, node.sublabel?.length ?? 0)
  return {
    width: Math.min(240, Math.max(130, Math.round(maxChars * 8.5 + 48))),
    height: node.sublabel ? 84 : 68,
  }
}

function layerSegments(layer?: string, parentLayer?: string): string[] {
  const path = [parentLayer, layer].filter(Boolean).join('/')
  return path.split('/').map(value => value.trim()).filter(Boolean)
}

function graphDirection(direction: 'LR' | 'TB' | 'RL' | 'BT') {
  if (direction === 'TB') return 'DOWN'
  if (direction === 'BT') return 'UP'
  if (direction === 'RL') return 'LEFT'
  return 'RIGHT'
}

function makePorts(nodeId: string, incoming: number, outgoing: number, vertical: boolean): ElkPort[] {
  const ports: ElkPort[] = []
  for (let index = 0; index < incoming; index++) {
    ports.push({
      id: `${nodeId}::in::${index}`,
      width: 1,
      height: 1,
      layoutOptions: { 'elk.port.side': vertical ? 'NORTH' : 'WEST', 'elk.port.index': String(index) },
    })
  }
  for (let index = 0; index < outgoing; index++) {
    ports.push({
      id: `${nodeId}::out::${index}`,
      width: 1,
      height: 1,
      layoutOptions: { 'elk.port.side': vertical ? 'SOUTH' : 'EAST', 'elk.port.index': String(index) },
    })
  }
  return ports
}

function ensureLayer(root: ElkNode, path: string[], layerByPath: Map<string, ElkNode>): ElkNode {
  let parent = root
  for (let index = 0; index < path.length; index++) {
    const currentPath = path.slice(0, index + 1).join(' / ')
    let layerNode = layerByPath.get(currentPath)
    if (!layerNode) {
      layerNode = {
        id: `${LAYER_PREFIX}${currentPath}`,
        labels: [{ text: path[index] }],
        children: [],
        layoutOptions: {
          'elk.padding': '[top=44,left=28,bottom=28,right=28]',
          'elk.spacing.nodeNode': '40',
        },
      }
      parent.children ??= []
      parent.children.push(layerNode)
      layerByPath.set(currentPath, layerNode)
    }
    parent = layerNode
  }
  return parent
}

function normalizeLayerPath(layer?: string): string | undefined {
  if (!layer) return undefined
  const parts = layer.split('/').map(value => value.trim()).filter(Boolean)
  return parts.length > 0 ? parts.join(' / ') : undefined
}

function findMatchingSection(sections: DiagramSectionInput[] | undefined, layer: string): DiagramSectionInput | undefined {
  if (!sections?.length) return undefined
  const leaf = layer.split(' / ').at(-1) ?? layer
  return (
    sections.find(candidate => normalizeLayerPath(candidate.layer) === layer) ??
    sections.find(candidate => candidate.layer?.trim() === leaf) ??
    sections.find(candidate => normalizeLayerPath(candidate.label) === layer) ??
    sections.find(candidate => candidate.label.trim() === leaf)
  )
}

function collectLaidOutEdges(
  node: ElkNode,
  out: Map<string, { edge: ElkExtendedEdge & { container?: string }; ownerId: string }>,
) {
  node.edges?.forEach(edge => {
    out.set(edge.id, { edge: edge as ElkExtendedEdge & { container?: string }, ownerId: node.id })
  })
  node.children?.forEach(child => collectLaidOutEdges(child, out))
}

function flattenNodes(node: ElkNode, parentX: number, parentY: number, callback: (node: ElkNode, x: number, y: number) => void) {
  const x = parentX + (node.x ?? 0)
  const y = parentY + (node.y ?? 0)
  callback(node, x, y)
  node.children?.forEach(child => flattenNodes(child, x, y, callback))
}

function fallbackPoints(
  edge: ElkEdgeLayoutInput,
  nodes: Map<string, DiagramLayoutRect>,
  edgeIndex: number,
  sameTargetIndex: number,
  sameTargetCount: number,
  vertical: boolean,
): ElkPoint[] {
  const source = nodes.get(edge.from)
  const target = nodes.get(edge.to)
  if (!source || !target) return []
  const fraction = (sameTargetIndex + 1) / (sameTargetCount + 1)
  if (vertical) {
    const start = { x: source.x + source.width * ((edgeIndex % 3) + 1) / 4, y: source.y + source.height }
    const end = { x: target.x + target.width * fraction, y: target.y }
    const midY = (start.y + end.y) / 2
    return [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end]
  }
  const start = { x: source.x + source.width, y: source.y + source.height * ((edgeIndex % 3) + 1) / 4 }
  const end = { x: target.x, y: target.y + target.height * fraction }
  const midX = (start.x + end.x) / 2
  return [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end]
}

export async function layoutDiagramWithElk(input: {
  nodes: ElkNodeLayoutInput[]
  edges: ElkEdgeLayoutInput[]
  sections?: DiagramSectionInput[]
  direction?: 'LR' | 'TB' | 'RL' | 'BT'
  canvasWidth?: number
  canvasHeight?: number
  bounds?: DiagramLayoutRect
}): Promise<DiagramLayoutResult> {
  const direction = input.direction ?? (input.nodes.length > 8 ? 'TB' : 'LR')
  const vertical = direction === 'TB' || direction === 'BT'
  const nodeIds = new Set(input.nodes.map(node => node.id))
  const validEdges = input.edges.filter(edge => nodeIds.has(edge.from) && nodeIds.has(edge.to))
  const inDegree = new Map<string, number>()
  const outDegree = new Map<string, number>()
  validEdges.forEach(edge => {
    inDegree.set(edge.to, (inDegree.get(edge.to) ?? 0) + 1)
    outDegree.set(edge.from, (outDegree.get(edge.from) ?? 0) + 1)
  })
  const incomingCursor = new Map<string, number>()
  const outgoingCursor = new Map<string, number>()

  const root: ElkNode = {
    id: 'root',
    children: [],
    edges: [],
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': graphDirection(direction),
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.spacing.nodeNode': '56',
      'elk.layered.spacing.nodeNodeBetweenLayers': '88',
      'elk.spacing.edgeNode': '32',
      'elk.spacing.edgeEdge': '20',
      'elk.layered.spacing.edgeNodeBetweenLayers': '32',
      'elk.edgeLabels.placement': 'CENTER',
      'elk.spacing.edgeLabelSpacing': '16',
      'elk.padding': '[top=28,left=28,bottom=28,right=28]',
      'elk.layered.compaction.postCompaction.strategy': 'EDGE_LENGTH',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.portConstraints': 'FIXED_ORDER',
    },
  }
  const layerByPath = new Map<string, ElkNode>()
  input.nodes.forEach(node => {
    const parent = ensureLayer(root, layerSegments(node.layer, node.parentLayer), layerByPath)
    const dimensions = estimateNodeDimensions(node)
    parent.children ??= []
    parent.children.push({
      id: node.id,
      width: dimensions.width,
      height: dimensions.height,
      labels: node.label ? [{ text: node.label }] : undefined,
      ports: makePorts(node.id, inDegree.get(node.id) ?? 0, outDegree.get(node.id) ?? 0, vertical),
      layoutOptions: { 'elk.portConstraints': 'FIXED_ORDER' },
    })
  })

  root.edges = validEdges.map((edge, index): ElkExtendedEdge => {
    const outIndex = outgoingCursor.get(edge.from) ?? 0
    const inIndex = incomingCursor.get(edge.to) ?? 0
    outgoingCursor.set(edge.from, outIndex + 1)
    incomingCursor.set(edge.to, inIndex + 1)
    return {
      id: `edge-${index}`,
      sources: [`${edge.from}::out::${outIndex}`],
      targets: [`${edge.to}::in::${inIndex}`],
      ...(edge.label
        ? {
            labels: [
              {
                text: edge.label,
                width: Math.min(180, Math.round(edge.label.length * 7.5 + 24)),
                height: 24,
              },
            ],
          }
        : {}),
    }
  })

  const elk = await getElkLayoutEngine()
  const laidOut = await elk.layout(root)
  const canvasWidth = input.canvasWidth ?? 1280
  const canvasHeight = input.canvasHeight ?? 720
  const marginX = canvasWidth >= 400 ? 80 : 30
  const marginY = canvasHeight >= 300 ? 80 : 30
  const target = input.bounds ?? { x: marginX, y: marginY, width: canvasWidth - marginX * 2, height: canvasHeight - marginY * 2 }
  const graphWidth = Math.max(1, laidOut.width ?? canvasWidth)
  const graphHeight = Math.max(1, laidOut.height ?? canvasHeight)
  // Fit each axis independently (never upscaling past 1) so wide LR pipelines don't crush
  // node heights below readable minimums when generous vertical space is available.
  const scaleX = Math.min(1, target.width / graphWidth)
  const scaleY = Math.min(1, target.height / graphHeight)
  const scale = Math.min(scaleX, scaleY)
  const offsetX = target.x + (target.width - graphWidth * scaleX) / 2
  const offsetY = target.y + (target.height - graphHeight * scaleY) / 2
  const transformPoint = (point: ElkPoint): ElkPoint => ({ x: point.x * scaleX + offsetX, y: point.y * scaleY + offsetY })

  const nodes = new Map<string, DiagramLayoutRect>()
  const containers: DiagramLayoutResult['containers'] = []
  const absoluteOrigins = new Map<string, ElkPoint>()
  flattenNodes(laidOut, 0, 0, (node, absoluteX, absoluteY) => {
    absoluteOrigins.set(node.id, { x: absoluteX, y: absoluteY })
    if (node.id === 'root') return
    const rect = {
      x: absoluteX * scaleX + offsetX,
      y: absoluteY * scaleY + offsetY,
      width: (node.width ?? 0) * scaleX,
      height: (node.height ?? 0) * scaleY,
    }
    if (node.id.startsWith(LAYER_PREFIX)) {
      const layer = node.id.slice(LAYER_PREFIX.length)
      const section = findMatchingSection(input.sections, layer)
      containers.push({
        ...rect,
        layer,
        label: section?.label ?? layer.split(' / ').at(-1) ?? layer,
        id: section?.id,
        backgroundColor: section?.backgroundColor,
        borderColor: section?.borderColor,
        borderStyle: section?.borderStyle,
        borderWidth: section?.borderWidth,
        cornerRadius: section?.cornerRadius,
      })
    } else {
      nodes.set(node.id, rect)
    }
  })

  const laidOutEdges = new Map<string, { edge: ElkExtendedEdge & { container?: string }; ownerId: string }>()
  collectLaidOutEdges(laidOut, laidOutEdges)

  const targetCursors = new Map<string, number>()
  const edges = validEdges.map((edge, index) => {
    const entry = laidOutEdges.get(`edge-${index}`)
    const section = entry?.edge.sections?.[0]
    // ELK stores every edge section in the coordinate space of its LCA `container`
    // node (or owning node), so translate into root space before canvas scaling.
    const containerId = entry?.edge.container ?? entry?.ownerId ?? 'root'
    const containerOrigin = absoluteOrigins.get(containerId) ?? { x: 0, y: 0 }
    let points = section
      ? [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map(point =>
          transformPoint({ x: point.x + containerOrigin.x, y: point.y + containerOrigin.y }),
        )
      : []
    if (points.length < 2) {
      const targetIndex = targetCursors.get(edge.to) ?? 0
      targetCursors.set(edge.to, targetIndex + 1)
      points = fallbackPoints(edge, nodes, index, targetIndex, inDegree.get(edge.to) ?? 1, vertical)
    }
    return { input: edge, points }
  })

  return { nodes, containers, edges, scale }
}
