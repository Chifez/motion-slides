import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Project, SceneElement } from '@motionslides/shared'
import { applyAgentTool, agentToolSchemas } from '../tools'

const SRC_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

function resolveImport(from: string, spec: string): string | null {
  let base: string
  if (spec.startsWith('@/')) base = resolve(SRC_ROOT, spec.slice(2))
  else if (spec.startsWith('.')) base = resolve(dirname(from), spec)
  else return null
  for (const candidate of [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, base]) {
    if (existsSync(candidate) && /\.tsx?$/.test(candidate)) return candidate
  }
  return null
}

function transitiveImports(entry: string): Map<string, string[]> {
  const seen = new Map<string, string[]>()
  const walk = (file: string) => {
    if (seen.has(file)) return
    const src = readFileSync(file, 'utf8')
    const specs = [...src.matchAll(/(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|import\s+['"]([^'"]+)['"]/g)].map(
      (m) => m[1] ?? m[2],
    )
    seen.set(file, specs)
    for (const spec of specs) {
      const next = resolveImport(file, spec)
      if (next) walk(next)
    }
  }
  walk(entry)
  return seen
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    Object.values(value as object).forEach(deepFreeze)
  }
  return value
}

function shape(id: string, x: number, label: string): SceneElement {
  return {
    id, type: 'shape', position: { x, y: 200 }, size: { width: 140, height: 80 },
    rotation: 0, opacity: 1, zIndex: 2,
    content: { shapeType: 'server', label, fill: '#111827', stroke: '#60a5fa' },
  } as SceneElement
}

function makeProject(): Project {
  return {
    id: 'p1', name: 'Pure', description: '', transitions: [], prototypeLayout: {},
    createdAt: 1, updatedAt: 1, synced: true, shareKey: 'k', visibility: 'private',
    slides: [
      { id: 's1', name: 'One', background: '#0b0c16', elements: [shape('a', 100, 'API'), shape('b', 400, 'DB')] },
      { id: 's2', name: 'Two', background: '#0b0c16', elements: [shape('a2', 120, 'API')] },
    ],
  } as Project
}

describe('pure tool engine', () => {
  it('has no browser-store / IndexedDB / DOM imports anywhere in the engine import graph', () => {
    const graph = transitiveImports(resolve(SRC_ROOT, 'lib/agent/tools.ts'))
    const offenders: string[] = []
    for (const [file, specs] of graph) {
      if (/\.test\.tsx?$/.test(file)) continue
      for (const spec of specs) {
        if (/store\/editor-store|idb-keyval|evaluation-history-store|execute-in-editor|^react($|\/)|zustand/.test(spec)) {
          offenders.push(`${file.replace(SRC_ROOT, 'src')} -> ${spec}`)
        }
      }
      const src = readFileSync(file, 'utf8')
      if (/\b(window|document|localStorage|indexedDB)\.[a-zA-Z_]/.test(src.replace(/\/\/.*$/gm, ''))) {
        offenders.push(`${file.replace(SRC_ROOT, 'src')} uses a browser global`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('never mutates its input project and returns a new one', async () => {
    const input = deepFreeze(makeProject())
    const outcome = await applyAgentTool({ project: input, activeSlideIndex: 0 }, 'addShapeElement', {
      id: 'cache', shapeType: 'database', label: 'Redis', x: 700, y: 200,
    })
    expect(outcome.result.success).toBe(true)
    expect(outcome.project).not.toBe(input)
    expect(outcome.project.slides[0].elements.map((e) => e.id)).toContain('cache')
    expect(input.slides[0].elements).toHaveLength(2)
    expect(outcome.snapshotRequested).toBe(true)
  })

  it('stays pure through connector, flow, magic-move and slide tools on frozen input', async () => {
    let project = deepFreeze(makeProject())
    let activeSlideIndex = 0
    const run = async (name: any, args: Record<string, unknown>) => {
      const out = await applyAgentTool({ project, activeSlideIndex }, name, args)
      expect(out.result.success, `${name}: ${JSON.stringify(out.result)}`).toBe(true)
      project = deepFreeze(out.project)
      activeSlideIndex = out.activeSlideIndex
      return out
    }

    await run('addLineElement', { fromElementId: 'a', toElementId: 'b', flowAnimation: 'packet' })
    await run('setLineFlow', { flowAnimation: 'forward', flowSpeed: 'fast' })
    await run('choreographFlow', { flowSequence: ['a', 'b'] })
    await run('optimizeMagicMove', {})
    await run('setSlideTimingAndTransitions', { transitionType: 'fade' })
    await run('addSlide', { name: 'Three' })
    expect(project.slides).toHaveLength(3)
    expect(activeSlideIndex).toBe(2)
    await run('goToSlide', { slideIndex: 0 })
    expect(activeSlideIndex).toBe(0)
    const del = await run('deleteSlide', { confirm: true, slideIndex: 2 })
    expect(del.project.slides).toHaveLength(2)
  })

  it('stays pure across content, diagram, theme, animation, git and audit tools on frozen input', async () => {
    let project = deepFreeze(makeProject())
    let activeSlideIndex = 0
    const run = async (name: any, args: Record<string, unknown>) => {
      const out = await applyAgentTool({ project, activeSlideIndex }, name, args)
      expect(out.result.success, `${name}: ${JSON.stringify(out.result)}`).toBe(true)
      project = deepFreeze(out.project)
      activeSlideIndex = out.activeSlideIndex
      return out
    }

    await run('addTextElement', { text: 'Hello', slideIndex: 0 })
    await run('addChartElement', { title: 'Latency', data: [{ label: 'A', value: 1 }, { label: 'B', value: 2 }] })
    await run('updateChartElement', { chartType: 'line' })
    const code = await run('addCodeElement', { id: 'c1', code: 'a\nb\nc', highlightLines: [2] })
    await run('updateCodeElement', { elementId: 'c1', lineTones: { '3': 'added' } })
    await run('createCodeWalkthrough', {
      title: 'Walk', language: 'typescript', baseCode: 'x\ny',
      steps: [{ slideTitle: 'A', highlightLines: [1] }, { slideTitle: 'B', highlightLines: [2] }],
    })
    const table = await run('addTableElement', {
      id: 't1', title: 'T', columns: [{ header: 'Name' }, { header: 'Val' }],
      rows: [{ id: 'r1', cells: ['x', '1'] }, { id: 'r2', cells: ['y', '2'] }],
    })
    expect(table.result.rowIds).toEqual(['r1', 'r2'])
    await run('updateTableElement', { elementId: 't1', highlightRowIds: ['r2'] })
    await run('generateDiagram', {
      nodes: [{ id: 'n1', shapeType: 'client', label: 'Client' }, { id: 'n2', shapeType: 'server', label: 'API' }],
      edges: [{ from: 'n1', to: 'n2', flowAnimation: 'forward' }],
      slideIndex: 1,
    })
    await run('patchDiagram', {
      slideIndex: 1, addNodes: [{ id: 'n3', shapeType: 'database', label: 'DB' }],
      addEdges: [{ from: 'n2', to: 'n3' }],
    })
    await run('applyDeckTheme', { theme: 'emerald-tech' })
    await run('harmonizeSlideStyles', {})
    await run('applyAnimation', { elementId: 'a', animation: 'pop', slideIndex: 0 })
    await run('applyAnimationToAll', { animation: 'fade-in', slideIndex: 0 })
    await run('setTransition', { fromSlideIndex: 0, toSlideIndex: 1, animation: 'magic-move' })
    await run('generateSpeakerNotes', {})
    await run('createExploratoryBranch', { branchName: 'try-it' })
    await run('auditPresentationQuality', { autoFix: true })
    await run('synthesizeDeckFromDocument', {
      documentTitle: 'Fresh',
      slides: [{ name: 'Only', intent: 'comparison', tables: [{ title: 'X', columns: [{ header: 'A' }], rows: [{ cells: ['1'] }] }] }],
    })
    expect(project.slides).toHaveLength(1)
  })

  it('reports host effects instead of performing them', async () => {
    const present = await applyAgentTool(
      { project: makeProject(), activeSlideIndex: 0 }, 'startPresentationMode', { autoplay: true },
    )
    expect(present.effects).toEqual([{ type: 'startPresentation', autoplay: true, timing: 'after-commit' }])
    expect(present.project).toBeTruthy()

    const audit = await applyAgentTool({ project: makeProject(), activeSlideIndex: 0 }, 'auditPresentationQuality', {})
    expect(audit.effects.some((e) => e.type === 'saveEvaluationReport')).toBe(true)
  })

  it('exposes every schema through the same registry used by the server route', () => {
    expect(Object.keys(agentToolSchemas).length).toBeGreaterThan(30)
  })
})
