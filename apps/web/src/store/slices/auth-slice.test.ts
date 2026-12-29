import { describe, expect, it } from 'vitest'
import type { Project } from '@motionslides/shared'
import { projectContentMatches } from './auth-slice'

function project(overrides: Partial<Project> = {}): Project {
  return {
    id: 'p1', name: 'Deck', description: '', slides: [{ id: 's1', name: 'Slide 1', elements: [], background: '#000' }],
    transitions: [], prototypeLayout: {}, createdAt: 1, updatedAt: 2, synced: false, shareKey: 'k', visibility: 'private',
    ...overrides,
  } as Project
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
