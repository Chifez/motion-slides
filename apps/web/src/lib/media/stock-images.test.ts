import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const uploadFile = vi.fn(async () => ({ url: '/api/uploads/imported.png', key: 'uploads/imported.png' }))
vi.mock('../storage', () => ({ getStorageProvider: () => ({ uploadFile }) }))

import { CURATED_EDITORIAL_LIBRARY } from './editorial-plates'
import { importStockImage, searchStockImages } from './stock-images'
import { requiredScopeForToolCall } from '../mcp/tool-registry'
import { generateIllustrationAsset } from './illustration'

const originalUnsplashKey = process.env.UNSPLASH_ACCESS_KEY
const originalKey = process.env.PEXELS_API_KEY
afterEach(() => {
  if (originalUnsplashKey === undefined) delete process.env.UNSPLASH_ACCESS_KEY
  else process.env.UNSPLASH_ACCESS_KEY = originalUnsplashKey
  if (originalKey === undefined) delete process.env.PEXELS_API_KEY
  else process.env.PEXELS_API_KEY = originalKey
  uploadFile.mockClear()
})

describe('visual asset sourcing', () => {
  it('ships 24 real, locally served editorial plates and searches them without an API key', async () => {
    delete process.env.UNSPLASH_ACCESS_KEY
    delete process.env.PEXELS_API_KEY
    expect(CURATED_EDITORIAL_LIBRARY).toHaveLength(24)
    for (const plate of CURATED_EDITORIAL_LIBRARY) {
      const path = fileURLToPath(new URL(`../../../public${plate.src}`, import.meta.url))
      expect(existsSync(path), plate.src).toBe(true)
    }
    const results = await searchStockImages('architecture', 'landscape', 'editorial')
    expect(results).toHaveLength(6)
    expect(results[0].assetRef).toBe('library:editorial-arches')
    expect(await importStockImage(results[0].assetRef)).toMatchObject({ src: '/images/library/editorial-arches.webp', alt: expect.any(String) })
  })

  it('prefers Unsplash when configured, sends Client-ID headers, maps UTM attribution, and falls back on error', async () => {
    process.env.UNSPLASH_ACCESS_KEY = 'unsplash-key'
    delete process.env.PEXELS_API_KEY
    const photo = {
      id: 'Dwu85P9SOIk',
      width: 1600,
      height: 1067,
      color: '#102030',
      alt_description: 'Minimal concrete facade',
      urls: { small: 'https://images.unsplash.com/photo-small', regular: 'https://images.unsplash.com/photo-regular' },
      links: {
        html: 'https://unsplash.com/photos/Dwu85P9SOIk',
        download_location: 'https://api.unsplash.com/photos/Dwu85P9SOIk/download?ixid=test',
      },
      user: { name: 'Grace Hopper' },
    }
    const fetcher = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(String(input)).toContain('https://api.unsplash.com/search/photos')
      expect((init?.headers as Record<string, string>).Authorization).toBe('Client-ID unsplash-key')
      expect((init?.headers as Record<string, string>)['Accept-Version']).toBe('v1')
      return Response.json({ results: [photo] })
    }) as unknown as typeof fetch

    const results = await searchStockImages('architecture', 'landscape', 'editorial', fetcher)
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({
      assetRef: 'unsplash:Dwu85P9SOIk',
      provider: 'unsplash',
      previewUrl: 'https://images.unsplash.com/photo-small',
      attribution: 'Photo by Grace Hopper on Unsplash',
      sourceUrl: 'https://unsplash.com/photos/Dwu85P9SOIk?utm_source=motionslides&utm_medium=referral',
      dominantColor: '#102030',
    })

    const failingFetcher = vi.fn(async () => new Response('Rate limited', { status: 403 })) as unknown as typeof fetch
    const fallback = await searchStockImages('architecture', 'landscape', 'editorial', failingFetcher)
    expect(fallback[0].provider).toBe('library')
  })

  it('imports Unsplash photos by hotlinking images.unsplash.com and triggering download_location without uploading bytes', async () => {
    process.env.UNSPLASH_ACCESS_KEY = 'unsplash-key'
    const photo = {
      id: 'Dwu85P9SOIk',
      width: 1600,
      height: 1067,
      color: '#102030',
      alt_description: 'Minimal concrete facade',
      urls: { small: 'https://images.unsplash.com/photo-small', regular: 'https://images.unsplash.com/photo-regular?auto=format&fit=crop&w=1080' },
      links: {
        html: 'https://unsplash.com/photos/Dwu85P9SOIk',
        download_location: 'https://api.unsplash.com/photos/Dwu85P9SOIk/download?ixid=test',
      },
      user: { name: 'Grace Hopper' },
    }
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const target = String(input)
      if (target.includes('/download')) return Response.json({ url: photo.urls.regular })
      return Response.json(photo)
    })

    const imported = await importStockImage('unsplash:Dwu85P9SOIk', undefined, mockFetch as unknown as typeof fetch)
    expect(imported).toEqual({
      src: 'https://images.unsplash.com/photo-regular?auto=format&fit=crop&w=1080',
      assetId: 'unsplash:Dwu85P9SOIk',
      alt: 'Minimal concrete facade',
      attribution: 'Photo by Grace Hopper on Unsplash',
      sourceUrl: 'https://unsplash.com/photos/Dwu85P9SOIk?utm_source=motionslides&utm_medium=referral',
    })
    expect(mockFetch).toHaveBeenCalledTimes(2)
    expect(String(mockFetch.mock.calls[1][0])).toContain('https://api.unsplash.com/photos/Dwu85P9SOIk/download')
    expect(uploadFile).not.toHaveBeenCalled()
  })

  it('rejects forged Unsplash references, off-CDN image URLs, and off-origin download_location endpoints', async () => {
    process.env.UNSPLASH_ACCESS_KEY = 'unsplash-key'
    await expect(importStockImage('unsplash:https://evil.test')).rejects.toThrow('Invalid stock asset reference')
    await expect(importStockImage('unsplash:../secret')).rejects.toThrow('Invalid stock asset reference')

    const offCdnPhoto = {
      id: 'Dwu85P9SOIk',
      urls: { small: 'https://evil.test/s.jpg', regular: 'https://evil.test/r.jpg' },
      links: { html: 'https://unsplash.com/photos/Dwu85P9SOIk' },
      user: { name: 'Ada' },
    }
    const offCdnFetcher = vi.fn(async () => Response.json(offCdnPhoto)) as unknown as typeof fetch
    await expect(importStockImage('unsplash:Dwu85P9SOIk', undefined, offCdnFetcher)).rejects.toThrow('allowlisted Unsplash CDN')

    const offDownloadPhoto = {
      id: 'Dwu85P9SOIk',
      urls: { small: 'https://images.unsplash.com/s.jpg', regular: 'https://images.unsplash.com/r.jpg' },
      links: { html: 'https://unsplash.com/photos/Dwu85P9SOIk', download_location: 'https://evil.test/photos/Dwu85P9SOIk/download' },
      user: { name: 'Ada' },
    }
    const offDownloadFetcher = vi.fn(async () => Response.json(offDownloadPhoto)) as unknown as typeof fetch
    await expect(importStockImage('unsplash:Dwu85P9SOIk', undefined, offDownloadFetcher)).rejects.toThrow('download endpoint is not allowlisted')
    expect(offDownloadFetcher).toHaveBeenCalledOnce()
  })

  it('imports only the selected Pexels photo after an ID lookup and raster verification', async () => {
    delete process.env.UNSPLASH_ACCESS_KEY
    process.env.PEXELS_API_KEY = 'test-key'
    const photo = { id: 42, width: 1600, height: 900, url: 'https://www.pexels.com/photo/test-42/', photographer: 'Ada', avg_color: '#112233', alt: 'A building', src: { medium: 'https://images.pexels.com/preview.jpg', large2x: 'https://images.pexels.com/photo.jpg', large: 'https://images.pexels.com/photo.jpg' } }
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0])
    const fetcher = vi.fn(async (input: string | URL | Request) => String(input).includes('/v1/photos/')
      ? Response.json(photo)
      : new Response(png.buffer, { headers: { 'content-type': 'image/png' } })) as unknown as typeof fetch
    const imported = await importStockImage('pexels:42', undefined, fetcher)
    expect(imported).toMatchObject({ src: '/api/uploads/imported.png', alt: 'A building', attribution: 'Photo by Ada on Pexels' })
    expect(uploadFile).toHaveBeenCalledOnce()
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it('rejects forged references, off-CDN URLs and oversized responses before upload', async () => {
    delete process.env.UNSPLASH_ACCESS_KEY
    process.env.PEXELS_API_KEY = 'test-key'
    await expect(importStockImage('pexels:https://evil.test')).rejects.toThrow('Invalid stock asset reference')
    const photo = { id: 42, src: { large2x: 'https://evil.test/image.png', large: 'https://evil.test/image.png' }, photographer: 'A', alt: 'A' }
    const detailOnly = vi.fn(async () => Response.json(photo)) as unknown as typeof fetch
    await expect(importStockImage('pexels:42', undefined, detailOnly)).rejects.toThrow('allowlisted')
    expect(detailOnly).toHaveBeenCalledOnce()
    const safePhoto = { ...photo, src: { large2x: 'https://images.pexels.com/image.png', large: 'https://images.pexels.com/image.png' } }
    const oversized = vi.fn(async (input: string | URL | Request) => String(input).includes('/v1/photos/')
      ? Response.json(safePhoto)
      : new Response(new Uint8Array(12).buffer, { headers: { 'content-length': String(11 * 1024 * 1024) } })) as unknown as typeof fetch
    await expect(importStockImage('pexels:42', undefined, oversized)).rejects.toThrow('exceeds 10 MB')
    expect(uploadFile).not.toHaveBeenCalled()
    expect(requiredScopeForToolCall('searchVisualAssets', {})).toBe('read')
    expect(requiredScopeForToolCall('importVisualAsset', {})).toBe('write')
  })

  it('keeps optional AI illustration generation on a personal key and verifies raster output', async () => {
    const input = { subject: 'An abstract architecture for distributed consensus', direction: 'technical' as const, style: 'architectural-risograph' as const }
    const request = new Request('https://example.com/api/chat')
    const fetcher = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      expect(body.model).toBe('gpt-image-2.5-sunburst')
      expect(body.prompt).toContain('#101B2C')
      const webp = new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80])
      return Response.json({ data: [{ b64_json: btoa(String.fromCharCode(...webp)) }] })
    }) as unknown as typeof fetch
    await expect(generateIllustrationAsset(input, '', request, fetcher)).rejects.toThrow('personal OpenAI API key')
    expect(fetcher).not.toHaveBeenCalled()
    const result = await generateIllustrationAsset(input, 'personal-key', request, fetcher)
    expect(result).toMatchObject({ src: '/api/uploads/imported.png', attribution: 'AI illustration generated with OpenAI' })
    expect(uploadFile).toHaveBeenCalledWith(expect.any(Uint8Array), 'editorial-illustration.webp', 'image/webp')
  })
})
