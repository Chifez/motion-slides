import { and, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import type { Project } from '@motionslides/shared'
import { hasRequiredScope, PatAuthError, type PatScope, type VerifiedPatContext } from '@/lib/auth-pat'
import { applyExternalAgentOperations, type ExternalOperation } from '@/lib/agent/server-runner'
import { agentToolSchemas, type AgentToolName } from '@/lib/agent/tools'
import { db, withDbRetry } from '@/lib/db'
import { projectCommits, projects, brandKits, tasteProfiles, userDesignPreferences } from '@/lib/db/schema'
import { uuid } from '@/lib/uuid'
import { SearchVisualAssetsSchema, ImportVisualAssetSchema } from '@/lib/media/agent-tools'
import { searchStockImages, importStockImage } from '@/lib/media/stock-images'
import { resolveToolAccentImages } from '@/lib/media/resolve-accent-images'
import { getDesignMemoryPrompt } from '@/lib/agent/design/design-memory'
import { TasteProfileSchema } from '@/lib/agent/design/taste-extractor'
import { inferDesignGenre } from '@/lib/agent/design/preference-signals'
import { contrastRatio } from '@/lib/agent/design/brand-compiler'

const readOnlyContextSchema = z.object({
  projectId: z.string(),
  activeSlideIndex: z.number().int().min(0).optional(),
})

const deliverySchema = readOnlyContextSchema.extend({
  expectedRevision: z.number().int().min(1).optional(),
  deliveryMode: z.enum(['write', 'propose']).optional(),
  commitMessage: z.string().max(240).optional(),
})

const batchOperationsSchema = deliverySchema.extend({
  operations: z.array(z.object({
    tool: z.string(),
    args: z.record(z.string(), z.unknown()),
  })).min(1).max(100),
})

const readOnlyTools = new Set<AgentToolName>([
  'getDesignGuidance',
  'requestDesignInput',
  'getProjectContext',
  'getSlideContext',
  'listBranches',
  'agenticMergeReview',
  'exportPresentation',
])

async function resolveBrandArgs(name: string, args: Record<string, unknown>, userId: string, projectId?: string): Promise<Record<string, unknown>> {
  const target = name === 'composeDeck' ? args.brief as Record<string, unknown> | undefined : name === 'updateDesignSystem' ? args : undefined
  const id = target?.brandKitId
  if (name === 'composeDeck' && target && !target.brandKit && !id && target.useTasteProfile !== false) {
    try {
      const prefs = await db.query.userDesignPreferences.findFirst({ where: eq(userDesignPreferences.userId, userId) })
      const profileId = (projectId && prefs?.projectProfiles?.[projectId]) || prefs?.defaultProfileId
      const saved = profileId ? await db.query.tasteProfiles.findFirst({ where: and(eq(tasteProfiles.id, profileId), eq(tasteProfiles.ownerId, userId)) }) : null
      const parsed = saved ? TasteProfileSchema.safeParse(saved.profileJson) : null
      if (parsed?.success) {
        const profile = parsed.data
        const genre = inferDesignGenre(`${target.audience ?? ''} ${target.purpose ?? ''}`)
        if (profile.applicableGenres.includes(genre as typeof profile.applicableGenres[number]) || profile.applicableGenres.includes('general')) {
          const palette = profile.tokens
          return { ...args, brief: { ...target, brandKit: { name: profile.name, primaryHex: palette.accent, secondaryHex: palette.secondary, canvasHex: palette.canvas, mode: contrastRatio('#FFFFFF', palette.canvas) > contrastRatio('#000000', palette.canvas) ? 'dark' : 'light', headingFont: palette.headingFont, bodyFont: palette.bodyFont } } }
        }
      }
    } catch { /* Design memory is optional until its migration has been applied. */ }
  }
  if (typeof id !== 'string' || target?.brandKit) return args
  const kit = await db.query.brandKits.findFirst({ where: and(eq(brandKits.id, id), eq(brandKits.ownerId, userId)) })
  if (!kit) throw new Error('Saved brand kit not found.')
  const brandKit = { name: kit.name, primaryHex: kit.primaryHex, secondaryHex: kit.secondaryHex ?? undefined, canvasHex: kit.canvasHex ?? undefined, mode: kit.mode, headingFont: kit.headingFont, bodyFont: kit.bodyFont, logoAssetId: kit.logoAssetId ?? undefined }
  return name === 'composeDeck' ? { ...args, brief: { ...target, brandKit } } : { ...args, brandKit }
}

export function isReadOnlyAgentTool(name: AgentToolName, args: Record<string, unknown>): boolean {
  return readOnlyTools.has(name) || (name === 'auditPresentationQuality' && args.autoFix !== true)
}

export function requiredScopeForToolCall(name: string, args: Record<string, unknown>): PatScope {
  if (name === 'searchVisualAssets') return 'read'
  if (name === 'importVisualAsset') return 'write'
  if (name === 'list_projects') return 'read'
  if (name === 'create_project') return 'write'
  if (name === 'batch_operations') {
    return args.deliveryMode === 'write' ? 'write' : 'propose'
  }
  if (!(name in agentToolSchemas)) return 'read'
  if (isReadOnlyAgentTool(name as AgentToolName, args)) return 'read'
  return args.deliveryMode === 'write' ? 'write' : 'propose'
}

function chooseDeliveryMode(context: VerifiedPatContext, requested: unknown): 'write' | 'propose' {
  if (requested === 'write') {
    if (!hasRequiredScope(context.scopes, 'write')) {
      throw new PatAuthError('PAT_FORBIDDEN', 403, 'This token does not grant write access.')
    }
    return 'write'
  }
  if (requested === 'propose') {
    if (!hasRequiredScope(context.scopes, 'propose')) {
      throw new PatAuthError('PAT_FORBIDDEN', 403, 'This token does not grant propose access.')
    }
    return 'propose'
  }
  if (hasRequiredScope(context.scopes, 'write')) return 'write'
  if (hasRequiredScope(context.scopes, 'propose')) return 'propose'
  throw new PatAuthError('PAT_FORBIDDEN', 403, 'This token is read-only.')
}

function jsonSchema(schema: z.ZodType) {
  return z.toJSONSchema(schema, { target: 'draft-7', unrepresentable: 'any' })
}

export function listMcpTools() {
  const tools: Array<{ name: string; description: string; inputSchema: unknown }> = [
    {
      name: 'list_projects',
      description: 'List projects accessible to this token with revision and slide count.',
      inputSchema: jsonSchema(z.object({})),
    },
    {
      name: 'create_project',
      description: 'Create a new dark-canvas MotionSlides project and baseline commit.',
      inputSchema: jsonSchema(z.object({ name: z.string().trim().min(1).max(120), description: z.string().max(500).optional() })),
    },
    {
      name: 'batch_operations',
      description: 'Apply several MotionSlides tools atomically, with optimistic revision safety and a final quality audit.',
      inputSchema: jsonSchema(batchOperationsSchema),
    },
    { name: 'searchVisualAssets', description: 'Search Unsplash, Pexels, or the first-party editorial library for visual assets.', inputSchema: jsonSchema(SearchVisualAssetsSchema) },
    { name: 'importVisualAsset', description: 'Import one selected visual asset into MotionSlides storage for use in editable slides.', inputSchema: jsonSchema(ImportVisualAssetSchema) },
  ]

  for (const [name, definition] of Object.entries(agentToolSchemas)) {
    if (name === 'startPresentationMode') continue
    const toolSchema = (definition as { inputSchema: z.ZodObject<z.ZodRawShape>; description?: string }).inputSchema
    const wrapped = readOnlyTools.has(name as AgentToolName)
      ? toolSchema.extend(readOnlyContextSchema.shape)
      : toolSchema.extend(deliverySchema.shape)
    tools.push({
      name,
      description: (definition as { description?: string }).description ?? `Run the ${name} MotionSlides operation.`,
      inputSchema: jsonSchema(wrapped),
    })
  }
  return tools
}

async function listProjects(context: VerifiedPatContext) {
  if (context.projectIds !== null && context.projectIds.length === 0) {
    return { projects: [] }
  }
  const where = context.projectIds !== null
    ? and(eq(projects.ownerId, context.userId), inArray(projects.id, context.projectIds))
    : eq(projects.ownerId, context.userId)
  const rows = await withDbRetry(() => db.query.projects.findMany({ where }))
  return {
    projects: rows.map(row => ({
      id: row.id,
      name: row.name,
      revision: row.revision,
      updatedAt: row.updatedAt,
      slideCount: (row.slides as Project['slides']).length,
    })),
  }
}

async function createProject(context: VerifiedPatContext, args: Record<string, unknown>) {
  if (context.projectIds !== null) {
    throw new PatAuthError('PAT_PROJECT_FORBIDDEN', 403, 'Project-scoped tokens cannot create projects outside their allowlist.')
  }
  const parsed = z.object({ name: z.string().trim().min(1).max(120), description: z.string().max(500).optional() }).parse(args)
  const projectId = uuid()
  const commitId = uuid()
  const now = Date.now()
  const slides: Project['slides'] = [{ id: uuid(), name: 'Slide 1', elements: [], background: '#0b0c16' }]
  await db.transaction(async transaction => {
    await transaction.insert(projects).values({
      id: projectId,
      ownerId: context.userId,
      name: parsed.name,
      description: parsed.description ?? '',
      slides,
      transitions: [],
      prototypeLayout: {},
      playbackSettings: {},
      captions: [],
      shareKey: uuid(),
      visibility: 'private',
      createdAt: now,
      updatedAt: now,
      revision: 1,
      headCommitId: commitId,
    })
    await transaction.insert(projectCommits).values({
      id: commitId,
      projectId,
      parentCommitId: null,
      authorId: context.userId,
      authorName: `Agent (${context.keyName})`,
      message: 'Create project',
      slides,
      transitions: [],
      prototypeLayout: {},
      createdAt: now,
    })
  })
  return { id: projectId, name: parsed.name, revision: 1, headCommitId: commitId }
}

export async function callMcpTool(context: VerifiedPatContext, name: string, args: Record<string, unknown>, request?: Request) {
  if (name === 'searchVisualAssets') {
    const input = SearchVisualAssetsSchema.parse(args)
    return { candidates: await searchStockImages(input.query, input.orientation, input.direction) }
  }
  if (name === 'importVisualAsset') {
    if (!hasRequiredScope(context.scopes, 'write')) throw new PatAuthError('PAT_FORBIDDEN', 403, 'This token does not grant asset import access.')
    const input = ImportVisualAssetSchema.parse(args)
    return importStockImage(input.assetRef, request)
  }
  if (name === 'list_projects') return listProjects(context)
  if (name === 'create_project') return createProject(context, args)

  if (name === 'batch_operations') {
    const parsed = batchOperationsSchema.parse(args)
    const mode = chooseDeliveryMode(context, parsed.deliveryMode)
    const operations: ExternalOperation[] = await Promise.all(parsed.operations.map(async operation => {
      if (!(operation.tool in agentToolSchemas) || operation.tool === 'startPresentationMode') {
        throw new Error(`Unknown or browser-only tool: ${operation.tool}`)
      }
      const toolName = operation.tool as AgentToolName
      const definition = agentToolSchemas[toolName] as unknown as { inputSchema: z.ZodType }
      const withBrand = await resolveBrandArgs(operation.tool, operation.args, context.userId, parsed.projectId)
      const withMedia = await resolveToolAccentImages(toolName, withBrand, request)
      const validatedArgs = definition.inputSchema.parse(withMedia) as Record<string, unknown>
      return { tool: toolName, args: validatedArgs }
    }))
    const auditedOperations: ExternalOperation[] = [
      ...operations,
      { tool: 'auditPresentationQuality', args: { autoFix: false } },
    ]
    const run = await applyExternalAgentOperations({
      projectId: parsed.projectId,
      userId: context.userId,
      actorName: `Agent (${context.keyName})`,
      mode,
      operations: auditedOperations,
      expectedRevision: parsed.expectedRevision,
      commitMessage: parsed.commitMessage,
      activeSlideIndex: parsed.activeSlideIndex,
    })
    const auditResult = run.results.at(-1)?.result
    return {
      ...run,
      results: run.results.slice(0, operations.length),
      audit: auditResult?.data,
    }
  }

  if (!(name in agentToolSchemas) || name === 'startPresentationMode') throw new Error(`Unknown tool: ${name}`)
  const { projectId, activeSlideIndex, expectedRevision, deliveryMode, commitMessage, ...toolArgs } = args
  if (typeof projectId !== 'string') throw new Error('projectId is required.')
  const definition = agentToolSchemas[name as AgentToolName] as unknown as { inputSchema: z.ZodType }
  const withBrand = await resolveBrandArgs(name, toolArgs, context.userId, projectId)
  const withMedia = await resolveToolAccentImages(name, withBrand, request)
  const validatedArgs = definition.inputSchema.parse(withMedia) as Record<string, unknown>
  const readOnly = isReadOnlyAgentTool(name as AgentToolName, validatedArgs)
  const mode = readOnly ? 'propose' : chooseDeliveryMode(context, deliveryMode)
  const result = await applyExternalAgentOperations({
    projectId,
    userId: context.userId,
    actorName: `Agent (${context.keyName})`,
    mode,
    operations: [{ tool: name as AgentToolName, args: validatedArgs }],
    expectedRevision: typeof expectedRevision === 'number' ? expectedRevision : undefined,
    commitMessage: typeof commitMessage === 'string' ? commitMessage : undefined,
    activeSlideIndex: typeof activeSlideIndex === 'number' ? activeSlideIndex : undefined,
  })
  return name === 'getDesignGuidance' ? { ...result, designMemory: await getDesignMemoryPrompt(context.userId, projectId).catch(() => '') } : result
}
