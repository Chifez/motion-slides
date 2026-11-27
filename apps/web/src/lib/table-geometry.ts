import type {
  ConnectionHandleId,
  Position,
  SceneElement,
  TableCell,
  TableContent,
} from '@motionslides/shared'

export const TABLE_TITLE_BAR_HEIGHT = 40
export const TABLE_COL_HEADER_HEIGHT = 36

export function hasTableTitleBar(content: TableContent): boolean {
  return Boolean(content.title?.trim() || content.subtitle?.trim())
}

export function getTableTopChromeHeight(content: TableContent): number {
  return (hasTableTitleBar(content) ? TABLE_TITLE_BAR_HEIGHT : 0) + TABLE_COL_HEADER_HEIGHT
}

/**
 * Computes the local Y center offset (from top of the TableElement) for a given rowId.
 * Returns null if rowId is not found in content.rows.
 */
export function getTableRowCenterY(
  content: TableContent,
  totalHeight: number,
  rowId: string,
): number | null {
  const rowIndex = content.rows.findIndex((r) => r.id === rowId)
  if (rowIndex === -1) return null

  const topChrome = getTableTopChromeHeight(content)
  const rowCount = Math.max(1, content.rows.length)
  const bodyHeight = Math.max(24, totalHeight - topChrome)
  const rowHeight = bodyHeight / rowCount

  return topChrome + (rowIndex + 0.5) * rowHeight
}

export function normalizeTableCell(raw: string | TableCell | undefined): TableCell {
  if (raw === undefined) return { text: '' }
  if (typeof raw === 'string') return { text: raw }
  return raw
}

export interface ParsedRowHandle {
  rowId: string
  side: 'left' | 'right'
}

export function parseRowConnectionHandle(handleId?: string): ParsedRowHandle | null {
  if (!handleId || !handleId.startsWith('row:')) return null
  const lastColon = handleId.lastIndexOf(':')
  if (lastColon <= 4) return null
  const rowId = handleId.slice(4, lastColon)
  const side = handleId.slice(lastColon + 1)
  if (!rowId || (side !== 'left' && side !== 'right')) return null
  return { rowId, side }
}

export function normalizeHandleSide(
  handleId?: string,
): 'top' | 'bottom' | 'left' | 'right' | 'center' | undefined {
  if (!handleId) return undefined
  const parsedRow = parseRowConnectionHandle(handleId)
  if (parsedRow) return parsedRow.side
  if (
    handleId === 'top' ||
    handleId === 'bottom' ||
    handleId === 'left' ||
    handleId === 'right' ||
    handleId === 'center'
  ) {
    return handleId
  }
  return undefined
}

export interface ConnectionAnchor {
  id: ConnectionHandleId
  p: Position
  kind: 'box' | 'row'
}

export function getElementConnectionAnchors(element: SceneElement): ConnectionAnchor[] {
  const { x, y } = element.position
  const { width: w, height: h } = element.size
  const anchors: ConnectionAnchor[] = []

  if (element.type === 'table') {
    const content = element.content as TableContent
    for (const row of content.rows ?? []) {
      const centerY = getTableRowCenterY(content, h, row.id)
      if (centerY !== null) {
        anchors.push(
          { id: `row:${row.id}:left`, p: { x, y: y + centerY }, kind: 'row' },
          { id: `row:${row.id}:right`, p: { x: x + w, y: y + centerY }, kind: 'row' },
        )
      }
    }
  }

  anchors.push(
    { id: 'top', p: { x: x + w / 2, y }, kind: 'box' },
    { id: 'bottom', p: { x: x + w / 2, y: y + h }, kind: 'box' },
    { id: 'left', p: { x, y: y + h / 2 }, kind: 'box' },
    { id: 'right', p: { x: x + w, y: y + h / 2 }, kind: 'box' },
    { id: 'center', p: { x: x + w / 2, y: y + h / 2 }, kind: 'box' },
  )

  return anchors
}

export function formatConnectionHandleLabel(handleId: string): string {
  const parsed = parseRowConnectionHandle(handleId)
  if (parsed) {
    return `Row (${parsed.rowId} · ${parsed.side})`
  }
  return handleId
}

export interface ConnectionSnapResult {
  elementId: string
  handleId: ConnectionHandleId
  pos: Position
}

/**
 * Finds the closest connectable anchor within `threshold` px of `(absX, absY)`.
 * Table row anchors within 22px receive a slight distance preference (-4px) so
 * they win cleanly over the table's box midpoint handle.
 */
export function findConnectionSnapTarget(
  absX: number,
  absY: number,
  excludedIds: Set<string>,
  elements: SceneElement[],
  threshold = 30,
  excludedAnchor?: { elementId: string; handleId: string },
): ConnectionSnapResult | null {
  let best: ConnectionSnapResult | null = null
  let bestScore = Infinity

  for (const other of elements) {
    if (excludedIds.has(other.id) || other.type === 'line' || other.type === 'section') continue
    const anchors = getElementConnectionAnchors(other)
    for (const anchor of anchors) {
      if (
        excludedAnchor &&
        excludedAnchor.elementId === other.id &&
        excludedAnchor.handleId === anchor.id
      ) {
        continue
      }
      const dist = Math.hypot(anchor.p.x - absX, anchor.p.y - absY)
      if (dist >= threshold) continue
      const score = anchor.kind === 'row' && dist < 22 ? dist - 4 : dist
      if (score < bestScore) {
        bestScore = score
        best = { elementId: other.id, handleId: anchor.id, pos: anchor.p }
      }
    }
  }

  return best
}
