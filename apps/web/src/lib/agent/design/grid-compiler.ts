import type { Slide, TextContent } from '@motionslides/shared'
import type { ComposedSlide, CustomGridSpecSchema } from './composed-schema'
import type { z } from 'zod'
import { composer, type Box } from './composer'
import type { DesignDirection } from './directions'
import { getContrastRatio } from '../evaluation/static-evaluator'

type Grid = z.infer<typeof CustomGridSpecSchema>
const COL_WIDTH = (1120 - 11 * 20) / 12
const ROW_HEIGHT = (472 - 7 * 18) / 8

function cellBox(cell: Grid['cells'][number]): Box {
  return [
    80 + (cell.colStart - 1) * (COL_WIDTH + 20),
    180 + (cell.rowStart - 1) * (ROW_HEIGHT + 18),
    cell.colSpan * COL_WIDTH + (cell.colSpan - 1) * 20,
    cell.rowSpan * ROW_HEIGHT + (cell.rowSpan - 1) * 18,
  ]
}

/** Fails before a scene mutation; gives the exact offending cell and grid coordinate. */
export function validateCustomGrid(grid: Grid, title: string): void {
  const occupied = new Map<string, string>()
  const ids = new Set<string>()
  for (const cell of grid.cells) {
    if (ids.has(cell.id)) throw new Error(`Slide "${title}": duplicate grid cell ID "${cell.id}".`)
    ids.add(cell.id)
    if (cell.colStart + cell.colSpan - 1 > 12 || cell.rowStart + cell.rowSpan - 1 > 8) {
      throw new Error(`Slide "${title}": cell "${cell.id}" extends beyond the 12×8 grid.`)
    }
    if ((cell.slot.kind === 'text' && ['body', 'quote'].includes(cell.slot.role) || cell.slot.kind === 'list' || cell.slot.kind === 'callout') && cell.colSpan < 3) {
      throw new Error(`Slide "${title}": cell "${cell.id}" needs at least 3 columns for body copy.`)
    }
    if (cell.slot.kind === 'stat' && cell.rowSpan < 2) throw new Error(`Slide "${title}": cell "${cell.id}" needs at least 2 rows for a stat.`)
    if (cell.slot.kind === 'stat' && cell.slot.detail && cell.rowSpan < 4) throw new Error(`Slide "${title}": cell "${cell.id}" needs at least 4 rows for stat detail.`)
    for (let row = cell.rowStart; row < cell.rowStart + cell.rowSpan; row++) {
      for (let col = cell.colStart; col < cell.colStart + cell.colSpan; col++) {
        const key = `${col}:${row}`
        const owner = occupied.get(key)
        if (owner) throw new Error(`Cell "${cell.id}" overlaps cell "${owner}" at col ${col}, row ${row}.`)
        occupied.set(key, cell.id)
      }
    }
  }
}

export function composeCustomGrid(slide: ComposedSlide, d: DesignDirection): Pick<Slide, 'elements' | 'background'> {
  const grid = slide.grid!
  validateCustomGrid(grid, slide.title)
  const c = composer(slide, d)
  c.text('kicker', slide.kicker, [80, 32, 1120, 28], 16, d.muted)
  c.text('title', slide.title, [80, 76, 1120, 92], 44, d.ink, true)
  for (const cell of grid.cells) {
    const [x, y, w, h] = cellBox(cell)
    const role = `grid-${cell.id}`
    const fill = cell.surface === 'accent' ? d.accent : cell.surface === 'tinted' ? d.secondary : d.surface
    const preferredInk = cell.surface === 'accent' ? d.accentInk : d.ink
    const ink = cell.surface === 'none' || getContrastRatio(preferredInk, fill) >= 4.5
      ? preferredInk
      : [d.ink, d.accentInk, '#FFFFFF', '#172338']
        .sort((a, b) => getContrastRatio(b, fill) - getContrastRatio(a, fill))[0]
    const muted = cell.surface !== 'none' && getContrastRatio(d.muted, fill) < 4.5 ? ink : d.muted
    if (cell.surface !== 'none') c.field(`${role}-surface`, [x, y, w, h], fill, true)
    const box: Box = [x + 20, y + 16, w - 40, h - 32]
    const s = cell.slot
    if (s.kind === 'image') {
      c.picture(`${role}-image`, s.image, [x, y, w, h], 'rounded')
    } else if (s.kind === 'text') {
      const size = { kicker: 16, display: 48, heading: 28, body: 20, quote: 36 }[s.role]
      c.text(`${role}-text`, s.text, box, size, s.role === 'kicker' ? muted : ink, s.role === 'display' || s.role === 'heading' || s.role === 'quote')
      if (s.align) (c.elements.at(-1)!.content as TextContent).align = s.align
    } else if (s.kind === 'stat') {
      const compact = cell.rowSpan <= 2
      const valueHeight = compact ? 38 : 74
      const labelY = box[1] + valueHeight + 4
      c.text(`${role}-value`, s.value, [box[0], box[1], box[2], valueHeight], compact ? 32 : 56, cell.surface === 'accent' ? ink : d.accent, true)
      c.text(`${role}-label`, s.label, [box[0], labelY, box[2], compact ? 26 : 46], compact ? 16 : 23, ink, true)
      if (s.detail) c.text(`${role}-detail`, s.detail, [box[0], labelY + (compact ? 34 : 52), box[2], box[1] + box[3] - labelY - (compact ? 34 : 52)], 16, muted)
    } else if (s.kind === 'list') {
      const headingHeight = s.heading ? 46 : 0
      c.text(`${role}-heading`, s.heading, [box[0], box[1], box[2], headingHeight], 24, ink, true)
      c.text(`${role}-bullets`, s.bullets.map(b => `• ${b}`).join('\n'), [box[0], box[1] + headingHeight + 8, box[2], box[3] - headingHeight - 8], 19, muted)
    } else {
      const badgeHeight = s.badge ? 28 : 0
      c.text(`${role}-badge`, s.badge, [box[0], box[1], box[2], badgeHeight], 16, muted)
      c.text(`${role}-heading`, s.heading, [box[0], box[1] + badgeHeight + 8, box[2], 72], 28, ink, true)
      c.text(`${role}-body`, s.body, [box[0], box[1] + badgeHeight + 88, box[2], box[3] - badgeHeight - 88], 18, muted)
    }
  }
  c.text('source', slide.source, [80, 670, 1120, 36], 14, d.muted)
  return { elements: c.elements, background: d.canvas }
}
