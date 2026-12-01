import { describe, expect, it } from 'vitest'
import { layoutDiagramWithElk, type ElkEdgeLayoutInput, type ElkNodeLayoutInput } from './diagram-layout'

function overlaps(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

function distanceToRect(point: { x: number; y: number }, rect: { x: number; y: number; width: number; height: number }) {
  const dx = Math.max(rect.x - point.x, 0, point.x - (rect.x + rect.width))
  const dy = Math.max(rect.y - point.y, 0, point.y - (rect.y + rect.height))
  return Math.hypot(dx, dy)
}

describe('ELK compound diagram layout', () => {
  it('lays out a 20-node, high-fan-in architecture inside the 1280x720 canvas', async () => {
    const nodes: ElkNodeLayoutInput[] = [
      { id: 'client', shapeType: 'client', label: 'Web Client', layer: 'Edge' },
      { id: 'gateway', shapeType: 'server', label: 'API Gateway', layer: 'Edge' },
      { id: 'limiter', shapeType: 'server', label: 'Rate Limiter', layer: 'Edge' },
      { id: 'auth', shapeType: 'server', label: 'Auth Service', layer: 'Cloud / VPC Core / Public Subnet' },
      { id: 'worker', shapeType: 'server', label: 'Ingestion Worker', layer: 'Cloud / VPC Core / Private Subnet' },
      { id: 'svc-a', shapeType: 'server', label: 'Catalog Service', layer: 'Cloud / VPC Core / Private Subnet' },
      { id: 'svc-b', shapeType: 'server', label: 'Billing Service', layer: 'Cloud / VPC Core / Private Subnet' },
      { id: 'svc-c', shapeType: 'server', label: 'Media Service', layer: 'Cloud / VPC Core / Private Subnet' },
      { id: 'redis', shapeType: 'database', label: 'Redis Cache', layer: 'Cloud / VPC Core / Private Subnet' },
      { id: 'kafka', shapeType: 'queue', label: 'Kafka Event Bus', layer: 'Cloud / VPC Core / Private Subnet' },
      { id: 'primary', shapeType: 'database', label: 'Primary Database', layer: 'Cloud / Database Cluster' },
      { id: 'replica-1', shapeType: 'database', label: 'Read Replica 1', layer: 'Cloud / Database Cluster' },
      { id: 'replica-2', shapeType: 'database', label: 'Read Replica 2', layer: 'Cloud / Database Cluster' },
      { id: 'blob', shapeType: 'bucket', label: 'Blob Storage', layer: 'Cloud / Database Cluster' },
      { id: 'stream', shapeType: 'server', label: 'Stream Processor', layer: 'Analytics' },
      { id: 'metrics', shapeType: 'database', label: 'Metric Sink', layer: 'Analytics' },
      { id: 'dashboard', shapeType: 'server', label: 'Dashboard Service', layer: 'Analytics' },
      { id: 'alerts', shapeType: 'queue', label: 'Alert Router', layer: 'Analytics' },
      { id: 'audit', shapeType: 'document', label: 'Audit Log', layer: 'Analytics' },
      { id: 'operator', shapeType: 'user', label: 'Operator', layer: 'Consumers' },
    ]
    const edges: ElkEdgeLayoutInput[] = [
      ['client', 'gateway'], ['gateway', 'limiter'], ['limiter', 'auth'], ['auth', 'worker'],
      ['gateway', 'svc-a'], ['gateway', 'svc-b'], ['gateway', 'svc-c'],
      ['worker', 'kafka'], ['svc-a', 'redis'], ['svc-b', 'redis'], ['svc-c', 'redis'],
      ['svc-a', 'primary'], ['svc-b', 'primary'], ['svc-c', 'blob'], ['primary', 'replica-1'],
      ['primary', 'replica-2'], ['kafka', 'stream'], ['kafka', 'alerts'], ['stream', 'metrics'],
      ['stream', 'audit'], ['metrics', 'dashboard'], ['alerts', 'dashboard'], ['dashboard', 'operator'],
      ['audit', 'operator'],
    ].map(([from, to]) => ({ from, to }))

    const layout = await layoutDiagramWithElk({ nodes, edges, direction: 'LR' })
    expect(layout.nodes.size).toBe(nodes.length)
    const rectangles = [...layout.nodes.entries()]
    for (let left = 0; left < rectangles.length; left++) {
      const [, a] = rectangles[left]
      expect(a.x).toBeGreaterThanOrEqual(29.9)
      expect(a.y).toBeGreaterThanOrEqual(29.9)
      expect(a.x + a.width).toBeLessThanOrEqual(1250.1)
      expect(a.y + a.height).toBeLessThanOrEqual(690.1)
      for (let right = left + 1; right < rectangles.length; right++) {
        expect(overlaps(a, rectangles[right][1])).toBe(false)
      }
    }
    for (const node of nodes.filter(candidate => candidate.layer)) {
      const rect = layout.nodes.get(node.id)!
      const container = layout.containers
        .filter(candidate => node.layer!.includes(candidate.layer))
        .sort((a, b) => a.width * a.height - b.width * b.height)[0]
      expect(container).toBeDefined()
      expect(rect.x).toBeGreaterThanOrEqual(container.x)
      expect(rect.y).toBeGreaterThanOrEqual(container.y)
      expect(rect.x + rect.width).toBeLessThanOrEqual(container.x + container.width)
      expect(rect.y + rect.height).toBeLessThanOrEqual(container.y + container.height)
    }
    const redisEdges = layout.edges.filter(edge => edge.input.to === 'redis')
    expect(new Set(redisEdges.map(edge => `${edge.points[0]?.x},${edge.points[0]?.y}:${edge.points.at(-1)?.x},${edge.points.at(-1)?.y}`)).size).toBe(redisEdges.length)
    expect(layout.edges.every(edge => edge.points.length >= 2)).toBe(true)

    // Every connector (including intra-container edges inside nested layers)
    // must start at its source node boundary and end at its target node boundary.
    for (const edge of layout.edges) {
      const sourceRect = layout.nodes.get(edge.input.from)!
      const targetRect = layout.nodes.get(edge.input.to)!
      expect(distanceToRect(edge.points[0], sourceRect), `${edge.input.from}->${edge.input.to} start`).toBeLessThanOrEqual(3)
      expect(distanceToRect(edge.points.at(-1)!, targetRect), `${edge.input.from}->${edge.input.to} end`).toBeLessThanOrEqual(3)
    }

    // All nodes and containers stay inside the [80, 80]..[1200, 640] safe zone.
    for (const [, rect] of rectangles) {
      expect(rect.x).toBeGreaterThanOrEqual(79.9)
      expect(rect.y).toBeGreaterThanOrEqual(79.9)
      expect(rect.x + rect.width).toBeLessThanOrEqual(1200.1)
      expect(rect.y + rect.height).toBeLessThanOrEqual(640.1)
    }
  }, 20_000)
})
