import { and, eq } from 'drizzle-orm'
import type { Project } from '@motionslides/shared'
import { applyAgentTool, agentToolSchemas, type AgentToolName } from '@/lib/agent/tools'
import { db, withDbRetry } from '@/lib/db'
import { projectCommits, projectSuggestions, projects } from '@/lib/db/schema'
import { uuid } from '@/lib/uuid'

export interface ExternalOperation {
  tool: AgentToolName
  args: Record<string, unknown>
}

export interface RunExternalAgentInput {
  projectId: string
  userId: string
  actorName: string
  mode: 'write' | 'propose'
  operations: ExternalOperation[]
  expectedRevision?: number
  commitMessage?: string
  activeSlideIndex?: number
}

export class ExternalAgentError extends Error {
  constructor(
    public readonly code: 'NOT_FOUND' | 'FORBIDDEN' | 'REVISION_CONFLICT' | 'TOOL_FAILED',
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message)
    this.name = 'ExternalAgentError'
  }
}

function rowToProject(row: typeof projects.$inferSelect): Project {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    slides: row.slides as Project['slides'],
    transitions: row.transitions as Project['transitions'],
    prototypeLayout: row.prototypeLayout as Project['prototypeLayout'],
    playbackSettings: row.playbackSettings as Project['playbackSettings'],
    captions: row.captions as Project['captions'],
    shareKey: row.shareKey,
    visibility: row.visibility as Project['visibility'],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    revision: row.revision,
    synced: true,
    ownerId: row.ownerId,
    forkedFromId: row.forkedFromId ?? undefined,
    headCommitId: row.headCommitId ?? undefined,
  }
}

export async function applyExternalAgentOperations(input: RunExternalAgentInput) {
  if (input.operations.length > 1 && input.operations.some(operation => operation.tool === 'requestDesignInput')) {
    throw new ExternalAgentError('TOOL_FAILED', 'Ask the design question in a separate call and wait for the user before submitting other operations.')
  }
  const projectRow = await withDbRetry(() => db.query.projects.findFirst({
    where: and(eq(projects.id, input.projectId), eq(projects.ownerId, input.userId)),
  }))
  if (!projectRow) throw new ExternalAgentError('NOT_FOUND', 'Project not found.')
  if (input.expectedRevision !== undefined && projectRow.revision !== input.expectedRevision) {
    throw new ExternalAgentError('REVISION_CONFLICT', 'The project revision changed.', {
      expectedRevision: input.expectedRevision,
      actualRevision: projectRow.revision,
      headCommitId: projectRow.headCommitId,
    })
  }

  const initialProject = rowToProject(projectRow)
  let currentProject = initialProject
  let currentSlideIndex = input.activeSlideIndex ?? 0
  let derivedEffectMessage: string | undefined
  const results: Array<{ tool: AgentToolName; result: Record<string, unknown> }> = []

  for (const operation of input.operations) {
    if (!(operation.tool in agentToolSchemas) || operation.tool === 'startPresentationMode') {
      throw new ExternalAgentError('TOOL_FAILED', `Tool ${operation.tool} is not available to external agents.`)
    }
    const outcome = await applyAgentTool(
      { project: currentProject, activeSlideIndex: currentSlideIndex },
      operation.tool,
      operation.args,
    )
    results.push({ tool: operation.tool, result: outcome.result })
    if (!outcome.result.success) {
      throw new ExternalAgentError('TOOL_FAILED', `Tool ${operation.tool} failed.`, {
        tool: operation.tool,
        result: outcome.result,
      })
    }
    currentProject = outcome.project
    currentSlideIndex = outcome.activeSlideIndex
    derivedEffectMessage = outcome.effects.find(effect => effect.type === 'commitLocally')?.message ?? derivedEffectMessage
  }

  if (currentProject === initialProject) {
    return { mode: input.mode, revision: projectRow.revision, results, mutated: false as const }
  }

  const now = Date.now()
  if (input.mode === 'propose') {
    const suggestionId = uuid()
    await db.insert(projectSuggestions).values({
      id: suggestionId,
      projectId: projectRow.id,
      authorId: input.userId,
      authorName: input.actorName,
      slides: currentProject.slides,
      transitions: currentProject.transitions,
      prototypeLayout: currentProject.prototypeLayout,
      parentUpdatedAt: projectRow.updatedAt,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    })
    return { mode: 'propose' as const, suggestionId, baseRevision: projectRow.revision, results, mutated: true as const }
  }

  const commitId = uuid()
  const updated = await db.transaction(async (transaction) => {
    let parentCommitId = projectRow.headCommitId
    if (!parentCommitId) {
      parentCommitId = uuid()
      await transaction.insert(projectCommits).values({
        id: parentCommitId,
        projectId: projectRow.id,
        parentCommitId: null,
        authorId: projectRow.ownerId,
        authorName: 'Owner',
        message: 'Baseline before external agent update',
        slides: projectRow.slides,
        transitions: projectRow.transitions,
        prototypeLayout: projectRow.prototypeLayout,
        createdAt: now,
      })
    }

    await transaction.insert(projectCommits).values({
      id: commitId,
      projectId: projectRow.id,
      parentCommitId,
      authorId: input.userId,
      authorName: input.actorName,
      message: input.commitMessage ?? derivedEffectMessage ?? 'External agent update',
      slides: currentProject.slides,
      transitions: currentProject.transitions,
      prototypeLayout: currentProject.prototypeLayout,
      createdAt: now,
    })

    const rows = await transaction.update(projects).set({
      name: currentProject.name,
      description: currentProject.description,
      slides: currentProject.slides,
      transitions: currentProject.transitions,
      prototypeLayout: currentProject.prototypeLayout,
      playbackSettings: currentProject.playbackSettings ?? projectRow.playbackSettings,
      captions: currentProject.captions ?? projectRow.captions,
      headCommitId: commitId,
      updatedAt: now,
      revision: projectRow.revision + 1,
    }).where(and(
      eq(projects.id, projectRow.id),
      eq(projects.ownerId, input.userId),
      eq(projects.revision, projectRow.revision),
    )).returning({ revision: projects.revision, updatedAt: projects.updatedAt })

    if (!rows[0]) {
      throw new ExternalAgentError('REVISION_CONFLICT', 'The project changed while the operation was running.', {
        expectedRevision: projectRow.revision,
      })
    }
    return rows[0]
  })

  return { mode: 'write' as const, commitId, revision: updated.revision, results, mutated: true as const }
}
