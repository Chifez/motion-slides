import type { CodeLineTone } from '@motionslides/shared'

/**
 * Parses a range specification such as `"1-3, 7"` into sorted unique 1-based line numbers `[1, 2, 3, 7]`.
 */
export function parseLineRangeSpec(spec: string): number[] {
  if (!spec || !spec.trim()) return []
  const result = new Set<number>()

  for (const rawPart of spec.split(',')) {
    const part = rawPart.trim()
    if (!part) continue

    const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/)
    if (rangeMatch) {
      const a = parseInt(rangeMatch[1], 10)
      const b = parseInt(rangeMatch[2], 10)
      if (a > 0 && b > 0) {
        const start = Math.min(a, b)
        const end = Math.min(Math.max(a, b), start + 500)
        for (let i = start; i <= end; i++) {
          result.add(i)
        }
      }
      continue
    }

    const singleMatch = part.match(/^\d+$/)
    if (singleMatch) {
      const n = parseInt(part, 10)
      if (n > 0) result.add(n)
    }
  }

  return Array.from(result).sort((a, b) => a - b)
}

/**
 * Compacts 1-based line numbers into a human-readable range spec such as `"1-3, 7"`.
 */
export function formatLineRangeSpec(lines?: number[]): string {
  if (!lines || lines.length === 0) return ''
  const sorted = Array.from(new Set(lines.filter((n) => Number.isInteger(n) && n > 0))).sort(
    (a, b) => a - b,
  )
  if (sorted.length === 0) return ''

  const ranges: string[] = []
  let start = sorted[0]
  let end = sorted[0]

  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === end + 1) {
      end = sorted[i]
    } else {
      ranges.push(start === end ? `${start}` : `${start}-${end}`)
      start = sorted[i]
      end = sorted[i]
    }
  }
  ranges.push(start === end ? `${start}` : `${start}-${end}`)
  return ranges.join(', ')
}

const PREFIX_TO_TONE: Record<string, CodeLineTone> = {
  '+': 'added',
  '-': 'removed',
  '~': 'changed',
}

const TONE_TO_PREFIX: Record<CodeLineTone, string> = {
  added: '+',
  removed: '-',
  changed: '~',
}

/**
 * Parses diff tone specs such as `"+4-5, -6, ~8"` into a 1-based line map.
 */
export function parseLineTonesSpec(spec: string): Record<number, CodeLineTone> {
  if (!spec || !spec.trim()) return {}
  const map: Record<number, CodeLineTone> = {}

  for (const rawPart of spec.split(',')) {
    const part = rawPart.trim()
    if (!part) continue
    const prefix = part[0]
    const tone = PREFIX_TO_TONE[prefix]
    if (!tone) continue
    const lines = parseLineRangeSpec(part.slice(1))
    for (const ln of lines) {
      map[ln] = tone
    }
  }

  return map
}

/**
 * Formats a line tones map back into `"+4-5, -6, ~8"`.
 */
export function formatLineTonesSpec(tones?: Record<number, CodeLineTone>): string {
  if (!tones) return ''
  const entries = Object.entries(tones)
    .map(([k, v]) => [Number(k), v] as const)
    .filter(([ln, tone]) => Number.isInteger(ln) && ln > 0 && Boolean(tone))
    .sort((a, b) => a[0] - b[0])

  if (entries.length === 0) return ''

  const groups: Array<{ start: number; end: number; tone: CodeLineTone }> = []
  for (const [ln, tone] of entries) {
    const prev = groups[groups.length - 1]
    if (prev && prev.tone === tone && prev.end + 1 === ln) {
      prev.end = ln
    } else {
      groups.push({ start: ln, end: ln, tone })
    }
  }

  return groups
    .map((g) => {
      const p = TONE_TO_PREFIX[g.tone]
      return g.start === g.end ? `${p}${g.start}` : `${p}${g.start}-${g.end}`
    })
    .join(', ')
}
