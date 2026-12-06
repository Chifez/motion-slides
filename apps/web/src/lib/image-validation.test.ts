import { describe, expect, it } from 'vitest'
import { detectRasterImageMime, validateImageSrc } from './image-validation'

describe('validateImageSrc', () => {
  it('accepts clean same-origin paths, public HTTPS URLs, and base64 raster data URIs', () => {
    expect(validateImageSrc('/api/uploads/1234-hero.png')).toEqual({
      valid: true,
      src: '/api/uploads/1234-hero.png',
    })
    expect(validateImageSrc('/images/presets/editorial.webp')).toEqual({
      valid: true,
      src: '/images/presets/editorial.webp',
    })
    expect(validateImageSrc('https://images.unsplash.com/photo-123?auto=format&fit=crop&w=1200')).toEqual({
      valid: true,
      src: 'https://images.unsplash.com/photo-123?auto=format&fit=crop&w=1200',
    })
    expect(validateImageSrc('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')).toMatchObject({
      valid: true,
    })
  })

  it('rejects empty strings, traversal paths, non-HTTPS protocols, active SVG data URIs, and private network hosts', () => {
    const rejected = [
      '',
      '   ',
      '//evil.example.com/payload.png',
      '/api/uploads/../secret.png',
      'http://images.example.com/photo.jpg',
      'javascript:alert(1)',
      'file:///etc/passwd',
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjxzY3JpcHQ+YWxlcnQoMSk8L3NjcmlwdD48L3N2Zz4=',
      'https://localhost:3000/internal.png',
      'https://127.0.0.1/internal.png',
      'https://169.254.169.254/latest/meta-data',
      'https://10.0.0.5/internal.png',
      'https://192.168.1.20/internal.png',
      'https://172.16.0.4/internal.png',
      'https://[::1]/internal.png',
    ]

    for (const candidate of rejected) {
      expect(validateImageSrc(candidate).valid, `Expected "${candidate}" to be rejected`).toBe(false)
    }
  })
})

describe('detectRasterImageMime', () => {
  it('detects PNG, JPEG, GIF, WebP, and AVIF magic bytes accurately', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1])
    const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0])
    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])
    const avif = new Uint8Array([0, 0, 0, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66])

    expect(detectRasterImageMime(png)).toBe('image/png')
    expect(detectRasterImageMime(jpeg)).toBe('image/jpeg')
    expect(detectRasterImageMime(gif)).toBe('image/gif')
    expect(detectRasterImageMime(webp)).toBe('image/webp')
    expect(detectRasterImageMime(avif)).toBe('image/avif')
  })

  it('rejects disguised SVG/HTML payloads and truncated buffers', () => {
    const disguisedSvg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
    const disguisedHtml = new TextEncoder().encode('<!DOCTYPE html><html><body>not an image</body></html>')
    const truncated = new Uint8Array([0x89, 0x50, 0x4e])

    expect(detectRasterImageMime(disguisedSvg)).toBeNull()
    expect(detectRasterImageMime(disguisedHtml)).toBeNull()
    expect(detectRasterImageMime(truncated)).toBeNull()
  })
})
