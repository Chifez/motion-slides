import { GLYPH_FIRST_CODE, GLYPH_LAST_CODE, GLYPH_WIDTHS, type GlyphWeightTable } from './glyph-widths.generated'

/**
 * Font-aware text measurement for composition preflight. Pure TypeScript: no DOM, no store.
 *
 * Advance widths come from real Chrome measurements of the pinned deck fonts
 * (see apps/export-server/scripts/generate-glyph-metrics.mjs). Kerning is not modelled, so every
 * measurement carries a small safety margin. This is still an estimate, not a rendered layout.
 */
export interface TextMetricsOptions {
  fontFamily: string
  bold?: boolean
  /** CSS letter-spacing in em, e.g. -0.02 for "-0.02em". */
  letterSpacingEm?: number
}

const SAFETY_FACTOR = 1.03
const FALLBACK_FAMILY = 'Inter'

function tableFor(options: TextMetricsOptions): GlyphWeightTable {
  const family = GLYPH_WIDTHS[options.fontFamily] ?? GLYPH_WIDTHS[FALLBACK_FAMILY]
  return family[options.bold ? 700 : 400]
}

function advanceEm(char: string, table: GlyphWeightTable): number {
  const code = char.charCodeAt(0)
  if (code >= GLYPH_FIRST_CODE && code <= GLYPH_LAST_CODE) return table.widths[code - GLYPH_FIRST_CODE] / 1000
  if (code > 0x2ff && !(code >= 0x2000 && code <= 0x206f)) return 1 // CJK and other full-width scripts
  if (code >= 0x80 && code <= 0x2ff) return table.widths['n'.charCodeAt(0) - GLYPH_FIRST_CODE] / 1000
  return table.wide / 1000
}

/** Rendered width in px of a single unbroken run of text. */
export function measureTextWidth(value: string, fontSize: number, options: TextMetricsOptions): number {
  const table = tableFor(options)
  let em = 0
  let count = 0
  for (const char of value) {
    em += advanceEm(char, table)
    count++
  }
  const spacing = (options.letterSpacingEm ?? 0) * count
  return Math.max(0, (em + spacing) * fontSize * SAFETY_FACTOR)
}

export interface TextLayout {
  lines: string[]
  /** Measured width in px of each line. */
  widths: number[]
}

/** Greedy word wrap that mirrors browser behaviour for left-aligned text. */
export function layoutText(value: string, boxWidth: number, fontSize: number, options: TextMetricsOptions): TextLayout {
  const lines: string[] = []
  const widths: number[] = []
  const space = measureTextWidth(' ', fontSize, options)
  for (const paragraph of value.split('\n')) {
    let current = ''
    let currentWidth = 0
    const flush = () => {
      lines.push(current)
      widths.push(currentWidth)
      current = ''
      currentWidth = 0
    }
    const words = paragraph.split(/\s+/).filter(Boolean)
    if (words.length === 0) {
      flush()
      continue
    }
    for (const word of words) {
      let remaining = word
      let wordWidth = measureTextWidth(remaining, fontSize, options)
      if (current && currentWidth + space + wordWidth > boxWidth) flush()
      // A single word wider than the box is broken by character, as overflow-wrap: anywhere would.
      while (wordWidth > boxWidth && [...remaining].length > 1) {
        let fit = ''
        for (const char of remaining) {
          if (measureTextWidth(fit + char, fontSize, options) > boxWidth && fit) break
          fit += char
        }
        if (current) flush()
        current = fit
        currentWidth = measureTextWidth(fit, fontSize, options)
        flush()
        remaining = remaining.slice(fit.length)
        wordWidth = measureTextWidth(remaining, fontSize, options)
      }
      if (current) {
        current += ` ${remaining}`
        currentWidth += space + wordWidth
      } else {
        current = remaining
        currentWidth = wordWidth
      }
    }
    flush()
  }
  return { lines, widths }
}

/** True when a multi-line headline ends on one short word, which reads as an accidental runt. */
export function hasOrphanLine(layout: TextLayout): boolean {
  if (layout.lines.length < 2) return false
  const last = layout.lines[layout.lines.length - 1].trim()
  return last.length > 0 && !/\s/.test(last) && [...last].length <= 6
}

/**
 * The narrowest frame (>= 55% of the original) that keeps the same line count. Equivalent in effect
 * to CSS `text-wrap: balance`: lines become even instead of leaving a runt on the final line.
 */
export function balanceFrameWidth(value: string, boxWidth: number, fontSize: number, options: TextMetricsOptions): number {
  const baseline = layoutText(value, boxWidth, fontSize, options).lines.length
  if (baseline < 2) return boxWidth
  let low = Math.floor(boxWidth * 0.55)
  let high = boxWidth
  while (high - low > 4) {
    const mid = Math.floor((low + high) / 2)
    if (layoutText(value, mid, fontSize, options).lines.length <= baseline) high = mid
    else low = mid
  }
  return high
}

/** Heuristic fallback when the font is unknown: conservative average advance of 0.58em. */
function legacyEstimate(value: string, width: number, fontSize: number): number {
  const capacity = Math.max(1, width / (fontSize * 0.58))
  const units = (text: string) => [...text].reduce((sum, char) => sum + (char.charCodeAt(0) > 0x2ff ? 1.75 : 1), 0)
  return value.split('\n').reduce((total, paragraph) => {
    let lines = 1
    let used = 0
    for (const word of paragraph.split(/\s+/)) {
      const length = units(word)
      if (used && used + 1 + length > capacity) {
        lines++
        used = 0
      }
      const occupied = length + (used ? 1 : 0)
      lines += Math.max(0, Math.ceil(occupied / capacity) - 1)
      used = occupied > capacity ? occupied % capacity || capacity : used + occupied
    }
    return total + lines
  }, 0)
}

/** Number of wrapped lines. Pass `options` for font-aware measurement. */
export function estimateTextLines(value: string, width: number, fontSize: number, options?: TextMetricsOptions): number {
  return options ? layoutText(value, width, fontSize, options).lines.length : legacyEstimate(value, width, fontSize)
}
