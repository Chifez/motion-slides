/**
 * Local-only rendered review through the existing export-view and MotionStage.
 * Usage: node apps/export-server/scripts/review-design.mjs http://localhost:3000 /tmp/motionslides-design-review [direction]
 * Requires the Vite development server (source-module imports), not a production deployment.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import puppeteer from 'puppeteer'
import sharp from 'sharp'

const base = new URL(process.argv[2] ?? 'http://localhost:3000')
if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) throw new Error('Use a local development server for this review.')
const output = path.resolve(process.argv[3] ?? '/tmp/motionslides-design-review')
const directions = process.argv[4] ? process.argv[4].split(',') : ['editorial', 'vibrant', 'studio', 'botanical', 'technical', 'minimal']
await mkdir(output, { recursive: true })
const browser = await puppeteer.launch({ headless: true, ...(process.env.CHROME_EXECUTABLE ? { executablePath: process.env.CHROME_EXECUTABLE } : {}) })
const report = []
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 })
  page.on('pageerror', error => console.error('Renderer:', error.message))
  for (const direction of directions) {
    // Vite may reload after optimizing a lazy dependency. Reopen the view and retry composition.
    let count
    for (let attempt = 0; attempt < 3; attempt++) {
      await page.goto(new URL('/export-view', base).href, { waitUntil: 'networkidle2', timeout: 60000 })
      await page.waitForFunction(() => !!window.__motionslides_store__, { timeout: 30000 })
      try {
        count = await page.evaluate(async direction => {
      const { applyAgentTool } = await import('/src/lib/agent/tools.ts')
      const { designFixture } = await import('/src/lib/agent/design/fixtures.ts')
      const project = { id: 'design-review', name: '', description: '', slides: [], transitions: [], prototypeLayout: {}, createdAt: 1, updatedAt: 1, synced: false, shareKey: 'local-review', visibility: 'private' }
      const result = await applyAgentTool({ project, activeSlideIndex: 0 }, 'composeDeck', designFixture(direction))
      if (!result.result.success) throw new Error(JSON.stringify(result.result))
      window.__motionslides_store__.setState({ projects: [result.project], activeProjectId: project.id, activeSlideIndex: 0, previousSlideIndex: null })
      return result.project.slides.length
        }, direction)
        break
      } catch (error) {
        if (attempt === 2) throw error
      }
    }
    const images = []
    for (let index = 0; index < count; index++) {
      await page.evaluate(index => window.__motionslides_store__.setState({ activeSlideIndex: index, previousSlideIndex: null }), index)
      await page.evaluate(() => document.fonts.ready)
      await new Promise(resolve => setTimeout(resolve, 700))
      const file = path.join(output, `${direction}-${String(index + 1).padStart(2, '0')}.png`)
      await page.screenshot({ path: file })
      const telemetry = await page.evaluate(() => ({
        inter: document.fonts.check('24px Inter'),
        heading: document.fonts.check(`700 44px "${window.__motionslides_store__.getState().activeProject().slides[window.__motionslides_store__.getState().activeSlideIndex].elements.find(el => el.type === 'text' && el.content.fontSize >= 34)?.content.fontFamily ?? 'Inter'}"`),
        brokenImages: [...document.images].filter(image => !image.complete || image.naturalWidth === 0).map(image => image.src),
        overflowNodes: [...document.querySelectorAll('.canvas-element')].filter(node => !node.classList.contains('canvas-element--line') && (node.scrollHeight > node.clientHeight + 2 || node.scrollWidth > node.clientWidth + 2)).map(node => node.id || node.className),
      }))
      report.push({ direction, slide: index + 1, file, telemetry })
      images.push({ input: await sharp(file).resize(640, 360).toBuffer(), left: (index % 3) * 640, top: Math.floor(index / 3) * 360 })
    }
    await sharp({ create: { width: 1920, height: 360 * Math.ceil(count / 3), channels: 3, background: '#fff' } }).composite(images).png().toFile(path.join(output, `${direction}-contact-sheet.png`))
    await writeFile(path.join(output, `${direction}-report.json`), JSON.stringify(report.filter(entry => entry.direction === direction), null, 2))
    console.log(`Rendered ${count} ${direction} slides.`)
  }
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}
console.log(`Review artifacts: ${output}`)
