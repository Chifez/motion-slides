import { z } from 'zod'
import type { DesignDirection } from './directions'

export const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/)
export const AllowedFontFamily = z.enum(['Inter', 'Outfit', 'Playfair Display', 'Space Grotesk', 'JetBrains Mono', 'Instrument Serif', 'Plus Jakarta Sans'])
export const CardStyleSchema = z.enum(['glass', 'elevated', 'hairline', 'brutalist'])
export const CanvasTextureSchema = z.enum(['clean', 'spotlight', 'dot-grid'])
export const BrandKitInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  primaryHex: HexColor,
  secondaryHex: HexColor.optional(),
  canvasHex: HexColor.optional(),
  mode: z.enum(['light', 'dark']).default('light'),
  headingFont: AllowedFontFamily.default('Inter'),
  bodyFont: AllowedFontFamily.default('Inter'),
  logoAssetId: z.string().regex(/^uploads\/[a-zA-Z0-9._-]+$/).max(200).optional(),
  cardStyle: CardStyleSchema.optional(),
  cardRadius: z.number().min(0).max(32).optional(),
  canvasTexture: CanvasTextureSchema.optional(),
})
export type BrandKitInput = z.infer<typeof BrandKitInputSchema>

type Rgb = [number, number, number]
type Lab = [number, number, number]
type Lch = [number, number, number]
const clamp = (v: number) => Math.max(0, Math.min(1, v))
const rgb = (hex: string): Rgb => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb
const hex = (v: Rgb) => `#${v.map(x => Math.round(clamp(x) * 255).toString(16).padStart(2, '0')).join('')}`.toUpperCase()
const linear = (v: number) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
const gamma = (v: number) => v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055

/** CSS OKLab conversion; token interpolation is performed in cylindrical OKLCH. */
function toLab(color: string): Lab {
  const [r, g, b] = rgb(color).map(linear)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
function fromLab([L, a, b]: Lab): string {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return hex([
    gamma(+4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    gamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ])
}
function toLch(color: string): Lch {
  const [L, a, b] = toLab(color)
  return [L, Math.hypot(a, b), Math.atan2(b, a)]
}
function fromLch([L, C, h]: Lch): string {
  return fromLab([L, C * Math.cos(h), C * Math.sin(h)])
}
function mix(a: string, b: string, fraction: number): string {
  const x = toLch(a), y = toLch(b)
  const delta = Math.atan2(Math.sin(y[2] - x[2]), Math.cos(y[2] - x[2]))
  return fromLch([x[0] + (y[0] - x[0]) * fraction, x[1] + (y[1] - x[1]) * fraction, x[2] + delta * fraction])
}
function luminance(color: string): number {
  const [r, g, b] = rgb(color).map(linear)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrastRatio(a: string, b: string): number {
  const x = luminance(a), y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
function ensureContrast(color: string, backgrounds: string[], target: number): string {
  if (backgrounds.every(bg => contrastRatio(color, bg) >= target)) return color.toUpperCase()
  const base = toLch(color)
  const dark = backgrounds.every(bg => contrastRatio('#000000', bg) >= target)
  const light = backgrounds.every(bg => contrastRatio('#FFFFFF', bg) >= target)
  if (!dark && !light) throw new Error('Brand surfaces cannot share a legible text color.')
  const toward = dark && light ? (base[0] > 0.5 ? 1 : 0) : dark ? 0 : 1
  let lo = 0, hi = 1
  for (let i = 0; i < 24; i++) {
    const t = (lo + hi) / 2
    const candidate = fromLch([base[0] + (toward - base[0]) * t, base[1] * (1 - t), base[2]])
    if (backgrounds.every(bg => contrastRatio(candidate, bg) >= target)) hi = t
    else lo = t
  }
  const result = fromLch([base[0] + (toward - base[0]) * hi, base[1] * (1 - hi), base[2]])
  return backgrounds.every(bg => contrastRatio(result, bg) >= target) ? result : toward ? '#FFFFFF' : '#000000'
}

function readableCanvas(rawCanvas: string, primary: string, mode: 'light' | 'dark'): { canvas: string; surface: string } {
  const preferredInk = mode === 'dark' ? '#F7F7F7' : '#172338'
  const surfaceFraction = mode === 'dark' ? 0.17 : 0.08
  const create = (t: number) => {
    const [L, C, h] = toLch(rawCanvas)
    const toward = mode === 'dark' ? 0 : 1
    const canvas = fromLch([L + (toward - L) * t, C * (1 - t), h])
    let surface = mix(canvas, primary, surfaceFraction)
    if (contrastRatio(surface, canvas) < 1.15) {
      const liftTarget = mode === 'dark' ? '#FFFFFF' : '#000000'
      let lo = 0, hi = 1
      for (let i = 0; i < 16; i++) {
        const mid = (lo + hi) / 2
        if (contrastRatio(mix(surface, liftTarget, mid), canvas) >= 1.18) hi = mid
        else lo = mid
      }
      surface = mix(surface, liftTarget, hi)
    }
    return { canvas, surface }
  }
  const passes = ({ canvas, surface }: { canvas: string; surface: string }) =>
    contrastRatio(preferredInk, canvas) >= 7 && contrastRatio(preferredInk, surface) >= 7
  const initial = create(0)
  if (passes(initial)) return initial
  let lo = 0, hi = 1
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (passes(create(mid))) hi = mid
    else lo = mid
  }
  return create(hi)
}

export function compileBrandTokens(raw: BrandKitInput): DesignDirection {
  const input = BrandKitInputSchema.parse(raw)
  const primary = input.primaryHex.toUpperCase()
  const rawCanvas = input.canvasHex?.toUpperCase() ?? (input.mode === 'dark' ? '#121722' : '#FAFAF8')
  const { canvas, surface } = readableCanvas(rawCanvas, primary, input.mode)
  const ink = ensureContrast(input.mode === 'dark' ? '#F7F7F7' : '#172338', [canvas, surface], 7)
  const muted = ensureContrast(mix(ink, canvas, 0.35), [canvas, surface], 4.5)
  const accent = ensureContrast(primary, [canvas, surface], 4.5)
  const accentInk = ensureContrast(contrastRatio('#FFFFFF', accent) > contrastRatio('#000000', accent) ? '#FFFFFF' : '#000000', [accent], 4.5)
  const secondary = input.secondaryHex ? input.secondaryHex.toUpperCase() : mix(accent, canvas, 0.48)
  const border = mix(ink, canvas, 0.72)
  const cardStyle = input.cardStyle ?? (input.mode === 'dark' ? 'glass' : 'elevated')
  const cardRadius = input.cardRadius ?? 16
  const canvasTexture = input.canvasTexture ?? (input.mode === 'dark' ? 'spotlight' : 'clean')
  return {
    name: input.name, suitableFor: 'Custom brand kit', composition: 'Use the brand palette and typography consistently.', avoid: 'Unapproved colors and low-contrast text.',
    canvas, surface, ink, muted, accent, accentInk, secondary, border,
    headingFont: input.headingFont, bodyFont: input.bodyFont,
    cardStyle, cardRadius, canvasTexture,
  }
}
