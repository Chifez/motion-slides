import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { Project } from '@motionslides/shared'

const mocks = vi.hoisted(() => ({
  listRemoteProjectsAction: vi.fn(),
  syncProjectsAction: vi.fn(),
  getRemoteProjectAction: vi.fn(),
}))

vi.mock('@/lib/actions/project', () => ({
  listRemoteProjectsAction: mocks.listRemoteProjectsAction,
  syncProjectsAction: mocks.syncProjectsAction,
  getRemoteProjectAction: mocks.getRemoteProjectAction,
}))

import { createAuthSlice, projectContentMatches } from './auth-slice'
import type { EditorState } from '../editor-store'

function project(overrides: Partial<Project> = {}): Project {
  return {
    id: 'p1', name: 'Deck', description: '', slides: [{ id: 's1', name: 'Slide 1', elements: [], background: '#000' }],
    transitions: [], prototypeLayout: {}, createdAt: 1, updatedAt: 2, synced: false, shareKey: 'k', visibility: 'private',
    ...overrides,
  } as Project
}

function createTestStore(initialProjects: Project[]) {
  let state = {
    projects: initialProjects,
    localAuthorId: 'local-1',
  } as unknown as EditorState
  const set = (partial: Partial<EditorState> | ((s: EditorState) => Partial<EditorState>)) => {
    const patch = typeof partial === 'function' ? partial(state) : partial
    state = { ...state, ...patch }
  }
  const get = () => state
  const slice = createAuthSlice(set as never, get as never, {} as never)
  state = {
    ...state,
    ...slice,
    user: { id: 'u1', name: 'Tester', email: 't@example.com' },
  }
  return { get }
}

describe('projectContentMatches', () => {
  it('treats JSONB key reordering as identical content (lost-response self-heal)', () => {
    const local = project()
    const remote = project({ slides: [{ background: '#000', elements: [], name: 'Slide 1', id: 's1' }] as Project['slides'], revision: 5, synced: true })
    expect(projectContentMatches(local, remote)).toBe(true)
  })

  it('detects genuine divergence', () => {
    expect(projectContentMatches(project(), project({ name: 'Renamed' }))).toBe(false)
    expect(projectContentMatches(project(), project({ slides: [] }))).toBe(false)
  })
})

describe('sync conflict tracking and resolution', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('records named syncConflicts and clears them via accept-remote', async () => {
    const local = project({ id: 'p1', name: 'Local Deck', revision: 1, updatedAt: 100, synced: false })
    const remote = project({ id: 'p1', name: 'Server Deck', revision: 3, updatedAt: 300, synced: true })
    mocks.listRemoteProjectsAction.mockResolvedValue([remote])
    mocks.syncProjectsAction.mockResolvedValue({
      success: false,
      count: 0,
      synced: [],
      conflicts: [{ id: 'p1', serverRevision: 3, serverUpdatedAt: 300, headCommitId: null }],
      errors: [],
    })

    const { get } = createTestStore([local])
    await get().syncProjects()

    expect(get().syncConflicts).toHaveLength(1)
    expect(get().syncConflicts[0].name).toBe('Local Deck')
    expect(get().syncError).toContain('Local Deck')

    await get().resolveSyncConflict('p1', 'accept-remote')

    expect(get().syncConflicts).toHaveLength(0)
    expect(get().syncError).toBeNull()
    expect(get().projects[0].name).toBe('Server Deck')
    expect(get().projects[0].synced).toBe(true)
  })

  it('pushes local edits on top of serverRevision via keep-local', async () => {
    const local = project({ id: 'p1', name: 'Local Deck', revision: 1, updatedAt: 100, synced: false })
    const remote = project({ id: 'p1', name: 'Server Deck', revision: 3, updatedAt: 300, synced: true })
    mocks.listRemoteProjectsAction.mockResolvedValue([remote])
    mocks.syncProjectsAction
      .mockResolvedValueOnce({
        success: false,
        count: 0,
        synced: [],
        conflicts: [{ id: 'p1', serverRevision: 3, serverUpdatedAt: 300, headCommitId: null }],
        errors: [],
      })
      .mockResolvedValueOnce({
        success: true,
        count: 1,
        synced: [{ id: 'p1', revision: 4, updatedAt: 301 }],
        conflicts: [],
        errors: [],
      })

    const { get } = createTestStore([local])
    await get().syncProjects()
    await get().resolveSyncConflict('p1', 'keep-local')

    expect(mocks.syncProjectsAction).toHaveBeenLastCalledWith({
      data: [expect.objectContaining({ id: 'p1', name: 'Local Deck', baseRevision: 3, revision: 3 })],
    })
    expect(get().syncConflicts).toHaveLength(0)
    expect(get().syncError).toBeNull()
    expect(get().projects[0].revision).toBe(4)
    expect(get().projects[0].synced).toBe(true)
  })
})
