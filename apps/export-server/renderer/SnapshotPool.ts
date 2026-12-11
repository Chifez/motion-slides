import puppeteer, { type Browser, type Page } from 'puppeteer'
import sharp from 'sharp'
import type { ExportProject } from '@motionslides/shared'

type Telemetry = { slideIndex: number; fontsReady: boolean; brokenImages: string[]; overflowNodes: string[]; collisions: Array<[string, string]>; boxes: Array<{ id: string; x: number; y: number; width: number; height: number }> }
type PooledPage = { page: Page; renders: number; busy: boolean }

/** Reuses at most two Chromium pages. No browser-facing endpoint receives arbitrary URLs. */
export class SnapshotPool {
  private browser?: Browser
  private pages: PooledPage[] = []
  private creating = 0
  private waiting: Array<() => void> = []
  private launching?: Promise<void>

  constructor(private frontendUrl: string, private executablePath?: string) {}

  private async launch() {
    if (this.browser?.connected) return
    if (!this.launching) this.launching = (async () => {
      this.browser = await puppeteer.launch({ headless: true, executablePath: this.executablePath, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'] })
    })().finally(() => { this.launching = undefined })
    await this.launching
  }

  private async acquire(): Promise<PooledPage> {
    await this.launch()
    while (true) {
      const free = this.pages.find(item => !item.busy)
      if (free) { free.busy = true; return free }
      if (this.pages.length + this.creating < 2) {
        this.creating++
        try {
          const page = await this.browser!.newPage()
          await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 })
          await page.setRequestInterception(true)
          const frontendOrigin = new URL(this.frontendUrl).origin
          page.on('request', request => {
            const url = request.url()
            try {
              if (url.startsWith('data:') || url.startsWith('blob:') || url === 'about:blank' || new URL(url).origin === frontendOrigin) void request.continue()
              else void request.abort()
            } catch { void request.abort() }
          })
          const item = { page, renders: 0, busy: true }
          this.pages.push(item)
          return item
        } finally { this.creating--; this.waiting.shift()?.() }
      }
      await new Promise<void>(resolve => this.waiting.push(resolve))
    }
  }

  private async release(item: PooledPage) {
    item.busy = false
    if (++item.renders >= 50 || item.page.isClosed()) {
      this.pages = this.pages.filter(entry => entry !== item)
      await item.page.close().catch(() => {})
    }
    this.waiting.shift()?.()
  }

  async close() {
    await this.browser?.close()
    this.browser = undefined
    this.pages = []
  }

  async render(sceneGraph: ExportProject, requested: number[] = []) {
    const item = await this.acquire()
    try {
      const { page } = item
      await page.goto(new URL('/export-view', this.frontendUrl).href, { waitUntil: 'networkidle2', timeout: 30000 })
      await page.waitForFunction(() => !!(window as any).__motionslides_store__, { timeout: 15000 })
      await page.evaluate(data => {
        const store = (window as any).__motionslides_store__
        store.setState({ projects: [data.project], activeProjectId: data.project.id, activeSlideIndex: 0, previousSlideIndex: null, playbackSettings: { ...store.getState().playbackSettings, ...data.playbackSettings } })
      }, sceneGraph)
      const tiles: Array<{ input: Buffer; left: number; top: number }> = []
      const telemetry: Telemetry[] = []
      const flaggedSlidePngs: Array<{ slideIndex: number; pngBase64: string }> = []
      for (let slideIndex = 0; slideIndex < sceneGraph.project.slides.length; slideIndex++) {
        await page.evaluate(index => (window as any).__motionslides_store__.setState({ activeSlideIndex: index, previousSlideIndex: null }), slideIndex)
        await page.waitForFunction(id => document.querySelector('[data-canvas-board]')?.getAttribute('data-slide-id') === id, { timeout: 5000 }, sceneGraph.project.slides[slideIndex].id)
        await page.evaluate(() => document.fonts.ready)
        await new Promise(resolve => setTimeout(resolve, 120))
        await page.evaluate(() => { for (const animation of document.getAnimations()) { try { animation.finish() } catch { /* Infinite decorative animations have no finite endpoint. */ } } })
        const current = await page.evaluate((index): Telemetry => {
          const nodes = [...document.querySelectorAll<HTMLElement>('.canvas-element[data-element-id]')]
          const contentNodes = nodes.filter(node => ['text', 'table', 'code'].includes(node.dataset.elementType ?? ''))
          const textNodes = nodes.filter(node => node.dataset.elementType === 'text')
          const clips = (node: HTMLElement) => {
            const content = node.dataset.elementType === 'text' ? node.querySelector<HTMLElement>('[data-text-content]') : node
            if (!content) return false
            if (content.scrollHeight > content.clientHeight + 2 || content.scrollWidth > content.clientWidth + 2) return true
            const frame = content.getBoundingClientRect()
            return [...content.children].some(child => { const r = child.getBoundingClientRect(); return r.bottom > frame.bottom + 2 || r.right > frame.right + 2 || r.top < frame.top - 2 || r.left < frame.left - 2 })
          }
          const collisions: Array<[string, string]> = []
          for (let a = 0; a < textNodes.length; a++) for (let b = a + 1; b < textNodes.length; b++) {
            const x = textNodes[a].getBoundingClientRect(), y = textNodes[b].getBoundingClientRect()
            if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 4 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 4) collisions.push([textNodes[a].dataset.elementId ?? '', textNodes[b].dataset.elementId ?? ''])
          }
          return {
            slideIndex: index,
            fontsReady: document.fonts.status === 'loaded',
            brokenImages: [...document.images].filter(image => !image.complete || image.naturalWidth === 0).map(image => image.src),
            overflowNodes: contentNodes.filter(clips).map(node => node.dataset.elementId ?? ''),
            collisions,
            boxes: nodes.map(node => { const r = node.getBoundingClientRect(); return { id: node.dataset.elementId ?? '', x: r.x, y: r.y, width: r.width, height: r.height } }),
          }
        }, slideIndex)
        telemetry.push(current)
        const shot = Buffer.from(await page.screenshot({ type: 'webp', quality: 80 }))
        tiles.push({ input: await sharp(shot).resize(640, 360).toBuffer(), left: (slideIndex % 3) * 640, top: Math.floor(slideIndex / 3) * 360 })
        if (flaggedSlidePngs.length < 4 && (requested.includes(slideIndex) || current.brokenImages.length || current.overflowNodes.length)) {
          flaggedSlidePngs.push({ slideIndex, pngBase64: Buffer.from(await page.screenshot({ type: 'png' })).toString('base64') })
        }
      }
      const height = Math.ceil(sceneGraph.project.slides.length / 3) * 360
      const contactSheetBase64 = (await sharp({ create: { width: 1920, height, channels: 3, background: '#FFFFFF' } }).composite(tiles).webp({ quality: 80 }).toBuffer()).toString('base64')
      return { contactSheetBase64, flaggedSlidePngs, telemetry }
    } finally { await this.release(item) }
  }
}
