import { streamText, stepCountIs, NoSuchToolError, InvalidToolInputError } from 'ai'
import { createOpenAI } from '@ai-sdk/openai'
import { createAnthropic } from '@ai-sdk/anthropic'
import { db, runWithRequestDb } from '@/lib/db'
import { user } from '@/lib/db/schema'
import { eq, sql } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { decrypt } from '@/lib/encryption'
import { buildChatTools } from '@/lib/agent/chat-tools'
import { isDevelopmentQuotaBypass } from '@/lib/development-quota'
import { MOTION_SLIDES_ART_DIRECTION_PROMPT } from '@/lib/agent/prompts/art-direction'
import { prepareChatMessages } from '@/lib/agent/chat-messages'
import { serverMediaTools } from '@/lib/media/agent-tools'
import { getDesignMemoryPrompt } from '@/lib/agent/design/design-memory'
import { resolveOllamaOrigin } from '@/lib/agent/ollama'
import { resolveAutoModel } from '@/lib/agent/auto-model-router'
import { formatUserFacingChatError } from '@/lib/agent/chat-errors'

const COMPACT_OPEN_SOURCE_SYSTEM_PROMPT = `You are MotionSlides Copilot, an expert technical presentation designer and diagram engineer.
- For new multi-slide decks, call \`composeDeck\` with a cohesive direction ("technical" dark #09090b or "editorial" light), crisp slide copy (<=45 words/slide, subtitle <=90 chars), and transitions="magic-move".
- Required slide shapes inside \`composeDeck\`:
  * layout="hero" | "statement" | "section" | "closing": 0 items (title + optional subtitle only).
  * layout="split": exactly 2 items; layout="bento": exactly 3 items; layout="roadmap": 2–4 items (each item: \`{heading, body}\`, never \`type\` or \`content\`).
  * layout="architecture": include \`nodes: [{id, shapeType, label, layer}]\` and \`edges: [{from, to, label}]\` (plus optional \`sections: [{label, layer}]\`).
  * layout="code": include AT MOST ONE block in \`codeBlocks: [{title, language, value}]\` (use key \`value\`, 4–10 short lines, <=65 chars per line).
  * layout="table": include AT MOST ONE table in \`tables: [{columns: [{header}], rows: [{cells: ["..."]}]}]\` (keep cells short so columns never wrap).
- For architecture diagrams on the current slide, call \`generateDiagram\` with layered sections, clear node labels, and labeled edges.
- Always omit unused optional keys (never emit null or empty placeholders). Never put emoji or numbering glyphs (1️⃣, ①, 🚀) in titles or headings. Never invent external image URLs. Always preserve existing user content unless asked to replace it.`

// Distinct open-weight models served via Groq (or local Ollama when PREFER_OLLAMA=true in dev)
const OPEN_SOURCE_MODELS = new Set([
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'qwen/qwen3.8-27b',
])

interface ResolvedModel {
  model: any
  provider: 'groq' | 'ollama' | 'anthropic' | 'openai'
}

async function resolveProvider(modelId: string, openaiKey: string, anthropicKey: string): Promise<ResolvedModel> {
  if (modelId.startsWith('ollama:')) {
    const ollamaModel = modelId.slice('ollama:'.length).trim()
    const origin = (await resolveOllamaOrigin()) || 'http://localhost:11434'
    const ollamaProvider = createOpenAI({
      baseURL: `${origin}/v1`,
      apiKey: 'ollama',
    })
    return { model: ollamaProvider.chat(ollamaModel), provider: 'ollama' }
  }

  if (OPEN_SOURCE_MODELS.has(modelId)) {
    const preferLocalOllama =
      process.env.NODE_ENV !== 'production' &&
      (process.env.PREFER_OLLAMA === 'true' || process.env.AI_PROVIDER === 'ollama')

    // 1. Production High-Speed: Groq (1-to-1 with selected model ID)
    if (process.env.GROQ_API_KEY && !preferLocalOllama) {
      const groqProvider = createOpenAI({
        baseURL: 'https://api.groq.com/openai/v1',
        apiKey: process.env.GROQ_API_KEY,
      })
      // Groq supports Chat Completions cleanly; avoid OpenAI Responses API (/responses) on Groq.
      return { model: groqProvider.chat(modelId), provider: 'groq' }
    }

    // 2. Local Development Fallback / Opt-in: Local Ollama daemon
    const origin = (await resolveOllamaOrigin()) || 'http://localhost:11434'
    const ollamaProvider = createOpenAI({
      baseURL: `${origin}/v1`,
      apiKey: 'ollama',
    })
    return { model: ollamaProvider.chat(process.env.OLLAMA_MODEL || 'llama3.2'), provider: 'ollama' }
  }

  if (modelId.startsWith('claude')) {
    // Claude is strictly BYOK-only (never falls back to a platform Anthropic key).
    const anthropicProvider = createAnthropic({
      apiKey: anthropicKey,
    })
    return {
      model: anthropicProvider(modelId as Parameters<ReturnType<typeof createAnthropic>>[0]),
      provider: 'anthropic',
    }
  }

  const openaiProvider = createOpenAI({ apiKey: openaiKey })
  return {
    model: openaiProvider(modelId as Parameters<ReturnType<typeof createOpenAI>>[0]),
    provider: 'openai',
  }
}

interface ValidationIssueLike {
  path?: Array<string | number>
  message?: string
}

function sanitizeProviderMessage(raw?: string): string {
  if (!raw) return ''
  return raw
    .replace(/\b(sk|gsk|pk)_[A-Za-z0-9_-]{8,}\b/g, '[redacted-key]')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '[redacted-key]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220)
}

function extractValidationDetails(error: unknown): {
  toolName?: string
  issues: ValidationIssueLike[] | null
  message?: string
  statusCode?: number
  errorCode?: string
} {
  let current: unknown = error
  let toolName: string | undefined
  let message: string | undefined
  let statusCode: number | undefined
  let errorCode: string | undefined
  for (let depth = 0; depth < 6 && current && typeof current === 'object'; depth++) {
    const rec = current as {
      toolName?: unknown
      message?: unknown
      statusCode?: unknown
      code?: unknown
      type?: unknown
      issues?: unknown
      cause?: unknown
      error?: unknown
      data?: unknown
      responseBody?: unknown
    }
    if (!toolName && typeof rec.toolName === 'string' && rec.toolName) {
      toolName = rec.toolName
    }
    if (!message && typeof rec.message === 'string' && rec.message) {
      message = rec.message
    }
    if (statusCode === undefined && typeof rec.statusCode === 'number') {
      statusCode = rec.statusCode
    }
    if (!errorCode && typeof rec.code === 'string' && rec.code) {
      errorCode = rec.code
    }
    if (!errorCode && typeof rec.type === 'string' && rec.type !== 'error') {
      errorCode = rec.type
    }
    if (typeof rec.responseBody === 'string' && rec.responseBody.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(rec.responseBody) as { error?: { code?: string; type?: string; message?: string } }
        if (!errorCode && typeof parsed?.error?.code === 'string') errorCode = parsed.error.code
        if (!errorCode && typeof parsed?.error?.type === 'string') errorCode = parsed.error.type
        if (typeof parsed?.error?.message === 'string' && parsed.error.message) {
          message = parsed.error.message
        }
      } catch {
        // Ignore non-JSON response bodies
      }
    }
    if (Array.isArray(rec.issues) && rec.issues.length > 0) {
      return { toolName, issues: rec.issues as ValidationIssueLike[], message, statusCode, errorCode }
    }
    current = rec.cause ?? rec.error ?? rec.data
  }
  return { toolName, issues: null, message, statusCode, errorCode }
}

export async function handleChatPost(request: Request): Promise<Response> {
        const origin = request.headers.get('origin')
        if (origin && origin !== new URL(request.url).origin) {
          return Response.json({ error: 'Invalid request origin.' }, { status: 403 })
        }

        // ── Auth & Key resolution ──────────────────────────────────────
        const session = await auth.api.getSession({ headers: request.headers })

        let userRecord: typeof user.$inferSelect | null = null
        let userHasAnthropicKey = false
        let userHasOpenAIKey = false

        let openaiApiKey = process.env.OPENAI_API_KEY ?? ''
        // Claude is strictly BYOK-only so platform billing only manages OpenAI + Groq.
        let anthropicApiKey = ''

        if (session?.user?.id) {
          try {
            userRecord = (await db.query.user.findFirst({
              where: eq(user.id, session.user.id),
            })) ?? null
            if (userRecord?.encryptedOpenAIKey) {
              const decrypted = decrypt(userRecord.encryptedOpenAIKey)
              if (decrypted) {
                openaiApiKey = decrypted
                userHasOpenAIKey = true
              }
            }
            if (userRecord?.encryptedAnthropicKey) {
              const decrypted = decrypt(userRecord.encryptedAnthropicKey)
              if (decrypted) {
                anthropicApiKey = decrypted
                userHasAnthropicKey = true
              }
            }
          } catch (err) {
            console.error('Failed to load user record / keys:', err)
          }
        }

        // ── Parse Body & Resolve Auto Model ───────────────────────────
        const raw = await request.json()
        const rawMessages = Array.isArray(raw.messages) ? raw.messages : []
        const requestedMode = raw.mode === 'deck' || raw.mode === 'diagram' ? raw.mode : 'auto'
        const requestedModel = typeof raw.model === 'string' && raw.model.trim()
          ? raw.model.trim()
          : 'auto'

        const defaultQuota = Number(process.env.DEFAULT_TOKEN_QUOTA || 100000)
        const tokenBalance = userRecord?.tokenBalance ?? defaultQuota
        const quotaBypassed = isDevelopmentQuotaBypass()

        const {
          resolvedModel: model,
          isAuto,
          reason: autoReason,
        } = resolveAutoModel({
          requestedModel,
          requestedMode,
          rawMessages,
          userHasAnthropicKey,
          userHasOpenAIKey,
          hasPlatformOpenAI: Boolean(process.env.OPENAI_API_KEY),
          hasPlatformAnthropic: false,
          hasGroq: Boolean(process.env.GROQ_API_KEY),
          tokenBalance,
          quotaBypassed,
          autoPremiumModel: process.env.AUTO_PREMIUM_MODEL,
        })

        const isAnthropicModel = model.startsWith('claude')
        const isOllamaModel = model.startsWith('ollama:')
        const isOpenSourceModel = OPEN_SOURCE_MODELS.has(model) || isOllamaModel
        const isOpenAIModel = !isAnthropicModel && !isOpenSourceModel

        // ── Determine BYOK & Quota Tier ───────────────────────────────
        // BYOK (and local Ollama) completely bypass platform quota limits and never deduct tokens.
        const isBYOK = isOllamaModel
          ? true
          : isAnthropicModel
            ? userHasAnthropicKey
            : isOpenAIModel
              ? userHasOpenAIKey
              : false
        // Two-tier quota: only platform-funded frontier models (OpenAI / Anthropic) consume
        // monthly Premium tokenBalance. Platform Groq open-weight models stay free & unlimited
        // against Premium balance so users on Auto never hit a hard wall.
        const usesPlatformPremiumQuota = !isBYOK && !isOpenSourceModel

        // ── Key Validation ─────────────────────────────────────────────
        if (isAnthropicModel && !anthropicApiKey) {
          return new Response(
            JSON.stringify({ error: 'Claude models are BYOK only. Add your own Anthropic API key in Settings, or switch to Auto.' }),
            { status: 400, headers: { 'Content-Type': 'application/json' } }
          )
        }

        if (isOpenAIModel && !openaiApiKey) {
          return new Response(
            JSON.stringify({ error: 'This model requires an OpenAI API key. Add your key in Settings or switch to Auto.' }),
            { status: 400, headers: { 'Content-Type': 'application/json' } }
          )
        }

        // ── User Auth & Premium Quota Gating ──────────────────────────
        if (!isBYOK && !session?.user?.id) {
          return new Response(
            JSON.stringify({ error: 'Please sign in to use Copilot.' }),
            { status: 401, headers: { 'Content-Type': 'application/json' } }
          )
        }

        if (usesPlatformPremiumQuota && !quotaBypassed && tokenBalance <= 0) {
          return new Response(
            JSON.stringify({
              error: "You've reached your monthly Premium limit. Switch to Auto to keep editing on the free tier, or add your own API key in Settings.",
            }),
            { status: 429, headers: { 'Content-Type': 'application/json' } }
          )
        }

        // ── Convert Messages & Resolve Provider ───────────────────────
        const modelMessages = await prepareChatMessages(rawMessages)
        const { model: providerModel, provider: providerName } = await resolveProvider(
          model,
          openaiApiKey,
          anthropicApiKey
        )

        // ── Stream the response with registered tools & maxSteps ─────
        const userId = session?.user?.id
        const isCompactProvider = providerName === 'groq' || providerName === 'ollama'
        // Skip design memory DB lookups and media tool instantiation on compact providers
        // (Groq/Ollama) where neither is attached, avoiding unnecessary Worker CPU & DB load.
        const designMemory =
          !isCompactProvider && userId
            ? await getDesignMemoryPrompt(userId, typeof raw.projectId === 'string' ? raw.projectId : undefined).catch(() => '')
            : ''
        const modeDirective =
          requestedMode === 'deck'
            ? '\n\n## Active Intent Mode: Deck\nThe user selected Deck mode. Strongly prefer `composeDeck` combining Gamma-style composable `blocks`, ELK `architecture`, and `multi-metric` layouts to build a cohesive multi-slide presentation.'
            : requestedMode === 'diagram'
              ? '\n\n## Active Intent Mode: Diagram\nThe user selected Diagram mode. Strongly prefer `generateDiagram` (for a new topology) or `patchDiagram` (when updating an existing diagram) on the active slide with Eraser-style layered topology rather than replacing the full deck.'
              : ''
        const baseSystemPrompt =
          isCompactProvider ? COMPACT_OPEN_SOURCE_SYSTEM_PROMPT : MOTION_SLIDES_ART_DIRECTION_PROMPT
        const activeTools = buildChatTools(
          requestedMode,
          providerName,
          !isCompactProvider && session?.user?.id
            ? serverMediaTools(request, userHasOpenAIKey ? openaiApiKey : undefined)
            : undefined,
        )
        const systemPromptText = baseSystemPrompt + (isCompactProvider ? '' : designMemory) + modeDirective
        // Cache the large art-direction system prompt on Anthropic so multi-step tool loops
        // pay ~10% cache-read input pricing instead of full input tokens on every step.
        const system =
          providerName === 'anthropic'
            ? {
                role: 'system' as const,
                content: systemPromptText,
                providerOptions: {
                  anthropic: { cacheControl: { type: 'ephemeral' as const } },
                },
              }
            : systemPromptText
        const result = streamText({
          model: providerModel,
          system,
          messages: modelMessages,
          tools: activeTools,
          // Clarification and dependent mutations must occupy separate tool steps.
          providerOptions: {
            openai: { parallelToolCalls: false },
            anthropic: { disableParallelToolUse: true },
          },
          stopWhen: stepCountIs(10),
          onFinish: async ({ usage }) => {
            // Only deduct from Premium tokenBalance for platform-funded OpenAI/Anthropic calls.
            // BYOK, local Ollama, and Free-tier Groq requests never burn Premium quota.
            if (usesPlatformPremiumQuota && !quotaBypassed && userId) {
              const tokensUsed = (usage?.inputTokens || 0) + (usage?.outputTokens || 0)
              if (tokensUsed > 0) {
                try {
                  // Run inside an isolated request DB context so the TCP socket closes cleanly on Cloudflare Workers
                  await runWithRequestDb(async () => {
                    await db.update(user)
                      .set({ tokenBalance: sql`greatest(0, ${user.tokenBalance} - ${tokensUsed})` })
                      .where(eq(user.id, userId))
                  })
                } catch (err) {
                  console.error('Failed to deduct user token quota:', err)
                }
              }
            }
          },
        })

        return result.toUIMessageStreamResponse({
          headers: {
            'x-ai-provider': providerName,
            'x-ai-model': model,
            'x-ai-auto': isAuto ? 'true' : 'false',
            'x-ai-auto-reason': autoReason,
            'x-ai-byok': isBYOK ? 'true' : 'false',
            'x-ai-quota-bypassed': quotaBypassed ? 'true' : 'false',
          },
          onError: (error) => {
            // Keep full technical details strictly in server logs; return only clean user-facing copy.
            console.error('[api/chat] stream error:', error)
            if (NoSuchToolError.isInstance(error)) {
              return 'Copilot had trouble structuring that change. Click Continue or try rephrasing your request.'
            }
            const { issues, message, statusCode, errorCode } = extractValidationDetails(error)
            if (InvalidToolInputError.isInstance(error) || issues) {
              return 'Copilot had trouble formatting that slide update. Click Continue or try breaking the request into smaller steps.'
            }
            if (
              errorCode === 'insufficient_quota' ||
              errorCode === 'credit_balance_exhausted' ||
              message?.toLowerCase().includes('no credits remaining') ||
              message?.toLowerCase().includes('insufficient_quota')
            ) {
              return "This model isn't available right now. Switch to Auto or check your API key in Settings."
            }
            if (
              errorCode === 'tool_use_failed' ||
              message?.toLowerCase().includes('failed to call a function')
            ) {
              return 'Copilot had trouble structuring that change. Click Continue or try breaking the request into smaller steps.'
            }
            if (statusCode === 413 || message?.toLowerCase().includes('request too large')) {
              return 'Your document or message is too large to process at once. Try shortening it or breaking the request into smaller steps.'
            }
            if (statusCode === 401 || statusCode === 403) {
              return "Your API key couldn't be verified. Check your key in Settings or switch to Auto."
            }
            if (statusCode === 404) {
              return "The selected model isn't available right now. Try switching to Auto."
            }
            if (statusCode === 429) {
              return 'Too many requests right now. Please wait a few seconds and try again.'
            }
            if (statusCode && statusCode >= 500) {
              return 'The assistant is temporarily busy. Please try again in a moment.'
            }
            return formatUserFacingChatError(sanitizeProviderMessage(message))
          },
        })
}
