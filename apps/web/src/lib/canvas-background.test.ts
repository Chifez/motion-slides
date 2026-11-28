import { describe, expect, it } from 'vitest'
import { getSlideBackgroundStyle } from './canvas-background'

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
})
