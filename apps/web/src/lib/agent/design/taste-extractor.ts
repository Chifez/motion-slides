import { z } from 'zod'
import { AllowedFontFamily, HexColor, compileBrandTokens, contrastRatio } from './brand-compiler'
import { COMPOSITION_IDS } from './directions'

export const TasteGenreSchema = z.enum(['pitch', 'product', 'technical', 'editorial', 'marketing', 'general'])
export const TasteLayoutSchema = z.enum(COMPOSITION_IDS as [typeof COMPOSITION_IDS[number], ...typeof COMPOSITION_IDS[number][]])

const TasteGeometrySchema = z.object({
  cornerStyle: z.enum(['sharp', 'crisp', 'rounded', 'pill']),
  surfaceTreatment: z.enum(['flat-hairline', 'solid-color-block', 'tinted-card', 'minimal-unboxed']),
  borderWeight: z.enum(['none', 'hairline-1px', 'structural-2px']),
  whitespaceTarget: z.enum(['airy', 'balanced', 'analytical']),
  alignmentBias: z.enum(['asymmetric-left', 'editorial-columns', 'swiss-grid']),
})

const TasteDisplayScaleSchema = z.enum(['restrained', 'editorial', 'oversized'])
const TasteKickerStyleSchema = z.enum(['none', 'sentence-subtle', 'uppercase-tracked'])

export const TasteProfileSchema = z.object({
  version: z.literal(1),
  name: z.string().trim().min(1).max(80),
  applicableGenres: z.array(TasteGenreSchema).min(1).max(6),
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
  geometry: TasteGeometrySchema,
  typography: z.object({
    displayScale: TasteDisplayScaleSchema,
    kickerStyle: TasteKickerStyleSchema,
    maxWordsPerSlide: z.number().int().min(25).max(85),
  }),
  preferredLayouts: z.array(TasteLayoutSchema).min(3).max(8),
  doRules: z.array(z.string().max(140)).max(5),
  avoidRules: z.array(z.string().max(140)).max(5),
})
export type TasteProfile = z.infer<typeof TasteProfileSchema>

const ExtractionHexDescription = '6-digit hex color formatted as #RRGGBB'

/** Permissive schema for LLM structured outputs before deterministic clamping and contrast compilation. */
export const TasteProfileExtractionSchema = z.object({
  version: z.literal(1),
  name: z.string(),
  applicableGenres: z.array(TasteGenreSchema),
  tokens: z.object({
    canvas: z.string().describe(ExtractionHexDescription),
    surface: z.string().describe(ExtractionHexDescription),
    ink: z.string().describe(ExtractionHexDescription),
    muted: z.string().describe(ExtractionHexDescription),
    accent: z.string().describe(ExtractionHexDescription),
    accentInk: z.string().describe(ExtractionHexDescription),
    secondary: z.string().describe(ExtractionHexDescription),
    border: z.string().describe(ExtractionHexDescription),
    headingFont: AllowedFontFamily,
    bodyFont: AllowedFontFamily,
  }),
  geometry: TasteGeometrySchema,
  typography: z.object({
    displayScale: TasteDisplayScaleSchema,
    kickerStyle: TasteKickerStyleSchema,
    maxWordsPerSlide: z.number().describe('Integer between 25 and 85'),
  }),
  preferredLayouts: z.array(TasteLayoutSchema),
  doRules: z.array(z.string()),
  avoidRules: z.array(z.string()),
})
export type RawTasteProfile = z.infer<typeof TasteProfileExtractionSchema>

const MANDATORY_NON_COPY_RULE = 'Avoid copying words, logos, or imagery from the reference screenshots.'
const FALLBACK_LAYOUTS: Array<z.infer<typeof TasteLayoutSchema>> = ['hero', 'split', 'statement']

function normalizeHex(value: string, fallback: string): string {
  const cleaned = value.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return `#${cleaned.split('').map(c => c + c).join('')}`.toUpperCase()
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned}`.toUpperCase()
  }
  return fallback
}

function sanitizeRule(raw: string): string | null {
  const collapsed = raw.trim().replace(/\s+/g, ' ')
  if (!collapsed) return null
  if (/https?:\/\//i.test(collapsed) || /[\w.+-]+@[\w-]+\.[\w.-]+/.test(collapsed) || /["“”]/.test(collapsed)) {
    return null
  }
  if (collapsed.length <= 140) return collapsed
  const trimmed = collapsed.slice(0, 139).trimEnd()
  const lastSpace = trimmed.lastIndexOf(' ')
  const candidate = (lastSpace > 80 ? trimmed.slice(0, lastSpace) : trimmed).replace(/[.,;:!?-]+$/, '')
  return candidate ? `${candidate}.` : collapsed.slice(0, 140)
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

/** Recompiles sampled colors and clamps LLM drift into a valid TasteProfile. */
export function normalizeTasteProfile(raw: RawTasteProfile): TasteProfile {
  const profile = TasteProfileExtractionSchema.parse(raw)
  const name = resolveProfileName(profile.name, profile.geometry.whitespaceTarget, profile.geometry.alignmentBias)
  const rawCanvas = normalizeHex(profile.tokens.canvas, '#121722')
  const rawAccent = normalizeHex(profile.tokens.accent, '#3B82F6')
  const rawSecondary = normalizeHex(profile.tokens.secondary, '#64748B')
  const rawWords = profile.typography.maxWordsPerSlide
  const maxWordsPerSlide = Number.isFinite(rawWords)
    ? Math.max(25, Math.min(85, Math.round(rawWords)))
    : 45
  const dedupedGenres = [...new Set(profile.applicableGenres)].slice(0, 6)
  const applicableGenres = dedupedGenres.length > 0 ? dedupedGenres : (['general'] as const)
  const preferredLayouts = [...new Set(profile.preferredLayouts)]
  for (const layout of FALLBACK_LAYOUTS) {
    if (preferredLayouts.length >= 3) break
    if (!preferredLayouts.includes(layout)) {
      preferredLayouts.push(layout)
    }
  }
  const tokens = compileBrandTokens({
    name,
    primaryHex: rawAccent,
    secondaryHex: rawSecondary,
    canvasHex: rawCanvas,
    mode: contrastRatio('#FFFFFF', rawCanvas) > contrastRatio('#000000', rawCanvas) ? 'dark' : 'light',
    headingFont: profile.tokens.headingFont,
    bodyFont: profile.tokens.bodyFont,
  })
  const fallbackDoRules = [
    `Use ${profile.geometry.cornerStyle} corners and ${profile.geometry.surfaceTreatment.replace(/-/g, ' ')} surfaces.`,
    `Favor ${profile.geometry.alignmentBias.replace(/-/g, ' ')} layouts with ${profile.geometry.whitespaceTarget} spacing.`,
    `Keep slide copy to about ${maxWordsPerSlide} words or fewer.`,
  ]
  const cleanDoRules = [...new Set(profile.doRules.map(sanitizeRule).filter((r): r is string => Boolean(r)))].slice(0, 5)
  const cleanAvoidRules = [
    ...new Set(
      profile.avoidRules
        .map(sanitizeRule)
        .filter((r): r is string => Boolean(r) && r !== MANDATORY_NON_COPY_RULE),
    ),
  ].slice(0, 4)
  const { canvas, surface, ink, muted, accent, accentInk, secondary, border, headingFont, bodyFont } = tokens

  return TasteProfileSchema.parse({
    ...profile,
    name,
    applicableGenres: [...applicableGenres],
    typography: {
      ...profile.typography,
      maxWordsPerSlide,
    },
    preferredLayouts: preferredLayouts.slice(0, 8),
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
  })
}
