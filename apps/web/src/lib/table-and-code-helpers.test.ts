import { describe, it, expect } from 'vitest'
import type { SceneElement, TableContent } from '@motionslides/shared'
import {
  TABLE_COL_HEADER_HEIGHT,
  TABLE_TITLE_BAR_HEIGHT,
  findConnectionSnapTarget,
  getElementConnectionAnchors,
  getTableRowCenterY,
  normalizeHandleSide,
  parseRowConnectionHandle,
} from './table-geometry'
import {
  formatLineRangeSpec,
  formatLineTonesSpec,
  parseLineRangeSpec,
  parseLineTonesSpec,
} from './code-highlights'
import { getConnectionPos } from '../store/slices/element-slice'

function makeTableElement(rows: TableContent['rows'], title = 'Matrix'): SceneElement {
  return {
    id: 'tbl-1',
    type: 'table',
    position: { x: 100, y: 100 },
    size: { width: 600, height: 276 },
    rotation: 0,
    opacity: 1,
    zIndex: 10,
    content: {
      title,
      columns: [
        { id: 'c1', header: 'Tier' },
        { id: 'c2', header: 'Latency' },
      ],
      rows,
    } satisfies TableContent,
  }
}

describe('table-geometry helpers', () => {
  it('calculates row center Y offsets accurately with and without title bar', () => {
    const tableWithTitle = makeTableElement([
      { id: 'r1', cells: { c1: 'Edge', c2: '10ms' } },
      { id: 'r2', cells: { c1: 'Core', c2: '30ms' } },
    ])
    const withTitleContent = tableWithTitle.content as TableContent
    // topChrome = 40 + 36 = 76; body = 200; rowHeight = 100 -> r1 center = 126, r2 center = 226
    expect(getTableRowCenterY(withTitleContent, 276, 'r1')).toBeCloseTo(
      TABLE_TITLE_BAR_HEIGHT + TABLE_COL_HEADER_HEIGHT + 50,
    )
    expect(getTableRowCenterY(withTitleContent, 276, 'r2')).toBeCloseTo(
      TABLE_TITLE_BAR_HEIGHT + TABLE_COL_HEADER_HEIGHT + 150,
    )
    expect(getTableRowCenterY(withTitleContent, 276, 'missing')).toBeNull()

    const noTitleContent: TableContent = { ...withTitleContent, title: '' }
    // topChrome = 36; body = 240; rowHeight = 120 -> r1 center = 96
    expect(getTableRowCenterY(noTitleContent, 276, 'r1')).toBeCloseTo(
      TABLE_COL_HEADER_HEIGHT + 60,
    )
  })

  it('parses and normalizes row connection handles', () => {
    expect(parseRowConnectionHandle('row:r-edge:left')).toEqual({ rowId: 'r-edge', side: 'left' })
    expect(parseRowConnectionHandle('row:r-edge:right')).toEqual({ rowId: 'r-edge', side: 'right' })
    expect(parseRowConnectionHandle('row::left')).toBeNull()
    expect(parseRowConnectionHandle('top')).toBeNull()

    expect(normalizeHandleSide('row:r1:left')).toBe('left')
    expect(normalizeHandleSide('row:r1:right')).toBe('right')
    expect(normalizeHandleSide('bottom')).toBe('bottom')
  })

  it('resolves getConnectionPos for table rows and updates when rows reorder', () => {
    const r1 = { id: 'r1', cells: { c1: 'One', c2: '1' } }
    const r2 = { id: 'r2', cells: { c1: 'Two', c2: '2' } }
    const tableA = makeTableElement([r1, r2])
    const tableReordered = makeTableElement([r2, r1])

    const posBefore = getConnectionPos({ elementId: 'tbl-1', handleId: 'row:r1:right' }, [tableA])
    const posAfter = getConnectionPos({ elementId: 'tbl-1', handleId: 'row:r1:right' }, [tableReordered])

    expect(posBefore).toEqual({ x: 700, y: 226 })
    expect(posAfter).toEqual({ x: 700, y: 326 })
  })

  it('emits row + box anchors and prefers nearby row ports over box midpoint', () => {
    const table = makeTableElement([
      { id: 'r1', cells: { c1: 'One', c2: '1' } },
      { id: 'r2', cells: { c1: 'Two', c2: '2' } },
    ])
    const anchors = getElementConnectionAnchors(table)
    expect(anchors).toHaveLength(9) // 4 row anchors + 5 box anchors

    const snap = findConnectionSnapTarget(104, 224, new Set(), [table])
    expect(snap).not.toBeNull()
    expect(snap?.handleId).toBe('row:r1:left')
  })
})

describe('code-highlights helpers', () => {
  it('parses and formats line focus ranges', () => {
    expect(parseLineRangeSpec('1-3, 7, 3-4, 12-10')).toEqual([1, 2, 3, 4, 7, 10, 11, 12])
    expect(parseLineRangeSpec('')).toEqual([])
    expect(formatLineRangeSpec([1, 2, 3, 7, 10, 11])).toBe('1-3, 7, 10-11')
  })

  it('parses and formats line diff tones', () => {
    expect(parseLineTonesSpec('+4-5, -6, ~8-9')).toEqual({
      4: 'added',
      5: 'added',
      6: 'removed',
      8: 'changed',
      9: 'changed',
    })
    expect(
      formatLineTonesSpec({ 4: 'added', 5: 'added', 6: 'removed', 8: 'changed' }),
    ).toBe('+4-5, -6, ~8')
  })
})
