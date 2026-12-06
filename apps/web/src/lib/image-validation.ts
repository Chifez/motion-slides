const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^0\./,
  /^\[?::1\]?$/i,
  /^\[?fe80:/i,
  /^\[?fc00:/i,
  /^\[?fd00:/i,
]

export const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024

export const ALLOWED_RASTER_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/avif',
  'image/gif',
])

/**
 * Validates an image `src` URL for safe rendering inside slides, exports, and embeds.
 * Permits same-origin asset paths (`/api/uploads/...`, `/images/...`), `https://` public URLs,
 * and raster `data:image/(png|jpeg|jpg|webp|avif|gif);base64,...` URIs.
 * Blocks `javascript:`, `file:`, `data:image/svg+xml`, and private-network hosts.
 */
export function validateImageSrc(rawSrc: string): { valid: true; src: string } | { valid: false; reason: string } {
  const src = rawSrc.trim()
  if (!src) {
    return { valid: false, reason: 'Image src cannot be empty.' }
  }

  if (src.startsWith('/')) {
    if (src.startsWith('//') || src.includes('..') || src.includes('\\')) {
      return { valid: false, reason: 'Relative image paths must be clean same-origin paths.' }
    }
    return { valid: true, src }
  }

  if (src.toLowerCase().startsWith('data:')) {
    const rasterDataMatch = /^data:image\/(png|jpeg|jpg|webp|avif|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(src)
    if (!rasterDataMatch) {
      return { valid: false, reason: 'Only base64 raster data URIs (PNG, JPEG, WebP, AVIF, GIF) are permitted; active SVG data URIs are blocked.' }
    }
    return { valid: true, src }
  }

  let parsed: URL
  try {
    parsed = new URL(src)
  } catch {
    return { valid: false, reason: 'Image src must be a valid HTTPS URL or same-origin path.' }
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'External image URLs must use https://.' }
  }

  const host = parsed.hostname.toLowerCase()
  if (PRIVATE_HOST_PATTERNS.some((pattern) => pattern.test(host))) {
    return { valid: false, reason: 'Private-network or localhost image URLs are not permitted.' }
  }

  return { valid: true, src: parsed.toString() }
}

/**
 * Inspects file magic bytes to verify actual raster image format,
 * preventing disguised HTML or SVG uploads from spoofing a raster MIME header.
 */
export function detectRasterImageMime(bytes: Uint8Array): string | null {
  if (bytes.byteLength < 12) return null

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png'
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg'
  }

  // GIF87a / GIF89a: 47 49 46 38 (37|39) 61
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'image/gif'
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp'
  }

  // AVIF: ....ftypavif or ....ftypavis
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70 &&
    bytes[8] === 0x61 &&
    bytes[9] === 0x76 &&
    bytes[10] === 0x69 &&
    (bytes[11] === 0x66 || bytes[11] === 0x73)
  ) {
    return 'image/avif'
  }

  return null
}
