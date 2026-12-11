import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const uploadFile = vi.fn(async () => ({ url: '/api/uploads/imported.png', key: 'uploads/imported.png' }))
vi.mock('../storage', () => ({ getStorageProvider: () => ({ uploadFile }) }))

import { CURATED_EDITORIAL_LIBRARY } from './editorial-plates'
import { importStockImage, searchStockImages } from './stock-images'
import { requiredScopeForToolCall } from '../mcp/tool-registry'
import { generateIllustrationAsset } from './illustration'

const originalKey = process.env.PEXELS_API_KEY
afterEach(() => {
  if (originalKey === undefined) delete process.env.PEXELS_API_KEY
  else process.env.PEXELS_API_KEY = originalKey
  uploadFile.mockClear()
})

describe('visual asset sourcing', () => {
  it('ships 24 real, locally served editorial plates and searches them without an API key', async () => {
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

  it('imports only the selected Pexels photo after an ID lookup and raster verification', async () => {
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
