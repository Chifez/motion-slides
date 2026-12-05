import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Project } from '@motionslides/shared'

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(),
  insertValues: vi.fn(),
  updateSet: vi.fn(),
  updateReturning: vi.fn(),
  transaction: vi.fn(),
  applyAgentTool: vi.fn(),
}))

vi.mock('@/lib/db', () => {
  const transactionDb = {
    insert: vi.fn(() => ({ values: mocks.insertValues })),
    update: vi.fn(() => ({
      set: (value: unknown) => {
        mocks.updateSet(value)
        return { where: () => ({ returning: mocks.updateReturning }) }
      },
    })),
  }
  const db = {
    query: { projects: { findFirst: mocks.findFirst } },
    insert: vi.fn(() => ({ values: mocks.insertValues })),
    transaction: mocks.transaction,
  }
  mocks.transaction.mockImplementation(async (callback: (transaction: typeof transactionDb) => unknown) => callback(transactionDb))
  return {
    db,
    withDbRetry: (operation: () => Promise<unknown>) => operation(),
  }
})

vi.mock('@/lib/agent/tools', () => ({
  agentToolSchemas: { addSlide: {}, getProjectContext: {}, startPresentationMode: {} },
  applyAgentTool: mocks.applyAgentTool,
}))

import { applyExternalAgentOperations, ExternalAgentError } from './server-runner'

const row = {
  id: 'project-1',
  ownerId: 'user-1',
  name: 'Deck',
  description: '',
  slides: [{ id: 'slide-1', name: 'Slide 1', elements: [], background: '#0b0c16' }],
  transitions: [],
  prototypeLayout: {},
  playbackSettings: {},
  captions: [],
  shareKey: 'share',
  visibility: 'private',
  createdAt: 1,
  updatedAt: 10,
  revision: 4,
  forkedFromId: null,
  headCommitId: null,
}

function mutatedProject(): Project {
  return {
    ...row,
    name: 'Renamed Deck',
    description: 'Updated description',
    slides: [...row.slides, { id: 'slide-2', name: 'Slide 2', elements: [], background: '#0b0c16' }],
    playbackSettings: { autoplay: true },
    captions: [{ id: 'cap-1', text: 'Intro', startTime: 0, endTime: 3 }],
    visibility: 'private',
    synced: false,
  } as unknown as Project
}

describe('external agent server runner', () => {
  it('does not combine a clarification with mutations', async () => {
    await expect(applyExternalAgentOperations({ projectId: row.id, userId: row.ownerId, actorName: 'Agent', mode: 'write', operations: [
      { tool: 'requestDesignInput', args: { question: 'Direction?', options: ['Light', 'Dark'] } },
      { tool: 'addSlide', args: { name: 'Premature' } },
    ] })).rejects.toMatchObject({ code: 'TOOL_FAILED' })
    expect(mocks.applyAgentTool).not.toHaveBeenCalled()
    expect(mocks.transaction).not.toHaveBeenCalled()
  })
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.findFirst.mockResolvedValue({ ...row })
    mocks.insertValues.mockResolvedValue(undefined)
    mocks.updateReturning.mockResolvedValue([{ revision: 5, updatedAt: 20 }])
  })

  it('rejects a stale expected revision before running tools', async () => {
    await expect(applyExternalAgentOperations({
      projectId: row.id,
      userId: row.ownerId,
      actorName: 'Agent (test)',
      mode: 'write',
      operations: [],
      expectedRevision: 3,
    })).rejects.toMatchObject({ code: 'REVISION_CONFLICT' } satisfies Partial<ExternalAgentError>)
    expect(mocks.applyAgentTool).not.toHaveBeenCalled()
  })

  it('stores proposals without updating the project row', async () => {
    mocks.applyAgentTool.mockResolvedValue({
      project: mutatedProject(),
      activeSlideIndex: 0,
      result: { success: true },
      effects: [],
      uiPatch: {},
      snapshotRequested: true,
    })
    const result = await applyExternalAgentOperations({
      projectId: row.id,
      userId: row.ownerId,
      actorName: 'Agent (test)',
      mode: 'propose',
      operations: [{ tool: 'addSlide' as never, args: {} }],
    })
    expect(result).toMatchObject({ mode: 'propose', baseRevision: 4, mutated: true })
    expect(mocks.insertValues).toHaveBeenCalledTimes(1)
    expect(mocks.transaction).not.toHaveBeenCalled()
  })

  it('creates a baseline and agent commit, then atomically increments revision', async () => {
    mocks.applyAgentTool.mockResolvedValue({
      project: mutatedProject(),
      activeSlideIndex: 1,
      result: { success: true },
      effects: [{ type: 'commitLocally', message: 'Add slide', timing: 'before-commit' }],
      uiPatch: {},
      snapshotRequested: true,
    })
    const result = await applyExternalAgentOperations({
      projectId: row.id,
      userId: row.ownerId,
      actorName: 'Agent (test)',
      mode: 'write',
      operations: [{ tool: 'addSlide' as never, args: {} }],
    })
    expect(result).toMatchObject({ mode: 'write', revision: 5, mutated: true })
    expect(mocks.insertValues).toHaveBeenCalledTimes(2)
    expect(mocks.updateSet).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Renamed Deck',
      description: 'Updated description',
      playbackSettings: { autoplay: true },
      captions: [{ id: 'cap-1', text: 'Intro', startTime: 0, endTime: 3 }],
      revision: 5,
    }))
  })

  it('does not start persistence when any operation fails', async () => {
    mocks.applyAgentTool.mockResolvedValue({
      project: row,
      activeSlideIndex: 0,
      result: { success: false, error: 'bad input' },
      effects: [],
      uiPatch: {},
      snapshotRequested: false,
    })
    await expect(applyExternalAgentOperations({
      projectId: row.id,
      userId: row.ownerId,
      actorName: 'Agent (test)',
      mode: 'write',
      operations: [{ tool: 'addSlide' as never, args: {} }],
    })).rejects.toMatchObject({ code: 'TOOL_FAILED' } satisfies Partial<ExternalAgentError>)
    expect(mocks.transaction).not.toHaveBeenCalled()
    expect(mocks.insertValues).not.toHaveBeenCalled()
  })
})
