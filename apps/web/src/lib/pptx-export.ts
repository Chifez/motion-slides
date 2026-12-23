import type PptxGenJS from 'pptxgenjs'
import type {
  ChartContent,
  CodeContent,
  Connection,
  ImageContent,
  LineContent,
  Position,
  Project,
  SceneElement,
  SectionContent,
  ShapeContent,
  Slide,
  TableCell,
  TableContent,
  TextContent,
} from '@motionslides/shared'
import { downloadBlob } from './export-engine'

export interface ParsedPptxColor {
  hex: string
  /** 0 = fully opaque, 100 = fully transparent (PptxGenJS convention) */
  transparency: number
}

const NAMED_COLORS: Record<string, string> = {
  white: 'FFFFFF',
  black: '000000',
  red: 'EF4444',
  blue: '3B82F6',
  green: '22C55E',
  yellow: 'EAB308',
  orange: 'F97316',
  purple: 'A855F7',
  gray: '71717A',
  grey: '71717A',
}

function byteToHex(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0')
    .toUpperCase()
}

/**
 * Parses CSS hex, rgb/rgba, named colors, or the first color stop of a CSS
 * gradient into PptxGenJS `{ hex, transparency }` format.
 */
export function parseColorToPptx(raw?: string | null): ParsedPptxColor | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed.toLowerCase() === 'transparent' || trimmed.toLowerCase() === 'none') {
    return null
  }

  const lower = trimmed.toLowerCase()
  if (NAMED_COLORS[lower]) {
    return { hex: NAMED_COLORS[lower], transparency: 0 }
  }

  // Extract first color stop from CSS gradients
  if (lower.includes('gradient(')) {
    const colorMatch = trimmed.match(/#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)/)
    if (colorMatch) {
      return parseColorToPptx(colorMatch[0])
    }
    return { hex: '09090B', transparency: 0 }
  }

  // Hex: #rgb, #rgba, #rrggbb, #rrggbbaa
  if (trimmed.startsWith('#')) {
    const h = trimmed.slice(1)
    if (h.length === 3 || h.length === 4) {
      const r = h[0] + h[0]
      const g = h[1] + h[1]
      const b = h[2] + h[2]
      const alpha = h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1
      return {
        hex: `${r}${g}${b}`.toUpperCase(),
        transparency: Math.round((1 - alpha) * 100),
      }
    }
    if (h.length === 6 || h.length === 8) {
      const alpha = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1
      return {
        hex: h.slice(0, 6).toUpperCase(),
        transparency: Math.round((1 - alpha) * 100),
      }
    }
  }

  // rgb(r, g, b) / rgba(r, g, b, a)
  const rgbaMatch = trimmed.match(
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i,
  )
  if (rgbaMatch) {
    const r = Number(rgbaMatch[1])
    const g = Number(rgbaMatch[2])
    const b = Number(rgbaMatch[3])
    let alpha = 1
    if (rgbaMatch[4]) {
      alpha = rgbaMatch[4].endsWith('%')
        ? parseFloat(rgbaMatch[4]) / 100
        : parseFloat(rgbaMatch[4])
    }
    if (!Number.isFinite(alpha)) alpha = 1
    if (alpha <= 0.01) return null
    return {
      hex: `${byteToHex(r)}${byteToHex(g)}${byteToHex(b)}`,
      transparency: Math.max(0, Math.min(99, Math.round((1 - alpha) * 100))),
    }
  }

  return null
}

function combineTransparency(colorTransparency: number, elementOpacity: number): number {
  const effectiveAlpha = (1 - colorTransparency / 100) * Math.max(0, Math.min(1, elementOpacity))
  return Math.max(0, Math.min(99, Math.round((1 - effectiveAlpha) * 100)))
}

function getSlideDimensionsInches(project: Project): {
  widthIn: number
  heightIn: number
  stageW: number
  stageH: number
} {
  const ratio = project.playbackSettings?.aspectRatio ?? '16:9'
  const firstSlide = project.slides[0]
  const stageW = firstSlide?.customWidth ?? project.playbackSettings?.customWidth ?? (
    ratio === '9:16' ? 720 : ratio === '1:1' ? 1080 : ratio === '4:3' ? 1024 : 1280
  )
  const stageH = firstSlide?.customHeight ?? project.playbackSettings?.customHeight ?? (
    ratio === '9:16' ? 1280 : ratio === '1:1' ? 1080 : ratio === '4:3' ? 768 : 720
  )

  if (ratio === '9:16') return { widthIn: 5.625, heightIn: 10, stageW, stageH }
  if (ratio === '1:1') return { widthIn: 7.5, heightIn: 7.5, stageW, stageH }
  if (ratio === '4:3') return { widthIn: 10, heightIn: 7.5, stageW, stageH }
  return { widthIn: 10, heightIn: 5.625, stageW, stageH }
}

function resolveHandlePoint(el: SceneElement, handleId: Connection['handleId']): Position {
  const { x, y } = el.position
  const { width, height } = el.size
  if (handleId === 'top') return { x: x + width / 2, y }
  if (handleId === 'bottom') return { x: x + width / 2, y: y + height }
  if (handleId === 'left') return { x, y: y + height / 2 }
  if (handleId === 'right') return { x: x + width, y: y + height / 2 }
  if (typeof handleId === 'string' && handleId.endsWith(':left')) return { x, y: y + height / 2 }
  if (typeof handleId === 'string' && handleId.endsWith(':right')) return { x: x + width, y: y + height / 2 }
  return { x: x + width / 2, y: y + height / 2 }
}

function mapFontFamily(raw?: string): string {
  if (!raw) return 'Inter'
  const first = raw.split(',')[0]?.replace(/['"]/g, '').trim()
  if (!first || first === 'sans-serif' || first === 'system-ui') return 'Arial'
  if (first === 'monospace' || first === 'ui-monospace') return 'Courier New'
  return first
}

async function fetchImageAsDataUri(src: string): Promise<string | null> {
  if (!src) return null
  if (src.startsWith('data:image/')) return src
  if (typeof fetch !== 'function') return null

  try {
    const response = await fetch(src)
    if (!response.ok) return null
    const blob = await response.blob()
    if (!blob.type.startsWith('image/') || blob.type === 'image/svg+xml') {
      return null
    }
    const arrayBuffer = await blob.arrayBuffer()
    const bytes = new Uint8Array(arrayBuffer)
    let binary = ''
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i])
    }
    const base64 = btoa(binary)
    return `data:${blob.type};base64,${base64}`
  } catch {
    return null
  }
}

function toDashType(style?: 'solid' | 'dashed' | 'dotted' | 'none'): 'solid' | 'dash' | 'sysDot' | undefined {
  if (style === 'dashed') return 'dash'
  if (style === 'dotted') return 'sysDot'
  if (style === 'none') return undefined
  return 'solid'
}

function getToneHex(tone?: TableCell['tone']): string | null {
  switch (tone) {
    case 'success': return '34D399'
    case 'warning': return 'FBBF24'
    case 'danger': return 'F87171'
    case 'info': return '60A5FA'
    case 'muted': return 'A1A1AA'
    default: return null
  }
}

interface StageMapper {
  x: (px: number) => number
  y: (px: number) => number
  w: (px: number) => number
  h: (px: number) => number
  pt: (px: number) => number
}

function createStageMapper(stageW: number, stageH: number, widthIn: number, heightIn: number): StageMapper {
  return {
    x: (px) => (px / stageW) * widthIn,
    y: (px) => (px / stageH) * heightIn,
    w: (px) => Math.max(0.05, (px / stageW) * widthIn),
    h: (px) => Math.max(0.05, (px / stageH) * heightIn),
    pt: (px) => Math.max(7, Math.round((px / stageH) * heightIn * 72 * 10) / 10),
  }
}

function addSectionElement(
  pptx: PptxGenJS,
  pptxSlide: PptxGenJS.Slide,
  el: SceneElement,
  m: StageMapper,
) {
  const c = el.content as SectionContent
  const fill = parseColorToPptx(c.backgroundColor)
  const border = parseColorToPptx(c.borderColor)
  const x = m.x(el.position.x)
  const y = m.y(el.position.y)
  const w = m.w(el.size.width)
  const h = m.h(el.size.height)

  pptxSlide.addShape(
    c.cornerRadius > 0 ? pptx.ShapeType.roundRect : pptx.ShapeType.rect,
    {
      x,
      y,
      w,
      h,
      rectRadius: c.cornerRadius > 0 ? Math.min(0.25, m.w(c.cornerRadius)) : undefined,
      fill: fill
        ? { color: fill.hex, transparency: combineTransparency(fill.transparency, el.opacity) }
        : { color: 'FFFFFF', transparency: 96 },
      line: border && c.borderStyle !== 'none'
        ? {
            color: border.hex,
            width: Math.max(0.75, (c.borderWidth || 1) * 0.75),
            dashType: toDashType(c.borderStyle),
            transparency: combineTransparency(border.transparency, el.opacity),
          }
        : undefined,
    },
  )

  if (c.label) {
    pptxSlide.addText(c.label.toUpperCase(), {
      x: x + 0.1,
      y: y + 0.06,
      w: Math.max(0.8, w - 0.2),
      h: 0.28,
      fontSize: m.pt(c.labelFontSize ?? 11),
      fontFace: 'Courier New',
      bold: true,
      color: border?.hex ?? 'A1A1AA',
      valign: 'top',
      margin: 0,
    })
  }
}

function addShapeElement(
  pptx: PptxGenJS,
  pptxSlide: PptxGenJS.Slide,
  el: SceneElement,
  m: StageMapper,
) {
  const c = el.content as ShapeContent
  const fill = parseColorToPptx(c.fill)
  const stroke = parseColorToPptx(c.stroke)
  const textCol = parseColorToPptx(c.textColor) ?? { hex: 'FFFFFF', transparency: 0 }

  const x = m.x(el.position.x)
  const y = m.y(el.position.y)
  const w = m.w(el.size.width)
  const h = m.h(el.size.height)

  const shapeMap: Record<string, PptxGenJS.ShapeType> = {
    rectangle: pptx.ShapeType.rect,
    'rounded-rectangle': pptx.ShapeType.roundRect,
    circle: pptx.ShapeType.ellipse,
    diamond: pptx.ShapeType.diamond,
    hexagon: pptx.ShapeType.hexagon,
    cylinder: pptx.ShapeType.can,
    database: pptx.ShapeType.can,
    bucket: pptx.ShapeType.can,
    cloud: pptx.ShapeType.cloud,
    document: pptx.ShapeType.flowChartDocument,
  }
  const resolvedShape =
    shapeMap[c.shapeType] ??
    (c.cornerRadius && c.cornerRadius > 0 ? pptx.ShapeType.roundRect : pptx.ShapeType.roundRect)

  const shapeOpts: PptxGenJS.ShapeProps = {
    x,
    y,
    w,
    h,
    rotate: el.rotation || undefined,
    rectRadius:
      resolvedShape === pptx.ShapeType.roundRect
        ? Math.min(0.3, m.w(c.cornerRadius ?? 12))
        : undefined,
    fill: fill
      ? { color: fill.hex, transparency: combineTransparency(fill.transparency, el.opacity) }
      : { color: '18181B', transparency: combineTransparency(0, el.opacity) },
    line: stroke && (c.strokeWidth ?? 1) > 0
      ? {
          color: stroke.hex,
          width: Math.max(0.5, (c.strokeWidth ?? 1.5) * 0.75),
          transparency: combineTransparency(stroke.transparency, el.opacity),
        }
      : { color: 'FFFFFF', transparency: 100, width: 0 },
  }

  pptxSlide.addShape(resolvedShape, shapeOpts)

  if (c.accentBar && c.accentBar !== 'none') {
    const accent = parseColorToPptx(c.accentColor) ?? stroke ?? { hex: '3B82F6', transparency: 0 }
    const barOpts =
      c.accentBar === 'top'
        ? { x, y, w, h: Math.min(0.06, h) }
        : { x, y, w: Math.min(0.06, w), h }
    pptxSlide.addShape(pptx.ShapeType.rect, {
      ...barOpts,
      fill: { color: accent.hex, transparency: combineTransparency(accent.transparency, el.opacity) },
      line: { color: accent.hex, transparency: 100, width: 0 },
    })
  }

  const labelText = c.label || c.iconLabel
  if (labelText || c.sublabel) {
    const runs: PptxGenJS.TextProps[] = []
    if (labelText) {
      runs.push({
        text: labelText,
        options: {
          fontSize: m.pt(c.labelFontSize ?? 14),
          fontFace: 'Inter',
          bold: true,
          color: textCol.hex,
          breakLine: Boolean(c.sublabel),
        },
      })
    }
    if (c.sublabel) {
      runs.push({
        text: c.sublabel,
        options: {
          fontSize: m.pt(Math.max(10, (c.labelFontSize ?? 14) - 2)),
          fontFace: 'Inter',
          color: 'A1A1AA',
        },
      })
    }
    pptxSlide.addText(runs, {
      x,
      y,
      w,
      h,
      align: 'center',
      valign: 'middle',
      margin: 4,
      rotate: el.rotation || undefined,
    })
  }
}

function addTextElement(
  pptx: PptxGenJS,
  pptxSlide: PptxGenJS.Slide,
  el: SceneElement,
  m: StageMapper,
) {
  const c = el.content as TextContent
  const textColor = parseColorToPptx(c.color) ?? { hex: 'FFFFFF', transparency: 0 }
  const x = m.x(el.position.x)
  const y = m.y(el.position.y)
  const w = m.w(el.size.width)
  const h = m.h(el.size.height)

  if (c.badge) {
    pptxSlide.addShape(pptx.ShapeType.roundRect, {
      x,
      y,
      w,
      h,
      rectRadius: 0.2,
      fill: { color: textColor.hex, transparency: 88 },
      line: { color: textColor.hex, width: 0.75, transparency: 65 },
    })
  }

  const lines = (c.value ?? '').split('\n')
  const isBullet = c.listStyle === 'bullet'
  const isNumbered = c.listStyle === 'numbered'

  const baseTextOpts: PptxGenJS.TextPropsOptions = {
    fontSize: m.pt(c.fontSize || 18),
    fontFace: mapFontFamily(c.fontFamily),
    bold: c.fontWeight === 'bold' || c.fontWeight === 'semibold',
    italic: c.fontStyle === 'italic',
    color: textColor.hex,
    align: c.align ?? 'left',
  }

  const textItems: PptxGenJS.TextProps[] = lines.map((line, index) => ({
    text: line,
    options: {
      ...baseTextOpts,
      breakLine: index < lines.length - 1,
      bullet: isBullet ? true : isNumbered ? { type: 'number' } : undefined,
    },
  }))

  pptxSlide.addText(textItems, {
    x,
    y,
    w,
    h,
    align: c.align ?? 'left',
    valign: c.badge ? 'middle' : 'top',
    margin: c.badge ? 4 : 2,
    rotate: el.rotation || undefined,
    wrap: true,
  })
}

function addCodeElement(
  pptx: PptxGenJS,
  pptxSlide: PptxGenJS.Slide,
  el: SceneElement,
  m: StageMapper,
) {
  const c = el.content as CodeContent
  const x = m.x(el.position.x)
  const y = m.y(el.position.y)
  const w = m.w(el.size.width)
  const h = m.h(el.size.height)

  pptxSlide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.12,
    fill: { color: '0D0D11', transparency: combineTransparency(0, el.opacity) },
    line: { color: '27272A', width: 1 },
  })

  const headerH = Math.min(0.32, h * 0.22)
  const codeHeader = c.title ? c.title : (c.language || 'code').toUpperCase()
  pptxSlide.addText(codeHeader, {
    x: x + 0.14,
    y: y + 0.05,
    w: Math.max(0.5, w - 0.28),
    h: headerH,
    fontSize: 8.5,
    fontFace: 'Courier New',
    bold: true,
    color: 'A1A1AA',
    valign: 'middle',
    margin: 0,
  })

  const codeLines = (c.value ?? '').split('\n')
  const highlighted = new Set(c.highlightLines ?? [])
  const hasHighlight = highlighted.size > 0 && c.dimUnfocusedLines !== false

  const runs: PptxGenJS.TextProps[] = codeLines.map((line, idx) => {
    const lineNum = idx + 1
    const tone = c.lineTones?.[lineNum]
    const color =
      tone === 'added'
        ? '6EE7B7'
        : tone === 'removed'
          ? 'FDA4AF'
          : tone === 'changed'
            ? 'FCD34D'
            : hasHighlight && !highlighted.has(lineNum)
              ? '71717A'
              : 'E4E4E7'
    const prefix = tone === 'added' ? '+ ' : tone === 'removed' ? '- ' : '  '
    return {
      text: `${prefix}${line}`,
      options: {
        fontSize: m.pt(c.fontSize ?? 14),
        fontFace: 'Courier New',
        color,
        breakLine: idx < codeLines.length - 1,
      },
    }
  })

  pptxSlide.addText(runs, {
    x: x + 0.12,
    y: y + headerH + 0.04,
    w: Math.max(0.5, w - 0.24),
    h: Math.max(0.2, h - headerH - 0.12),
    valign: 'top',
    margin: 2,
    wrap: true,
  })
}

function addTableElement(
  pptxSlide: PptxGenJS.Slide,
  el: SceneElement,
  m: StageMapper,
) {
  const c = el.content as TableContent
  if (!c.columns?.length) return

  const x = m.x(el.position.x)
  let y = m.y(el.position.y)
  const w = m.w(el.size.width)
  let h = m.h(el.size.height)

  const bg = parseColorToPptx(c.backgroundColor)?.hex ?? '121216'
  const textCol = parseColorToPptx(c.textColor)?.hex ?? 'F4F4F5'
  const mutedCol = parseColorToPptx(c.mutedTextColor)?.hex ?? 'A1A1AA'
  const borderCol = parseColorToPptx(c.borderColor)?.hex ?? '27272A'
  const accentCol = parseColorToPptx(c.accentColor)?.hex ?? '3B82F6'

  if (c.title) {
    const titleH = 0.34
    pptxSlide.addText(c.title, {
      x,
      y,
      w,
      h: titleH,
      fontSize: m.pt((c.headerFontSize ?? 14) + 2),
      fontFace: 'Inter',
      bold: true,
      color: textCol,
      margin: 0,
    })
    y += titleH
    h = Math.max(0.4, h - titleH)
  }

  const totalWeight = c.columns.reduce((acc, col) => acc + (col.widthWeight ?? 1), 0) || 1
  const colW = c.columns.map((col) => (w * (col.widthWeight ?? 1)) / totalWeight)

  const headerRow: PptxGenJS.TableRow = c.columns.map((col) => ({
    text: col.header,
    options: {
      bold: true,
      fontSize: m.pt(c.headerFontSize ?? 13),
      fontFace: 'Inter',
      color: textCol,
      fill: { color: '1E1E24' },
      align: col.align ?? 'left',
      valign: 'middle',
      border: { pt: 0.75, color: borderCol },
      margin: [4, 6, 4, 6],
    },
  }))

  const highlightSet = new Set(c.highlightRowIds ?? [])
  const bodyRows: PptxGenJS.TableRow[] = (c.rows ?? []).map((row, rowIdx) => {
    const isHighlighted = highlightSet.has(row.id)
    const rowFill = isHighlighted
      ? accentCol
      : c.variant === 'striped' && rowIdx % 2 === 1
        ? '18181F'
        : bg

    return c.columns.map((col) => {
      const rawCell = row.cells?.[col.id]
      const cell: TableCell =
        typeof rawCell === 'string'
          ? { text: rawCell }
          : rawCell ?? { text: '' }
      const toneHex = getToneHex(cell.tone)
      const label = [cell.text, cell.badge ? `[${cell.badge}]` : '', cell.subtext ? `\n${cell.subtext}` : '']
        .filter(Boolean)
        .join(' ')

      return {
        text: label,
        options: {
          fontSize: m.pt(c.fontSize ?? 12),
          fontFace: cell.mono ? 'Courier New' : 'Inter',
          color: toneHex ?? (cell.tone === 'muted' ? mutedCol : textCol),
          fill: { color: rowFill, transparency: isHighlighted ? 80 : 0 },
          align: col.align ?? 'left',
          valign: 'middle',
          border:
            c.variant === 'minimal'
              ? [{ pt: 0 }, { pt: 0 }, { pt: 0.5, color: borderCol }, { pt: 0 }]
              : { pt: 0.5, color: borderCol },
          margin: [4, 6, 4, 6],
        },
      }
    })
  })

  pptxSlide.addTable([headerRow, ...bodyRows], {
    x,
    y,
    w,
    h,
    colW,
    autoPage: false,
  })
}

function addChartElement(
  pptx: PptxGenJS,
  pptxSlide: PptxGenJS.Slide,
  el: SceneElement,
  m: StageMapper,
) {
  const c = el.content as ChartContent
  if (!c.data?.length) return

  const x = m.x(el.position.x)
  const y = m.y(el.position.y)
  const w = m.w(el.size.width)
  const h = m.h(el.size.height)

  const chartTypeMap: Record<ChartContent['chartType'], PptxGenJS.CHART_NAME> = {
    bar: pptx.ChartType.bar,
    line: pptx.ChartType.line,
    area: pptx.ChartType.area,
    pie: pptx.ChartType.pie,
  }

  const labels = c.data.map((d) => d.label)
  const palette = (c.colors?.length ? c.colors : ['#3B82F6', '#8B5CF6', '#10B981', '#F59E0B', '#EC4899'])
    .map((hex) => parseColorToPptx(hex)?.hex ?? '3B82F6')
  const textCol = parseColorToPptx(c.textColor)?.hex ?? 'D4D4D8'
  const gridCol = parseColorToPptx(c.gridColor)?.hex ?? '27272A'

  const seriesData =
    c.series && c.series.length > 0 && c.chartType !== 'pie'
      ? c.series.map((s) => ({
          name: s.name,
          labels,
          values: c.data.map((pt) => pt.values?.[s.key] ?? pt.value ?? 0),
        }))
      : [
          {
            name: 'Series 1',
            labels,
            values: c.data.map((pt) => pt.value ?? 0),
          },
        ]

  const seriesColors =
    c.series && c.series.length > 0 && c.chartType !== 'pie'
      ? c.series.map((s, idx) => parseColorToPptx(s.color)?.hex ?? palette[idx % palette.length])
      : c.chartType === 'pie'
        ? c.data.map((pt, idx) => parseColorToPptx(pt.color)?.hex ?? palette[idx % palette.length])
        : palette

  pptxSlide.addChart(chartTypeMap[c.chartType] ?? pptx.ChartType.bar, seriesData, {
    x,
    y,
    w,
    h,
    chartColors: seriesColors,
    barGrouping: c.isStacked ? 'stacked' : 'clustered',
    showLegend: (c.series?.length ?? 0) > 1 || c.chartType === 'pie',
    legendPos: 'b',
    legendColor: textCol,
    showValue: c.showLabels !== false,
    dataLabelColor: textCol,
    catAxisLabelColor: textCol,
    valAxisLabelColor: textCol,
    catAxisLabelFontSize: 9,
    valAxisLabelFontSize: 9,
    valGridLine: c.showGrid === false ? { style: 'none' } : { color: gridCol, size: 0.5 },
  })
}

async function addImageElement(
  pptx: PptxGenJS,
  pptxSlide: PptxGenJS.Slide,
  el: SceneElement,
  m: StageMapper,
) {
  const c = el.content as ImageContent
  const x = m.x(el.position.x)
  const y = m.y(el.position.y)
  const w = m.w(el.size.width)
  const h = m.h(el.size.height)

  const dataUri = await fetchImageAsDataUri(c.src)
  if (dataUri) {
    pptxSlide.addImage({
      data: dataUri,
      x,
      y,
      w,
      h,
      rotate: el.rotation || undefined,
      rounding: c.mask === 'circle' || c.mask === 'pill',
      sizing: {
        type: c.objectFit === 'contain' ? 'contain' : 'cover',
        w,
        h,
      },
      altText: c.decorative ? '' : c.alt || c.caption || 'Slide image',
    })
    return
  }

  // Fallback placeholder when an external image blocks CORS in browser export
  pptxSlide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.1,
    fill: { color: '18181B' },
    line: { color: '3F3F46', width: 1, dashType: 'dash' },
  })
  pptxSlide.addText(c.alt || c.caption || 'Image', {
    x,
    y,
    w,
    h,
    align: 'center',
    valign: 'middle',
    fontSize: 10,
    fontFace: 'Inter',
    color: 'A1A1AA',
  })
}

function addLineElement(
  pptx: PptxGenJS,
  pptxSlide: PptxGenJS.Slide,
  el: SceneElement,
  allElements: SceneElement[],
  m: StageMapper,
) {
  const c = el.content as LineContent
  const stroke = parseColorToPptx(c.color) ?? { hex: 'A1A1AA', transparency: 0 }

  let points: Position[] = []
  if (c.routedPoints && c.routedPoints.length >= 2) {
    points = c.routedPoints
  } else {
    const startEl = c.startConnection
      ? allElements.find((item) => item.id === c.startConnection?.elementId)
      : undefined
    const endEl = c.endConnection
      ? allElements.find((item) => item.id === c.endConnection?.elementId)
      : undefined

    const p1 = startEl && c.startConnection
      ? resolveHandlePoint(startEl, c.startConnection.handleId)
      : { x: el.position.x + c.x1 * el.size.width, y: el.position.y + c.y1 * el.size.height }
    const p2 = endEl && c.endConnection
      ? resolveHandlePoint(endEl, c.endConnection.handleId)
      : { x: el.position.x + c.x2 * el.size.width, y: el.position.y + c.y2 * el.size.height }
    points = [p1, p2]
  }

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const minX = Math.min(a.x, b.x)
    const minY = Math.min(a.y, b.y)
    const segW = Math.abs(dx)
    const segH = Math.abs(dy)
    const isFirst = i === 0
    const isLast = i === points.length - 2

    pptxSlide.addShape(pptx.ShapeType.line, {
      x: m.x(minX),
      y: m.y(minY),
      w: segW > 0.5 ? m.w(segW) : 0.001,
      h: segH > 0.5 ? m.h(segH) : 0.001,
      flipH: dx < 0,
      flipV: dy < 0,
      line: {
        color: stroke.hex,
        width: Math.max(0.75, (c.strokeWidth || 1.5) * 0.75),
        dashType: toDashType(c.style),
        beginArrowType: isFirst && c.arrow === 'both' ? 'triangle' : 'none',
        endArrowType: isLast && (c.arrow === 'end' || c.arrow === 'both') ? 'triangle' : 'none',
      },
    })
  }

  if (c.label && points.length >= 2) {
    const midIdx = Math.floor((points.length - 1) / 2)
    const pA = points[midIdx]
    const pB = points[midIdx + 1]
    const mx = (pA.x + pB.x) / 2
    const my = (pA.y + pB.y) / 2
    pptxSlide.addText(c.label, {
      x: m.x(mx - 55),
      y: m.y(my - 12),
      w: m.w(110),
      h: m.h(24),
      align: 'center',
      valign: 'middle',
      fontSize: m.pt(c.labelFontSize ?? 11),
      fontFace: 'Inter',
      color: stroke.hex,
      fill: { color: '09090B', transparency: 15 },
      margin: 2,
    })
  }
}

/**
 * Generates an editable PowerPoint / Google Slides `.pptx` Blob from a MotionSlides Project.
 */
export async function buildProjectPptxBlob(
  project: Project,
  onProgress?: (percent: number, message: string) => void,
): Promise<Blob> {
  onProgress?.(10, 'Loading PowerPoint builder…')
  const { default: PptxGenJSClass } = await import('pptxgenjs')
  const pptx = new PptxGenJSClass()

  const { widthIn, heightIn, stageW, stageH } = getSlideDimensionsInches(project)
  const layoutName = 'MOTIONSLIDES_CUSTOM'
  pptx.defineLayout({ name: layoutName, width: widthIn, height: heightIn })
  pptx.layout = layoutName
  pptx.title = project.name || 'MotionSlides Deck'
  pptx.author = 'MotionSlides'

  const totalSlides = Math.max(1, project.slides.length)

  for (let i = 0; i < project.slides.length; i++) {
    const slide: Slide = project.slides[i]
    onProgress?.(
      15 + Math.round((i / totalSlides) * 70),
      `Converting slide ${i + 1} / ${totalSlides}…`,
    )

    const pptxSlide = pptx.addSlide()
    const bg = parseColorToPptx(slide.background) ?? { hex: '09090B', transparency: 0 }
    pptxSlide.background = { color: bg.hex }

    if (slide.script && slide.script.trim()) {
      pptxSlide.addNotes(slide.script.trim())
    }

    const slideStageW = slide.customWidth ?? stageW
    const slideStageH = slide.customHeight ?? stageH
    const m = createStageMapper(slideStageW, slideStageH, widthIn, heightIn)

    const orderedElements = [...(slide.elements ?? [])].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))

    for (const el of orderedElements) {
      if (el.type === 'section') {
        addSectionElement(pptx, pptxSlide, el, m)
      } else if (el.type === 'shape') {
        addShapeElement(pptx, pptxSlide, el, m)
      } else if (el.type === 'text') {
        addTextElement(pptx, pptxSlide, el, m)
      } else if (el.type === 'code') {
        addCodeElement(pptx, pptxSlide, el, m)
      } else if (el.type === 'table') {
        addTableElement(pptxSlide, el, m)
      } else if (el.type === 'chart') {
        addChartElement(pptx, pptxSlide, el, m)
      } else if (el.type === 'image') {
        await addImageElement(pptx, pptxSlide, el, m)
      } else if (el.type === 'line') {
        addLineElement(pptx, pptxSlide, el, orderedElements, m)
      }
    }
  }

  onProgress?.(90, 'Packaging .pptx file…')
  const output = await pptx.write({ outputType: 'blob' })
  if (output instanceof Blob) {
    return output
  }
  return new Blob([output as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  })
}

export async function exportProjectToPptx(
  project: Project,
  onProgress?: (percent: number, message: string) => void,
): Promise<void> {
  const blob = await buildProjectPptxBlob(project, onProgress)
  const safeName = (project.name || 'motionslides-deck')
    .replace(/[^a-z0-9_-]+/gi, '_')
    .toLowerCase()
  downloadBlob(blob, `${safeName}.pptx`)
}
