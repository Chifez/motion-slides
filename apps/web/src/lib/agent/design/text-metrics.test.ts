import { describe, expect, it } from 'vitest'
import {
  balanceFrameWidth,
  estimateTextLines,
  hasOrphanLine,
  layoutText,
  measureTextWidth,
} from './text-metrics'

const inter = { fontFamily: 'Inter' }
const playfairBold = { fontFamily: 'Playfair Display', bold: true, letterSpacingEm: -0.02 }

describe('font-aware text metrics', () => {
  it('distinguishes narrow and wide glyphs that a flat average cannot', () => {
    const narrow = measureTextWidth('iiiiiiiiii', 32, inter)
    const wide = measureTextWidth('WWWWWWWWWW', 32, inter)
    expect(wide).toBeGreaterThan(narrow * 2.2)
  })

  it('measures different families differently', () => {
    const sans = measureTextWidth('Make room for better ideas', 64, { fontFamily: 'Inter', bold: true })
    const mono = measureTextWidth('Make room for better ideas', 64, { fontFamily: 'JetBrains Mono', bold: true })
    expect(mono).toBeGreaterThan(sans)
  })

  it('wraps greedily, honours explicit breaks and breaks over-long words', () => {
    expect(layoutText('one two\nthree', 1000, 20, inter).lines).toEqual(['one two', 'three'])
    const broken = layoutText('Supercalifragilisticexpialidocious', 120, 24, inter)
    expect(broken.lines.length).toBeGreaterThan(1)
    expect(Math.max(...broken.widths)).toBeLessThanOrEqual(120)
  })

  it('detects a one-word runt and balances the frame without adding lines', () => {
    const headline = 'Make room for better ideas'
    const width = 790
    const before = layoutText(headline, width, 72, playfairBold)
    expect(before.lines.length).toBeGreaterThanOrEqual(2)
    expect(hasOrphanLine(before)).toBe(true)
    const balancedWidth = balanceFrameWidth(headline, width, 72, playfairBold)
    const after = layoutText(headline, balancedWidth, 72, playfairBold)
    expect(after.lines).toHaveLength(before.lines.length)
    expect(balancedWidth).toBeLessThan(width)
    expect(hasOrphanLine(after)).toBe(false)
  })

  it('keeps single-line headlines untouched', () => {
    expect(balanceFrameWidth('Short', 800, 64, inter)).toBe(800)
    expect(hasOrphanLine(layoutText('Short', 800, 64, inter))).toBe(false)
  })

  it('counts CJK as full-width and falls back to the legacy estimate without a font', () => {
    expect(measureTextWidth('日本', 20, inter)).toBeGreaterThan(measureTextWidth('ab', 20, inter) * 1.5)
    expect(estimateTextLines('word '.repeat(40).trim(), 300, 20)).toBeGreaterThan(3)
    expect(estimateTextLines('hello', 300, 20, inter)).toBe(1)
  })
})
