import { describe, expect, it } from 'vitest'
import { getSlideBackgroundStyle } from './canvas-background'
import { getContrastRatio } from './agent/evaluation/static-evaluator'

describe('getSlideBackgroundStyle', () => {
  it('renders gradients and images through backgroundImage', () => {
    const gradient = 'radial-gradient(circle at top, #151828, #070709)'
    expect(getSlideBackgroundStyle(gradient)).toMatchObject({
      backgroundColor: 'transparent',
      backgroundImage: gradient,
      backgroundSize: 'cover',
    })
    expect(getSlideBackgroundStyle('url(/cover.png)')).toMatchObject({
      backgroundColor: 'transparent',
      backgroundImage: 'url(/cover.png)',
    })
  })

  it('keeps solid colors in backgroundColor and supplies the default', () => {
    expect(getSlideBackgroundStyle('#123456')).toEqual({ backgroundColor: '#123456', backgroundImage: 'none' })
    expect(getSlideBackgroundStyle()).toEqual({ backgroundColor: '#0a0a0a', backgroundImage: 'none' })
  })

  it('renders dot-grid backgrounds with 24px repeat tiling while preserving hex contrast resolution', () => {
    const singleDotGrid = 'radial-gradient(circle, rgba(255, 255, 255, 0.12) 1px, #101B2C 1px)'
    expect(getSlideBackgroundStyle(singleDotGrid)).toEqual({
      backgroundColor: '#101B2C',
      backgroundImage: singleDotGrid,
      backgroundSize: '24px 24px',
      backgroundPosition: '0 0',
      backgroundRepeat: 'repeat',
    })
    // static-evaluator.ts parseRgbaOrHex extracts the trailing #101B2C hex stop accurately.
    expect(getContrastRatio('#F1F7FF', singleDotGrid)).toBeGreaterThan(14)

    const layeredDotGrid = 'radial-gradient(circle, rgba(255, 255, 255, 0.11) 1px, transparent 1px), radial-gradient(ellipse 85% 60% at 50% -10%, #1C2D43 0%, #101B2C 72%)'
    expect(getSlideBackgroundStyle(layeredDotGrid)).toEqual({
      backgroundColor: 'transparent',
      backgroundImage: layeredDotGrid,
      backgroundSize: '24px 24px, 100% 100%',
      backgroundPosition: '0 0, center',
      backgroundRepeat: 'repeat, no-repeat',
    })
    expect(getContrastRatio('#F1F7FF', layeredDotGrid)).toBeGreaterThan(14)

    expect(getSlideBackgroundStyle('dot-grid(#101B2C)')).toMatchObject({
      backgroundColor: '#101B2C',
      backgroundSize: '24px 24px',
      backgroundRepeat: 'repeat',
    })
  })
})
