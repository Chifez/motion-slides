import { describe, it, expect, beforeEach } from 'vitest'
import type { LineContent, Project, SceneElement, ShapeContent } from '@motionslides/shared'
import { findConnectionSnapTarget } from './table-geometry'
import { recalcLinesOnSlide } from './connection-geometry'
import { useEditorStore } from '@/store/editor-store'

function makeShape(id: string, x: number, y: number, width = 100, height = 80): SceneElement {
  return {
    id,
    type: 'shape',
    position: { x, y },
    size: { width, height },
    rotation: 0,
    opacity: 1,
    zIndex: 10,
    content: {
      shapeType: 'rectangle',
      fill: '#1e3a5f',
      stroke: '#3b82f6',
      label: id,
    } satisfies ShapeContent,
  }
}

function makeConnectedLine(
  id: string,
  startElId: string,
  endElId: string,
): SceneElement {
  return {
    id,
    type: 'line',
    position: { x: 200, y: 140 },
    size: { width: 200, height: 1 },
    rotation: 0,
    opacity: 1,
    zIndex: 5,
    content: {
      lineType: 'elbow',
      x1: 0,
      y1: 0,
      x2: 1,
      y2: 0,
      style: 'solid',
      arrow: 'end',
      color: '#ffffff',
      strokeWidth: 2,
      startConnection: { elementId: startElId, handleId: 'right' },
      endConnection: { elementId: endElId, handleId: 'left' },
    } satisfies LineContent,
  }
}

describe('connection-geometry and snap helpers', () => {
  beforeEach(() => {
    const project: Project = {
      id: 'proj-conn-test',
      name: 'Conn Test',
      description: '',
      createdAt: 1,
      updatedAt: 1,
      synced: false,
      shareKey: 'share-test',
      visibility: 'private',
      transitions: [],
      prototypeLayout: {},
      slides: [
        {
          id: 'slide-1',
          name: 'Slide 1',
          background: '#0a0a0a',
          elements: [
            makeShape('shape-a', 100, 100, 100, 80), // right anchor: (200, 140)
            makeShape('shape-b', 400, 100, 100, 80), // left anchor: (400, 140)
            makeConnectedLine('line-1', 'shape-a', 'shape-b'),
          ],
        },
      ],
    }

    useEditorStore.setState({
      projects: [project],
      activeProjectId: 'proj-conn-test',
      activeSlideIndex: 0,
      selectedElementIds: [],
    })
  })

  it('skips section containers and excludedAnchor in findConnectionSnapTarget', () => {
    const section: SceneElement = {
      id: 'sec-1',
      type: 'section',
      position: { x: 50, y: 50 },
      size: { width: 400, height: 300 },
      rotation: 0,
      opacity: 1,
      zIndex: 1,
      content: {
        label: 'Cluster',
        backgroundColor: 'rgba(0,0,0,0.2)',
        borderColor: '#3b82f6',
        borderStyle: 'dashed',
        borderWidth: 2,
        cornerRadius: 12,
      },
    }
    const shape = makeShape('shape-a', 100, 100, 100, 80)

    // Near section top center (250, 50) -> should NOT snap to section
    expect(findConnectionSnapTarget(250, 50, new Set(), [section])).toBeNull()

    // Shape's right anchor is (200, 140). Excluding shape-a:right should skip it
    // while center (150, 140) is 50px away (> threshold 30).
    expect(
      findConnectionSnapTarget(200, 140, new Set(), [shape], 30, {
        elementId: 'shape-a',
        handleId: 'right',
      }),
    ).toBeNull()
  })

  it('updates connected lines when either start or end shape moves and leaves unconnected lines untouched', () => {
    const unconnectedLine: SceneElement = {
      id: 'line-free',
      type: 'line',
      position: { x: 10, y: 10 },
      size: { width: 50, height: 50 },
      rotation: 0,
      opacity: 1,
      zIndex: 5,
      content: {
        lineType: 'curved',
        x1: 0,
        y1: 0,
        x2: 1,
        y2: 1,
        style: 'solid',
        arrow: 'end',
        color: '#fff',
        strokeWidth: 2,
        customPath: 'M 0 0 L 50 50',
      },
    }

    const shapeA = makeShape('shape-a', 100, 100, 100, 80) // right: (200, 140)
    const shapeBMoved = makeShape('shape-b', 500, 260, 100, 80) // left: (500, 300)
    const line = makeConnectedLine('line-1', 'shape-a', 'shape-b')

    const next = recalcLinesOnSlide([shapeA, shapeBMoved, line, unconnectedLine])
    const updatedLine = next.find((el) => el.id === 'line-1')!
    const updatedFree = next.find((el) => el.id === 'line-free')!
    const lc = updatedLine.content as LineContent

    expect(updatedLine.position).toEqual({ x: 200, y: 140 })
    expect(updatedLine.size).toEqual({ width: 300, height: 160 })
    expect(lc.x1).toBeCloseTo(0)
    expect(lc.y1).toBeCloseTo(0)
    expect(lc.x2).toBeCloseTo(1)
    expect(lc.y2).toBeCloseTo(1)
    expect(lc.startConnection).toEqual({ elementId: 'shape-a', handleId: 'right' })
    expect(lc.endConnection).toEqual({ elementId: 'shape-b', handleId: 'left' })

    // Unconnected line preserves exact object identity and customPath
    expect(updatedFree).toBe(unconnectedLine)
    expect((updatedFree.content as LineContent).customPath).toBe('M 0 0 L 50 50')
  })

  it('drops stored ELK waypoints when a connected node moves', () => {
    const shapeA = makeShape('shape-a', 100, 100, 100, 80)
    const shapeBMoved = makeShape('shape-b', 520, 240, 100, 80)
    const line = makeConnectedLine('line-1', 'shape-a', 'shape-b')
    line.content = {
      ...(line.content as LineContent),
      routedPoints: [{ x: 200, y: 140 }, { x: 300, y: 140 }, { x: 400, y: 140 }],
    }

    const next = recalcLinesOnSlide([shapeA, shapeBMoved, line])
    const updated = next.find(element => element.id === 'line-1')!
    expect((updated.content as LineContent).routedPoints).toBeUndefined()
  })

  it('live-updates connected arrow during silent updateElementsBatch drags', () => {
    useEditorStore.getState().updateElementsBatch(
      [{ id: 'shape-b', changes: { position: { x: 520, y: 220 } } }],
      { silent: true },
    )

    const slide = useEditorStore.getState().activeSlide()!
    const line = slide.elements.find((el) => el.id === 'line-1')!
    const lc = line.content as LineContent

    // shape-a right anchor stays at (200, 140), shape-b left anchor moved to (520, 260)
    const startAbsX = line.position.x + lc.x1 * line.size.width
    const startAbsY = line.position.y + lc.y1 * line.size.height
    const endAbsX = line.position.x + lc.x2 * line.size.width
    const endAbsY = line.position.y + lc.y2 * line.size.height

    expect({ x: startAbsX, y: startAbsY }).toEqual({ x: 200, y: 140 })
    expect({ x: endAbsX, y: endAbsY }).toEqual({ x: 520, y: 260 })
    expect(lc.startConnection).toEqual({ elementId: 'shape-a', handleId: 'right' })
    expect(lc.endConnection).toEqual({ elementId: 'shape-b', handleId: 'left' })
  })
})
