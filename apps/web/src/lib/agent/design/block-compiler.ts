import type {
  ChartContent,
  CodeContent,
  ImageContent,
  LineContent,
  SceneElement,
  ShapeContent,
  Slide,
  TableContent,
  TextContent,
} from '@motionslides/shared'
import { TABLE_COL_HEADER_HEIGHT, TABLE_TITLE_BAR_HEIGHT } from '@/lib/table-geometry'
import type { BlockLeaf, BlocksLayout, CardBlock, GroupBlock } from './block-schema'
import type { ComposedImage, ComposedSlide } from './composed-schema'
import type { DesignDirection } from './directions'
import { compileElkArchitectureElements } from './elk-composer'
import { layoutText } from './text-metrics'
import { getContrastRatio } from '../evaluation/static-evaluator'
import { normalizeChart } from '../tools/deck-synthesis-tools'
import { normalizeTablePayload } from '../tools/element-tools'

type BlockNode = GroupBlock | CardBlock | BlockLeaf
type StackLike = Pick<BlocksLayout, 'direction' | 'gap' | 'align' | 'children'>

interface Box {
  x: number
  y: number
  width: number
  height: number
}

interface MeasureResult {
  minHeight: number
  isFlexible: boolean
}

const GAP_MAP = { sm: 12, md: 18, lg: 26 } as const
const DEFAULT_CHART_PALETTE = ['#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#a78bfa', '#f472b6']

function isDarkColor(hex: string): boolean {
  return getContrastRatio('#FFFFFF', hex) > getContrastRatio('#000000', hex)
}

function pickReadableInk(bgHex: string, theme: DesignDirection): string {
  const candidates = [theme.ink, theme.accentInk, '#FFFFFF', '#172338']
  const passing = candidates.find(color => getContrastRatio(color, bgHex) >= 4.5)
  if (passing) return passing
  return candidates.sort((a, b) => getContrastRatio(b, bgHex) - getContrastRatio(a, bgHex))[0]
}

function pickReadableMuted(bgHex: string, theme: DesignDirection): string {
  if (getContrastRatio(theme.muted, bgHex) >= 4.5) return theme.muted
  return pickReadableInk(bgHex, theme)
}

function pickReadableAccent(bgHex: string, theme: DesignDirection): string {
  if (getContrastRatio(theme.accent, bgHex) >= 4.5) return theme.accent
  return pickReadableInk(bgHex, theme)
}

function makeMetrics(fontFamily: string, bold = false) {
  return { fontFamily, bold, letterSpacingEm: bold ? -0.02 : 0 }
}

function measureTextBlock(
  text: string,
  width: number,
  sizes: number[],
  fontFamily: string,
  bold: boolean,
  maxLines = 4,
): { fontSize: number; lines: number; height: number; lineHeight: number } {
  const lineHeight = bold ? 1.15 : 1.38
  const metrics = makeMetrics(fontFamily, bold)
  for (const size of sizes) {
    const wrapped = layoutText(text, width, size, metrics)
    if (wrapped.lines.length <= maxLines || size === sizes[sizes.length - 1]) {
      return {
        fontSize: size,
        lines: wrapped.lines.length,
        lineHeight,
        height: Math.max(Math.ceil(size * lineHeight), Math.ceil(wrapped.lines.length * size * lineHeight)),
      }
    }
  }
  const fallback = sizes[sizes.length - 1]
  return { fontSize: fallback, lines: 1, lineHeight, height: Math.ceil(fallback * lineHeight) }
}

function formatListText(leaf: Extract<BlockLeaf, { kind: 'list' }>): string {
  return leaf.bullets
    .map((item, idx) => {
      if (leaf.style === 'numbered') return `${idx + 1}. ${item}`
      if (leaf.style === 'check') return `✓ ${item}`
      return `• ${item}`
    })
    .join('\n')
}

function headingSizesFor(size: Extract<BlockLeaf, { kind: 'heading' }>['size']): number[] {
  switch (size) {
    case 'display': return [42, 36, 30]
    case 'h1': return [32, 28, 24]
    case 'h3': return [20, 18, 16]
    case 'h2':
    default: return [24, 21, 18]
  }
}

function textSizesFor(size: Extract<BlockLeaf, { kind: 'text' }>['size']): number[] {
  switch (size) {
    case 'lg': return [20, 18, 16]
    case 'sm': return [14, 13]
    case 'md':
    default: return [17, 15, 14]
  }
}

function resolveCardSurface(
  variant: CardBlock['variant'],
  theme: DesignDirection,
): { fill: string; stroke: string; strokeWidth: number; shadow: ShapeContent['shadow']; bg: string } | null {
  switch (variant) {
    case 'ghost':
      return null
    case 'bordered':
      return { fill: theme.canvas, stroke: theme.border, strokeWidth: 1.5, shadow: 'none', bg: theme.canvas }
    case 'tinted':
      return { fill: theme.secondary, stroke: theme.border, strokeWidth: 1, shadow: 'none', bg: theme.secondary }
    case 'accent':
      return { fill: theme.accent, stroke: 'transparent', strokeWidth: 0, shadow: 'sm', bg: theme.accent }
    case 'elevated':
    default:
      return { fill: theme.surface, stroke: theme.border, strokeWidth: 1, shadow: 'sm', bg: theme.surface }
  }
}

function splitRowWidths(totalWidth: number, weights: number[], gap: number): number[] {
  const count = weights.length
  const usable = Math.max(60, totalWidth - gap * Math.max(0, count - 1))
  const totalWeight = weights.reduce((acc, w) => acc + w, 0) || count
  let allocated = 0
  return weights.map((weight, idx) => {
    if (idx === count - 1) return Math.max(40, usable - allocated)
    const width = Math.max(40, Math.round((usable * weight) / totalWeight))
    allocated += width
    return width
  })
}

function measureLeaf(leaf: BlockLeaf, width: number, theme: DesignDirection): MeasureResult {
  const safeW = Math.max(60, width)
  switch (leaf.kind) {
    case 'badge':
      return { minHeight: 28, isFlexible: false }
    case 'divider':
      return { minHeight: 2, isFlexible: false }
    case 'heading': {
      const m = measureTextBlock(leaf.text, safeW, headingSizesFor(leaf.size), theme.headingFont, true, 3)
      return { minHeight: m.height, isFlexible: false }
    }
    case 'text': {
      const m = measureTextBlock(leaf.text, safeW, textSizesFor(leaf.size), theme.bodyFont, false, 8)
      return { minHeight: m.height, isFlexible: false }
    }
    case 'stat': {
      const hasTopRow = Boolean(leaf.icon || leaf.trend)
      const valM = measureTextBlock(leaf.value, safeW, [48, 40, 34, 28, 24], theme.headingFont, true, 2)
      const lblM = measureTextBlock(leaf.label, safeW, [17, 15], theme.headingFont, true, 2)
      const detM = leaf.detail ? measureTextBlock(leaf.detail, safeW, [14, 13], theme.bodyFont, false, 4) : null
      const minHeight = (hasTopRow ? 36 + 10 : 0) + valM.height + 6 + lblM.height + (detM ? 6 + detM.height : 0)
      return { minHeight, isFlexible: false }
    }
    case 'icon-item': {
      const innerW = Math.max(60, safeW - 54)
      const headM = measureTextBlock(leaf.heading, innerW, [19, 17, 15], theme.headingFont, true, 2)
      const bodyM = leaf.body ? measureTextBlock(leaf.body, innerW, [15, 14], theme.bodyFont, false, 5) : null
      const textH = headM.height + (bodyM ? 4 + bodyM.height : 0)
      return { minHeight: Math.max(40, textH), isFlexible: false }
    }
    case 'list': {
      const headM = leaf.heading ? measureTextBlock(leaf.heading, safeW, [19, 17], theme.headingFont, true, 2) : null
      const bodyM = measureTextBlock(formatListText(leaf), safeW, [16, 15, 14], theme.bodyFont, false, 12)
      return { minHeight: (headM ? headM.height + 8 : 0) + bodyM.height, isFlexible: false }
    }
    case 'callout': {
      const innerW = Math.max(80, safeW - 40)
      const headM = measureTextBlock(leaf.heading, innerW, [19, 17], theme.headingFont, true, 2)
      const bodyM = measureTextBlock(leaf.body, innerW, [15, 14], theme.bodyFont, false, 5)
      const minHeight = 32 + (leaf.badge ? 34 : 0) + headM.height + 6 + bodyM.height
      return { minHeight, isFlexible: false }
    }
    case 'progress': {
      const labelW = Math.max(60, safeW - 110)
      const lblM = measureTextBlock(leaf.label, labelW, [16, 14], theme.headingFont, true, 2)
      const detM = leaf.detail ? measureTextBlock(leaf.detail, safeW, [13], theme.bodyFont, false, 3) : null
      return { minHeight: Math.max(22, lblM.height) + 8 + 10 + (detM ? 6 + detM.height : 0), isFlexible: false }
    }
    case 'image':
      return { minHeight: 200, isFlexible: true }
    case 'diagram':
      return { minHeight: 260, isFlexible: true }
    case 'chart':
      return { minHeight: 230, isFlexible: true }
    case 'table': {
      const topChrome = (leaf.table.title || leaf.table.subtitle ? TABLE_TITLE_BAR_HEIGHT : 0) + TABLE_COL_HEADER_HEIGHT
      const fitted = Math.min(420, Math.max(170, topChrome + leaf.table.rows.length * 44))
      return { minHeight: fitted, isFlexible: true }
    }
    case 'code': {
      const lines = leaf.code.value.split('\n').length
      const fontSize = lines > 18 ? 12 : lines > 12 ? 13 : 15
      const height = Math.min(400, Math.max(120, Math.ceil(lines * fontSize * 1.45 + 56)))
      return { minHeight: height + (leaf.code.caption ? 30 : 0), isFlexible: false }
    }
  }
}

function measureStack(stack: StackLike, width: number, theme: DesignDirection, compact = false): MeasureResult {
  const gap = compact ? 10 : GAP_MAP[stack.gap ?? 'md']
  if (stack.direction === 'column') {
    const measures = stack.children.map(child => measureNode(child, width, theme, compact))
    return {
      minHeight: measures.reduce((sum, m) => sum + m.minHeight, 0) + Math.max(0, measures.length - 1) * gap,
      isFlexible: measures.some(m => m.isFlexible),
    }
  }
  const widths = splitRowWidths(width, stack.children.map(child => ('weight' in child ? child.weight ?? 1 : 1)), gap)
  const measures = stack.children.map((child, idx) => measureNode(child, widths[idx], theme, compact))
  return {
    minHeight: Math.max(...measures.map(m => m.minHeight)),
    isFlexible: measures.some(m => m.isFlexible),
  }
}

function measureNode(node: BlockNode, width: number, theme: DesignDirection, compact = false): MeasureResult {
  if (node.kind === 'card') {
    const padX = compact ? 18 : 22
    const padY = compact ? 16 : 20
    const childGap = compact ? 8 : 12
    const innerW = Math.max(60, width - padX * 2 - (node.accentBar === 'left' ? 6 : 0))
    const measures = node.children.map(child => measureLeaf(child, innerW, theme))
    const contentH = measures.reduce((sum, m) => sum + m.minHeight, 0) + Math.max(0, measures.length - 1) * childGap
    return {
      minHeight: padY * 2 + contentH,
      isFlexible: measures.some(m => m.isFlexible),
    }
  }
  if (node.kind === 'stack') {
    return measureStack(node, width, theme, compact)
  }
  return measureLeaf(node, width, theme)
}

/** Collects every raster image inside a blocks tree for validation. */
export function collectBlockImages(layout: BlocksLayout): ComposedImage[] {
  const images: ComposedImage[] = []
  const visit = (node: BlockNode) => {
    if (node.kind === 'image') images.push(node.image)
    else if (node.kind === 'card' || node.kind === 'stack') node.children.forEach(visit)
  }
  layout.children.forEach(visit)
  return images
}

/** True when a blocks layout presents metric/progress values requiring source attribution. */
export function blocksHaveNumericMetrics(layout: BlocksLayout): boolean {
  const visit = (node: BlockNode): boolean => {
    if (node.kind === 'stat' || node.kind === 'progress') return true
    if (node.kind === 'card' || node.kind === 'stack') return node.children.some(visit)
    return false
  }
  return layout.children.some(visit)
}

interface EmitContext {
  slideId: string
  slideTitle: string
  theme: DesignDirection
  elements: SceneElement[]
  diagramCounter: number
}

function makeTextEl(
  ctx: EmitContext,
  id: string,
  box: Box,
  value: string,
  options: {
    fontSize: number
    color: string
    bold?: boolean
    align?: TextContent['align']
    lineHeight?: number
    zIndex?: number
    designRole?: SceneElement['designRole']
    badge?: boolean
    badgeVariant?: TextContent['badgeVariant']
    letterSpacing?: string
  },
): SceneElement {
  return {
    id,
    type: 'text',
    position: { x: Math.round(box.x), y: Math.round(box.y) },
    size: { width: Math.max(10, Math.round(box.width)), height: Math.max(10, Math.round(box.height)) },
    rotation: 0,
    opacity: 1,
    zIndex: options.zIndex ?? 4,
    animation: 'fade-in',
    designRole: options.designRole ?? (options.bold ? 'heading' : 'body'),
    content: {
      value,
      fontSize: options.fontSize,
      fontFamily: options.bold ? ctx.theme.headingFont : ctx.theme.bodyFont,
      fontWeight: options.bold ? 'bold' : 'normal',
      fontStyle: 'normal',
      color: options.color,
      align: options.align ?? 'left',
      lineHeight: options.lineHeight ?? (options.bold ? 1.15 : 1.38),
      letterSpacing: options.letterSpacing ?? (options.bold ? '-0.02em' : '0em'),
      ...(options.badge ? { badge: true, badgeVariant: options.badgeVariant ?? 'pill' } : {}),
    } satisfies TextContent,
  }
}

async function emitLeaf(
  ctx: EmitContext,
  leaf: BlockLeaf,
  box: Box,
  surfaceBg: string,
  baseZ: number,
  onCardAccent: boolean,
): Promise<void> {
  const idPrefix = `ms-compose-${ctx.slideId}-${leaf.id}`
  const ink = pickReadableInk(surfaceBg, ctx.theme)
  const muted = pickReadableMuted(surfaceBg, ctx.theme)
  const accent = onCardAccent ? ink : pickReadableAccent(surfaceBg, ctx.theme)

  switch (leaf.kind) {
    case 'badge': {
      const color = leaf.tone === 'neutral' ? muted : accent
      ctx.elements.push(makeTextEl(ctx, idPrefix, { x: box.x, y: box.y, width: Math.min(box.width, 320), height: 28 }, leaf.text, {
        fontSize: 12,
        color,
        bold: true,
        zIndex: baseZ,
        designRole: 'caption',
        badge: true,
        badgeVariant: 'pill',
        letterSpacing: '0.1em',
      }))
      return
    }
    case 'divider': {
      ctx.elements.push({
        id: idPrefix,
        type: 'shape',
        position: { x: Math.round(box.x), y: Math.round(box.y) },
        size: { width: Math.max(12, Math.round(box.width)), height: 1 },
        rotation: 0,
        opacity: 1,
        zIndex: baseZ,
        animation: 'fade-in',
        designRole: 'background',
        content: {
          shapeType: 'rectangle',
          fill: onCardAccent ? ink : ctx.theme.border,
          stroke: 'transparent',
          strokeWidth: 0,
        } satisfies ShapeContent,
      })
      return
    }
    case 'heading': {
      const m = measureTextBlock(leaf.text, box.width, headingSizesFor(leaf.size), ctx.theme.headingFont, true, 3)
      ctx.elements.push(makeTextEl(ctx, idPrefix, { ...box, height: Math.min(box.height, m.height) }, leaf.text, {
        fontSize: m.fontSize,
        color: ink,
        bold: true,
        align: leaf.align,
        lineHeight: m.lineHeight,
        zIndex: baseZ,
        designRole: 'heading',
      }))
      return
    }
    case 'text': {
      const m = measureTextBlock(leaf.text, box.width, textSizesFor(leaf.size), ctx.theme.bodyFont, false, 8)
      ctx.elements.push(makeTextEl(ctx, idPrefix, { ...box, height: Math.min(box.height, m.height) }, leaf.text, {
        fontSize: m.fontSize,
        color: leaf.tone === 'muted' ? muted : ink,
        bold: false,
        align: leaf.align,
        lineHeight: m.lineHeight,
        zIndex: baseZ,
        designRole: 'body',
      }))
      return
    }
    case 'stat': {
      let y = box.y
      if (leaf.icon || leaf.trend) {
        if (leaf.icon) {
          const iconBg = onCardAccent ? ctx.theme.canvas : ctx.theme.canvas
          const iconFg = pickReadableAccent(iconBg, ctx.theme)
          ctx.elements.push({
            id: `${idPrefix}-icon`,
            type: 'shape',
            position: { x: Math.round(box.x), y: Math.round(y) },
            size: { width: 36, height: 36 },
            rotation: 0,
            opacity: 1,
            zIndex: baseZ,
            animation: 'fade-in',
            designRole: 'surface',
            content: {
              shapeType: 'rounded-rectangle',
              fill: iconBg,
              stroke: ctx.theme.border,
              strokeWidth: 1,
              cornerRadius: 10,
              uiIcon: leaf.icon,
              textColor: iconFg,
            } satisfies ShapeContent,
          })
        }
        if (leaf.trend) {
          const trendX = leaf.icon ? box.x + 48 : box.x
          ctx.elements.push(makeTextEl(ctx, `${idPrefix}-trend`, { x: trendX, y: y + 4, width: Math.max(60, box.width - (leaf.icon ? 48 : 0)), height: 28 }, leaf.trend, {
            fontSize: 12,
            color: accent,
            bold: true,
            zIndex: baseZ,
            designRole: 'caption',
            badge: true,
            badgeVariant: 'pill',
            letterSpacing: '0.08em',
          }))
        }
        y += 46
      }
      const valM = measureTextBlock(leaf.value, box.width, [48, 40, 34, 28, 24], ctx.theme.headingFont, true, 2)
      ctx.elements.push(makeTextEl(ctx, `${idPrefix}-value`, { x: box.x, y, width: box.width, height: valM.height }, leaf.value, {
        fontSize: valM.fontSize,
        color: accent,
        bold: true,
        lineHeight: valM.lineHeight,
        zIndex: baseZ,
        designRole: 'heading',
      }))
      y += valM.height + 6

      const lblM = measureTextBlock(leaf.label, box.width, [17, 15], ctx.theme.headingFont, true, 2)
      ctx.elements.push(makeTextEl(ctx, `${idPrefix}-label`, { x: box.x, y, width: box.width, height: lblM.height }, leaf.label, {
        fontSize: lblM.fontSize,
        color: ink,
        bold: true,
        lineHeight: lblM.lineHeight,
        zIndex: baseZ,
        designRole: 'heading',
      }))
      y += lblM.height + 6

      if (leaf.detail) {
        const detM = measureTextBlock(leaf.detail, box.width, [14, 13], ctx.theme.bodyFont, false, 4)
        ctx.elements.push(makeTextEl(ctx, `${idPrefix}-detail`, { x: box.x, y, width: box.width, height: detM.height }, leaf.detail, {
          fontSize: detM.fontSize,
          color: muted,
          bold: false,
          lineHeight: detM.lineHeight,
          zIndex: baseZ,
          designRole: 'body',
        }))
      }
      return
    }
    case 'icon-item': {
      const iconBg = ctx.theme.canvas
      const iconFg = pickReadableAccent(iconBg, ctx.theme)
      ctx.elements.push({
        id: `${idPrefix}-icon`,
        type: 'shape',
        position: { x: Math.round(box.x), y: Math.round(box.y) },
        size: { width: 40, height: 40 },
        rotation: 0,
        opacity: 1,
        zIndex: baseZ,
        animation: 'fade-in',
        designRole: 'surface',
        content: {
          shapeType: 'rounded-rectangle',
          fill: iconBg,
          stroke: ctx.theme.border,
          strokeWidth: 1,
          cornerRadius: 11,
          uiIcon: leaf.icon,
          textColor: iconFg,
        } satisfies ShapeContent,
      })
      const textX = box.x + 54
      const textW = Math.max(60, box.width - 54)
      const headM = measureTextBlock(leaf.heading, textW, [19, 17, 15], ctx.theme.headingFont, true, 2)
      ctx.elements.push(makeTextEl(ctx, `${idPrefix}-head`, { x: textX, y: box.y, width: textW, height: headM.height }, leaf.heading, {
        fontSize: headM.fontSize,
        color: ink,
        bold: true,
        lineHeight: headM.lineHeight,
        zIndex: baseZ,
        designRole: 'heading',
      }))
      if (leaf.body) {
        const bodyM = measureTextBlock(leaf.body, textW, [15, 14], ctx.theme.bodyFont, false, 5)
        ctx.elements.push(makeTextEl(ctx, `${idPrefix}-body`, { x: textX, y: box.y + headM.height + 4, width: textW, height: bodyM.height }, leaf.body, {
          fontSize: bodyM.fontSize,
          color: muted,
          bold: false,
          lineHeight: bodyM.lineHeight,
          zIndex: baseZ,
          designRole: 'body',
        }))
      }
      return
    }
    case 'list': {
      let y = box.y
      if (leaf.heading) {
        const headM = measureTextBlock(leaf.heading, box.width, [19, 17], ctx.theme.headingFont, true, 2)
        ctx.elements.push(makeTextEl(ctx, `${idPrefix}-head`, { x: box.x, y, width: box.width, height: headM.height }, leaf.heading, {
          fontSize: headM.fontSize,
          color: ink,
          bold: true,
          lineHeight: headM.lineHeight,
          zIndex: baseZ,
          designRole: 'heading',
        }))
        y += headM.height + 8
      }
      const listText = formatListText(leaf)
      const bodyM = measureTextBlock(listText, box.width, [16, 15, 14], ctx.theme.bodyFont, false, 12)
      ctx.elements.push(makeTextEl(ctx, `${idPrefix}-items`, { x: box.x, y, width: box.width, height: bodyM.height }, listText, {
        fontSize: bodyM.fontSize,
        color: muted,
        bold: false,
        lineHeight: bodyM.lineHeight,
        zIndex: baseZ,
        designRole: 'body',
      }))
      return
    }
    case 'callout': {
      const fill = leaf.tone === 'accent' ? ctx.theme.accent : ctx.theme.secondary
      const callInk = pickReadableInk(fill, ctx.theme)
      const callMuted = pickReadableMuted(fill, ctx.theme)
      ctx.elements.push({
        id: `${idPrefix}-bg`,
        type: 'shape',
        position: { x: Math.round(box.x), y: Math.round(box.y) },
        size: { width: Math.max(80, Math.round(box.width)), height: Math.max(60, Math.round(box.height)) },
        rotation: 0,
        opacity: 1,
        zIndex: baseZ,
        animation: 'fade-in',
        designRole: 'surface',
        content: {
          shapeType: 'rounded-rectangle',
          fill,
          stroke: leaf.tone === 'accent' ? 'transparent' : ctx.theme.border,
          strokeWidth: leaf.tone === 'accent' ? 0 : 1,
          cornerRadius: 14,
          accentBar: 'left',
          accentColor: leaf.tone === 'accent' ? callInk : ctx.theme.accent,
        } satisfies ShapeContent,
      })
      const innerW = Math.max(60, box.width - 40)
      let y = box.y + 16
      if (leaf.badge) {
        ctx.elements.push(makeTextEl(ctx, `${idPrefix}-badge`, { x: box.x + 22, y, width: Math.min(innerW, 240), height: 26 }, leaf.badge, {
          fontSize: 11,
          color: leaf.tone === 'accent' ? callInk : pickReadableAccent(fill, ctx.theme),
          bold: true,
          zIndex: baseZ + 2,
          designRole: 'caption',
          badge: true,
          badgeVariant: 'pill',
        }))
        y += 34
      }
      const headM = measureTextBlock(leaf.heading, innerW, [19, 17], ctx.theme.headingFont, true, 2)
      ctx.elements.push(makeTextEl(ctx, `${idPrefix}-head`, { x: box.x + 22, y, width: innerW, height: headM.height }, leaf.heading, {
        fontSize: headM.fontSize,
        color: callInk,
        bold: true,
        lineHeight: headM.lineHeight,
        zIndex: baseZ + 2,
        designRole: 'heading',
      }))
      y += headM.height + 6
      const bodyM = measureTextBlock(leaf.body, innerW, [15, 14], ctx.theme.bodyFont, false, 5)
      ctx.elements.push(makeTextEl(ctx, `${idPrefix}-body`, { x: box.x + 22, y, width: innerW, height: bodyM.height }, leaf.body, {
        fontSize: bodyM.fontSize,
        color: callMuted,
        bold: false,
        lineHeight: bodyM.lineHeight,
        zIndex: baseZ + 2,
        designRole: 'body',
      }))
      return
    }
    case 'progress': {
      const valW = Math.min(104, Math.round(box.width * 0.35))
      const labelW = Math.max(60, box.width - valW - 10)
      const lblM = measureTextBlock(leaf.label, labelW, [16, 14], ctx.theme.headingFont, true, 2)
      const rowH = Math.max(22, lblM.height)
      ctx.elements.push(makeTextEl(ctx, `${idPrefix}-label`, { x: box.x, y: box.y, width: labelW, height: rowH }, leaf.label, {
        fontSize: lblM.fontSize,
        color: ink,
        bold: true,
        lineHeight: lblM.lineHeight,
        zIndex: baseZ,
        designRole: 'heading',
      }))
      ctx.elements.push(makeTextEl(ctx, `${idPrefix}-value`, { x: box.x + labelW + 10, y: box.y, width: valW, height: rowH }, leaf.valueLabel, {
        fontSize: 15,
        color: accent,
        bold: true,
        align: 'right',
        zIndex: baseZ,
        designRole: 'heading',
      }))
      const barY = box.y + rowH + 8
      const barW = Math.max(40, Math.round(box.width))
      ctx.elements.push({
        id: `${idPrefix}-track`,
        type: 'shape',
        position: { x: Math.round(box.x), y: Math.round(barY) },
        size: { width: barW, height: 10 },
        rotation: 0,
        opacity: 1,
        zIndex: baseZ,
        animation: 'fade-in',
        designRole: 'background',
        content: {
          shapeType: 'rounded-rectangle',
          fill: surfaceBg === ctx.theme.surface ? ctx.theme.canvas : ctx.theme.surface,
          stroke: ctx.theme.border,
          strokeWidth: 1,
          cornerRadius: 6,
        } satisfies ShapeContent,
      })
      const fillW = Math.max(8, Math.round((barW * leaf.percent) / 100))
      ctx.elements.push({
        id: `${idPrefix}-fill`,
        type: 'shape',
        position: { x: Math.round(box.x), y: Math.round(barY) },
        size: { width: fillW, height: 10 },
        rotation: 0,
        opacity: 1,
        zIndex: baseZ + 1,
        animation: 'fade-in',
        designRole: 'surface',
        content: {
          shapeType: 'rounded-rectangle',
          fill: accent,
          stroke: 'transparent',
          strokeWidth: 0,
          cornerRadius: 6,
        } satisfies ShapeContent,
      })
      if (leaf.detail) {
        const detM = measureTextBlock(leaf.detail, box.width, [13], ctx.theme.bodyFont, false, 3)
        ctx.elements.push(makeTextEl(ctx, `${idPrefix}-detail`, { x: box.x, y: barY + 16, width: box.width, height: detM.height }, leaf.detail, {
          fontSize: detM.fontSize,
          color: muted,
          bold: false,
          lineHeight: detM.lineHeight,
          zIndex: baseZ,
          designRole: 'body',
        }))
      }
      return
    }
    case 'image': {
      const img = leaf.image
      const mask = img.mask ?? 'rounded'
      ctx.elements.push({
        id: idPrefix,
        type: 'image',
        position: { x: Math.round(box.x), y: Math.round(box.y) },
        size: { width: Math.max(40, Math.round(box.width)), height: Math.max(40, Math.round(box.height)) },
        rotation: 0,
        opacity: 1,
        zIndex: baseZ,
        animation: 'fade-in',
        content: {
          src: img.src.trim(),
          alt: img.decorative ? '' : (img.alt ?? '').trim(),
          decorative: Boolean(img.decorative),
          objectFit: img.objectFit ?? 'cover',
          focalPoint: img.focalPoint ?? { x: 0.5, y: 0.5 },
          mask,
          cornerRadius: mask === 'none' ? 0 : 16,
          ...(img.caption ? { caption: img.caption } : {}),
          ...(img.attribution ? { attribution: img.attribution } : {}),
        } satisfies ImageContent,
      })
      return
    }
    case 'diagram': {
      ctx.diagramCounter++
      const diagramGroupId = `${idPrefix}-group-${ctx.diagramCounter}`
      const diagramEls = await compileElkArchitectureElements({
        title: ctx.slideTitle,
        nodes: leaf.nodes,
        edges: leaf.edges,
        sections: leaf.sections,
        direction: leaf.direction ?? 'LR',
        bounds: { x: box.x, y: box.y, width: box.width, height: box.height },
        theme: ctx.theme,
        diagramGroupId,
      })
      ctx.elements.push(...diagramEls)
      return
    }
    case 'chart': {
      const chart = leaf.chart
      const normalized = normalizeChart(chart)
      let y = box.y
      const titleH = 26
      ctx.elements.push(makeTextEl(ctx, `${idPrefix}-title`, { x: box.x, y, width: box.width, height: titleH }, chart.unit ? `${chart.title} (${chart.unit})` : chart.title, {
        fontSize: 16,
        color: ink,
        bold: true,
        zIndex: baseZ,
        designRole: 'heading',
      }))
      y += titleH + 6
      const insightH = chart.insight ? 24 : 0
      const chartH = Math.max(140, box.height - titleH - 6 - (insightH ? insightH + 8 : 0))
      ctx.elements.push({
        id: chart.id || idPrefix,
        type: 'chart',
        position: { x: Math.round(box.x), y: Math.round(y) },
        size: { width: Math.max(120, Math.round(box.width)), height: Math.round(chartH) },
        rotation: 0,
        opacity: 1,
        zIndex: baseZ,
        animation: 'fade-in',
        content: {
          chartType: chart.chartType,
          data: normalized.data,
          series: normalized.series,
          colors: [ctx.theme.accent, ctx.theme.ink, ctx.theme.muted, ...DEFAULT_CHART_PALETTE],
          showGrid: chart.showGrid ?? true,
          showLabels: chart.showLabels ?? true,
          barSize: normalized.series ? 28 : normalized.data.length > 7 ? 20 : 42,
          textColor: ink,
          gridColor: ctx.theme.border,
          backgroundColor: surfaceBg,
        } satisfies ChartContent,
      })
      if (chart.insight) {
        ctx.elements.push(makeTextEl(ctx, `${idPrefix}-insight`, { x: box.x, y: y + chartH + 8, width: box.width, height: insightH }, chart.insight, {
          fontSize: 13,
          color: muted,
          bold: false,
          zIndex: baseZ,
          designRole: 'caption',
        }))
      }
      return
    }
    case 'table': {
      const table = leaf.table
      const normalized = normalizeTablePayload({ columns: table.columns, rows: table.rows })
      const topChrome = (table.title || table.subtitle ? TABLE_TITLE_BAR_HEIGHT : 0) + TABLE_COL_HEADER_HEIGHT
      const fittedHeight = Math.min(box.height, Math.max(160, topChrome + normalized.rows.length * 46))
      ctx.elements.push({
        id: table.id || idPrefix,
        type: 'table',
        position: { x: Math.round(box.x), y: Math.round(box.y) },
        size: { width: Math.max(200, Math.round(box.width)), height: Math.round(fittedHeight) },
        rotation: 0,
        opacity: 1,
        zIndex: baseZ,
        animation: 'fade-in',
        content: {
          title: table.title,
          subtitle: table.subtitle,
          variant: table.variant ?? 'bordered',
          columns: normalized.columns,
          rows: normalized.rows,
          highlightRowIds: table.highlightRowIds?.length ? table.highlightRowIds : undefined,
          highlightColumnIds: table.highlightColumnIds?.length ? table.highlightColumnIds : undefined,
          dimUnfocused: table.dimUnfocused ?? true,
          fontSize: normalized.rows.length > 6 ? 13 : 15,
          headerFontSize: 14,
          accentColor: ctx.theme.accent,
          backgroundColor: ctx.theme.surface,
          textColor: ctx.theme.ink,
          mutedTextColor: ctx.theme.muted,
          borderColor: ctx.theme.border,
        } satisfies TableContent,
      })
      return
    }
    case 'code': {
      const block = leaf.code
      const lines = block.value.split('\n').length
      const fontSize = lines > 18 ? 12 : lines > 12 ? 13 : 15
      const captionH = block.caption ? 26 : 0
      const height = Math.min(box.height - (captionH ? captionH + 8 : 0), Math.max(120, Math.ceil(lines * fontSize * 1.45 + 56)))
      ctx.elements.push({
        id: block.id || idPrefix,
        type: 'code',
        position: { x: Math.round(box.x), y: Math.round(box.y) },
        size: { width: Math.max(200, Math.round(box.width)), height: Math.round(height) },
        rotation: 0,
        opacity: 1,
        zIndex: baseZ,
        animation: 'fade-in',
        content: {
          value: block.value,
          language: block.language,
          title: block.title,
          fontSize,
          lineHeight: 1.45,
          theme: 'dark',
          ...(block.highlightLines?.length ? { highlightLines: block.highlightLines } : {}),
          ...(block.dimUnfocusedLines !== undefined ? { dimUnfocusedLines: block.dimUnfocusedLines } : {}),
        } satisfies CodeContent,
      })
      if (block.caption) {
        ctx.elements.push(makeTextEl(ctx, `${idPrefix}-caption`, { x: box.x, y: box.y + height + 8, width: box.width, height: captionH }, block.caption, {
          fontSize: 13,
          color: muted,
          bold: false,
          zIndex: baseZ,
          designRole: 'caption',
        }))
      }
      return
    }
  }
}

async function emitNode(
  ctx: EmitContext,
  node: BlockNode,
  box: Box,
  parentSurfaceBg: string,
  baseZ: number,
  compact: boolean,
): Promise<void> {
  if ('kind' in node && node.kind === 'card') {
    const surface = resolveCardSurface(node.variant, ctx.theme)
    const cardBg = surface?.bg ?? parentSurfaceBg
    const padX = compact ? 18 : 22
    const padY = compact ? 16 : 20
    const childGap = compact ? 8 : 12
    if (surface) {
      ctx.elements.push({
        id: `ms-compose-${ctx.slideId}-${node.id}`,
        type: 'shape',
        position: { x: Math.round(box.x), y: Math.round(box.y) },
        size: { width: Math.max(40, Math.round(box.width)), height: Math.max(40, Math.round(box.height)) },
        rotation: 0,
        opacity: 1,
        zIndex: baseZ,
        animation: 'fade-in',
        designRole: 'surface',
        content: {
          shapeType: 'rounded-rectangle',
          fill: surface.fill,
          stroke: surface.stroke,
          strokeWidth: surface.strokeWidth,
          cornerRadius: 16,
          shadow: surface.shadow,
          accentBar: node.accentBar,
          accentColor: node.variant === 'accent' ? ctx.theme.accentInk : ctx.theme.accent,
        } satisfies ShapeContent,
      })
    }
    const leftInset = padX + (node.accentBar === 'left' ? 6 : 0)
    const innerW = Math.max(40, box.width - leftInset - padX)
    const innerAvailH = Math.max(40, box.height - padY * 2)
    const measures = node.children.map(child => measureLeaf(child, innerW, ctx.theme))
    const fixedH = measures.reduce((sum, m) => sum + (m.isFlexible ? 0 : m.minHeight), 0)
    const totalGaps = Math.max(0, measures.length - 1) * childGap
    const flexCount = measures.filter(m => m.isFlexible).length
    const flexEach = flexCount > 0 ? Math.max(120, Math.floor((innerAvailH - fixedH - totalGaps) / flexCount)) : 0
    let y = box.y + padY
    for (let i = 0; i < node.children.length; i++) {
      const m = measures[i]
      const h = m.isFlexible ? flexEach : m.minHeight
      await emitLeaf(ctx, node.children[i], { x: box.x + leftInset, y, width: innerW, height: h }, cardBg, baseZ + 2, node.variant === 'accent')
      y += h + childGap
    }
    return
  }

  if (node.kind === 'stack') {
    await emitStack(ctx, node, box, parentSurfaceBg, baseZ, compact)
    return
  }

  await emitLeaf(ctx, node, box, parentSurfaceBg, baseZ, false)
}

async function emitStack(
  ctx: EmitContext,
  stack: StackLike,
  box: Box,
  parentSurfaceBg: string,
  baseZ: number,
  compact: boolean,
): Promise<void> {
  const gap = compact ? 10 : GAP_MAP[stack.gap ?? 'md']
  const align = stack.align ?? 'stretch'

  if (stack.direction === 'row') {
    const widths = splitRowWidths(box.width, stack.children.map(c => ('weight' in c ? c.weight ?? 1 : 1)), gap)
    const measures = stack.children.map((child, idx) => measureNode(child, widths[idx], ctx.theme, compact))
    const hasFlexible = measures.some(m => m.isFlexible)
    const maxMinH = Math.max(...measures.map(m => m.minHeight))
    if (maxMinH > box.height + 4) {
      throw new Error(`Slide "${ctx.slideTitle}": row blocks exceed vertical canvas budget. Reduce card content or split across slides.`)
    }
    const uniformHeight = align === 'stretch'
      ? Math.min(box.height, hasFlexible ? box.height : maxMinH)
      : maxMinH

    let x = box.x
    for (let i = 0; i < stack.children.length; i++) {
      const childH = align === 'stretch' ? uniformHeight : Math.min(box.height, measures[i].minHeight)
      const y = align === 'center' ? box.y + Math.round((box.height - childH) / 2) : box.y
      await emitNode(ctx, stack.children[i], { x, y, width: widths[i], height: childH }, parentSurfaceBg, baseZ, compact)
      x += widths[i] + gap
    }
    return
  }

  const measures = stack.children.map(child => measureNode(child, box.width, ctx.theme, compact))
  const totalGaps = Math.max(0, stack.children.length - 1) * gap
  const totalMin = measures.reduce((s, m) => s + m.minHeight, 0) + totalGaps
  if (totalMin > box.height + 4) {
    throw new Error(`Slide "${ctx.slideTitle}": column blocks exceed vertical canvas budget. Move some blocks to another slide or shorten text.`)
  }
  const flexIndexes = measures.flatMap((m, i) => (m.isFlexible ? [i] : []))
  const extraSpace = flexIndexes.length > 0 ? Math.max(0, box.height - totalMin) : 0
  const extraPerFlex = flexIndexes.length > 0 ? Math.floor(extraSpace / flexIndexes.length) : 0
  let y = align === 'center' && flexIndexes.length === 0
    ? box.y + Math.round((box.height - totalMin) * 0.35)
    : box.y
  for (let i = 0; i < stack.children.length; i++) {
    const h = measures[i].minHeight + (measures[i].isFlexible ? extraPerFlex : 0)
    await emitNode(ctx, stack.children[i], { x: box.x, y, width: box.width, height: h }, parentSurfaceBg, baseZ, compact)
    y += h + gap
  }
}

export async function compileBlocksSlide(
  slide: ComposedSlide,
  d: DesignDirection,
): Promise<Pick<Slide, 'elements' | 'background'>> {
  const layout = slide.blocks!
  const ctx: EmitContext = {
    slideId: slide.id,
    slideTitle: slide.title,
    theme: d,
    elements: [],
    diagramCounter: 0,
  }

  let headerY = 38
  if (slide.kicker) {
    ctx.elements.push(makeTextEl(ctx, `ms-compose-${slide.id}-kicker`, { x: 80, y: headerY, width: 320, height: 28 }, slide.kicker, {
      fontSize: 12,
      color: d.accent,
      bold: true,
      zIndex: 4,
      designRole: 'caption',
      badge: true,
      badgeVariant: 'pill',
      letterSpacing: '0.1em',
    }))
    headerY += 38
  }

  const titleM = measureTextBlock(slide.title, 1120, [40, 34, 28], d.headingFont, true, 2)
  ctx.elements.push(makeTextEl(ctx, `ms-compose-${slide.id}-title`, { x: 80, y: headerY, width: 1120, height: titleM.height }, slide.title, {
    fontSize: titleM.fontSize,
    color: d.ink,
    bold: true,
    lineHeight: titleM.lineHeight,
    zIndex: 4,
    designRole: 'heading',
  }))
  headerY += titleM.height + 8

  if (slide.subtitle) {
    const subM = measureTextBlock(slide.subtitle, 1120, [19, 17], d.bodyFont, false, 2)
    ctx.elements.push(makeTextEl(ctx, `ms-compose-${slide.id}-subtitle`, { x: 80, y: headerY, width: 1120, height: subM.height }, slide.subtitle, {
      fontSize: subM.fontSize,
      color: d.muted,
      bold: false,
      lineHeight: subM.lineHeight,
      zIndex: 4,
      designRole: 'body',
    }))
    headerY += subM.height + 10
  }

  const contentTop = headerY + 12
  const contentBottom = slide.source ? 660 : 684
  const contentBox: Box = {
    x: 80,
    y: contentTop,
    width: 1120,
    height: Math.max(160, contentBottom - contentTop),
  }

  const normalMeasure = measureStack(layout, contentBox.width, d, false)
  const useCompact = normalMeasure.minHeight > contentBox.height
  const hasFlex = normalMeasure.isFlexible
  const rootAlign = layout.align === 'stretch' && !hasFlex ? 'center' : (layout.align ?? 'stretch')

  await emitStack(
    ctx,
    { direction: layout.direction, gap: layout.gap ?? 'md', align: rootAlign, children: layout.children },
    contentBox,
    d.canvas,
    2,
    useCompact,
  )

  if (slide.source) {
    ctx.elements.push(makeTextEl(ctx, `ms-compose-${slide.id}-source`, { x: 80, y: 672, width: 1120, height: 30 }, slide.source, {
      fontSize: 13,
      color: d.muted,
      bold: false,
      zIndex: 4,
      designRole: 'caption',
    }))
  }

  const background = isDarkColor(d.canvas)
    ? `radial-gradient(ellipse 85% 60% at 50% -10%, ${d.surface} 0%, ${d.canvas} 72%)`
    : d.canvas

  return { elements: ctx.elements, background }
}
