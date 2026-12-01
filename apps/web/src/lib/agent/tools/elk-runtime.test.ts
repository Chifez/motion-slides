import { describe, expect, it } from 'vitest'
import type { ElkNode } from 'elkjs/lib/elk-api'
import { getElkLayoutEngine } from './elk-runtime'

describe('ELK server runtime initialization', () => {
  it('waits until the layered algorithm is registered and reuses the ready engine', async () => {
    const firstEngine = await getElkLayoutEngine()
    const secondEngine = await getElkLayoutEngine()

    expect(secondEngine).toBe(firstEngine)

    const engine = firstEngine
    const algorithms = await engine.knownLayoutAlgorithms()
    expect(algorithms.some(algorithm => algorithm.id === 'org.eclipse.elk.layered')).toBe(true)

    const input: ElkNode = {
      id: 'root',
      layoutOptions: { 'elk.algorithm': 'layered' },
      children: [
        { id: 'a', width: 100, height: 60 },
        { id: 'b', width: 100, height: 60 },
      ],
      edges: [{ id: 'a-to-b', sources: ['a'], targets: ['b'] }],
    }
    const graph = await engine.layout(input)

    expect(graph.children).toHaveLength(2)
    expect(graph.width).toBeGreaterThan(200)
    expect(graph.children?.every(node => typeof node.x === 'number' && typeof node.y === 'number')).toBe(true)
  })
})
