import { describe, it, expect, beforeEach } from 'vitest'
import { useEditorStore } from '../../../store/editor-store'
import { agentToolSchemas } from '../tools'
import { executeAgentTool } from '../execute-in-editor'
import type { CodeContent, LineContent, TableContent } from '@motionslides/shared'

describe('Milestone 1 Agent Tools — Tables, Directional Flow & Code Focus', () => {
  beforeEach(() => {
    useEditorStore.setState({
      activeProjectId: 'proj-m1',
      activeSlideIndex: 0,
      snapshots: {},
      snapshotIds: [],
      projects: [
        {
          id: 'proj-m1',
          name: 'Milestone 1 Test Deck',
          description: 'Testing tables, flow, and code focus',
          slides: [
            {
              id: 'slide-1',
              name: 'Slide 1',
              background: '#0b0c16',
              elements: [
                {
                  id: 'svc-api',
                  type: 'shape',
                  position: { x: 80, y: 200 },
                  size: { width: 140, height: 80 },
                  rotation: 0,
                  opacity: 1,
                  zIndex: 10,
                  content: {
                    shapeType: 'server',
                    label: 'API Gateway',
                    fill: 'rgba(59,130,246,0.15)',
                    stroke: '#3b82f6',
                  },
                },
              ],
            },
          ],
          transitions: [],
          prototypeLayout: {},
          createdAt: Date.now(),
          updatedAt: Date.now(),
          synced: true,
          shareKey: 'm1-test',
          visibility: 'private',
        },
      ],
    })
  })

  it('registers Milestone 1 tools in schema registry', () => {
    expect(agentToolSchemas.addTableElement).toBeDefined()
    expect(agentToolSchemas.updateTableElement).toBeDefined()
    expect(agentToolSchemas.createCodeWalkthrough).toBeDefined()
    expect(agentToolSchemas.setLineFlow).toBeDefined()
  })

  it('adds a table, attaches an animated connector to a row port, and recalculates on row reorder', async () => {
    const addRes = await executeAgentTool('addTableElement', {
      title: 'SLA Tiers',
      subtitle: 'Production',
      x: 420,
      y: 160,
      width: 720,
      height: 276,
      columns: [
        { id: 'tier', header: 'Tier', align: 'left' },
        { id: 'latency', header: 'Latency', align: 'right' },
        { id: 'status', header: 'Status', align: 'center' },
      ],
      rows: [
        { id: 'row-edge', cells: { tier: 'Edge', latency: '14ms', status: { text: 'Healthy', badge: 'Healthy', tone: 'success' } } },
        { id: 'row-core', cells: ['Core', '42ms', { text: 'Active', badge: 'Active', tone: 'info' }] },
      ],
    })

    expect(addRes.success).toBe(true)
    expect(addRes.rowIds).toEqual(['row-edge', 'row-core'])

    const tableId = addRes.elementId as string

    const lineRes = await executeAgentTool('addLineElement', {
      fromElementId: 'svc-api',
      toElementId: tableId,
      fromPort: 'right',
      toPort: 'row:row-core:left',
      flowAnimation: 'dash-and-packet',
      flowSpeed: 'fast',
      label: 'Routes to core',
    })

    expect(lineRes.success).toBe(true)
    const lineId = lineRes.elementId as string

    const slideBeforeReorder = useEditorStore.getState().activeProject()!.slides[0]
    const lineBefore = slideBeforeReorder.elements.find((e) => e.id === lineId)!
    const lcBefore = lineBefore.content as LineContent
    expect(lcBefore.flowAnimation).toBe('dash-and-packet')
    expect(lcBefore.flowSpeed).toBe('fast')
    expect(lcBefore.endConnection).toEqual({ elementId: tableId, handleId: 'row:row-core:left' })
    const endYBefore = lineBefore.position.y + lcBefore.y2 * lineBefore.size.height

    // Reorder rows so row-core moves above row-edge and spotlight row-core
    const updateRes = await executeAgentTool('updateTableElement', {
      elementId: tableId,
      highlightRowIds: ['row-core'],
      rows: [
        { id: 'row-core', cells: ['Core', '42ms', { text: 'Active', badge: 'Active', tone: 'info' }] },
        { id: 'row-edge', cells: ['Edge', '14ms', { text: 'Healthy', badge: 'Healthy', tone: 'success' }] },
      ],
    })

    expect(updateRes.success).toBe(true)
    const slideAfter = useEditorStore.getState().activeProject()!.slides[0]
    const tableAfter = slideAfter.elements.find((e) => e.id === tableId)!
    expect((tableAfter.content as TableContent).highlightRowIds).toEqual(['row-core'])

    const lineAfter = slideAfter.elements.find((e) => e.id === lineId)!
    const lcAfter = lineAfter.content as LineContent
    const endYAfter = lineAfter.position.y + lcAfter.y2 * lineAfter.size.height
    expect(endYAfter).toBeLessThan(endYBefore)
    expect(useEditorStore.getState().snapshotIds.length).toBeGreaterThanOrEqual(3)
  })

  it('configures directional flow via setLineFlow and choreographFlow', async () => {
    const shape2Res = await executeAgentTool('addShapeElement', {
      id: 'svc-db',
      shapeType: 'database',
      label: 'Primary DB',
      x: 420,
      y: 200,
    })
    expect(shape2Res.success).toBe(true)

    const lineRes = await executeAgentTool('addLineElement', {
      fromElementId: 'svc-api',
      toElementId: 'svc-db',
      style: 'dashed',
    })
    expect(lineRes.success).toBe(true)

    const flowRes = await executeAgentTool('setLineFlow', {
      flowAnimation: 'packet',
      flowSpeed: 'slow',
    })
    expect(flowRes.success).toBe(true)

    let lineEl = useEditorStore
      .getState()
      .activeProject()!
      .slides[0].elements.find((e) => e.id === lineRes.elementId)!
    expect((lineEl.content as LineContent).flowAnimation).toBe('packet')
    expect((lineEl.content as LineContent).flowSpeed).toBe('slow')

    const choreoRes = await executeAgentTool('choreographFlow', {
      flowSequence: ['svc-api', 'svc-db'],
      flowAnimation: 'forward',
      flowSpeed: 'fast',
    })
    expect(choreoRes.success).toBe(true)

    lineEl = useEditorStore
      .getState()
      .activeProject()!
      .slides[0].elements.find((e) => e.id === lineRes.elementId)!
    expect((lineEl.content as LineContent).flowAnimation).toBe('forward')
    expect((lineEl.content as LineContent).flowSpeed).toBe('fast')
  })

  it('supports code focus lines/diff tones and creates Magic Move code walkthroughs', async () => {
    const codeRes = await executeAgentTool('addCodeElement', {
      id: 'auth-snippet',
      title: 'auth.ts',
      language: 'typescript',
      code: 'line 1\nline 2\nline 3\nline 4',
      highlightLines: [2, 3],
      lineTones: { '4': 'added' },
    })
    expect(codeRes.success).toBe(true)

    const codeEl = useEditorStore
      .getState()
      .activeProject()!
      .slides[0].elements.find((e) => e.id === 'auth-snippet')!
    expect((codeEl.content as CodeContent).highlightLines).toEqual([2, 3])
    expect((codeEl.content as CodeContent).lineTones).toEqual({ 4: 'added' })

    const updateCodeRes = await executeAgentTool('updateCodeElement', {
      elementId: 'auth-snippet',
      highlightLines: [1, 4],
      dimUnfocusedLines: false,
    })
    expect(updateCodeRes.success).toBe(true)
    const updatedCode = useEditorStore
      .getState()
      .activeProject()!
      .slides[0].elements.find((e) => e.id === 'auth-snippet')!
    expect((updatedCode.content as CodeContent).highlightLines).toEqual([1, 4])
    expect((updatedCode.content as CodeContent).dimUnfocusedLines).toBe(false)

    const walkRes = await executeAgentTool('createCodeWalkthrough', {
      title: 'Token Verification',
      fileName: 'verify.ts',
      language: 'typescript',
      baseCode: 'const hdr = req.headers.authorization\nconst token = hdr?.slice(7)\nreturn verifyJwt(token)',
      steps: [
        { slideTitle: 'Step 1: Read Header', highlightLines: [1], caption: 'Extract auth header' },
        { slideTitle: 'Step 2: Parse & Verify', highlightLines: [2, 3], lineTones: { '3': 'added' } },
      ],
    })

    expect(walkRes.success).toBe(true)
    expect(walkRes.slideCount).toBe(2)

    const project = useEditorStore.getState().activeProject()!
    expect(project.slides).toHaveLength(3)
    const s1Code = project.slides[1].elements.find((e) => e.type === 'code')!
    const s2Code = project.slides[2].elements.find((e) => e.type === 'code')!
    expect(s1Code.id).toBe(walkRes.codeElementId)
    expect(s2Code.id).toBe(walkRes.codeElementId)
    expect((s1Code.content as CodeContent).highlightLines).toEqual([1])
    expect((s2Code.content as CodeContent).highlightLines).toEqual([2, 3])
    expect((s2Code.content as CodeContent).lineTones).toEqual({ 3: 'added' })
    expect(project.transitions.some((t) => t.animation === 'magic-move')).toBe(true)
  })

  it('synthesizes decks containing comparison tables and animated flow edges', async () => {
    const res = await executeAgentTool('synthesizeDeckFromDocument', {
      documentTitle: 'Edge Architecture & SLA',
      slides: [
        {
          name: 'Flow Overview',
          intent: 'architecture',
          nodes: [
            { id: 'client', shapeType: 'client', label: 'Client' },
            { id: 'edge', shapeType: 'server', label: 'Edge Worker' },
          ],
          edges: [
            { from: 'client', to: 'edge', label: 'HTTPS', style: 'dashed', flowAnimation: 'forward', flowSpeed: 'fast' },
          ],
        },
        {
          name: 'Region Comparison',
          intent: 'comparison',
          tables: [
            {
              id: 'sla-table',
              title: 'Region Latency',
              columns: [{ id: 'reg', header: 'Region' }, { id: 'p99', header: 'p99' }],
              rows: [{ id: 'iad', cells: ['us-east', '12ms'] }],
              highlightRowIds: ['iad'],
            },
          ],
        },
      ],
    })

    expect(res.success).toBe(true)
    const project = useEditorStore.getState().activeProject()!
    const line = project.slides[0].elements.find((e) => e.type === 'line')!
    expect((line.content as LineContent).flowAnimation).toBe('forward')
    expect((line.content as LineContent).flowSpeed).toBe('fast')

    const table = project.slides[1].elements.find((e) => e.type === 'table')!
    expect(table.id).toBe('sla-table')
    expect((table.content as TableContent).highlightRowIds).toEqual(['iad'])
  })
})
