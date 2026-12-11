import { SnapshotPool } from '../dist/apps/export-server/renderer/SnapshotPool.js'

const pool = new SnapshotPool(process.env.FRONTEND_URL ?? 'http://localhost:3000', process.env.CHROME_EXECUTABLE)
const sceneGraph = {
  project: { id: 'snapshot-smoke', name: 'Snapshot smoke', slides: [{ id: 'one', name: 'One', background: '#FFFFFF', elements: [{ id: 'headline', type: 'text', position: { x: 80, y: 80 }, size: { width: 1000, height: 120 }, rotation: 0, opacity: 1, zIndex: 1, content: { value: 'Snapshot service works', fontSize: 52, fontFamily: 'Inter', color: '#111827' } }] }], transitions: [], prototypeLayout: {}, visibility: 'private', shareKey: 'smoke', createdAt: 1, updatedAt: 1, synced: true },
  playbackSettings: { aspectRatio: '16:9', exportResolution: { width: 1280, height: 720 } },
}
try {
  const result = await pool.render(sceneGraph)
  if (!result.contactSheetBase64 || result.telemetry.length !== 1 || result.telemetry[0].brokenImages.length) throw new Error('Unexpected snapshot output')
  const defective = structuredClone(sceneGraph)
  defective.project.slides[0].elements[0].size = { width: 120, height: 22 }
  const defectiveResult = await pool.render(defective)
  if (!defectiveResult.telemetry[0].overflowNodes.includes('headline')) throw new Error('Clipped headline was not detected')
  console.log(JSON.stringify({ contactSheetBytes: Buffer.from(result.contactSheetBase64, 'base64').byteLength, telemetry: result.telemetry, detectedClipping: defectiveResult.telemetry[0].overflowNodes }))
} finally { await pool.close() }
