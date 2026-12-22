export const MAX_AUDIO_UPLOAD_BYTES = 25 * 1024 * 1024

export const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'audio/flac',
  'audio/webm',
  'audio/mp4',
  'audio/aac',
])

const AUDIO_EXTENSION_BY_MIME: Record<string, string> = {
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/ogg': '.ogg',
  'audio/flac': '.flac',
  'audio/webm': '.webm',
  'audio/mp4': '.m4a',
  'audio/aac': '.aac',
}

function matchesAscii(bytes: Uint8Array, offset: number, value: string): boolean {
  if (bytes.byteLength < offset + value.length) return false
  for (let i = 0; i < value.length; i++) {
    if (bytes[offset + i] !== value.charCodeAt(i)) return false
  }
  return true
}

/**
 * Inspects container/frame magic bytes rather than trusting browser-supplied
 * MIME types or file extensions.
 */
export function detectAudioMime(bytes: Uint8Array): string | null {
  if (bytes.byteLength < 4) return null

  // WAV: RIFF....WAVE
  if (bytes.byteLength >= 12 && matchesAscii(bytes, 0, 'RIFF') && matchesAscii(bytes, 8, 'WAVE')) {
    return 'audio/wav'
  }

  // Ogg / Opus: OggS
  if (matchesAscii(bytes, 0, 'OggS')) {
    return 'audio/ogg'
  }

  // FLAC: fLaC
  if (matchesAscii(bytes, 0, 'fLaC')) {
    return 'audio/flac'
  }

  // WebM / Matroska EBML header: 1A 45 DF A3
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return 'audio/webm'
  }

  // ISO BMFF (M4A / MP4): ....ftyp
  if (bytes.byteLength >= 12 && matchesAscii(bytes, 4, 'ftyp')) {
    return 'audio/mp4'
  }

  // MP3 with ID3v2 tag
  if (matchesAscii(bytes, 0, 'ID3')) {
    return 'audio/mpeg'
  }

  // Raw ADTS AAC frame sync: 12-bit 0xFFF sync + layer bits == 00 (0xF0 / 0xF1 / 0xF8 / 0xF9)
  if (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) {
    return 'audio/aac'
  }

  // Raw MPEG Audio frame sync (MP3): 11-bit sync (0xFFE0) with non-zero layer bits
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 0x06) !== 0x00) {
    return 'audio/mpeg'
  }

  return null
}

export function ensureAudioExtension(filename: string, mimeType: string): string {
  const expectedExt = AUDIO_EXTENSION_BY_MIME[mimeType] ?? '.bin'
  const base = filename.replace(/\.[^.]+$/, '') || 'audio'
  return `${base}${expectedExt}`
}
