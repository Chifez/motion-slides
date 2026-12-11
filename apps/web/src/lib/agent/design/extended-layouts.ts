import type { Slide } from '@motionslides/shared'
import type { ComposedSlide } from './composed-schema'
import { composer, type Box, type Composer } from './composer'
import type { DesignDirection } from './directions'
import { layoutText } from './text-metrics'

/**
 * Eight universal archetypes. Every one compiles to native, individually editable elements on the
 * 1280x720 canvas. Copy is always supplied by the caller; nothing is invented here.
 */

function header(c: Composer, slide: ComposedSlide, d: DesignDirection) {
  c.text('kicker', slide.kicker, [80, 32, 1120, 28], 16, d.muted)
  c.text('title', slide.title, [80, 76, 1120, 112], 44, d.ink, true)
  c.text('subtitle', slide.subtitle, [80, 190, 1120, 60], 20, d.muted)
}

function composeQuadrant(c: Composer, slide: ComposedSlide, d: DesignDirection) {
  header(c, slide, d)
  const axes = slide.axes!
  const gridX = 208
  const gridY = 272
  const colW = 484
  const rowH = 172
  const cells: Box[] = [
    [gridX, gridY, colW, rowH],
    [gridX + colW + 24, gridY, colW, rowH],
    [gridX, gridY + rowH + 16, colW, rowH],
    [gridX + colW + 24, gridY + rowH + 16, colW, rowH],
  ]
  slide.items.forEach((item, i) => {
    const [x, y, w] = cells[i]
    const featured = Boolean(item.featured)
    c.field(`card-${i}`, cells[i], featured ? d.accent : d.surface, true)
    c.text(`item-${i}-heading`, item.heading, [x + 24, y + 18, w - 48, 40], 24, featured ? d.accentInk : d.ink, true)
    c.text(`item-${i}-body`, item.body, [x + 24, y + 64, w - 48, 92], 19, featured ? d.accentInk : d.muted)
  })
  c.centeredText('axis-y-high', `↑ ${axes.yHigh}`, [80, gridY, 112, rowH], 14, d.muted)
  c.centeredText('axis-y-low', `↓ ${axes.yLow}`, [80, gridY + rowH + 16, 112, rowH], 14, d.muted)
  c.text('axis-x-low', `← ${axes.xLow}`, [gridX, 640, colW, 24], 14, d.muted)
  c.text('axis-x-high', `→ ${axes.xHigh}`, [gridX + colW + 24, 640, colW, 24], 14, d.muted)
}

function composeFunnel(c: Composer, slide: ComposedSlide, d: DesignDirection) {
  header(c, slide, d)
  const n = slide.items.length
  const gap = 12
  const top = 272
  const rowH = Math.floor((380 - gap * (n - 1)) / n)
  const maxW = 680
  const minW = 320
  const headingSize = n <= 3 ? 28 : n === 4 ? 24 : 22
  const valueSize = n <= 3 ? 40 : 32
  slide.items.forEach((item, i) => {
    const y = top + i * (rowH + gap)
    const width = Math.round(maxW - (i * (maxW - minW)) / (n - 1))
    const last = i === n - 1
    c.field(`card-${i}`, [80, y, width, rowH], last ? d.accent : d.surface, true)
    c.centeredText(`item-${i}-heading`, item.heading, [104, y, width - 48, rowH], headingSize, last ? d.accentInk : d.ink, true)
    c.centeredText(`item-${i}-value`, item.value, [790, y, 170, rowH], valueSize, d.accent, true)
    c.centeredText(`item-${i}-body`, item.body, [980, y, 220, rowH], 15, d.muted)
  })
}

function composeTimeline(c: Composer, slide: ComposedSlide, d: DesignDirection) {
  header(c, slide, d)
  const n = slide.items.length
  const gap = 20
  const colW = Math.floor((1120 - gap * (n - 1)) / n)
  const headingSize = n <= 3 ? 28 : n === 4 ? 26 : 24
  const bodySize = n <= 3 ? 21 : n === 4 ? 19 : 18
  const dot = 24
  const headingH = Math.ceil(headingSize * 1.12 * 3) + 2
  slide.items.forEach((item, i) => {
    const x = 80 + i * (colW + gap)
    c.text(`item-${i}-value`, item.value, [x, 256, colW, 36], n === 5 ? 26 : 30, d.accent, true)
    c.field(`dot-${i}`, [x, 306, dot, dot], d.accent, false, { shape: 'circle' })
    // Spine segments abut the markers so the line reads as continuous without overlapping them.
    const segmentEnd = i < n - 1 ? x + colW + gap : x + colW
    c.field(`spine-${i}`, [x + dot, 316, segmentEnd - (x + dot), 4], d.border)
    c.field(`card-${i}`, [x, 352, colW, 288], d.surface, true)
    c.text(`item-${i}-heading`, item.heading, [x + 20, 376, colW - 40, headingH], headingSize, d.ink, true)
    const bodyY = 376 + headingH + 12
    c.text(`item-${i}-body`, item.body, [x + 20, bodyY, colW - 40, 640 - 20 - bodyY], bodySize, d.muted)
  })
}

function composePricing(c: Composer, slide: ComposedSlide, d: DesignDirection) {
  header(c, slide, d)
  const n = slide.items.length
  const gap = 24
  const w = Math.floor((1120 - gap * (n - 1)) / n)
  slide.items.forEach((item, i) => {
    const x = 80 + i * (w + gap)
    const featured = Boolean(item.featured)
    c.field(`card-${i}`, [x, 272, w, 368], featured ? d.accent : d.surface, true)
    c.text(`item-${i}-heading`, item.heading, [x + 28, 298, w - 56, 36], 24, featured ? d.accentInk : d.ink, true)
    c.text(`item-${i}-value`, item.value, [x + 28, 346, w - 56, 70], 56, featured ? d.accentInk : d.accent, true)
    const bullets = (item.body ?? '')
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean)
      .map(line => (line.startsWith('•') ? line : `• ${line}`))
      .join('\n')
    c.text(`item-${i}-body`, bullets, [x + 28, 436, w - 56, 180], 20, featured ? d.accentInk : d.muted)
  })
}

function composeQuote(c: Composer, slide: ComposedSlide, d: DesignDirection) {
  const image = slide.image
  const textWidth = image ? 700 : 1000
  if (image) {
    c.field('color-field', [840, 0, 440, 720], d.accent)
    c.picture('portrait', image, [880, 96, 360, 528], 'arch')
  } else {
    c.field('accent-band', [0, 0, 24, 720], d.accent)
  }
  c.text('quote-mark', '“', [80, 56, 180, 150], 120, d.accent, true)
  c.text('title', slide.title, [80, 210, textWidth, 290], 40, d.ink, true)
  c.text('attribution', slide.source, [80, 520, textWidth, 40], 22, d.ink, true)
  c.text('subtitle', slide.subtitle, [80, 568, textWidth, 80], 18, d.muted)
}

function composeMultiMetric(c: Composer, slide: ComposedSlide, d: DesignDirection) {
  header(c, slide, d)
  const n = slide.items.length
  const gap = 24
  const w = Math.floor((1120 - gap * (n - 1)) / n)
  const textWidth = w - 56
  const baseSize = n === 2 ? 72 : n === 3 ? 60 : 52
  const valueMetrics = { fontFamily: d.headingFont, bold: true, letterSpacingEm: -0.02 }
  const maxLinesAt = (size: number) => Math.max(1, ...slide.items.map(item =>
    item.value ? layoutText(item.value, textWidth - 12, size, valueMetrics).lines.length : 1,
  ))
  const valueSize = [baseSize, 44, 36, 32, 28].find(size => size <= baseSize && maxLinesAt(size) === 1) ?? 28
  const valueLines = Math.min(2, maxLinesAt(valueSize))
  const valueH = Math.ceil(valueSize * 1.25 * valueLines) + 12
  const featuredIndex = Math.max(0, slide.items.findIndex(item => item.featured))
  slide.items.forEach((item, i) => {
    const x = 80 + i * (w + gap)
    const featured = i === featuredIndex
    const y = 280
    const headingY = y + 32 + valueH + 16
    c.field(`card-${i}`, [x, y, w, 340], featured ? d.accent : d.surface, true)
    c.text(`item-${i}-value`, item.value, [x + 28, y + 32, w - 56, valueH], valueSize, featured ? d.accentInk : d.accent, true)
    c.text(`item-${i}-heading`, item.heading, [x + 28, headingY, w - 56, 58], 24, featured ? d.accentInk : d.ink, true)
    c.text(`item-${i}-body`, item.body, [x + 28, headingY + 70, w - 56, y + 340 - 24 - (headingY + 70)], 18, featured ? d.accentInk : d.muted)
  })
}

function composeFullBleed(c: Composer, slide: ComposedSlide, d: DesignDirection) {
  const image = slide.image!
  c.picture('bleed-image', { ...image, mask: 'none' }, [0, 0, 1280, 720], 'none', { zIndex: 0, designRole: 'background', stripCaption: true })
  // A translucent scrim keeps type legible over arbitrary photography without hiding the image.
  c.field('scrim', [0, 392, 1280, 328], d.canvas, false, { zIndex: 1, opacity: 0.9 })
  c.text('kicker', slide.kicker, [80, 424, 1000, 28], 16, d.muted)
  c.text('title', slide.title, [80, 456, 1040, 126], 52, d.ink, true)
  c.text('subtitle', slide.subtitle, [80, 590, 1040, 62], 22, d.muted)
}

function composeGallery(c: Composer, slide: ComposedSlide, d: DesignDirection) {
  header(c, slide, d)
  const widths = slide.images.length === 2 ? [640, 460] : [520, 280, 280]
  let x = 80
  slide.images.forEach((image, i) => {
    const w = widths[i]
    c.picture(`image-${i}`, image, [x, 270, w, 330], 'rounded', { stripCaption: true })
    const caption = [image.caption, image.attribution].filter(Boolean).join(' — ')
    c.text(`caption-${i}`, caption || undefined, [x, 612, w, 42], 15, d.muted)
    x += w + 20
  })
}

export function composeExtended(slide: ComposedSlide, d: DesignDirection): Pick<Slide, 'elements' | 'background'> {
  const c = composer(slide, d)
  switch (slide.layout) {
    case 'quadrant-2x2': composeQuadrant(c, slide, d); break
    case 'funnel': composeFunnel(c, slide, d); break
    case 'timeline': composeTimeline(c, slide, d); break
    case 'pricing-tiers': composePricing(c, slide, d); break
    case 'quote-portrait': composeQuote(c, slide, d); break
    case 'multi-metric': composeMultiMetric(c, slide, d); break
    case 'full-bleed-image': composeFullBleed(c, slide, d); break
    case 'image-gallery': composeGallery(c, slide, d); break
    default: throw new Error(`Layout ${slide.layout} is not an extended layout.`)
  }
  if (slide.layout !== 'quote-portrait') {
    const source = slide.source ?? (slide.layout === 'full-bleed-image' ? slide.image?.attribution : undefined)
    c.text('source', source, [80, 670, 1120, 36], 14, d.muted)
  }
  return { elements: c.elements, background: d.canvas }
}
