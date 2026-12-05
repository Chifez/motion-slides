import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PatAuthError, hasRequiredScope, isPatProjectAllowed, type PatScope, type VerifiedPatContext } from '@/lib/auth-pat'
import { ExternalAgentError } from '@/lib/agent/server-runner'

const mocks = vi.hoisted(() => ({
  authContext: null as VerifiedPatContext | null,
  findManyProjects: vi.fn(),
  applyExternalAgentOperations: vi.fn(),
  readMcpResource: vi.fn(),
}))

vi.mock('@/lib/mcp/oauth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/mcp/oauth')>()
  return {
    ...actual,
    verifyMcpBearer: vi.fn(async (request: Request, requiredScope: PatScope, targetProjectId?: string) => {
      const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
      if (!token || (!token.startsWith('ms_pat_') && !token.startsWith('ms_oauth_'))) {
        throw new PatAuthError('PAT_UNAUTHORIZED', 401, 'A valid MotionSlides bearer token is required.')
      }
      const ctx = mocks.authContext
      if (!ctx) {
        throw new PatAuthError('PAT_UNAUTHORIZED', 401, 'Invalid bearer token.')
      }
      if (!hasRequiredScope(ctx.scopes, requiredScope)) {
        throw new PatAuthError('PAT_FORBIDDEN', 403, `This token does not grant ${requiredScope} access.`)
      }
      if (targetProjectId && !isPatProjectAllowed(ctx.projectIds, targetProjectId)) {
        throw new PatAuthError('PAT_PROJECT_FORBIDDEN', 403, 'This token cannot access the requested project.')
      }
      return ctx
    }),
  }
})

vi.mock('@/lib/db', () => ({
  withDbRetry: (operation: () => Promise<unknown>) => operation(),
  db: {
    query: {
      projects: {
        findMany: mocks.findManyProjects,
      },
    },
    transaction: vi.fn(),
  },
}))

vi.mock('@/lib/agent/server-runner', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/agent/server-runner')>()
  return {
    ...actual,
    applyExternalAgentOperations: mocks.applyExternalAgentOperations,
  }
})

vi.mock('@/lib/mcp/resources', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/mcp/resources')>()
  return {
    ...actual,
    readMcpResource: mocks.readMcpResource,
  }
})

import { handleMcpDelete, handleMcpGet, handleMcpOptions, handleMcpPost } from './handler'
import { jsonRpcRequestSchema, negotiateProtocolVersion } from './protocol'
import { listMcpTools, requiredScopeForToolCall } from './tool-registry'

function postMcp(body: unknown, headers: Record<string, string> = {}) {
  const rawBody = typeof body === 'string' ? body : JSON.stringify(body)
  return handleMcpPost(new Request('http://localhost/api/mcp', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ms_pat_testtoken',
      'Content-Type': 'application/json',
      ...headers,
    },
    body: rawBody,
  }))
}

describe('MCP protocol registry and handler', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.authContext = {
      apiKeyId: 'key-1',
      keyName: 'Test Agent',
      userId: 'user-1',
      scopes: ['read', 'propose', 'write'],
      projectIds: null,
    }
    mocks.findManyProjects.mockResolvedValue([
      {
        id: 'proj-1',
        name: 'Product Pitch',
        revision: 3,
        updatedAt: 1000,
        slides: [{ id: 's1', name: 'Slide 1', elements: [], background: '#0b0c16' }],
      },
    ])
    mocks.applyExternalAgentOperations.mockResolvedValue({
      mode: 'write',
      revision: 4,
      mutated: true,
      results: [
        { tool: 'addSlide', result: { success: true } },
        { tool: 'auditPresentationQuality', result: { success: true, data: { issues: [] } } },
      ],
    })
    mocks.readMcpResource.mockResolvedValue({
      uri: 'motionslides://projects/proj-1/outline',
      mimeType: 'application/json',
      text: JSON.stringify({ id: 'proj-1' }),
    })
  })

  it('parses JSON-RPC requests and negotiates supported protocol versions', () => {
    expect(jsonRpcRequestSchema.parse({ jsonrpc: '2.0', id: 1, method: 'initialize' }).method).toBe('initialize')
    expect(negotiateProtocolVersion('2024-11-05')).toBe('2024-11-05')
    expect(negotiateProtocolVersion('unknown')).toBe('2025-03-26')
  })

  it('exposes clean tool schemas without presentation mode or deliveryMode on read-only tools', () => {
    const tools = listMcpTools()
    const names = tools.map(tool => tool.name)
    expect(names).toContain('list_projects')
    expect(names).toContain('create_project')
    expect(names).toContain('batch_operations')
    expect(names).toContain('getProjectContext')
    expect(names).not.toContain('startPresentationMode')
    expect(names).toContain('composeDeck')
    for (const name of ['getDesignGuidance', 'requestDesignInput']) {
      expect(names).toContain(name)
      const schema = tools.find(tool => tool.name === name)!.inputSchema as { properties: Record<string, unknown> }
      expect(schema.properties).not.toHaveProperty('deliveryMode')
      expect(requiredScopeForToolCall(name, {})).toBe('read')
    }
    expect(requiredScopeForToolCall('composeDeck', { deliveryMode: 'write' })).toBe('write')
    expect(requiredScopeForToolCall('composeDeck', { deliveryMode: 'propose' })).toBe('propose')

    const readTool = tools.find(tool => tool.name === 'getProjectContext')
    const writeTool = tools.find(tool => tool.name === 'addSlide')
    const auditTool = tools.find(tool => tool.name === 'auditPresentationQuality')
    const readProps = (readTool?.inputSchema as { properties: Record<string, unknown> }).properties
    const writeProps = (writeTool?.inputSchema as { properties: Record<string, unknown> }).properties
    const auditProps = (auditTool?.inputSchema as { properties: Record<string, unknown> }).properties

    expect(readProps).toHaveProperty('projectId')
    expect(readProps).toHaveProperty('activeSlideIndex')
    expect(readProps).not.toHaveProperty('deliveryMode')
    expect(writeProps).toHaveProperty('deliveryMode')
    expect(writeProps).toHaveProperty('expectedRevision')
    expect(auditProps).toHaveProperty('deliveryMode')
  })

  it('handles initialize, notifications, WWW-Authenticate challenges, GET/DELETE/OPTIONS, and malformed JSON', async () => {
    const unauthPost = await handleMcpPost(new Request('http://localhost/api/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'initialize' }),
    }))
    expect(unauthPost.status).toBe(401)
    expect(unauthPost.headers.get('WWW-Authenticate')).toContain('resource_metadata="http://localhost/.well-known/oauth-protected-resource/api/mcp"')
    expect(unauthPost.headers.get('WWW-Authenticate')).not.toContain('error="invalid_token"')

    mocks.authContext = null
    const invalidTokenPost = await postMcp({ jsonrpc: '2.0', id: 0, method: 'initialize' })
    expect(invalidTokenPost.status).toBe(401)
    expect(invalidTokenPost.headers.get('WWW-Authenticate')).toContain('error="invalid_token"')
    mocks.authContext = {
      apiKeyId: 'key-1',
      keyName: 'Test Agent',
      userId: 'user-1',
      scopes: ['read', 'propose', 'write'],
      projectIds: null,
    }

    const unauthGet = await handleMcpGet(new Request('http://localhost/api/mcp', { method: 'GET' }))
    expect(unauthGet.status).toBe(401)
    expect(unauthGet.headers.get('WWW-Authenticate')).toContain('resource_metadata=')

    const initRes = await postMcp({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26' },
    })
    expect(initRes.status).toBe(200)
    expect(initRes.headers.get('MCP-Protocol-Version')).toBe('2025-03-26')
    const initBody = await initRes.json()
    expect(initBody.result.serverInfo.name).toBe('motionslides')
    expect(initBody.result.instructions).toContain('Keynote-Grade Composition Rules')
    expect(initBody.result.instructions).toContain('60–30–10')

    const notifRes = await postMcp({ jsonrpc: '2.0', method: 'notifications/cancelled', params: {} })
    expect(notifRes.status).toBe(202)

    const badJsonRes = await postMcp('{invalid json')
    expect(badJsonRes.status).toBe(400)
    const badJsonBody = await badJsonRes.json()
    expect(badJsonBody.error.code).toBe(-32700)

    const getRes = await handleMcpGet(new Request('http://localhost/api/mcp', {
      method: 'GET',
      headers: { Authorization: 'Bearer ms_pat_testtoken' },
    }))
    expect(getRes.status).toBe(405)

    const delRes = await handleMcpDelete()
    expect(delRes.status).toBe(204)

    const optRes = await handleMcpOptions()
    expect(optRes.status).toBe(204)
    expect(optRes.headers.get('Access-Control-Allow-Headers')).toContain('MCP-Session-Id')
    expect(optRes.headers.get('Access-Control-Expose-Headers')).toContain('WWW-Authenticate')
  })

  it('returns structured object for list_projects and validates + strips audit from batch_operations', async () => {
    const listRes = await postMcp({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'list_projects', arguments: {} },
    })
    expect(listRes.status).toBe(200)
    const listBody = await listRes.json()
    expect(listBody.result.structuredContent).toEqual({
      projects: [{ id: 'proj-1', name: 'Product Pitch', revision: 3, updatedAt: 1000, slideCount: 1 }],
    })

    const invalidBatchRes = await postMcp({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'batch_operations',
        arguments: {
          projectId: 'proj-1',
          operations: [{ tool: 'addSlide', args: { targetIndex: 'invalid-index' } }],
        },
      },
    })
    const invalidBatchBody = await invalidBatchRes.json()
    expect(invalidBatchBody.error.code).toBe(-32602)
    expect(mocks.applyExternalAgentOperations).not.toHaveBeenCalled()

    const batchRes = await postMcp({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'batch_operations',
        arguments: {
          projectId: 'proj-1',
          activeSlideIndex: 0,
          expectedRevision: 3,
          operations: [{ tool: 'addSlide', args: { name: 'Metrics' } }],
        },
      },
    })
    const batchBody = await batchRes.json()
    expect(batchBody.result.isError).toBe(false)
    expect(batchBody.result.structuredContent.results).toHaveLength(1)
    expect(batchBody.result.structuredContent.audit).toEqual({ issues: [] })
    expect(batchBody.result.structuredContent).toMatchObject({
      projectId: 'proj-1',
      projectUrl: 'http://localhost/p/proj-1',
      embedUrl: 'http://localhost/embed/proj-1',
    })
    expect(mocks.applyExternalAgentOperations).toHaveBeenCalledWith(expect.objectContaining({
      projectId: 'proj-1',
      activeSlideIndex: 0,
      expectedRevision: 3,
    }))
  })

  it('does not expose database queries or parameters in MCP errors', async () => {
    const queryError = new Error('Failed query: select accessTokenHash params: secret-hash') as Error & { cause?: unknown }
    queryError.cause = { code: 'CONNECTION_ENDED', message: 'write CONNECTION_ENDED' }
    mocks.findManyProjects.mockRejectedValueOnce(queryError)

    const response = await postMcp({
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: { name: 'list_projects', arguments: {} },
    }, { 'cf-ray': 'ray-transient-1' })
    const body = await response.json()

    expect(body.error).toMatchObject({
      code: -32000,
      data: { database_code: 'CONNECTION_ENDED', cf_ray: 'ray-transient-1' },
    })
    expect(body.error.message).toContain('temporarily lost its database connection')
    expect(JSON.stringify(body)).not.toContain('secret-hash')
    expect(JSON.stringify(body)).not.toContain('select accessTokenHash')
  })

  it('returns a safe database code with -32603 for non-transient query and Postgres errors', async () => {
    const queryError = new Error('Failed query: select accessTokenHash params: secret-hash') as Error & { cause?: unknown }
    queryError.cause = { code: '53300', message: 'remaining connection slots are reserved' }
    mocks.findManyProjects.mockRejectedValueOnce(queryError)

    const response = await postMcp({
      jsonrpc: '2.0',
      id: 10,
      method: 'tools/call',
      params: { name: 'list_projects', arguments: {} },
    })
    const body = await response.json()

    expect(body.error).toMatchObject({
      code: -32603,
      message: 'MotionSlides could not complete the database request.',
      data: { database_code: '53300' },
    })
    expect(JSON.stringify(body)).not.toContain('secret-hash')
    expect(JSON.stringify(body)).not.toContain('select accessTokenHash')

    const rawPgError = Object.assign(new Error('secret column value'), { name: 'PostgresError', code: '23505' })
    mocks.findManyProjects.mockRejectedValueOnce(rawPgError)
    const rawPgRes = await postMcp({
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: { name: 'list_projects', arguments: {} },
    })
    const rawPgBody = await rawPgRes.json()
    expect(rawPgBody.error).toMatchObject({
      code: -32603,
      message: 'MotionSlides could not complete the database request.',
      data: { database_code: '23505' },
    })
    expect(JSON.stringify(rawPgBody)).not.toContain('secret column value')
  })

  it('returns an empty list when projectIds allowlist is an empty array', async () => {
    mocks.authContext = {
      apiKeyId: 'key-empty',
      keyName: 'Empty Scope',
      userId: 'user-1',
      scopes: ['read'],
      projectIds: [],
    }
    const res = await postMcp({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: { name: 'list_projects', arguments: {} },
    })
    const body = await res.json()
    expect(body.result.structuredContent).toEqual({ projects: [] })
    expect(mocks.findManyProjects).not.toHaveBeenCalled()
  })

  it('enforces PAT/OAuth scopes/allowlists with WWW-Authenticate and surfaces REVISION_CONFLICT as MCP isError', async () => {
    mocks.authContext = {
      apiKeyId: 'key-read',
      keyName: 'Read Only',
      userId: 'user-1',
      scopes: ['read'],
      projectIds: null,
    }
    const deniedWriteRes = await postMcp({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'addSlide', arguments: { projectId: 'proj-1', name: 'Nope' } },
    })
    expect(deniedWriteRes.status).toBe(403)
    expect(deniedWriteRes.headers.get('WWW-Authenticate')).toContain('error="insufficient_scope"')
    expect(deniedWriteRes.headers.get('WWW-Authenticate')).toContain('scope="propose"')
    const deniedWriteBody = await deniedWriteRes.json()
    expect(deniedWriteBody.error.data.code).toBe('PAT_FORBIDDEN')

    mocks.authContext = {
      apiKeyId: 'key-scoped',
      keyName: 'Project Scoped',
      userId: 'user-1',
      scopes: ['read', 'propose', 'write'],
      projectIds: ['proj-1'],
    }
    const deniedCreateRes = await postMcp({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: { name: 'create_project', arguments: { name: 'Forbidden Deck' } },
    })
    expect(deniedCreateRes.status).toBe(403)
    const deniedCreateBody = await deniedCreateRes.json()
    expect(deniedCreateBody.error.data.code).toBe('PAT_PROJECT_FORBIDDEN')

    mocks.authContext = {
      apiKeyId: 'key-write',
      keyName: 'Writer',
      userId: 'user-1',
      scopes: ['read', 'propose', 'write'],
      projectIds: null,
    }
    mocks.applyExternalAgentOperations.mockRejectedValueOnce(new ExternalAgentError('REVISION_CONFLICT', 'The project revision changed.', {
      expectedRevision: 3,
      actualRevision: 4,
    }))
    const conflictRes = await postMcp({
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: { name: 'addSlide', arguments: { projectId: 'proj-1', expectedRevision: 3 } },
    })
    expect(conflictRes.status).toBe(200)
    const conflictBody = await conflictRes.json()
    expect(conflictBody.result.isError).toBe(true)
    expect(conflictBody.result.structuredContent).toEqual({
      error: 'The project revision changed.',
      code: 'REVISION_CONFLICT',
      expectedRevision: 3,
      actualRevision: 4,
    })
  })

  it('serves resources and both prompt name aliases', async () => {
    const resourceRes = await postMcp({
      jsonrpc: '2.0',
      id: 8,
      method: 'resources/read',
      params: { uri: 'motionslides://projects/proj-1/outline' },
    })
    const resourceBody = await resourceRes.json()
    expect(resourceBody.result.contents[0].uri).toBe('motionslides://projects/proj-1/outline')

    const promptsListRes = await postMcp({ jsonrpc: '2.0', id: 9, method: 'prompts/list' })
    const promptsListBody = await promptsListRes.json()
    expect(promptsListBody.result.prompts[0].name).toBe('motionslides-art-direction')

    const hyphenPromptRes = await postMcp({
      jsonrpc: '2.0',
      id: 10,
      method: 'prompts/get',
      params: { name: 'motionslides-art-direction', arguments: { topic: 'Architecture' } },
    })
    const underscorePromptRes = await postMcp({
      jsonrpc: '2.0',
      id: 11,
      method: 'prompts/get',
      params: { name: 'motionslides_art_direction', arguments: { audience: 'Engineers' } },
    })
    const hyphenBody = await hyphenPromptRes.json()
    const underscoreBody = await underscorePromptRes.json()
    expect(hyphenBody.result.messages[0].content.text).toContain('Visual-evidence rule')
    expect(hyphenBody.result.messages[0].content.text).toContain('Topic: Architecture')
    expect(underscoreBody.result.messages[0].content.text).toContain('Audience: Engineers')
  })
})
