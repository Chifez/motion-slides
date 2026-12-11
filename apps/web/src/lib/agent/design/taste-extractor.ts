import { z } from 'zod'
import { AllowedFontFamily, HexColor, compileBrandTokens, contrastRatio } from './brand-compiler'
import { COMPOSITION_IDS } from './directions'

export const TasteProfileSchema = z.object({
  version: z.literal(1),
  name: z.string().trim().min(1).max(80),
  applicableGenres: z.array(z.enum(['pitch', 'product', 'technical', 'editorial', 'marketing', 'general'])).min(1).max(6),
  tokens: z.object({
    canvas: HexColor,
    surface: HexColor,
    ink: HexColor,
    muted: HexColor,
    accent: HexColor,
    accentInk: HexColor,
    secondary: HexColor,
    border: HexColor,
    headingFont: AllowedFontFamily,
    bodyFont: AllowedFontFamily,
  }),
  geometry: z.object({
    cornerStyle: z.enum(['sharp', 'crisp', 'rounded', 'pill']),
    surfaceTreatment: z.enum(['flat-hairline', 'solid-color-block', 'tinted-card', 'minimal-unboxed']),
    borderWeight: z.enum(['none', 'hairline-1px', 'structural-2px']),
    whitespaceTarget: z.enum(['airy', 'balanced', 'analytical']),
    alignmentBias: z.enum(['asymmetric-left', 'editorial-columns', 'swiss-grid']),
  }),
  typography: z.object({
    displayScale: z.enum(['restrained', 'editorial', 'oversized']),
    kickerStyle: z.enum(['none', 'sentence-subtle', 'uppercase-tracked']),
    maxWordsPerSlide: z.number().int().min(25).max(85),
  }),
  preferredLayouts: z.array(z.enum(COMPOSITION_IDS as [typeof COMPOSITION_IDS[number], ...typeof COMPOSITION_IDS[number][]])).min(3).max(8),
  doRules: z.array(z.string().max(140)).max(5),
  avoidRules: z.array(z.string().max(140)).max(5),
})
export type TasteProfile = z.infer<typeof TasteProfileSchema>

const MANDATORY_NON_COPY_RULE = 'Avoid copying words, logos, or imagery from the reference screenshots.'

function sanitizeRule(raw: string): string | null {
  const rule = raw.trim().replace(/\s+/g, ' ')
  if (!rule || rule.length > 140) return null
  if (/https?:\/\//i.test(rule) || /[\w.+-]+@[\w-]+\.[\w.-]+/.test(rule) || /["“”]/.test(rule)) {
    return null
  }
  return rule
}

function resolveProfileName(candidateName: string, whitespaceTarget: string, alignmentBias: string): string {
  const cleaned = candidateName.trim().replace(/\s+/g, ' ')
  const words = cleaned.split(' ').filter(Boolean)
  if (/^[A-Za-z0-9 &/-]{2,60}$/.test(cleaned) && words.length >= 1 && words.length <= 5) {
    return cleaned
  }
  return `${whitespaceTarget[0].toUpperCase()}${whitespaceTarget.slice(1)} ${alignmentBias.replace(/-/g, ' ')}`
}

/** Quantizes opaque pixels into area-weighted 5-bit RGB buckets. */
export function dominantSwatches(rgba: Uint8ClampedArray, limit = 6): Array<{ hex: string; share: number }> {
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>()
  let total = 0
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 240) continue
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2]
    const key = (r >> 3) << 10 | (g >> 3) << 5 | (b >> 3)
    const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 }
    bucket.count++; bucket.r += r; bucket.g += g; bucket.b += b
    buckets.set(key, bucket)
    total++
  }
  return [...buckets.values()].sort((a, b) => b.count - a.count).slice(0, limit).map(b => ({
    hex: `#${[b.r, b.g, b.b].map(v => Math.round(v / b.count).toString(16).padStart(2, '0')).join('')}`.toUpperCase(),
    share: Math.round(b.count / Math.max(1, total) * 1000) / 1000,
  }))
}

/** Recompiles sampled colors, never trusting low contrast text in a reference image. */
export function normalizeTasteProfile(raw: TasteProfile): TasteProfile {
  const profile = TasteProfileSchema.parse(raw)
  const name = resolveProfileName(profile.name, profile.geometry.whitespaceTarget, profile.geometry.alignmentBias)
  const tokens = compileBrandTokens({
    name,
    primaryHex: profile.tokens.accent,
    secondaryHex: profile.tokens.secondary,
    canvasHex: profile.tokens.canvas,
    mode: contrastRatio('#FFFFFF', profile.tokens.canvas) > contrastRatio('#000000', profile.tokens.canvas) ? 'dark' : 'light',
    headingFont: profile.tokens.headingFont,
    bodyFont: profile.tokens.bodyFont,
  })
  const fallbackDoRules = [
    `Use ${profile.geometry.cornerStyle} corners and ${profile.geometry.surfaceTreatment.replace(/-/g, ' ')} surfaces.`,
    `Favor ${profile.geometry.alignmentBias.replace(/-/g, ' ')} layouts with ${profile.geometry.whitespaceTarget} spacing.`,
    `Keep slide copy to about ${profile.typography.maxWordsPerSlide} words or fewer.`,
  ]
  const cleanDoRules = [...new Set(profile.doRules.map(sanitizeRule).filter((r): r is string => Boolean(r)))].slice(0, 4)
  const cleanAvoidRules = [
    ...new Set(
      profile.avoidRules
        .map(sanitizeRule)
        .filter((r): r is string => Boolean(r) && r !== MANDATORY_NON_COPY_RULE),
    ),
  ].slice(0, 4)
  const { canvas, surface, ink, muted, accent, accentInk, secondary, border, headingFont, bodyFont } = tokens

  return {
    ...profile,
    name,
    doRules: cleanDoRules.length > 0 ? cleanDoRules : fallbackDoRules,
    avoidRules: [...cleanAvoidRules, MANDATORY_NON_COPY_RULE].slice(0, 5),
    tokens: {
      canvas,
      surface,
      ink,
      muted,
      accent,
      accentInk,
      secondary,
      border,
      headingFont: headingFont as TasteProfile['tokens']['headingFont'],
      bodyFont: bodyFont as TasteProfile['tokens']['bodyFont'],
    },
  }
}
