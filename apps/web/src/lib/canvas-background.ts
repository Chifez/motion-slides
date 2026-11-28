import type { CSSProperties } from 'react'

export function getSlideBackgroundStyle(background?: string): CSSProperties {
  const value = background?.trim() || '#0a0a0a'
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
