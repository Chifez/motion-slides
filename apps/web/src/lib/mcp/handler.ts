import { z } from 'zod'
import { PatAuthError, type PatScope } from '@/lib/auth-pat'
import { ExternalAgentError } from '@/lib/agent/server-runner'
import { buildMcpArtDirectionPrompt } from '@/lib/agent/prompts/art-direction'
import { getDatabaseErrorCode, isDatabaseError, isTransientDatabaseError } from '@/lib/db/errors'
import { buildWwwAuthenticateHeader, resolvePublicOrigin, verifyMcpBearer } from '@/lib/mcp/oauth'
import {
  jsonRpcError,
  jsonRpcRequestSchema,
  jsonRpcResult,
  negotiateProtocolVersion,
} from '@/lib/mcp/protocol'
import {
  MCP_RESOURCES,
  MCP_RESOURCE_TEMPLATES,
  projectIdFromResourceUri,
  readMcpResource,
} from '@/lib/mcp/resources'
import { callMcpTool, listMcpTools, requiredScopeForToolCall } from '@/lib/mcp/tool-registry'

const MCP_PROMPT_NAMES = new Set(['motionslides-art-direction', 'motionslides_art_direction'])
const MCP_PROJECT_LINK_TOOLS = new Set([
  'create_project',
  'batch_operations',
  'addSlide',
  'synthesizeDeckFromDocument',
  'composeDeck',
  'recomposeSlide',
  'updateDesignSystem',
])

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, MCP-Protocol-Version, MCP-Session-Id',
  'Access-Control-Expose-Headers': 'MCP-Protocol-Version, MCP-Session-Id, WWW-Authenticate',
}

function jsonResponse(
  body: unknown,
  status = 200,
  protocolVersion?: string,
  extraHeaders?: Record<string, string>,
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      ...(protocolVersion ? { 'MCP-Protocol-Version': protocolVersion } : {}),
      ...extraHeaders,
    },
  })
}

function enrichProjectLinks(
  request: Request,
  toolName: string,
  args: Record<string, unknown>,
  result: unknown,
): unknown {
  if (!MCP_PROJECT_LINK_TOOLS.has(toolName) || !result || typeof result !== 'object' || Array.isArray(result)) {
    return result
  }
  const resultRecord = result as Record<string, unknown>
  const projectId = typeof args.projectId === 'string'
    ? args.projectId
    : typeof resultRecord.projectId === 'string'
      ? resultRecord.projectId
      : typeof resultRecord.id === 'string'
        ? resultRecord.id
        : undefined
  if (!projectId) return result
  const origin = resolvePublicOrigin(request)
  return {
    ...resultRecord,
    projectId,
    projectUrl: `${origin}/p/${projectId}`,
    embedUrl: `${origin}/embed/${projectId}`,
  }
}

export async function handleMcpPost(request: Request): Promise<Response> {
  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return jsonResponse(jsonRpcError(null, -32700, 'Invalid JSON request body.'), 400)
  }

  let rpcId: string | number | null | undefined
  let requiredScope: PatScope = 'read'
  try {
    const rpc = jsonRpcRequestSchema.parse(rawBody)
    rpcId = rpc.id
    const params = rpc.params ?? {}
    const protocolVersion = negotiateProtocolVersion(
      params.protocolVersion ?? request.headers.get('mcp-protocol-version'),
    )

    if (rpc.method.startsWith('notifications/')) {
      await verifyMcpBearer(request, 'read')
      return new Response(null, { status: 202, headers: { ...corsHeaders, 'MCP-Protocol-Version': protocolVersion } })
    }

    if (rpc.method === 'initialize') {
      await verifyMcpBearer(request, 'read')
      return jsonResponse(jsonRpcResult(rpc.id, {
        protocolVersion,
        capabilities: { tools: {}, resources: {}, prompts: {} },
        serverInfo: { name: 'motionslides', version: '1.0.0' },
        instructions: buildMcpArtDirectionPrompt(),
      }), 200, protocolVersion)
    }

    if (rpc.method === 'ping') {
      await verifyMcpBearer(request, 'read')
      return jsonResponse(jsonRpcResult(rpc.id, {}), 200, protocolVersion)
    }

    if (rpc.method === 'tools/list') {
      await verifyMcpBearer(request, 'read')
      return jsonResponse(jsonRpcResult(rpc.id, { tools: listMcpTools() }), 200, protocolVersion)
    }

    if (rpc.method === 'tools/call') {
      const name = typeof params.name === 'string' ? params.name : ''
      const args = params.arguments && typeof params.arguments === 'object'
        ? params.arguments as Record<string, unknown>
        : {}
      const projectId = typeof args.projectId === 'string' ? args.projectId : undefined
      requiredScope = requiredScopeForToolCall(name, args)
      const context = await verifyMcpBearer(request, requiredScope, projectId)
      try {
        const result = enrichProjectLinks(request, name, args, await callMcpTool(context, name, args, request))
        const response: Record<string, unknown> = {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          isError: false,
        }
        if (result && typeof result === 'object' && !Array.isArray(result)) {
          response.structuredContent = result
        }
        return jsonResponse(jsonRpcResult(rpc.id, response), 200, protocolVersion)
      } catch (error) {
        if (error instanceof ExternalAgentError) {
          const errorPayload = { error: error.message, code: error.code, ...error.details }
          return jsonResponse(jsonRpcResult(rpc.id, {
            content: [{ type: 'text', text: JSON.stringify(errorPayload, null, 2) }],
            structuredContent: errorPayload,
            isError: true,
          }), 200, protocolVersion)
        }
        throw error
      }
    }

    if (rpc.method === 'resources/list') {
      await verifyMcpBearer(request, 'read')
      return jsonResponse(jsonRpcResult(rpc.id, { resources: MCP_RESOURCES }), 200, protocolVersion)
    }

    if (rpc.method === 'resources/templates/list') {
      await verifyMcpBearer(request, 'read')
      return jsonResponse(jsonRpcResult(rpc.id, { resourceTemplates: MCP_RESOURCE_TEMPLATES }), 200, protocolVersion)
    }

    if (rpc.method === 'resources/read') {
      const uri = typeof params.uri === 'string' ? params.uri : ''
      const projectId = projectIdFromResourceUri(uri)
      const context = await verifyMcpBearer(request, 'read', projectId)
      const resource = await readMcpResource(context, uri)
      return jsonResponse(jsonRpcResult(rpc.id, { contents: [resource] }), 200, protocolVersion)
    }

    if (rpc.method === 'prompts/list') {
      await verifyMcpBearer(request, 'read')
      return jsonResponse(jsonRpcResult(rpc.id, {
        prompts: [{
          name: 'motionslides-art-direction',
          description: 'MotionSlides workflow and visual-quality guidance.',
          arguments: [
            { name: 'topic', required: false },
            { name: 'audience', required: false },
          ],
        }],
      }), 200, protocolVersion)
    }

    if (rpc.method === 'prompts/get') {
      await verifyMcpBearer(request, 'read')
      if (typeof params.name !== 'string' || !MCP_PROMPT_NAMES.has(params.name)) {
        return jsonResponse(jsonRpcError(rpc.id, -32602, 'Unknown prompt.'), 200, protocolVersion)
      }
      const promptArgs = params.arguments && typeof params.arguments === 'object'
        ? params.arguments as Record<string, unknown>
        : {}
      const text = buildMcpArtDirectionPrompt({
        topic: typeof promptArgs.topic === 'string' ? promptArgs.topic : undefined,
        audience: typeof promptArgs.audience === 'string' ? promptArgs.audience : undefined,
      })
      return jsonResponse(jsonRpcResult(rpc.id, {
        description: 'MotionSlides art direction',
        messages: [{ role: 'user', content: { type: 'text', text } }],
      }), 200, protocolVersion)
    }

    return jsonResponse(jsonRpcError(rpc.id, -32601, `Method not found: ${rpc.method}`), 200, protocolVersion)
  } catch (error: unknown) {
    if (error instanceof PatAuthError) {
      const extraHeaders: Record<string, string> = {}
      if (error.status === 401) {
        extraHeaders['WWW-Authenticate'] = buildWwwAuthenticateHeader(
          request,
          request.headers.has('authorization') ? { error: 'invalid_token' } : undefined,
        )
      } else if (error.status === 403 && error.code === 'PAT_FORBIDDEN') {
        extraHeaders['WWW-Authenticate'] = buildWwwAuthenticateHeader(request, {
          error: 'insufficient_scope',
          scope: requiredScope,
        })
      }
      return jsonResponse(
        jsonRpcError(rpcId, -32001, error.message, { code: error.code }),
        error.status,
        undefined,
        extraHeaders,
      )
    }
    if (error instanceof z.ZodError) {
      return jsonResponse(jsonRpcError(rpcId, -32602, error.message), 200)
    }
    if (isTransientDatabaseError(error)) {
      const databaseCode = getDatabaseErrorCode(error) ?? 'TRANSIENT_DATABASE_ERROR'
      const cfRay = request.headers.get('cf-ray') ?? undefined
      console.error('MCP transient database failure.', { databaseCode, cfRay })
      return jsonResponse(jsonRpcError(
        rpcId,
        -32000,
        'MotionSlides temporarily lost its database connection. Please retry the tool call.',
        { database_code: databaseCode, ...(cfRay ? { cf_ray: cfRay } : {}) },
      ), 200)
    }
    const message = error instanceof Error ? error.message : 'MCP request failed.'
    if (isDatabaseError(error)) {
      const databaseCode = getDatabaseErrorCode(error) ?? 'UNKNOWN_DATABASE_ERROR'
      const cfRay = request.headers.get('cf-ray') ?? undefined
      console.error('MCP database request failed.', { databaseCode, cfRay })
      return jsonResponse(jsonRpcError(
        rpcId,
        -32603,
        'MotionSlides could not complete the database request.',
        { database_code: databaseCode, ...(cfRay ? { cf_ray: cfRay } : {}) },
      ), 200)
    }
    return jsonResponse(jsonRpcError(rpcId, -32602, message), 200)
  }
}

export async function handleMcpGet(request?: Request): Promise<Response> {
  if (request && !request.headers.get('authorization')) {
    return jsonResponse(
      jsonRpcError(null, -32001, 'A valid MotionSlides bearer token is required.', { code: 'PAT_UNAUTHORIZED' }),
      401,
      undefined,
      { 'WWW-Authenticate': buildWwwAuthenticateHeader(request) },
    )
  }
  return new Response('Method Not Allowed', {
    status: 405,
    headers: { ...corsHeaders, Allow: 'GET, POST, DELETE, OPTIONS' },
  })
}

export async function handleMcpDelete(): Promise<Response> {
  return new Response(null, { status: 204, headers: corsHeaders })
}

export async function handleMcpOptions(): Promise<Response> {
  return new Response(null, { status: 204, headers: corsHeaders })
}
