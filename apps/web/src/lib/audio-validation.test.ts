import { describe, expect, it } from 'vitest'
import { detectAudioMime, ensureAudioExtension, MAX_AUDIO_UPLOAD_BYTES } from './audio-validation'

function asciiBytes(text: string): Uint8Array {
  return Uint8Array.from(text.split('').map((ch) => ch.charCodeAt(0)))
}

describe('audio-validation', () => {
  it('detects supported audio formats by magic bytes', () => {
    expect(detectAudioMime(asciiBytes('RIFF\x00\x00\x00\x00WAVEfmt '))).toBe('audio/wav')
    expect(detectAudioMime(asciiBytes('OggS\x00\x02\x00\x00'))).toBe('audio/ogg')
    expect(detectAudioMime(asciiBytes('fLaC\x00\x00\x00\x22'))).toBe('audio/flac')
    expect(detectAudioMime(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f]))).toBe('audio/webm')
    expect(detectAudioMime(asciiBytes('\x00\x00\x00\x20ftypM4A '))).toBe('audio/mp4')
    expect(detectAudioMime(asciiBytes('ID3\x03\x00\x00'))).toBe('audio/mpeg')
    expect(detectAudioMime(new Uint8Array([0xff, 0xfb, 0x90, 0x00]))).toBe('audio/mpeg')
    expect(detectAudioMime(new Uint8Array([0xff, 0xf1, 0x50, 0x80]))).toBe('audio/aac')
  })

  it('rejects non-audio payloads even if renamed with an audio extension', () => {
    expect(detectAudioMime(asciiBytes('<svg><script>alert(1)</script></svg>'))).toBeNull()
    expect(detectAudioMime(asciiBytes('<html><body>nope</body></html>'))).toBeNull()
    expect(detectAudioMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBeNull()
    expect(detectAudioMime(new Uint8Array([0x00, 0x01]))).toBeNull()
  })

  it('normalizes extensions to match detected MIME and enforces 25 MB limit', () => {
    expect(ensureAudioExtension('recording.html', 'audio/webm')).toBe('recording.webm')
    expect(ensureAudioExtension('voiceover', 'audio/mpeg')).toBe('voiceover.mp3')
    expect(MAX_AUDIO_UPLOAD_BYTES).toBe(25 * 1024 * 1024)
  })
})
