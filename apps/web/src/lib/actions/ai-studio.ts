'use server'

import axios from 'axios'
import { db } from '../db'
import { user } from '../db/schema'
import { eq, sql } from 'drizzle-orm'
import { MAX_AUDIO_UPLOAD_BYTES } from '../audio-validation'
import { decryptWithMetadata, encrypt } from '../encryption'
import { auth } from '../auth'
import { getRequest } from '@tanstack/react-start/server'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { getStorageProvider } from '../storage'
import { CLOUDFLARE_VOICES, type VoiceOption } from '../voiceover-catalog'
import {
  fetchElevenLabsVoices,
  synthesizeCloudflareVoiceover,
  synthesizeElevenLabsVoiceover,
} from '../voiceover.server'

/**
 * Action Interceptor Pattern:
 * 1. Authenticate user
 * 2. Check if user has custom keys (BYOK) -> If yes, use them.
 * 3. Check token quota -> If exceeded, throw error.
 * 4. Execute action.
 * 5. Deduct tokens from balance.
 */
type AIProvider = 'openai' | 'cloudflare' | 'elevenlabs'

interface ResolvedAIKeys {
  openai: string
  anthropic: string
  elevenlabs: string
  hasOpenAIKey: boolean
  hasAnthropicKey: boolean
  hasElevenLabsKey: boolean
}

async function resolveAndMigrateKeys(userRecord: typeof user.$inferSelect): Promise<ResolvedAIKeys> {
  const columns = [
    ['encryptedOpenAIKey', 'openai'] as const,
    ['encryptedAnthropicKey', 'anthropic'] as const,
    ['encryptedElevenLabsKey', 'elevenlabs'] as const,
  ]
  const updates: Partial<Record<'encryptedOpenAIKey' | 'encryptedAnthropicKey' | 'encryptedElevenLabsKey', string>> = {}
  const values: Partial<Record<'openai' | 'anthropic' | 'elevenlabs', string>> = {}

  for (const [column, name] of columns) {
    const stored = userRecord[column]
    if (!stored) continue
    const decrypted = decryptWithMetadata(stored)
    values[name] = decrypted.plaintext
    if (decrypted.needsMigration) updates[column] = encrypt(decrypted.plaintext)
  }

  if (Object.keys(updates).length > 0) {
    await db.update(user).set(updates).where(eq(user.id, userRecord.id))
  }

  return {
    openai: values.openai || process.env.OPENAI_API_KEY || '',
    // Claude is strictly BYOK-only — never fall back to a platform ANTHROPIC_API_KEY.
    anthropic: values.anthropic || '',
    elevenlabs: values.elevenlabs || process.env.ELEVENLABS_API_KEY || '',
    hasOpenAIKey: Boolean(values.openai),
    hasAnthropicKey: Boolean(values.anthropic),
    hasElevenLabsKey: Boolean(values.elevenlabs),
  }
}

async function interceptAIAction<T>(
  provider: AIProvider,
  actionFn: (keys: ResolvedAIKeys) => Promise<T>,
  cost: number,
): Promise<T> {
  const request = getRequest()
  const session = await auth.api.getSession({ headers: request.headers })
  if (!session) {
    throw new Error('Unauthorized: You must be logged in to use AI features.')
  }

  const userId = session.user.id
  const userRecord = await db.query.user.findFirst({
    where: eq(user.id, userId),
  })

  if (!userRecord) {
    throw new Error('User account not found.')
  }

  const keys = await resolveAndMigrateKeys(userRecord)
  const envQuota = process.env.DEFAULT_TOKEN_QUOTA ? Number(process.env.DEFAULT_TOKEN_QUOTA) : 100000
  const userBalance = userRecord.tokenBalance ?? envQuota

  let userHasCustomKey = false
  if (provider === 'openai') {
    userHasCustomKey = keys.hasOpenAIKey
    if (!keys.openai) {
      throw new Error('No OpenAI API key is configured. Please add one in Settings or contact support.')
    }
  } else if (provider === 'elevenlabs') {
    userHasCustomKey = keys.hasElevenLabsKey
    if (!keys.hasElevenLabsKey) {
      throw new Error('Add your ElevenLabs API key in Settings to unlock ElevenLabs voices.')
    }
  }

  if (!userHasCustomKey && userBalance < cost) {
    throw new Error('Monthly quota exceeded. Please add your own API key in Settings.')
  }

  const result = await actionFn(keys)

  // Atomically deduct tokens if the user didn't provide their own custom API key
  if (!userHasCustomKey && cost > 0) {
    await db.update(user)
      .set({ tokenBalance: sql`greatest(0, ${user.tokenBalance} - ${cost})` })
      .where(eq(user.id, userId))
  }

  return result
}

export const transcribeAudioAction = createServerFn({ method: 'POST' })
  .inputValidator(z.instanceof(FormData))
  .handler(async ({ data }: { data: FormData }) => {
    const formData = data
    return interceptAIAction('openai', async (keys) => {
      const file = formData.get('audio')
      if (!(file instanceof File)) throw new Error('No audio file provided')
      if (file.size <= 0 || file.size > MAX_AUDIO_UPLOAD_BYTES) {
        throw new Error('Audio file must be between 1 byte and 25 MB.')
      }

      try {
        const apiFormData = new FormData();
        apiFormData.append('file', file);
        apiFormData.append('model', 'whisper-1');

        const response = await axios.post('https://api.openai.com/v1/audio/transcriptions', apiFormData, {
          headers: {
            Authorization: `Bearer ${keys.openai}`,
          },
        });

        return { text: response.data.text };
      } catch (error) {
        console.error('Failed to transcribe audio:', error)
        throw new Error('Failed to transcribe audio')
      }
    }, 100) // cost
  })

export const generateVoiceoverAction = createServerFn({ method: 'POST' })
  .inputValidator(z.object({
    provider: z.enum(['cloudflare', 'elevenlabs']).default('cloudflare'),
    text: z.string().trim().min(1).max(5_000),
    voiceId: z.string().trim().min(1).max(128),
    settings: z.object({
      stability: z.number().min(0).max(1).optional(),
      similarity_boost: z.number().min(0).max(1).optional(),
      style: z.number().min(0).max(1).optional(),
      use_speaker_boost: z.boolean().optional(),
    }).optional(),
  }))
  .handler(async ({ data: { provider, text, voiceId, settings } }) => {
    // Built-in Cloudflare AI usage is metered approximately by input characters (~1 token per 4 chars).
    // A user's own ElevenLabs BYOK key bypasses MotionSlides quota and is billed by ElevenLabs directly.
    const cost = Math.max(100, Math.ceil(text.length / 4))
    return interceptAIAction(provider, async (keys) => {
      const request = getRequest()
      const audio = provider === 'elevenlabs'
        ? await synthesizeElevenLabsVoiceover({ text, voiceId, apiKey: keys.elevenlabs, settings })
        : await synthesizeCloudflareVoiceover({ text, voiceId, request })

      const storage = getStorageProvider(request)
      const { url, key } = await storage.uploadFile(audio, `voiceover-${crypto.randomUUID()}.mp3`, 'audio/mpeg')
      return {
        audioUrl: url,
        storageKey: key,
        // The client reads exact metadata before saving. This is a safe fallback
        // for browsers that cannot parse an audio duration.
        durationEstimate: Math.max(1, Math.round(text.trim().split(/\s+/).length / 2.5)),
      }
    }, cost)
  })

export const listVoiceoverOptionsAction = createServerFn({ method: 'GET' })
  .handler(async (): Promise<{
    defaultProvider: 'cloudflare'
    cloudflareVoices: VoiceOption[]
    hasElevenLabsKey: boolean
    elevenLabsVoices: VoiceOption[]
    elevenLabsFallback?: boolean
  }> => {
    const request = getRequest()
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session) {
      return {
        defaultProvider: 'cloudflare',
        cloudflareVoices: [...CLOUDFLARE_VOICES],
        hasElevenLabsKey: false,
        elevenLabsVoices: [],
      }
    }

    const userRecord = await db.query.user.findFirst({
      where: eq(user.id, session.user.id),
    })
    if (!userRecord) {
      return {
        defaultProvider: 'cloudflare',
        cloudflareVoices: [...CLOUDFLARE_VOICES],
        hasElevenLabsKey: false,
        elevenLabsVoices: [],
      }
    }

    const keys = await resolveAndMigrateKeys(userRecord)
    if (!keys.hasElevenLabsKey) {
      return {
        defaultProvider: 'cloudflare',
        cloudflareVoices: [...CLOUDFLARE_VOICES],
        hasElevenLabsKey: false,
        elevenLabsVoices: [],
      }
    }

    const { voices, fallbackUsed } = await fetchElevenLabsVoices({ apiKey: keys.elevenlabs })
    return {
      defaultProvider: 'cloudflare',
      cloudflareVoices: [...CLOUDFLARE_VOICES],
      hasElevenLabsKey: true,
      elevenLabsVoices: voices,
      elevenLabsFallback: fallbackUsed,
    }
  })

export const updateAPIKeysAction = createServerFn({ method: 'POST' })
  .inputValidator(z.object({
    openAIKey: z.string().trim().min(1).optional(),
    anthropicKey: z.string().trim().min(1).optional(),
    elevenLabsKey: z.string().trim().min(1).optional(),
    removeProviders: z.array(z.enum(['openai', 'anthropic', 'elevenlabs'])).default([]),
  }))
  .handler(async ({ data: { openAIKey, anthropicKey, elevenLabsKey, removeProviders } }) => {
    const request = getRequest()
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session) {
      throw new Error('Unauthorized: You must be logged in to update settings.')
    }

    const updates: Record<string, string | null> = {}

    if (openAIKey !== undefined) {
      updates.encryptedOpenAIKey = encrypt(openAIKey)
    }
    if (anthropicKey !== undefined) {
      updates.encryptedAnthropicKey = encrypt(anthropicKey)
    }
    if (elevenLabsKey !== undefined) {
      updates.encryptedElevenLabsKey = encrypt(elevenLabsKey)
    }
    for (const provider of removeProviders) {
      if (provider === 'openai') updates.encryptedOpenAIKey = null
      if (provider === 'anthropic') updates.encryptedAnthropicKey = null
      if (provider === 'elevenlabs') updates.encryptedElevenLabsKey = null
    }

    if (Object.keys(updates).length > 0) {
      await db.update(user)
        .set(updates)
        .where(eq(user.id, session.user.id))
    }

    return { success: true }
  })

export const getUserKeysStatusAction = createServerFn({ method: 'GET' })
  .handler(async () => {
    const request = getRequest()
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session) {
      return { hasOpenAI: false, hasAnthropic: false, hasElevenLabs: false }
    }

    const userRecord = await db.query.user.findFirst({
      where: eq(user.id, session.user.id),
    })

    if (userRecord) await resolveAndMigrateKeys(userRecord)

    return {
      hasOpenAI: !!userRecord?.encryptedOpenAIKey,
      hasAnthropic: !!userRecord?.encryptedAnthropicKey,
      hasElevenLabs: !!userRecord?.encryptedElevenLabsKey,
    }
  })

export const getUserQuotaAction = createServerFn({ method: 'GET' })
  .handler(async () => {
    const request = getRequest()
    const session = await auth.api.getSession({ headers: request.headers })
    if (!session) {
      throw new Error('Unauthorized')
    }

    const userRecord = await db.query.user.findFirst({
      where: eq(user.id, session.user.id),
    })

    if (!userRecord) {
      throw new Error('User not found')
    }

    const envQuota = process.env.DEFAULT_TOKEN_QUOTA ? Number(process.env.DEFAULT_TOKEN_QUOTA) : null
    const tokenQuota = envQuota ?? userRecord.tokenQuota ?? 100000

    return {
      tokenQuota,
      tokenBalance: userRecord.tokenBalance ?? tokenQuota,
      hasOpenAIKey: Boolean(userRecord.encryptedOpenAIKey),
      hasAnthropicKey: Boolean(userRecord.encryptedAnthropicKey),
    }
  })
