import { createFileRoute } from '@tanstack/react-router'
import { streamText, stepCountIs, NoSuchToolError, InvalidToolInputError } from 'ai'
import { createOpenAI } from '@ai-sdk/openai'
import { createAnthropic } from '@ai-sdk/anthropic'
import { db } from '@/lib/db'
import { user } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'
import { auth } from '@/lib/auth'
import { decrypt } from '@/lib/encryption'
import { agentToolSchemas } from '@/lib/agent/tools'
import { isDevelopmentQuotaBypass } from '@/lib/development-quota'
import { MOTION_SLIDES_ART_DIRECTION_PROMPT } from '@/lib/agent/prompts/art-direction'
import { prepareChatMessages } from '@/lib/agent/chat-messages'
import { serverMediaTools } from '@/lib/media/agent-tools'
import { getDesignMemoryPrompt } from '@/lib/agent/design/design-memory'

// Model IDs served locally by Ollama or accelerated in production via Groq
const OPEN_SOURCE_MODELS = new Set([
  'llama3.2', 'llama3.2:3b', 'llama3.1', 'llama3.1:8b', 'llama3.1:70b', 'llama3.3',
  'mistral', 'mistral:7b', 'qwen2.5', 'gemma3', 'phi4', 'deepseek-r1',
])

interface ResolvedModel {
  model: any
  provider: 'groq' | 'ollama' | 'anthropic' | 'openai'
}

function resolveProvider(modelId: string, openaiKey: string, anthropicKey: string): ResolvedModel {
  if (OPEN_SOURCE_MODELS.has(modelId)) {
    // 1. Production High-Speed: Groq (ultra-fast inference with tool calling)
    if (process.env.GROQ_API_KEY) {
      const groqProvider = createOpenAI({
        baseURL: 'https://api.groq.com/openai/v1',
        apiKey: process.env.GROQ_API_KEY,
      })
      const groqModelMap: Record<string, string> = {
        'llama3.2': 'openai/gpt-oss-120b',
        'llama3.2:3b': 'openai/gpt-oss-20b',
        'llama3.1': 'openai/gpt-oss-120b',
        'llama3.3': 'openai/gpt-oss-120b',
        'qwen2.5': 'qwen/qwen3.8-27b',
        'mistral': 'openai/gpt-oss-120b',
      }
      const targetModel = groqModelMap[modelId] || 'openai/gpt-oss-120b'
      return { model: groqProvider(targetModel), provider: 'groq' }
    }

    // 2. Local Development Fallback: Local Ollama daemon (localhost:11434)
    const ollamaProvider = createOpenAI({
      baseURL: process.env.OLLAMA_BASE_URL || 'http://localhost:11434/v1',
      apiKey: 'ollama',
    })
    return { model: ollamaProvider(modelId), provider: 'ollama' }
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

export const Route = createFileRoute('/api/chat')({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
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

        // ── Parse Body ────────────────────────────────────────────────
        const raw = await request.json()
        const rawMessages = Array.isArray(raw.messages) ? raw.messages : []
        const model = typeof raw.model === 'string' ? raw.model : 'gpt-4o'

        const isAnthropicModel = model.startsWith('claude')
        const isOpenSourceModel = OPEN_SOURCE_MODELS.has(model)
        const isOpenAIModel = !isAnthropicModel && !isOpenSourceModel

        // ── Determine BYOK (Bring Your Own Key) ───────────────────────
        // BYOK is active when the user uses their own custom API key for the selected model.
        // BYOK requests completely bypass platform quota limits and never deduct tokens.
        const isBYOK = isAnthropicModel
          ? userHasAnthropicKey
          : isOpenAIModel
            ? userHasOpenAIKey
            : false
        const quotaBypassed = isDevelopmentQuotaBypass()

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

        // ── User Quota Gating (for Platform-Provided Usage) ───────────
        // If not using BYOK, the user is consuming shared platform quota (Groq or platform OpenAI).
        if (!isBYOK && !session?.user?.id) {
          return new Response(
            JSON.stringify({ error: 'Please log in to use AI assistant features.' }),
            { status: 401, headers: { 'Content-Type': 'application/json' } }
          )
        }

        if (!isBYOK && !quotaBypassed) {
          const defaultQuota = Number(process.env.DEFAULT_TOKEN_QUOTA || 100000)
          const tokenBalance = userRecord?.tokenBalance ?? defaultQuota
          if (tokenBalance <= 0) {
            return new Response(
              JSON.stringify({
                error: `Monthly AI token quota exceeded (${defaultQuota.toLocaleString()} tokens). Add your own OpenAI or Anthropic API key in Settings for unlimited access.`,
              }),
              { status: 429, headers: { 'Content-Type': 'application/json' } }
            )
          }
        }

        // ── Convert Messages & Resolve Provider ───────────────────────
        const modelMessages = await prepareChatMessages(rawMessages)
        const { model: providerModel, provider: providerName } = resolveProvider(
          model,
          openaiApiKey,
          anthropicApiKey
        )

        // ── Stream the response with registered tools & maxSteps ─────
        const userId = session?.user?.id
        const designMemory = userId ? await getDesignMemoryPrompt(userId, typeof raw.projectId === 'string' ? raw.projectId : undefined).catch(() => '') : ''
        const result = streamText({
          model: providerModel,
          system: MOTION_SLIDES_ART_DIRECTION_PROMPT + designMemory,
          messages: modelMessages,
          tools: session?.user?.id ? { ...agentToolSchemas, ...serverMediaTools(request, userHasOpenAIKey ? openaiApiKey : undefined) } : agentToolSchemas,
          // Clarification and dependent mutations must occupy separate tool steps.
          providerOptions: {
            openai: { parallelToolCalls: false },
            anthropic: { disableParallelToolUse: true },
          },
          stopWhen: stepCountIs(5),
          onFinish: async ({ usage }) => {
            // Only deduct from balance if user is logged in and NOT using their own BYOK key
            if (!isBYOK && !quotaBypassed && userId) {
              const tokensUsed = (usage?.inputTokens || 0) + (usage?.outputTokens || 0)
              if (tokensUsed > 0) {
                try {
                  const latestUser = await db.query.user.findFirst({
                    where: eq(user.id, userId),
                  })
                  const defaultQuota = Number(process.env.DEFAULT_TOKEN_QUOTA || 100000)
                  const currentBalance = latestUser?.tokenBalance ?? defaultQuota
                  await db.update(user)
                    .set({ tokenBalance: Math.max(0, currentBalance - tokensUsed) })
                    .where(eq(user.id, userId))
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
            'x-ai-byok': isBYOK ? 'true' : 'false',
            'x-ai-quota-bypassed': quotaBypassed ? 'true' : 'false',
          },
          onError: (error) => {
            if (NoSuchToolError.isInstance(error)) {
              return "The model tried to call a tool that doesn't exist. Smaller/local models often struggle with this — try a larger model like GPT-4o or Claude for complex editing tasks."
            }
            if (InvalidToolInputError.isInstance(error)) {
              return 'The model produced malformed tool arguments. This usually means the model is too small for this task — try switching models.'
            }
            return 'Something went wrong processing that request.'
          },
        })
      },
    },
  },
})
