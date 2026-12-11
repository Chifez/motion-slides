import type { CSSProperties } from 'react'

function isDarkHex(hex: string): boolean {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return true
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return (0.299 * r + 0.587 * g + 0.114 * b) < 128
}

function isDotGridRadial(value: string): boolean {
  return /^radial-gradient\(\s*circle\b/i.test(value) && /\b1(?:\.5)?px\b/i.test(value)
}

export function getSlideBackgroundStyle(background?: string): CSSProperties {
  const value = background?.trim() || '#0a0a0a'

  const dotGridMatch = value.match(/^dot-grid\(\s*(#[0-9a-fA-F]{3,6})(?:\s*,\s*(#[0-9a-fA-F]{3,6}|rgba?\([^)]+\)))?\s*\)$/i)
  if (dotGridMatch) {
    const canvasHex = dotGridMatch[1]
    const dotColor = dotGridMatch[2] ?? (isDarkHex(canvasHex) ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.10)')
    return {
      backgroundColor: canvasHex,
      backgroundImage: `radial-gradient(circle, ${dotColor} 1px, transparent 1px)`,
      backgroundSize: '24px 24px',
      backgroundPosition: '0 0',
      backgroundRepeat: 'repeat',
    }
  }

  if (isDotGridRadial(value)) {
    const hasBackdropLayer = /\)\s*,\s*(?:radial|linear)-gradient\(/i.test(value)
    if (hasBackdropLayer) {
      return {
        backgroundColor: 'transparent',
        backgroundImage: value,
        backgroundSize: '24px 24px, 100% 100%',
        backgroundPosition: '0 0, center',
        backgroundRepeat: 'repeat, no-repeat',
      }
    }
    const hexStops = value.match(/#[0-9a-fA-F]{3,6}\b/g)
    const canvasHex = hexStops?.length ? hexStops[hexStops.length - 1] : 'transparent'
    return {
      backgroundColor: canvasHex,
      backgroundImage: value,
      backgroundSize: '24px 24px',
      backgroundPosition: '0 0',
      backgroundRepeat: 'repeat',
    }
  }

  if (value.startsWith('url') || value.includes('gradient(')) {
    return {
      backgroundColor: 'transparent',
      backgroundImage: value,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
    }
  }

  return { backgroundColor: value, backgroundImage: 'none' }
}
