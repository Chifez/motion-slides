import type { ImageContent, SceneElement, ShapeContent, TextContent } from '@motionslides/shared'
import type { DesignDirection } from './directions'
import type { ComposedImage } from './composed-schema'
import { balanceFrameWidth, layoutText, type TextMetricsOptions } from './text-metrics'

export type Box = [x: number, y: number, width: number, height: number]

export function base(id: string, type: SceneElement['type'], box: Box, content: SceneElement['content'], zIndex = 2): SceneElement {
  return { id, type, position: { x: box[0], y: box[1] }, size: { width: box[2], height: box[3] }, rotation: 0, opacity: 1, zIndex, animation: 'fade-in', content }
}

const BACKGROUND_FIELDS = new Set(['color-field', 'inset', 'rule', 'accent-band', 'spine', 'dot'])

export interface FieldOptions {
  zIndex?: number
  opacity?: number
  shape?: 'circle'
  cornerRadius?: number
  stroke?: string
  strokeWidth?: number
  shadow?: ShapeContent['shadow']
  accentBar?: ShapeContent['accentBar']
  accentColor?: string
  glass?: boolean
  uiIcon?: string
  textColor?: string
}

export interface PictureOptions {
  zIndex?: number
  designRole?: SceneElement['designRole']
  /** Render caption/attribution as separate native text instead of the image's own pill. */
  stripCaption?: boolean
}

/** Shared element factory for every curated layout. Pure: no store, DOM or network. */
export function composer(slide: { id: string; title: string }, direction: DesignDirection) {
  const elements: SceneElement[] = []

  function metricsFor(display: boolean): TextMetricsOptions {
    return {
      fontFamily: display ? direction.headingFont : direction.bodyFont,
      bold: display,
      letterSpacingEm: display ? -0.02 : 0,
    }
  }

  function push(role: string, value: string, box: Box, size: number, color: string, display: boolean, lineHeight: number, align: TextContent['align'] = 'left') {
    elements.push({ ...base(`ms-compose-${slide.id}-${role}`, 'text', box, {
      value, fontSize: size, fontFamily: display ? direction.headingFont : direction.bodyFont,
      fontWeight: display ? 'bold' : 'normal', fontStyle: 'normal', color, align,
      lineHeight, letterSpacing: display ? '-0.02em' : '0em',
    } satisfies TextContent), designRole: role === 'source' || role === 'kicker' || role.startsWith('caption') ? 'caption' : display ? 'heading' : 'body' })
  }

  function fit(role: string, value: string, box: Box, size: number, display: boolean) {
    const lineHeight = display ? 1.12 : 1.35
    const layout = layoutText(value, box[2], size, metricsFor(display))
    if (layout.lines.length * size * lineHeight > box[3]) {
      throw new Error(`Slide "${slide.title}": ${role} exceeds its text budget. Shorten the copy or split the slide; do not shrink the font.`)
    }
    return { lineHeight, lines: layout.lines.length }
  }

  /** Text pinned to a frame. Large display copy is balanced so it never ends on a one-word runt. */
  function text(role: string, value: string | undefined, box: Box, size: number, color = direction.ink, display = false, align: TextContent['align'] = 'left') {
    if (!value) return
    const { lineHeight } = fit(role, value, box, size, display)
    const isKpiValue = role === 'value' || role.endsWith('-value') || value.trim().split(/\s+/).length < 2
    const width = align === 'left' && display && size >= 40 && !isKpiValue ? balanceFrameWidth(value, box[2], size, metricsFor(display)) : box[2]
    push(role, value, [box[0], box[1], width, box[3]], size, color, display, lineHeight, align)
  }

  /** Text vertically centred inside a frame; the element is sized to its measured lines. */
  function centeredText(role: string, value: string | undefined, frame: Box, size: number, color = direction.ink, display = false) {
    if (!value) return
    const { lineHeight, lines } = fit(role, value, frame, size, display)
    const height = Math.ceil(lines * size * lineHeight)
    push(role, value, [frame[0], Math.round(frame[1] + (frame[3] - height) / 2), frame[2], height], size, color, display, lineHeight)
  }

  function field(role: string, box: Box, fill: string, rounded = false, options: FieldOptions = {}) {
    const circle = options.shape === 'circle'
    const isCardSurface = rounded && !circle && !BACKGROUND_FIELDS.has(role)
    const stroke = options.stroke ?? (isCardSurface && fill !== direction.accent ? direction.border : 'transparent')
    const strokeWidth = options.strokeWidth ?? (isCardSurface && stroke !== 'transparent' ? 1 : 0)
    const shadow = options.shadow ?? (isCardSurface ? 'sm' : undefined)
    elements.push({
      ...base(`ms-compose-${slide.id}-${role}`, 'shape', box, {
        shapeType: circle ? 'circle' : rounded ? 'rounded-rectangle' : 'rectangle',
        fill,
        stroke,
        strokeWidth,
        cornerRadius: options.cornerRadius ?? (rounded ? (direction.cardRadius ?? 20) : 0),
        ...(shadow ? { shadow } : {}),
        ...(options.accentBar ? { accentBar: options.accentBar } : {}),
        ...(options.accentColor ? { accentColor: options.accentColor } : {}),
        ...(options.glass ? { glass: options.glass } : {}),
        ...(options.uiIcon ? { uiIcon: options.uiIcon } : {}),
        ...(options.textColor ? { textColor: options.textColor } : {}),
      } satisfies ShapeContent, options.zIndex ?? 0),
      opacity: options.opacity ?? 1,
      designRole: BACKGROUND_FIELDS.has(role) ? 'background' : 'surface',
    })
  }

  function picture(role: string, img: ComposedImage, box: Box, defaultMask: ImageContent['mask'] = 'rounded', options: PictureOptions = {}) {
    const mask = img.mask ?? defaultMask
    elements.push({
      ...base(`ms-compose-${slide.id}-${role}`, 'image', box, {
        src: img.src.trim(),
        alt: img.decorative ? '' : (img.alt ?? '').trim(),
        decorative: Boolean(img.decorative),
        objectFit: img.objectFit ?? 'cover',
        focalPoint: img.focalPoint ?? { x: 0.5, y: 0.5 },
        mask,
        cornerRadius: mask === 'none' ? 0 : 20,
        ...(!options.stripCaption && img.caption ? { caption: img.caption } : {}),
        ...(!options.stripCaption && img.attribution ? { attribution: img.attribution } : {}),
      } satisfies ImageContent, options.zIndex ?? 3),
      ...(options.designRole ? { designRole: options.designRole } : {}),
    })
  }

  return { elements, text, centeredText, field, picture }
}

export type Composer = ReturnType<typeof composer>
