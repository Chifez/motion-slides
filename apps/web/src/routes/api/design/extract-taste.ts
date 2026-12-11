import { createFileRoute } from '@tanstack/react-router'
import { generateObject } from 'ai'
import { createOpenAI } from '@ai-sdk/openai'
import { createAnthropic } from '@ai-sdk/anthropic'
import { eq, sql } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { tasteProfiles, user } from '@/lib/db/schema'
import { decrypt } from '@/lib/encryption'
import { isDevelopmentQuotaBypass } from '@/lib/development-quota'
import { detectRasterImageMime, MAX_IMAGE_UPLOAD_BYTES } from '@/lib/image-validation'
import { TasteProfileExtractionSchema, normalizeTasteProfile } from '@/lib/agent/design/taste-extractor'

export const Route = createFileRoute('/api/design/extract-taste')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const origin = request.headers.get('origin')
        if (origin && origin !== new URL(request.url).origin) {
          return Response.json({ error: 'Invalid origin.' }, { status: 403 })
        }
        const session = await auth.api.getSession({ headers: request.headers })
        if (!session?.user?.id) {
          return Response.json({ error: 'Sign in to save taste profiles.' }, { status: 401 })
        }
        if (Number(request.headers.get('content-length') ?? 0) > 52 * 1024 * 1024) {
          return Response.json({ error: 'Reference images exceed the 50 MB request limit.' }, { status: 413 })
        }
        const form = await request.formData().catch(() => null)
        const files = form?.getAll('images').filter((entry): entry is File => entry instanceof File) ?? []
        if (files.length < 1 || files.length > 5) {
          return Response.json({ error: 'Upload 1–5 reference images.' }, { status: 400 })
        }
        if (files.reduce((total, file) => total + file.size, 0) > 50 * 1024 * 1024) {
          return Response.json({ error: 'Reference images exceed 50 MB.' }, { status: 413 })
        }
        const swatches = String(form?.get('swatches') ?? '').slice(0, 2000)
        const images: Array<{ type: 'image'; image: Buffer; mediaType: string }> = []
        for (const file of files) {
          if (file.size > MAX_IMAGE_UPLOAD_BYTES || file.size < 12) {
            return Response.json({ error: 'Each image must be 10 MB or less.' }, { status: 400 })
          }
          const bytes = new Uint8Array(await file.arrayBuffer())
          const mediaType = detectRasterImageMime(bytes)
          if (!mediaType) {
            return Response.json({ error: 'Unsupported reference image format.' }, { status: 400 })
          }
          images.push({ type: 'image', image: Buffer.from(bytes), mediaType })
        }
        const account = await db.query.user.findFirst({ where: eq(user.id, session.user.id) })
        const personalOpenAI = account?.encryptedOpenAIKey ? decrypt(account.encryptedOpenAIKey) : ''
        const personalAnthropic = account?.encryptedAnthropicKey ? decrypt(account.encryptedAnthropicKey) : ''
        const openaiKey = personalOpenAI || process.env.OPENAI_API_KEY || ''
        const anthropicKey = personalAnthropic || process.env.ANTHROPIC_API_KEY || ''
        const useAnthropic = !openaiKey && Boolean(anthropicKey)
        const key = useAnthropic ? anthropicKey : openaiKey
        const isPersonalKey = Boolean(useAnthropic ? personalAnthropic : personalOpenAI)

        if (!key || (!isPersonalKey && !isDevelopmentQuotaBypass() && (account?.tokenBalance ?? 0) <= 0)) {
          return Response.json({ error: 'Vision model or token quota unavailable.' }, { status: 429 })
        }

        try {
          const visionModel = useAnthropic
            ? createAnthropic({ apiKey: key })('claude-sonnet-4-5-20250929')
            : createOpenAI({ apiKey: key })('gpt-4.1')

          const { object, usage } = await generateObject({
            model: visionModel,
            schema: TasteProfileExtractionSchema,
            messages: [{
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: `Extract reusable presentation design grammar from these reference screenshots. Swatches were deterministically sampled from actual pixels: ${swatches}. Infer geometry, font voice, density and layouts. Use only the supplied swatches for colors (formatted as #RRGGBB). Keep maxWordsPerSlide between 25 and 85, supply 3 to 8 preferredLayouts, and keep each rule concise (under 140 characters). Do not reproduce any source text, logos, names, illustrations, or proprietary imagery.`,
                },
                ...images,
              ],
            }],
          })
          const profile = normalizeTasteProfile(object)
          const now = Date.now()
          const [saved] = await db.insert(tasteProfiles).values({
            id: crypto.randomUUID(),
            ownerId: session.user.id,
            name: profile.name,
            sourceKind: 'reference-images',
            isDefault: false,
            profileJson: profile,
            createdAt: now,
            updatedAt: now,
          }).returning()
          if (!isPersonalKey && !isDevelopmentQuotaBypass()) {
            const tokens = (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0)
            if (tokens > 0) {
              await db.update(user)
                .set({ tokenBalance: sql`greatest(0, ${user.tokenBalance} - ${tokens})` })
                .where(eq(user.id, session.user.id))
            }
          }
          return Response.json({ profile: saved })
        } catch (error) {
          console.error('[Taste extraction]', error)
          return Response.json({ error: 'Taste extraction failed.' }, { status: 502 })
        }
      },
    },
  },
})
