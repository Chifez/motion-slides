import { slideToolSchemas, executeSlideTool } from './tools/slide-tools'
import { elementToolSchemas, executeElementTool } from './tools/element-tools'
import { diagramToolSchemas, executeDiagramTool } from './tools/diagram-tools'
import { animationToolSchemas, executeAnimationTool } from './tools/animation-tools'
import { deckSynthesisToolSchemas, executeDeckSynthesisTool } from './tools/deck-synthesis-tools'
import { themeToolSchemas, executeThemeTool } from './tools/theme-tools'
import { motionToolSchemas, executeMotionTool } from './tools/motion-tools'
import { gitToolSchemas, executeGitTool } from './tools/git-tools'
import { auditToolSchemas, executeAuditTool } from './tools/audit-tools'
import { presenterToolSchemas, executePresenterTool } from './tools/presenter-tools'
import { designToolSchemas, executeDesignTool } from './tools/design-tools'
import { createToolSession } from './engine/session'
import type { ToolContext, ToolInput, ToolOutcome, ToolResult } from './engine/types'

// ─────────────────────────────────────────────────────────────────
// Aggregated Tool Schemas (sent to server / streamText / MCP)
// ─────────────────────────────────────────────────────────────────

export const agentToolSchemas = {
  ...slideToolSchemas,
  ...elementToolSchemas,
  ...diagramToolSchemas,
  ...animationToolSchemas,
  ...deckSynthesisToolSchemas,
  ...themeToolSchemas,
  ...motionToolSchemas,
  ...gitToolSchemas,
  ...auditToolSchemas,
  ...presenterToolSchemas,
  ...designToolSchemas,
}

export type AgentToolName = keyof typeof agentToolSchemas
export type { ToolInput, ToolOutcome, ToolResult }

// ─────────────────────────────────────────────────────────────────
// Pure engine entry point — NO editor store, NO browser globals.
// Shared by the in-app Copilot (via execute-in-editor.ts) and server-side agents.
// ─────────────────────────────────────────────────────────────────

async function dispatch(ctx: ToolContext, toolName: AgentToolName, args: Record<string, unknown>): Promise<ToolResult> {
  if (toolName in slideToolSchemas) return executeSlideTool(ctx, toolName, args)
  if (toolName in elementToolSchemas) return executeElementTool(ctx, toolName, args)
  if (toolName in diagramToolSchemas) return executeDiagramTool(ctx, toolName, args)
  if (toolName in animationToolSchemas) return executeAnimationTool(ctx, toolName, args)
  if (toolName in deckSynthesisToolSchemas) return executeDeckSynthesisTool(ctx, toolName as any, args)
  if (toolName in themeToolSchemas) return executeThemeTool(ctx, toolName as any, args)
  if (toolName in motionToolSchemas) return executeMotionTool(ctx, toolName as any, args)
  if (toolName in gitToolSchemas) return executeGitTool(ctx, toolName as any, args)
  if (toolName in auditToolSchemas) return executeAuditTool(ctx, toolName as any, args)
  if (toolName in presenterToolSchemas) return executePresenterTool(ctx, toolName as any, args)
  if (toolName in designToolSchemas) return executeDesignTool(ctx, toolName as keyof typeof designToolSchemas, args)
  return { success: false, error: `Unknown tool: ${toolName}` }
}

/**
 * Apply one agent tool to an immutable project. Never mutates `input`.
 * Returns the next project, the tool result, and host-side effects to perform.
 */
export async function applyAgentTool(
  input: ToolInput,
  toolName: AgentToolName,
  args: Record<string, unknown>,
): Promise<ToolOutcome> {
  const { ctx, finish } = createToolSession(input)
  const result = await dispatch(ctx, toolName, args)
  return finish(result)
}
