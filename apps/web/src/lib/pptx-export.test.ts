import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import type { Project } from '@motionslides/shared'
import { buildProjectPptxBlob, parseColorToPptx } from './pptx-export'

function buildTestProject(): Project {
  return {
    id: 'pptx-proj-1',
    name: 'Q4 Systems Review',
    description: 'Editable slides export test',
    visibility: 'private',
    shareKey: 'k1',
    synced: true,
    createdAt: 1000,
    updatedAt: 2000,
    transitions: [],
    prototypeLayout: {},
    slides: [
      {
        id: 's1',
        name: 'Overview',
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
        script: 'Welcome everyone to our Q4 systems review.',
        elements: [
          {
            id: 't1',
            type: 'text',
            position: { x: 80, y: 80 },
            size: { width: 900, height: 80 },
            rotation: 0,
            opacity: 1,
            zIndex: 2,
            content: {
              value: 'Q4 Systems Review',
              fontSize: 48,
              fontWeight: 'bold',
              fontFamily: 'Inter',
              fontStyle: 'normal',
              color: '#ffffff',
              align: 'left',
            },
          },
          {
            id: 'sec1',
            type: 'section',
            position: { x: 60, y: 200 },
            size: { width: 520, height: 240 },
            rotation: 0,
            opacity: 1,
            zIndex: 1,
            content: {
              label: 'VPC Subnet',
              backgroundColor: 'rgba(59, 130, 246, 0.08)',
              borderColor: '#3b82f6',
              borderStyle: 'dashed',
              borderWidth: 1.5,
              cornerRadius: 12,
            },
          },
          {
            id: 'sh1',
            type: 'shape',
            position: { x: 100, y: 260 },
            size: { width: 160, height: 80 },
            rotation: 0,
            opacity: 1,
            zIndex: 3,
            content: {
              shapeType: 'server',
              fill: '#18181b',
              stroke: '#3b82f6',
              label: 'API Gateway',
              sublabel: 'Edge',
            },
          },
          {
            id: 'sh2',
            type: 'shape',
            position: { x: 380, y: 260 },
            size: { width: 160, height: 80 },
            rotation: 0,
            opacity: 1,
            zIndex: 3,
            content: {
              shapeType: 'database',
              fill: '#18181b',
              stroke: '#10b981',
              label: 'Postgres',
            },
          },
          {
            id: 'l1',
            type: 'line',
            position: { x: 260, y: 300 },
            size: { width: 120, height: 4 },
            rotation: 0,
            opacity: 1,
            zIndex: 4,
            content: {
              lineType: 'straight',
              x1: 0,
              y1: 0.5,
              x2: 1,
              y2: 0.5,
              startConnection: { elementId: 'sh1', handleId: 'right' },
              endConnection: { elementId: 'sh2', handleId: 'left' },
              style: 'dashed',
              arrow: 'end',
              color: '#94a3b8',
              strokeWidth: 2,
              label: 'SQL',
            },
          },
        ],
      },
      {
        id: 's2',
        name: 'Metrics & Code',
        background: '#09090b',
        elements: [
          {
            id: 'code1',
            type: 'code',
            position: { x: 60, y: 80 },
            size: { width: 520, height: 240 },
            rotation: 0,
            opacity: 1,
            zIndex: 1,
            content: {
              language: 'typescript',
              title: 'handler.ts',
              value: 'export async function run() {\n  return { ok: true }\n}',
              lineTones: { 2: 'added' },
            },
          },
          {
            id: 'tbl1',
            type: 'table',
            position: { x: 620, y: 80 },
            size: { width: 580, height: 240 },
            rotation: 0,
            opacity: 1,
            zIndex: 2,
            content: {
              title: 'Latency',
              variant: 'striped',
              columns: [
                { id: 'c1', header: 'Metric' },
                { id: 'c2', header: 'Value', align: 'right' },
              ],
              rows: [
                { id: 'r1', cells: { c1: 'p50', c2: { text: '18ms', tone: 'success' } } },
                { id: 'r2', cells: { c1: 'p99', c2: { text: '142ms', tone: 'warning' } } },
              ],
            },
          },
          {
            id: 'ch1',
            type: 'chart',
            position: { x: 60, y: 360 },
            size: { width: 540, height: 280 },
            rotation: 0,
            opacity: 1,
            zIndex: 2,
            content: {
              chartType: 'bar',
              data: [
                { label: 'Q1', value: 120 },
                { label: 'Q2', value: 185 },
                { label: 'Q3', value: 240 },
              ],
            },
          },
        ],
      },
    ],
  }
}

describe('pptx-export', () => {
  it('parses hex, rgba, named, and gradient CSS colors to PptxGenJS format', () => {
    expect(parseColorToPptx('#3b82f6')).toEqual({ hex: '3B82F6', transparency: 0 })
    expect(parseColorToPptx('#fff')).toEqual({ hex: 'FFFFFF', transparency: 0 })
    expect(parseColorToPptx('rgba(59, 130, 246, 0.2)')).toEqual({ hex: '3B82F6', transparency: 80 })
    expect(parseColorToPptx('linear-gradient(135deg, #0f172a 0%, #1e293b 100%)')).toEqual({
      hex: '0F172A',
      transparency: 0,
    })
    expect(parseColorToPptx('transparent')).toBeNull()
  })

  it('builds a valid OOXML .pptx archive with slides, notes, tables, charts, code, and shapes', async () => {
    const project = buildTestProject()
    const blob = await buildProjectPptxBlob(project)
    expect(blob.size).toBeGreaterThan(2000)

    const zip = await JSZip.loadAsync(await blob.arrayBuffer())
    expect(zip.file('ppt/presentation.xml')).toBeTruthy()
    expect(zip.file('ppt/slides/slide1.xml')).toBeTruthy()
    expect(zip.file('ppt/slides/slide2.xml')).toBeTruthy()
    expect(zip.file('ppt/notesSlides/notesSlide1.xml')).toBeTruthy()

    const slide1Xml = await zip.file('ppt/slides/slide1.xml')!.async('text')
    expect(slide1Xml).toContain('Q4 Systems Review')
    expect(slide1Xml).toContain('API Gateway')
    expect(slide1Xml).toContain('Postgres')

    const notes1Xml = await zip.file('ppt/notesSlides/notesSlide1.xml')!.async('text')
    expect(notes1Xml).toContain('Welcome everyone to our Q4 systems review.')

    const slide2Xml = await zip.file('ppt/slides/slide2.xml')!.async('text')
    expect(slide2Xml).toContain('handler.ts')
    expect(slide2Xml).toContain('142ms')
    expect(zip.file('ppt/charts/chart1.xml')).toBeTruthy()
  })
})
