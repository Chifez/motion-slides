import { z } from 'zod'
import { tool } from 'ai'
import type { ToolContext, ToolResult, ToolStore } from '../engine/types'
import { uuid } from '../../uuid'
import { resolveIconPath, resolveIconPathString } from '../../generation/icon-resolver'
import {
  layoutDiagramWithElk,
  type DiagramSectionInput,
  type ElkEdgeLayoutInput,
  type ElkNodeLayoutInput,
} from './diagram-layout'
import type {
  SceneElement,
  ShapeType,
  LineType,
  LineFlowAnimation,
  LineFlowSpeed,
  ConnectionHandleId,
  SectionContent,
  LineContent,
  ShapeContent,
  Slide,
} from '@motionslides/shared'

// ─────────────────────────────────────────────────────────────────
// Helper: Smart Fallback Placement (prevents stacked elements)
// ─────────────────────────────────────────────────────────────────

function nextAvailableShapePosition(slide: Slide, width: number, height: number): { x: number; y: number } {
  const shapes = slide.elements.filter(e => e.type === 'shape' || e.type === 'section')
  if (shapes.length === 0) {
    return {
      x: Math.round(1280 / 2 - width / 2),
      y: Math.round(720 / 2 - height / 2),
    }
  }

  const last = shapes[shapes.length - 1]
  const gapX = 60
  const gapY = 60

  // Try placing to the right of the last shape
  const candX = last.position.x + last.size.width + gapX
  if (candX + width <= 1180) {
    return { x: candX, y: last.position.y }
  }

  // Wrap to a new row below
  const candY = last.position.y + last.size.height + gapY
  if (candY + height <= 640) {
    return { x: 120, y: candY }
  }

  // Cascade if slide is dense
  const offset = (shapes.length * 35) % 220
  return { x: 120 + offset, y: 120 + offset }
}

async function buildElkDiagramElements(input: {
  nodes: ElkNodeLayoutInput[]
  edges: ElkEdgeLayoutInput[]
  sections: DiagramSectionInput[]
  direction?: 'LR' | 'TB' | 'RL' | 'BT'
  diagramGroupId: string
}): Promise<SceneElement[]> {
  const layout = await layoutDiagramWithElk(input)
  const elements: SceneElement[] = []

  layout.containers
    .sort((a, b) => b.width * b.height - a.width * a.height)
    .forEach((container) => {
      elements.push({
        id: container.id ?? `section-${uuid().slice(0, 8)}`,
        type: 'section',
        diagramGroupId: input.diagramGroupId,
        position: { x: Math.round(container.x), y: Math.round(container.y) },
        size: { width: Math.round(container.width), height: Math.round(container.height) },
        rotation: 0,
        opacity: 1,
        zIndex: 1,
        animation: 'fade-in',
        animationDelay: 0,
        content: {
          label: container.label,
          layer: container.layer,
          backgroundColor: container.backgroundColor ?? 'rgba(255,255,255,0.03)',
          borderColor: container.borderColor ?? 'rgba(255,255,255,0.12)',
          borderStyle: container.borderStyle ?? 'dashed',
          borderWidth: container.borderWidth ?? 1,
          cornerRadius: container.cornerRadius ?? 14,
        } satisfies SectionContent,
      })
    })

  input.nodes.forEach((node, index) => {
    const rect = layout.nodes.get(node.id)
    if (!rect) return
    const iconPath = resolveIconPathString(node.iconPath || node.label || node.sublabel || node.shapeType)
    const shapeType = iconPath && ['rectangle', 'aws-icon', 'icon'].includes(node.shapeType) ? 'aws-icon' : node.shapeType
    const isIcon = shapeType === 'aws-icon' || shapeType === 'gcp-icon' || shapeType === 'icon'
    elements.push({
      id: node.id,
      type: 'shape',
      diagramGroupId: input.diagramGroupId,
      position: { x: Math.round(rect.x), y: Math.round(rect.y) },
      size: { width: Math.round(rect.width), height: Math.round(rect.height) },
      rotation: 0,
      opacity: 1,
      zIndex: 20,
      animation: 'fade-in',
      animationDelay: index * 0.035,
      content: {
        shapeType,
        label: node.label,
        sublabel: node.sublabel,
        iconPath,
        layer: [node.parentLayer, node.layer].filter(Boolean).join('/') || undefined,
        fill: node.fill ?? (isIcon ? 'transparent' : 'rgba(255,255,255,0.045)'),
        stroke: node.stroke ?? (isIcon ? 'transparent' : '#6366f1'),
        strokeWidth: 1.5,
        textColor: '#ffffff',
        cornerRadius: 14,
        glass: !isIcon,
        backdropBlur: 12,
        shadow: 'sm',
      } satisfies ShapeContent,
    })
  })

  const startHandle: ConnectionHandleId =
    input.direction === 'TB' ? 'bottom'
      : input.direction === 'BT' ? 'top'
        : input.direction === 'RL' ? 'left'
          : 'right'
  const endHandle: ConnectionHandleId =
    input.direction === 'TB' ? 'top'
      : input.direction === 'BT' ? 'bottom'
        : input.direction === 'RL' ? 'right'
          : 'left'

  layout.edges.forEach(({ input: edge, points }, index) => {
    if (points.length < 2) return
    const minX = Math.min(...points.map(point => point.x))
    const minY = Math.min(...points.map(point => point.y))
    const maxX = Math.max(...points.map(point => point.x))
    const maxY = Math.max(...points.map(point => point.y))
    elements.push({
      id: edge.id ?? `line-${uuid().slice(0, 8)}`,
      type: 'line',
      diagramGroupId: input.diagramGroupId,
      position: { x: minX, y: minY },
      size: { width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) },
      rotation: 0,
      opacity: 1,
      zIndex: 15,
      animation: 'draw',
      animationDelay: 0.15 + index * 0.05,
      content: {
        lineType: 'elbow',
        x1: (points[0].x - minX) / Math.max(1, maxX - minX),
        y1: (points[0].y - minY) / Math.max(1, maxY - minY),
        x2: (points.at(-1)!.x - minX) / Math.max(1, maxX - minX),
        y2: (points.at(-1)!.y - minY) / Math.max(1, maxY - minY),
        style: edge.style ?? 'solid',
        arrow: edge.arrow ?? 'end',
        color: edge.color ?? '#93c5fd',
        strokeWidth: edge.strokeWidth ?? 1.5,
        label: edge.label,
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

export const diagramToolSchemas = {
  addShapeElement: tool({
    description: 'Add a diagram shape or architecture node element (e.g. server, database, client, AWS/GCP icon) to a slide.',
    inputSchema: z.object({
      shapeType: z.enum([
        'rectangle', 'rounded-rectangle', 'circle', 'cylinder', 'diamond',
        'hexagon', 'database', 'server', 'cloud', 'client', 'user',
        'bucket', 'queue', 'document', 'aws-icon', 'gcp-icon', 'icon',
      ]).describe('The visual shape or icon type'),
      label: z.string().optional().describe('Primary text label for the node'),
      sublabel: z.string().optional().describe('Secondary text sublabel'),
      iconPath: z.string().optional().describe('Path to icon asset for aws-icon / gcp-icon / icon types'),
      x: z.number().optional().describe('X position on 1280px canvas'),
      y: z.number().optional().describe('Y position on 720px canvas'),
      width: z.number().optional().describe('Width in pixels (default: 110)'),
      height: z.number().optional().describe('Height in pixels (default: 80)'),
      fill: z.string().optional().describe('Fill color or transparent'),
      stroke: z.string().optional().describe('Border/stroke color'),
      slideIndex: z.number().optional().describe('Optional 0-based slide index target.'),
      id: z.string().optional().describe('Optional explicit element ID for Magic-Move matching across slides.'),
    }),
  }),

  addSectionElement: tool({
    description: 'Add a visual container section boundary (e.g., VPC, Subnet, Microservices boundary) to group diagram nodes.',
    inputSchema: z.object({
      label: z.string().optional().describe('Header label for the boundary layer'),
      x: z.number().describe('X position (0–1280)'),
      y: z.number().describe('Y position (0–720)'),
      width: z.number().describe('Width in pixels'),
      height: z.number().describe('Height in pixels'),
      backgroundColor: z.string().optional().describe('Translucent fill color (e.g. rgba(255,255,255,0.04))'),
      borderColor: z.string().optional().describe('Border stroke color'),
      borderStyle: z.enum(['solid', 'dashed', 'dotted', 'none']).optional(),
      cornerRadius: z.number().optional().describe('Corner radius in pixels (default: 12)'),
      slideIndex: z.number().optional().describe('Optional 0-based slide index target.'),
      id: z.string().optional().describe('Optional explicit element ID.'),
    }),
  }),

  addLineElement: tool({
    description: 'Add a connector line between diagram elements or table rows (row:<rowId>:left|right) or explicit canvas points, with optional directional flow animation.',
    inputSchema: z.object({
      fromElementId: z.string().optional().describe('ID or label/title of source element'),
      toElementId: z.string().optional().describe('ID or label/title of destination element'),
      fromPort: z.string().regex(/^(top|right|bottom|left|center|row:[a-zA-Z0-9_-]+:(left|right))$/).optional().describe('Exit port on source element (top|right|bottom|left|center or row:<rowId>:left|right)'),
      toPort: z.string().regex(/^(top|right|bottom|left|center|row:[a-zA-Z0-9_-]+:(left|right))$/).optional().describe('Entry port on destination element (top|right|bottom|left|center or row:<rowId>:left|right)'),
      x1: z.number().optional().describe('Source X if not connecting by element ID'),
      y1: z.number().optional().describe('Source Y if not connecting by element ID'),
      x2: z.number().optional().describe('Target X if not connecting by element ID'),
      y2: z.number().optional().describe('Target Y if not connecting by element ID'),
      lineType: z.enum(['straight', 'elbow', 'curved']).optional().describe('Routing style (default: elbow)'),
      style: z.enum(['solid', 'dashed', 'dotted']).optional().describe('Line stroke style (default: solid)'),
      arrow: z.enum(['none', 'end', 'both']).optional().describe('Arrowhead style (default: end)'),
      color: z.string().optional().describe('Line stroke color'),
      label: z.string().optional().describe('Flow label on the connection'),
      flowAnimation: z.enum(['none', 'forward', 'reverse', 'packet', 'dash-and-packet']).optional().describe('Continuous directional flow animation'),
      flowSpeed: z.enum(['slow', 'normal', 'fast']).optional().describe('Speed preset for directional flow'),
      slideIndex: z.number().optional().describe('Optional 0-based slide index target.'),
    }),
  }),

  generateDiagram: tool({
    description: 'Generate a complete architectural diagram or flowchart with hierarchical ELK layout, nested container groups, cloud icons, and routed connector lines.',
    inputSchema: z.object({
      nodes: z.array(z.object({
        id: z.string().describe('Unique ID for the node (e.g. "auth-service", "media-bucket")'),
        shapeType: z.enum([
          'rectangle', 'rounded-rectangle', 'circle', 'cylinder', 'diamond',
          'hexagon', 'database', 'server', 'cloud', 'client', 'user',
          'bucket', 'queue', 'document', 'aws-icon', 'gcp-icon', 'icon',
        ]).describe('The visual shape or icon type'),
        label: z.string().optional().describe('Primary label for the node (e.g. "API Gateway")'),
        sublabel: z.string().optional().describe('Secondary sublabel (e.g. "Express.js / REST")'),
        iconPath: z.string().optional().describe('Optional explicit SVG icon path. If omitted, will be auto-resolved from label/type.'),
        layer: z.string().optional().describe('Optional container group / tier name (e.g. "Ingestion", "Processing", "Data Tier") to group nodes inside a visual boundary'),
        parentLayer: z.string().optional().describe('Optional parent container path for nested boundaries.'),
        fill: z.string().optional().describe('Card background fill color'),
        stroke: z.string().optional().describe('Card border stroke color'),
      })).describe('List of diagram nodes to generate'),
      edges: z.array(z.object({
        from: z.string().describe('Source node ID'),
        to: z.string().describe('Target node ID'),
        label: z.string().optional().describe('Flow label on the connection (e.g. "POST /upload", "Read/Write")'),
        style: z.enum(['solid', 'dashed', 'dotted']).optional().describe('Line stroke style (default: solid)'),
        flowAnimation: z.enum(['none', 'forward', 'reverse', 'packet', 'dash-and-packet']).optional().describe('Continuous directional flow animation'),
        flowSpeed: z.enum(['slow', 'normal', 'fast']).optional().describe('Speed preset for directional flow'),
      })).describe('List of edges connecting the nodes'),
      sections: z.array(z.object({
        id: z.string().optional().describe('Optional container ID'),
        label: z.string().describe('Header label for the container boundary (e.g. "AWS VPC Core", "Public Subnet")'),
        layer: z.string().optional().describe('Matching layer name from nodes to automatically wrap around'),
        backgroundColor: z.string().optional().describe('Container fill color (default: rgba(255,255,255,0.03))'),
        borderColor: z.string().optional().describe('Container border color (default: rgba(255,255,255,0.12))'),
      })).optional().describe('Optional explicit visual container boundaries / VPC groupings'),
      direction: z.enum(['LR', 'TB', 'RL', 'BT']).optional().describe('Layout direction: LR (Left-to-Right) or TB (Top-to-Bottom). Defaults to LR.'),
      slideIndex: z.number().nonnegative().optional().describe('Optional 0-based slide index target'),
      replaceGroupId: z.string().optional().describe('If iterating on an existing diagram, pass its diagramGroupId to replace it'),
    }),
  }),

  patchDiagram: tool({
    description: 'Incrementally update an existing diagram on the active slide (adding nodes, removing nodes, rewiring edges) without wiping out manual positions or breaking cross-slide Magic Move IDs.',
    inputSchema: z.object({
      diagramGroupId: z.string().optional().describe('Optional target diagramGroupId. If omitted, targets the existing diagram on the active slide.'),
      slideIndex: z.number().nonnegative().optional(),
      addNodes: z.array(z.object({
        id: z.string().describe('Unique ID for the node'),
        shapeType: z.enum([
          'rectangle', 'rounded-rectangle', 'circle', 'cylinder', 'diamond',
          'hexagon', 'database', 'server', 'cloud', 'client', 'user',
          'bucket', 'queue', 'document', 'aws-icon', 'gcp-icon', 'icon',
        ]).describe('Shape type'),
        label: z.string().optional(),
        sublabel: z.string().optional(),
        iconPath: z.string().optional(),
        layer: z.string().optional(),
        parentLayer: z.string().optional().describe('Optional parent path for a nested container.'),
        fill: z.string().optional(),
        stroke: z.string().optional(),
      })).optional().default([]).describe('New nodes to add into the diagram'),
      removeNodeIds: z.array(z.string()).optional().default([]).describe('List of node IDs to remove from the diagram'),
      addEdges: z.array(z.object({
        from: z.string().describe('Source node ID'),
        to: z.string().describe('Target node ID'),
        label: z.string().optional(),
        style: z.enum(['solid', 'dashed', 'dotted']).optional().default('solid'),
        flowAnimation: z.enum(['none', 'forward', 'reverse', 'packet', 'dash-and-packet']).optional(),
        flowSpeed: z.enum(['slow', 'normal', 'fast']).optional(),
      })).optional().default([]).describe('New connections to add'),
      removeEdges: z.array(z.object({
        from: z.string(),
        to: z.string(),
      })).optional().default([]).describe('Connections to remove'),
      direction: z.enum(['LR', 'TB', 'RL', 'BT']).optional().describe('Optional layout direction override. Defaults to the existing diagram direction.'),
    }),
  }),
}

function getTargetSlide(store: ToolStore, slideIndex?: number) {
  const project = store.activeProject()
  if (!project) return null
  if (slideIndex !== undefined) {
    return project.slides[slideIndex] ?? null
  }
  return store.activeSlide()
}

export type { ToolResult }

export async function executeDiagramTool(ctx: ToolContext, toolName: string, args: Record<string, unknown>): Promise<ToolResult> {
  const store = ctx.store

  switch (toolName) {
    case 'addShapeElement': {
      const {
        shapeType, label, sublabel, iconPath,
        x, y, width = 110, height = 80,
        fill = 'transparent', stroke = '#3b82f6', slideIndex, id,
      } = args as {
        shapeType: ShapeType; label?: string; sublabel?: string; iconPath?: string;
        x?: number; y?: number; width?: number; height?: number;
        fill?: string; stroke?: string; slideIndex?: number; id?: string
      }

      const slide = getTargetSlide(store, slideIndex)
      if (!slide) return { success: false, error: `Slide ${slideIndex ?? 'active'} not found.` }

      // Smart placement if coordinates are omitted
      const pos = (x !== undefined && y !== undefined)
        ? { x, y }
        : nextAvailableShapePosition(slide, width, height)

      // Auto-resolve icon if not provided
      const resolvedIcon = resolveIconPathString(iconPath || label || sublabel || shapeType)
      const finalShapeType = (resolvedIcon && (shapeType === 'rectangle' || shapeType === 'aws-icon' || shapeType === 'icon')) ? 'aws-icon' : shapeType

      const derivedSlug = label ? label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') : ''
      const elementId = id || (derivedSlug ? `node-${derivedSlug}` : uuid())
      const newElement: SceneElement = {
        id: elementId,
        type: 'shape',
        position: { x: pos.x, y: pos.y },
        size: { width, height },
        rotation: 0,
        opacity: 1,
        zIndex: 10,
        animation: 'fade-in',
        animationDelay: 0,
        content: {
          shapeType: finalShapeType,
          label,
          sublabel,
          iconPath: resolvedIcon,
          fill: fill || (finalShapeType === 'aws-icon' || finalShapeType === 'gcp-icon' || finalShapeType === 'icon' ? 'transparent' : 'rgba(59, 130, 246, 0.15)'),
          stroke: stroke || (finalShapeType === 'aws-icon' || finalShapeType === 'gcp-icon' || finalShapeType === 'icon' ? 'transparent' : '#3b82f6'),
          strokeWidth: 1.5,
          textColor: '#ffffff',
        } as ShapeContent,
      }

      const activeProjectId = store.activeProjectId
      store.pushSnapshot()
      ctx.setState((s) => ({
        projects: s.projects.map((p) =>
          p.id !== activeProjectId
            ? p
            : {
                ...p,
                slides: p.slides.map((sl) =>
                  sl.id !== slide.id ? sl : { ...sl, elements: [...sl.elements, newElement] }
                ),
                updatedAt: Date.now(),
              }
        ),
      }))

      ctx.store.recalculateLines()

      return { success: true, elementId, slideName: slide.name, preview: `Added shape "${label || shapeType}" at (${pos.x}, ${pos.y})` }
    }

    case 'addSectionElement': {
      const {
        label, x, y, width, height,
        backgroundColor = 'rgba(255, 255, 255, 0.04)',
        borderColor = 'rgba(255, 255, 255, 0.15)',
        borderStyle = 'dashed', cornerRadius = 12, slideIndex, id,
      } = args as {
        label?: string; x: number; y: number; width: number; height: number;
        backgroundColor?: string; borderColor?: string; borderStyle?: 'solid' | 'dashed' | 'dotted' | 'none';
        cornerRadius?: number; slideIndex?: number; id?: string
      }

      const slide = getTargetSlide(store, slideIndex)
      if (!slide) return { success: false, error: `Slide ${slideIndex ?? 'active'} not found.` }

      const elementId = id || uuid()
      const newElement: SceneElement = {
        id: elementId,
        type: 'section',
        position: { x, y },
        size: { width, height },
        rotation: 0,
        opacity: 1,
        zIndex: 1,
        animation: 'fade-in',
        animationDelay: 0,
        content: {
          label,
          backgroundColor,
          borderColor,
          borderStyle,
          borderWidth: 1,
          cornerRadius,
        } as SectionContent,
      }

      const activeProjectId = store.activeProjectId
      store.pushSnapshot()
      ctx.setState((s) => ({
        projects: s.projects.map((p) =>
          p.id !== activeProjectId
            ? p
            : {
                ...p,
                slides: p.slides.map((sl) =>
                  sl.id !== slide.id ? sl : { ...sl, elements: [newElement, ...sl.elements] }
                ),
                updatedAt: Date.now(),
              }
        ),
      }))

      return { success: true, elementId, slideName: slide.name, preview: `Added boundary section "${label || 'Layer'}"` }
    }

    case 'addLineElement': {
      const {
        fromElementId, toElementId, fromPort, toPort,
        x1, y1, x2, y2,
        lineType = 'elbow', style = 'solid', arrow = 'end',
        color = '#93c5fd', label, flowAnimation, flowSpeed, slideIndex,
      } = args as {
        fromElementId?: string; toElementId?: string;
        fromPort?: ConnectionHandleId; toPort?: ConnectionHandleId;
        x1?: number; y1?: number; x2?: number; y2?: number;
        lineType?: LineType; style?: 'solid' | 'dashed' | 'dotted';
        arrow?: 'none' | 'end' | 'both'; color?: string; label?: string;
        flowAnimation?: LineFlowAnimation; flowSpeed?: LineFlowSpeed; slideIndex?: number
      }

      const slide = getTargetSlide(store, slideIndex)
      if (!slide) return { success: false, error: `Slide ${slideIndex ?? 'active'} not found.` }

      const findMatchingElement = (targetId?: string) => {
        if (!targetId) return null
        const cleanTarget = targetId.trim().toLowerCase()
        return slide.elements.find((e) => {
          if (e.id === targetId || e.id === `node-${cleanTarget}`) return true
          const elLabel = ((e.content as any)?.label || (e.content as any)?.title)?.toString().toLowerCase()
          if (elLabel && (elLabel === cleanTarget || elLabel.includes(cleanTarget) || cleanTarget.includes(elLabel))) return true
          return false
        }) || null
      }

      const fromEl = findMatchingElement(fromElementId)
      const toEl = findMatchingElement(toElementId)

      let lineX = x1 ?? 200
      let lineY = y1 ?? 360
      let lineW = (x2 !== undefined && x1 !== undefined) ? Math.abs(x2 - x1) : 160
      let lineH = (y2 !== undefined && y1 !== undefined) ? Math.abs(y2 - y1) : 80

      if (fromEl && toEl) {
        const minX = Math.min(fromEl.position.x, toEl.position.x) - 20
        const minY = Math.min(fromEl.position.y, toEl.position.y) - 20
        const maxX = Math.max(fromEl.position.x + fromEl.size.width, toEl.position.x + toEl.size.width) + 20
        const maxY = Math.max(fromEl.position.y + fromEl.size.height, toEl.position.y + toEl.size.height) + 20
        lineX = minX
        lineY = minY
        lineW = maxX - minX
        lineH = maxY - minY
      }

      const elementId = uuid()
      const newElement: SceneElement = {
        id: elementId,
        type: 'line',
        position: { x: lineX, y: lineY },
        size: { width: lineW, height: lineH },
        rotation: 0,
        opacity: 1,
        zIndex: 5,
        animation: 'draw',
        animationDelay: 0,
        content: {
          lineType,
          x1: 0, y1: 0, x2: 1, y2: 1,
          style,
          arrow,
          color,
          strokeWidth: 1.5,
          label,
          ...(flowAnimation ? { flowAnimation } : {}),
          ...(flowSpeed ? { flowSpeed } : {}),
          ...(fromEl ? { startConnection: { elementId: fromEl.id, handleId: fromPort || 'right' } } : {}),
          ...(toEl ? { endConnection: { elementId: toEl.id, handleId: toPort || 'left' } } : {}),
        } as LineContent,
      }

      const activeProjectId = store.activeProjectId
      const targetSlideIdx = slideIndex !== undefined ? slideIndex : store.activeSlideIndex
      store.pushSnapshot()
      ctx.setState((s) => ({
        projects: s.projects.map((p) =>
          p.id !== activeProjectId
            ? p
            : {
                ...p,
                slides: p.slides.map((sl) =>
                  sl.id !== slide.id ? sl : { ...sl, elements: [...sl.elements, newElement] }
                ),
                updatedAt: Date.now(),
              }
        ),
      }))

      ctx.store.recalculateLines(targetSlideIdx)

      return { success: true, elementId, slideName: slide.name, preview: `Added line connection "${label || 'connector'}"` }
    }

    case 'generateDiagram': {
      const rawNodes = Array.isArray(args.nodes) ? (args.nodes as Array<{
        id: string;
        shapeType: ShapeType;
        label?: string;
        sublabel?: string;
        iconPath?: string;
        layer?: string;
        parentLayer?: string;
        fill?: string;
        stroke?: string;
      }>) : []

      const rawEdges = Array.isArray(args.edges) ? (args.edges as Array<{
        from: string;
        to: string;
        label?: string;
        style?: 'solid' | 'dashed' | 'dotted';
        flowAnimation?: LineFlowAnimation;
        flowSpeed?: LineFlowSpeed;
      }>) : []

      const rawSections = Array.isArray(args.sections) ? (args.sections as Array<{
        id?: string;
        label: string;
        layer?: string;
        backgroundColor?: string;
        borderColor?: string;
      }>) : []

      const { slideIndex, replaceGroupId, direction } = args as {
        slideIndex?: number;
        replaceGroupId?: string;
        direction?: 'LR' | 'TB' | 'RL' | 'BT';
      }

      if (rawNodes.length === 0) {
        return { success: false, error: 'No nodes provided for generateDiagram.' }
      }

      const slide = getTargetSlide(store, slideIndex)
      if (!slide) return { success: false, error: `Slide ${slideIndex ?? 'active'} not found. Please use addSlide first if you need a new slide.` }

      {
        const diagramGroupId = uuid()
        const rankdir = direction || (rawNodes.length > 8 ? 'TB' : 'LR')
        const finalElements = await buildElkDiagramElements({
          nodes: rawNodes,
          edges: rawEdges,
          sections: rawSections,
          direction: rankdir,
          diagramGroupId,
        })
        const activeProjectId = store.activeProjectId
        store.pushSnapshot()
        ctx.setState((state) => ({
          projects: state.projects.map(project => project.id !== activeProjectId ? project : {
            ...project,
            slides: project.slides.map(candidate => candidate.id !== slide.id ? candidate : {
              ...candidate,
              elements: [
                ...(replaceGroupId ? candidate.elements.filter(element => element.diagramGroupId !== replaceGroupId) : candidate.elements),
                ...finalElements,
              ],
            }),
            updatedAt: Date.now(),
            synced: false,
          }),
        }))
        return {
          success: true,
          diagramGroupId,
          slideName: slide.name,
          preview: `Generated ELK diagram with ${rawNodes.length} nodes, ${rawSections.length} containers, and ${rawEdges.length} routed connections.`,
        }
      }
    }

    case 'patchDiagram': {
      const {
        diagramGroupId: targetGroupId,
        slideIndex,
        addNodes = [],
        removeNodeIds = [],
        addEdges = [],
        removeEdges = [],
        direction,
      } = args as {
        diagramGroupId?: string
        slideIndex?: number
        addNodes?: Array<{ id: string; shapeType: ShapeType; label?: string; sublabel?: string; iconPath?: string; layer?: string; parentLayer?: string; fill?: string; stroke?: string }>
        removeNodeIds?: string[]
        addEdges?: Array<{ from: string; to: string; label?: string; style?: 'solid' | 'dashed' | 'dotted'; flowAnimation?: LineFlowAnimation; flowSpeed?: LineFlowSpeed }>
        removeEdges?: Array<{ from: string; to: string }>
        direction?: 'LR' | 'TB' | 'RL' | 'BT'
      }

      const slide = getTargetSlide(store, slideIndex)
      if (!slide) return { success: false, error: `Slide ${slideIndex ?? 'active'} not found.` }

      const removeNodeSet = new Set(removeNodeIds)
      const diagramGroupId = targetGroupId || slide.elements.find(e => e.diagramGroupId)?.diagramGroupId || `group-patch-${uuid().slice(0, 8)}`

      // 1. Filter existing elements
      const existingRemainingElements = slide.elements.filter((el) => {
        if (el.diagramGroupId !== diagramGroupId) return true
        if (el.type === 'shape' && removeNodeSet.has(el.id)) return false
        if (el.type === 'line') {
          const lc = el.content as LineContent
          const startId = lc.startConnection?.elementId
          const endId = lc.endConnection?.elementId
          if (startId && removeNodeSet.has(startId)) return false
          if (endId && removeNodeSet.has(endId)) return false
          // Check removeEdges
          const matchesRemoveEdge = removeEdges.some(re => re.from === startId && re.to === endId)
          if (matchesRemoveEdge) return false
        }
        return true
      })

      // 2. Collect all active shape nodes
      const allActiveNodes: Array<{ id: string; shapeType: string; label?: string; sublabel?: string; iconPath?: string; layer?: string; fill?: string; stroke?: string }> = []
      
      existingRemainingElements.forEach((el) => {
        if (el.diagramGroupId === diagramGroupId && el.type === 'shape') {
          const sc = el.content as ShapeContent
          allActiveNodes.push({
            id: el.id,
            shapeType: sc.shapeType,
            label: sc.label,
            sublabel: sc.sublabel,
            iconPath: sc.iconPath,
            layer: sc.layer,
            fill: sc.fill,
            stroke: sc.stroke,
          })
        }
      })

      // Append new nodes (prevent duplicates)
      const existingIdSet = new Set(allActiveNodes.map(n => n.id))
      addNodes.forEach(an => {
        if (!existingIdSet.has(an.id)) {
          allActiveNodes.push(an)
          existingIdSet.add(an.id)
        }
      })

      if (allActiveNodes.length === 0) {
        return { success: false, error: 'No active nodes remaining in patched diagram.' }
      }

      {
        const elkEdges: ElkEdgeLayoutInput[] = []
        let inferredDirection: 'LR' | 'TB' | 'RL' | 'BT' | undefined
        existingRemainingElements.forEach(element => {
          if (element.diagramGroupId !== diagramGroupId || element.type !== 'line') return
          const line = element.content as LineContent
          if (!inferredDirection && line.startConnection?.handleId) {
            if (line.startConnection.handleId === 'bottom') inferredDirection = 'TB'
            else if (line.startConnection.handleId === 'top') inferredDirection = 'BT'
            else if (line.startConnection.handleId === 'left') inferredDirection = 'RL'
            else if (line.startConnection.handleId === 'right') inferredDirection = 'LR'
          }
          const from = line.startConnection?.elementId
          const to = line.endConnection?.elementId
          if (from && to && existingIdSet.has(from) && existingIdSet.has(to)) {
            elkEdges.push({
              id: element.id,
              from,
              to,
              label: line.label,
              style: line.style,
              color: line.color,
              strokeWidth: line.strokeWidth,
              arrow: line.arrow,
              flowAnimation: line.flowAnimation,
              flowSpeed: line.flowSpeed,
            })
          }
        })
        addEdges.forEach(edge => {
          if (existingIdSet.has(edge.from) && existingIdSet.has(edge.to)) elkEdges.push(edge)
        })
        const existingSections: DiagramSectionInput[] = existingRemainingElements
          .filter(element => element.diagramGroupId === diagramGroupId && element.type === 'section')
          .map(element => {
            const section = element.content as SectionContent
            return {
              id: element.id,
              label: section.label ?? 'Group',
              layer: section.layer ?? section.label,
              backgroundColor: section.backgroundColor,
              borderColor: section.borderColor,
              borderStyle: section.borderStyle,
              borderWidth: section.borderWidth,
              cornerRadius: section.cornerRadius,
            }
          })
        const nextElements = await buildElkDiagramElements({
          nodes: allActiveNodes as ElkNodeLayoutInput[],
          edges: elkEdges,
          sections: existingSections,
          direction: direction ?? inferredDirection ?? 'LR',
          diagramGroupId,
        })
        const activeProjectId = store.activeProjectId
        store.pushSnapshot()
        ctx.setState(state => ({
          projects: state.projects.map(project => project.id !== activeProjectId ? project : {
            ...project,
            slides: project.slides.map(candidate => candidate.id !== slide.id ? candidate : {
              ...candidate,
              elements: [
                ...candidate.elements.filter(element => element.diagramGroupId !== diagramGroupId),
                ...nextElements,
              ],
            }),
            updatedAt: Date.now(),
            synced: false,
          }),
        }))
        return {
          success: true,
          diagramGroupId,
          slideName: slide.name,
          message: `Patched ELK diagram: ${addNodes.length} nodes added, ${removeNodeIds.length} removed, ${allActiveNodes.length} active.`,
        }
      }
    }

    default:
      return { success: false, error: `Unknown diagram tool: ${toolName}` }
  }
}
