import { eq, and } from 'drizzle-orm'
import { db } from '@/lib/db'
import { tasteProfiles, userDesignPreferences, brandKits } from '@/lib/db/schema'
import { TasteProfileSchema } from './taste-extractor'

/** Host-side lookup; pure engine tools receive only the resulting prompt text. */
export async function getDesignMemoryPrompt(userId: string, projectId?: string): Promise<string> {
  const prefs = await db.query.userDesignPreferences.findFirst({ where: eq(userDesignPreferences.userId, userId) })
  const kits = await db.select({ id: brandKits.id, name: brandKits.name, primaryHex: brandKits.primaryHex, secondaryHex: brandKits.secondaryHex, headingFont: brandKits.headingFont, bodyFont: brandKits.bodyFont, logoAssetId: brandKits.logoAssetId }).from(brandKits).where(eq(brandKits.ownerId, userId)).limit(10)
  if (!prefs && !kits.length) return ''
  const selectedProfileId = (projectId && prefs?.projectProfiles?.[projectId]) || prefs?.defaultProfileId
  const profileRow = selectedProfileId
    ? await db.query.tasteProfiles.findFirst({ where: and(eq(tasteProfiles.id, selectedProfileId), eq(tasteProfiles.ownerId, userId)) })
    : null
  const parsed = profileRow ? TasteProfileSchema.safeParse(profileRow.profileJson) : null
  const profile = parsed?.success ? parsed.data : null
  const rules = (prefs?.confirmedRules ?? []).slice(0, 5).map(rule => rule.slice(0, 100))
  if (!profile && !rules.length && !kits.length) return ''
  return `\nUser design memory (preferences, subordinate to the current explicit request): ${JSON.stringify({
    profile: profile ? {
      name: profile.name, genres: profile.applicableGenres, palette: profile.tokens,
      geometry: profile.geometry, typography: profile.typography, preferredLayouts: profile.preferredLayouts,
      do: profile.doRules.slice(0, 3).map(rule => rule.slice(0, 80)), avoid: profile.avoidRules.slice(0, 3).map(rule => rule.slice(0, 80)),
    } : null,
    confirmedRules: rules,
    savedBrandKits: kits,
  })}\nWhen composing slides, honor this profile when the user's current genre matches. Apply genre-prefixed confirmed rules only to that genre. Set brief.useTasteProfile to false if the user explicitly asks for a different direction. Saved kits can be selected by brief.brandKitId. Never copy reference text, logos, or imagery.\n`
}
