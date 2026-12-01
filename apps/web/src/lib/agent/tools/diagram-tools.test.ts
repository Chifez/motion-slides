import { describe, it, expect, beforeEach } from 'vitest'
import { useEditorStore } from '../../../store/editor-store'
import { agentToolSchemas } from '../tools'
import { executeAgentTool } from '../execute-in-editor'

describe('Agent Diagram & Layout Tools', () => {
  beforeEach(() => {
    // Reset editor store state with a clean active project and slide
    useEditorStore.setState({
      activeProjectId: 'proj-1',
      activeSlideIndex: 0,
      projects: [
        {
          id: 'proj-1',
          name: 'Test Project',
          description: 'Test',
          slides: [
            {
              id: 'slide-1',
              name: 'Slide 1',
              elements: [],
              background: '#0d0d14',
            },
          ],
          transitions: [],
          prototypeLayout: {},
          createdAt: Date.now(),
          updatedAt: Date.now(),
          synced: true,
          shareKey: 'test',
          visibility: 'private',
        },
      ],
    })
  })

  it('should register all diagram and slide tool schemas with inputSchema', () => {
    expect(agentToolSchemas.addShapeElement).toBeDefined()
    expect(agentToolSchemas.addSectionElement).toBeDefined()
    expect(agentToolSchemas.addLineElement).toBeDefined()
    expect(agentToolSchemas.generateDiagram).toBeDefined()
    expect((agentToolSchemas.generateDiagram as any).inputSchema).toBeDefined()
    expect((agentToolSchemas.addSlide as any).inputSchema).toBeDefined()
    expect((agentToolSchemas.addTextElement as any).inputSchema).toBeDefined()
  })

  it('should execute generateDiagram with auto-scaling and centered coordinates', async () => {
    const res = await executeAgentTool('generateDiagram', {
      nodes: [
        { id: 'client', shapeType: 'client', label: 'Client App', sublabel: 'React / Next.js' },
        { id: 'api', shapeType: 'server', label: 'API Gateway', sublabel: 'REST API' },
        { id: 'transcoder', shapeType: 'server', label: 'Transcoder Service', sublabel: 'FFmpeg Worker' },
        { id: 'bucket', shapeType: 'bucket', label: 'S3 Media Storage', sublabel: 'Raw & Processed' },
        { id: 'db', shapeType: 'database', label: 'PostgreSQL DB', sublabel: 'Metadata Store' },
      ],
      edges: [
        { from: 'client', to: 'api', label: 'POST /upload' },
        { from: 'api', to: 'transcoder', label: 'Queue Job' },
        { from: 'transcoder', to: 'bucket', label: 'Store Video' },
        { from: 'transcoder', to: 'db', label: 'Save Metadata' },
      ],
      direction: 'LR',
    })

    expect(res.success).toBe(true)
    const store = useEditorStore.getState()
    const activeSlide = store.activeSlide()
    expect(activeSlide).toBeDefined()

    // 5 shapes + 4 connecting lines = 9 elements
    expect(activeSlide?.elements.length).toBe(9)

    const shapes = activeSlide?.elements.filter(e => e.type === 'shape') ?? []
    expect(shapes.length).toBe(5)

    const lines = activeSlide?.elements.filter(e => e.type === 'line') ?? []
    expect(lines.length).toBe(4)

    // Verify all shapes are placed cleanly within the 1280x720 canvas
    shapes.forEach(shape => {
      expect(shape.position.x).toBeGreaterThanOrEqual(20)
      expect(shape.position.x + shape.size.width).toBeLessThanOrEqual(1260)
      expect(shape.position.y).toBeGreaterThanOrEqual(20)
      expect(shape.position.y + shape.size.height).toBeLessThanOrEqual(700)
    })

    // Verify line connections have proper ports mapped
    const clientToApiLine = lines.find(l => (l.content as any).startConnection?.elementId === 'client')
    expect(clientToApiLine).toBeDefined()
    expect((clientToApiLine?.content as any).startConnection?.handleId).toBe('right')
    expect((clientToApiLine?.content as any).endConnection?.handleId).toBe('left')
  })

  it('should execute generateDiagram with compound container sections', async () => {
    const res = await executeAgentTool('generateDiagram', {
      nodes: [
        { id: 'client', shapeType: 'client', label: 'Client App', layer: 'Edge Tier' },
        { id: 'api', shapeType: 'server', label: 'API Gateway', layer: 'Compute Layer' },
        { id: 'worker', shapeType: 'server', label: 'Processing Worker', layer: 'Compute Layer' },
        { id: 'db', shapeType: 'database', label: 'Database', layer: 'Storage Layer' },
      ],
      edges: [
        { from: 'client', to: 'api' },
        { from: 'api', to: 'worker' },
        { from: 'worker', to: 'db' },
      ],
      sections: [
        { label: 'Edge Tier', layer: 'Edge Tier' },
        { label: 'Compute VPC', layer: 'Compute Layer' },
        { label: 'Data Store VPC', layer: 'Storage Layer' },
      ],
    })

    expect(res.success).toBe(true)
    const store = useEditorStore.getState()
    const activeSlide = store.activeSlide()

    const sections = activeSlide?.elements.filter(e => e.type === 'section') ?? []
    expect(sections.length).toBe(3)

    // Sections should be at bottom zIndex
    sections.forEach(sec => {
      expect(sec.zIndex).toBe(1)
      expect(sec.position.x).toBeGreaterThanOrEqual(20)
      expect(sec.position.y).toBeGreaterThanOrEqual(20)
    })
  })

  it('should auto-position shapes without overlapping when coordinates are omitted', async () => {
    const res1 = await executeAgentTool('addShapeElement', {
      shapeType: 'client',
      label: 'Client 1',
    })
    const res2 = await executeAgentTool('addShapeElement', {
      shapeType: 'server',
      label: 'Server 1',
    })

    expect(res1.success).toBe(true)
    expect(res2.success).toBe(true)

    const store = useEditorStore.getState()
    const activeSlide = store.activeSlide()
    expect(activeSlide?.elements.length).toBe(2)

    const shape1 = activeSlide?.elements[0]
    const shape2 = activeSlide?.elements[1]

    // Shapes should not have identical coordinates
    expect(shape1?.position.x).not.toBe(shape2?.position.x)
  })

  it('should execute addSectionElement to add boundary containers', async () => {
    const res = await executeAgentTool('addSectionElement', {
      label: 'AWS VPC Core',
      x: 240,
      y: 80,
      width: 700,
      height: 420,
    })

    expect(res.success).toBe(true)
    const store = useEditorStore.getState()
    const activeSlide = store.activeSlide()
    expect(activeSlide?.elements.length).toBe(1)

    const secEl = activeSlide?.elements[0]
    expect(secEl?.type).toBe('section')
    expect(secEl?.position).toEqual({ x: 240, y: 80 })
    expect(secEl?.zIndex).toBe(1)
    expect((secEl?.content as any).label).toBe('AWS VPC Core')
  })

  it('should execute addLineElement to connect nodes', async () => {
    await executeAgentTool('addShapeElement', { id: 'node-1', shapeType: 'client', label: 'Client', x: 100, y: 200 })
    await executeAgentTool('addShapeElement', { id: 'node-2', shapeType: 'server', label: 'Server', x: 400, y: 200 })

    const lineRes = await executeAgentTool('addLineElement', {
      fromElementId: 'node-1',
      toElementId: 'node-2',
      fromPort: 'right',
      toPort: 'left',
      lineType: 'elbow',
      style: 'dashed',
      label: 'request',
    })

    expect(lineRes.success).toBe(true)
    const store = useEditorStore.getState()
    const activeSlide = store.activeSlide()
    expect(activeSlide?.elements.length).toBe(3)

    const lineEl = activeSlide?.elements.find((e) => e.type === 'line')
    expect(lineEl).toBeDefined()
    expect((lineEl?.content as any).lineType).toBe('elbow')
    expect((lineEl?.content as any).label).toBe('request')
  })

  it('should incrementally patch a diagram without wiping existing elements', async () => {
    // 1. Generate initial diagram: API -> DB
    await executeAgentTool('generateDiagram', {
      nodes: [
        { id: 'api-gw', shapeType: 'server', label: 'API Gateway' },
        { id: 'postgres-db', shapeType: 'database', label: 'Postgres DB' },
      ],
      edges: [
        { from: 'api-gw', to: 'postgres-db', label: 'Direct Query' },
      ],
    })

    const storeInitial = useEditorStore.getState()
    const slideInitial = storeInitial.activeSlide()
    expect(slideInitial?.elements.filter(e => e.type === 'shape').length).toBe(2)

    // 2. Patch diagram: Add Redis cache, remove direct API->DB edge, add API->Redis and Redis->DB edges
    const patchRes = await executeAgentTool('patchDiagram', {
      addNodes: [
        { id: 'redis-cache', shapeType: 'database', label: 'Redis Cache' },
      ],
      removeEdges: [
        { from: 'api-gw', to: 'postgres-db' },
      ],
      addEdges: [
        { from: 'api-gw', to: 'redis-cache', label: 'Cache Lookup' },
        { from: 'redis-cache', to: 'postgres-db', label: 'Cache Miss Fallback' },
      ],
    })

    expect(patchRes.success).toBe(true)

    const storePatched = useEditorStore.getState()
    const slidePatched = storePatched.activeSlide()
    const shapes = slidePatched?.elements.filter(e => e.type === 'shape') ?? []
    expect(shapes.length).toBe(3)

    // Original node IDs should still exist
    expect(shapes.find(s => s.id === 'api-gw')).toBeDefined()
    expect(shapes.find(s => s.id === 'postgres-db')).toBeDefined()
    expect(shapes.find(s => s.id === 'redis-cache')).toBeDefined()

    // 2 lines active (api->redis, redis->db)
    const lines = slidePatched?.elements.filter(e => e.type === 'line') ?? []
    expect(lines.length).toBe(2)
  })

  it('preserves connector IDs, custom section IDs/labels/styling, and aligned routedPoints across patchDiagram', async () => {
    const genRes = await executeAgentTool('generateDiagram', {
      nodes: [
        { id: 'web-client', shapeType: 'client', label: 'Web Client', layer: 'Clients' },
        { id: 'api-gw', shapeType: 'server', label: 'API Gateway', layer: 'AWS / Private Subnet' },
        { id: 'auth-svc', shapeType: 'server', label: 'Auth Service', layer: 'AWS / Private Subnet' },
        { id: 'pay-svc', shapeType: 'server', label: 'Payment Service', layer: 'AWS / Private Subnet' },
      ],
      edges: [
        { from: 'web-client', to: 'api-gw', label: 'HTTPS' },
        { from: 'api-gw', to: 'auth-svc', label: 'Authenticate' },
        { from: 'api-gw', to: 'pay-svc', label: 'Process payment' },
      ],
      sections: [
        { id: 'clients-section', label: 'Client Applications', layer: 'Clients', backgroundColor: 'rgba(59,130,246,0.08)', borderColor: '#3b82f6' },
        { id: 'aws-section', label: 'AWS Production Environment', layer: 'AWS', backgroundColor: 'rgba(245,158,11,0.06)', borderColor: '#f59e0b' },
        { id: 'private-section', label: 'Private Services', layer: 'AWS / Private Subnet', backgroundColor: 'rgba(16,185,129,0.08)', borderColor: '#10b981' },
      ],
      direction: 'LR',
    })
    expect(genRes.success).toBe(true)

    const initialSlide = useEditorStore.getState().activeSlide()!
    const initialAuthLine = initialSlide.elements.find(
      el => el.type === 'line' && (el.content as any).label === 'Authenticate',
    )!
    const initialHttpsLine = initialSlide.elements.find(
      el => el.type === 'line' && (el.content as any).label === 'HTTPS',
    )!
    expect(initialAuthLine).toBeDefined()

    const distanceToRect = (pt: { x: number; y: number }, el: { position: { x: number; y: number }; size: { width: number; height: number } }) => {
      const dx = Math.max(el.position.x - pt.x, 0, pt.x - (el.position.x + el.size.width))
      const dy = Math.max(el.position.y - pt.y, 0, pt.y - (el.position.y + el.size.height))
      return Math.hypot(dx, dy)
    }

    const assertAllLinesAligned = (elements: typeof initialSlide.elements) => {
      const byId = new Map(elements.map(el => [el.id, el]))
      for (const el of elements.filter(item => item.type === 'line')) {
        const line = el.content as any
        const src = byId.get(line.startConnection.elementId)!
        const dst = byId.get(line.endConnection.elementId)!
        const pts = line.routedPoints as Array<{ x: number; y: number }>
        expect(pts.length).toBeGreaterThanOrEqual(2)
        expect(distanceToRect(pts[0], src), `${line.label} start`).toBeLessThanOrEqual(4)
        expect(distanceToRect(pts.at(-1)!, dst), `${line.label} end`).toBeLessThanOrEqual(4)
      }
    }

    assertAllLinesAligned(initialSlide.elements)

    const patchRes = await executeAgentTool('patchDiagram', {
      addNodes: [
        { id: 'fraud-svc', shapeType: 'server', label: 'Fraud Detection', layer: 'AWS / Private Subnet' },
      ],
      addEdges: [
        { from: 'pay-svc', to: 'fraud-svc', label: 'Score payment' },
      ],
    })
    expect(patchRes.success).toBe(true)

    const patchedSlide = useEditorStore.getState().activeSlide()!
    const patchedAuthLine = patchedSlide.elements.find(
      el => el.type === 'line' && (el.content as any).label === 'Authenticate',
    )!
    const patchedHttpsLine = patchedSlide.elements.find(
      el => el.type === 'line' && (el.content as any).label === 'HTTPS',
    )!
    expect(patchedAuthLine.id).toBe(initialAuthLine.id)
    expect(patchedHttpsLine.id).toBe(initialHttpsLine.id)

    const sections = patchedSlide.elements.filter(el => el.type === 'section')
    expect(sections.find(s => s.id === 'clients-section')?.content).toMatchObject({
      label: 'Client Applications',
      layer: 'Clients',
      backgroundColor: 'rgba(59,130,246,0.08)',
      borderColor: '#3b82f6',
    })
    expect(sections.find(s => s.id === 'aws-section')?.content).toMatchObject({
      label: 'AWS Production Environment',
      layer: 'AWS',
      backgroundColor: 'rgba(245,158,11,0.06)',
      borderColor: '#f59e0b',
    })
    expect(sections.find(s => s.id === 'private-section')?.content).toMatchObject({
      label: 'Private Services',
      layer: 'AWS / Private Subnet',
      backgroundColor: 'rgba(16,185,129,0.08)',
      borderColor: '#10b981',
    })

    assertAllLinesAligned(patchedSlide.elements)
  })

  it('should execute deleteElement to remove an element by ID', async () => {
    const addRes = await executeAgentTool('addShapeElement', { id: 'node-to-delete', shapeType: 'database', label: 'DB' })
    expect(addRes.success).toBe(true)

    const delRes = await executeAgentTool('deleteElement', { elementId: 'node-to-delete' })
    expect(delRes.success).toBe(true)

    const store = useEditorStore.getState()
    const activeSlide = store.activeSlide()
    expect(activeSlide?.elements.length).toBe(0)
  })
})
