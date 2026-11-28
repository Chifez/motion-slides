import type { SceneElement, LineContent, Position, TableContent } from '@motionslides/shared'
import { getTableRowCenterY, parseRowConnectionHandle } from '@/lib/table-geometry'

/**
 * Given a connection descriptor { elementId, handleId } and the current element
 * list, resolve the absolute canvas position of that anchor point.
 */
export function getConnectionPos(
  conn: { elementId: string; handleId: string },
  elements: SceneElement[],
): Position | null {
  const target = elements.find((e) => e.id === conn.elementId)
  if (!target) return null

  const { x, y } = target.position
  const { width: w, height: h } = target.size

  if (target.type === 'table') {
    const parsedRow = parseRowConnectionHandle(conn.handleId)
    if (parsedRow) {
      const rowY = getTableRowCenterY(target.content as TableContent, h, parsedRow.rowId)
      return {
        x: parsedRow.side === 'left' ? x : x + w,
        y: y + (rowY ?? h / 2),
      }
    }
  }

  switch (conn.handleId) {
    case 'top': return { x: x + w / 2, y }
    case 'bottom': return { x: x + w / 2, y: y + h }
    case 'left': return { x, y: y + h / 2 }
    case 'right': return { x: x + w, y: y + h / 2 }
    case 'center':
    default: return { x: x + w / 2, y: y + h / 2 }
  }
}

/**
 * Walk every line element on a slide and recompute its bounding box +
 * normalised x1/y1/x2/y2 from whatever connections are currently set.
 */
export function recalcLinesOnSlide(elements: SceneElement[]): SceneElement[] {
  let changed = false

  const next = elements.map((el) => {
    if (el.type !== 'line') return el

    const content = el.content as LineContent
    const hasConnections =
      Boolean(content.startConnection) ||
      Boolean(content.endConnection) ||
      Boolean(content.branches?.some((b) => Boolean(b.connection)))
    if (!hasConnections) return el

    const isFork = content.lineType === 'branching'

    const points: Position[] = []

    const startPos = content.startConnection
      ? getConnectionPos(content.startConnection, elements)
      : { x: el.position.x + content.x1 * el.size.width, y: el.position.y + content.y1 * el.size.height }
    if (startPos) points.push(startPos)

    const endPos = !isFork || content.endConnection
      ? (content.endConnection
          ? getConnectionPos(content.endConnection, elements)
          : { x: el.position.x + content.x2 * el.size.width, y: el.position.y + content.y2 * el.size.height })
      : null
    if (endPos && !isFork) points.push(endPos)

    const branchPositions: (Position | null)[] = (content.branches || []).map(b => {
      if (b.connection) return getConnectionPos(b.connection, elements)
      return { x: el.position.x + b.x * el.size.width, y: el.position.y + b.y * el.size.height }
    })
    branchPositions.forEach(p => { if (p) points.push(p) })

    if (points.length < 2) return el

    const minX = Math.min(...points.map(p => p.x))
    const minY = Math.min(...points.map(p => p.y))
    const maxX = Math.max(...points.map(p => p.x))
    const maxY = Math.max(...points.map(p => p.y))
    const newW = Math.max(1, maxX - minX)
    const newH = Math.max(1, maxY - minY)

    const nx1 = startPos ? (startPos.x - minX) / newW : content.x1
    const ny1 = startPos ? (startPos.y - minY) / newH : content.y1
    
    // For branching lines the end-point is not part of the bbox, so we must
    // leave x2/y2 unchanged to avoid overwriting them with stale values.
    const nx2 = (!isFork && endPos) ? (endPos.x - minX) / newW : content.x2
    const ny2 = (!isFork && endPos) ? (endPos.y - minY) / newH : content.y2

    const nBranches = (content.branches || []).map((b, i) => {
      const p = branchPositions[i]
      if (!p) return b
      return { ...b, x: (p.x - minX) / newW, y: (p.y - minY) / newH }
    })

    const hasBranchesChanged = JSON.stringify(content.branches) !== JSON.stringify(nBranches)
    if (
      el.position.x === minX && el.position.y === minY &&
      el.size.width === newW && el.size.height === newH &&
      content.x1 === nx1 && content.y1 === ny1 &&
      (isFork || (content.x2 === nx2 && content.y2 === ny2)) &&
      !hasBranchesChanged
    ) return el

    changed = true
    return {
      ...el,
      position: { x: minX, y: minY },
      size: { width: newW, height: newH },
      content: { 
        ...content, 
        x1: nx1, y1: ny1, 
        x2: nx2, y2: ny2,
        branches: nBranches,
        customPath: undefined,
        routedPoints: undefined,
      },
    }
  })

  return changed ? next : elements
}
