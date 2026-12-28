import { createFileRoute } from '@tanstack/react-router'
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

const COMPACT_OPEN_SOURCE_SYSTEM_PROMPT = `You are MotionSlides Copilot, an expert technical presentation designer and diagram engineer.
- For new multi-slide decks, call \`composeDeck\` with a cohesive direction ("technical" dark #09090b or "editorial" light), crisp slide copy (<=45 words/slide), and transitions="magic-move".
- Required slide shapes inside \`composeDeck\`:
  * layout="architecture": include \`nodes: [{id, shapeType, label, layer}]\` and \`edges: [{from, to, label}]\` (plus optional \`sections: [{label, layer}]\`).
  * layout="code": include \`codeBlocks: [{title, language, value}]\` (use key \`value\`, 4–10 short lines, <=65 chars per line).
  * layout="table": include \`tables: [{columns: [{header}], rows: [{cells: ["..."]}]}]\` (keep cells short so columns never wrap).
- For architecture diagrams on the current slide, call \`generateDiagram\` with layered sections, clear node labels, and labeled edges.
- Always omit unused optional keys (never emit null or empty placeholders). Never invent external image URLs. Always preserve existing user content unless asked to replace it.`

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
    const anthropicProvider = createAnthropic({
      apiKey: anthropicKey || process.env.ANTHROPIC_API_KEY || '',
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

export const Route = createFileRoute('/api/chat')({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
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
        let anthropicApiKey = process.env.ANTHROPIC_API_KEY ?? ''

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
          hasPlatformAnthropic: Boolean(process.env.ANTHROPIC_API_KEY),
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
            JSON.stringify({ error: 'Claude models require an Anthropic API key. Please add your key in Settings.' }),
            { status: 400, headers: { 'Content-Type': 'application/json' } }
          )
        }

        if (isOpenAIModel && !openaiApiKey) {
          return new Response(
            JSON.stringify({ error: 'OpenAI models require an API key. Please add your key in Settings or configure OPENAI_API_KEY.' }),
            { status: 400, headers: { 'Content-Type': 'application/json' } }
          )
        }

        // ── User Auth & Premium Quota Gating ──────────────────────────
        if (!isBYOK && !session?.user?.id) {
          return new Response(
            JSON.stringify({ error: 'Please log in to use AI assistant features.' }),
            { status: 401, headers: { 'Content-Type': 'application/json' } }
          )
        }

        if (usesPlatformPremiumQuota && !quotaBypassed && tokenBalance <= 0) {
          return new Response(
            JSON.stringify({
              error: `Monthly Premium AI token quota exceeded (${defaultQuota.toLocaleString()} tokens). Switch to Auto or a Free-tier model to keep editing, or add your own OpenAI or Anthropic API key in Settings for unlimited Premium access.`,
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
        const designMemory = userId ? await getDesignMemoryPrompt(userId, typeof raw.projectId === 'string' ? raw.projectId : undefined).catch(() => '') : ''
        const modeDirective =
          requestedMode === 'deck'
            ? '\n\n## Active Intent Mode: Deck\nThe user selected Deck mode. Strongly prefer `composeDeck` combining Gamma-style composable `blocks`, ELK `architecture`, and `multi-metric` layouts to build a cohesive multi-slide presentation.'
            : requestedMode === 'diagram'
              ? '\n\n## Active Intent Mode: Diagram\nThe user selected Diagram mode. Strongly prefer `generateDiagram` (for a new topology) or `patchDiagram` (when updating an existing diagram) on the active slide with Eraser-style layered topology rather than replacing the full deck.'
              : ''
        const isCompactProvider = providerName === 'groq' || providerName === 'ollama'
        const baseSystemPrompt =
          isCompactProvider ? COMPACT_OPEN_SOURCE_SYSTEM_PROMPT : MOTION_SLIDES_ART_DIRECTION_PROMPT
        const activeTools = buildChatTools(
          requestedMode,
          providerName,
          session?.user?.id ? serverMediaTools(request, userHasOpenAIKey ? openaiApiKey : undefined) : undefined,
        )
        const result = streamText({
          model: providerModel,
          system: baseSystemPrompt + (isCompactProvider ? '' : designMemory) + modeDirective,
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
            console.error('[api/chat] stream error:', error)
            if (NoSuchToolError.isInstance(error)) {
              return "The model tried to call a tool that doesn't exist. Smaller/local models often struggle with this — try a larger model like GPT-4.1 or Claude for complex editing tasks."
            }
            const { toolName, issues, message, statusCode, errorCode } = extractValidationDetails(error)
            if (InvalidToolInputError.isInstance(error) || issues) {
              const toolLabel = toolName ? ` for ${toolName}` : ''
              const issueSummary = issues
                ?.slice(0, 2)
                .map((issue) => {
                  const path = Array.isArray(issue.path) && issue.path.length ? issue.path.join('.') : 'input'
                  return `${path}: ${issue.message ?? 'invalid value'}`
                })
                .join('; ')
              if (issueSummary) {
                return `Invalid tool arguments${toolLabel}: ${issueSummary}`
              }
              return `Invalid tool arguments${toolLabel}: ${message || 'check required fields and length limits.'}`
            }
            if (
              errorCode === 'insufficient_quota' ||
              errorCode === 'credit_balance_exhausted' ||
              message?.toLowerCase().includes('no credits remaining') ||
              message?.toLowerCase().includes('insufficient_quota')
            ) {
              return `The ${providerName} API key has no credits remaining. Add billing credits, switch models, or configure your own API key in Settings.`
            }
            if (
              errorCode === 'tool_use_failed' ||
              message?.toLowerCase().includes('failed to call a function')
            ) {
              return `${providerName} failed to format a tool call (tool_use_failed). Try retrying or breaking the request into fewer slides at once.`
            }
            if (statusCode === 413 || message?.toLowerCase().includes('request too large')) {
              return `Request exceeded ${providerName}'s token limit. Try a shorter prompt or switch to GPT-4.1 or Claude.`
            }
            if (statusCode === 401 || statusCode === 403) {
              return `The ${providerName} API key was rejected (${statusCode}). Update your key in Settings or switch models.`
            }
            if (statusCode === 404) {
              return `Model "${model}" is not available for this ${providerName} key. Try switching models.`
            }
            if (statusCode === 429) {
              return `Rate limit or quota reached on ${providerName}. Wait a moment or switch models.`
            }
            const cleanMessage = sanitizeProviderMessage(message)
            const codeSuffix = errorCode ? ` (${errorCode})` : statusCode ? ` (${statusCode})` : ''
            if (statusCode === 400) {
              return `${providerName} rejected the request (400${errorCode ? ` / ${errorCode}` : ''})${cleanMessage ? `: ${cleanMessage}` : '.'}`
            }
            if (statusCode && statusCode >= 500) {
              return `${providerName} returned an upstream error (${statusCode})${cleanMessage ? `: ${cleanMessage}` : '.'}`
            }
            if (cleanMessage) {
              return `${providerName} error${codeSuffix}: ${cleanMessage}`
            }
            return 'Something went wrong processing that request.'
          },
        })
      },
    },
  },
})
