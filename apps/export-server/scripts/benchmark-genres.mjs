/**
 * Held-out 30-prompt benchmark. Generate each deck outside this script, then save
 * its ExportProject JSON as <id>.json in --decks. This script renders the actual
 * editor canvas through the snapshot service and emits an honest gate report.
 *
 * Usage: node scripts/benchmark-genres.mjs --decks /path/to/decks --output /tmp/genre-benchmark
 *        [--server http://localhost:3001] [--references /path/to/claude-pngs]
 * EXPORT_INTERNAL_SECRET must match the export server. --manifest prints the prompts.
 */
import { readFile, writeFile, mkdir, access } from 'node:fs/promises'
import path from 'node:path'

const genres = {
  pitch: [
    'Create an eight-slide seed pitch for a neighborhood heat-pump installer, including sourced market sizing, a 2×2 competitor map, traction metrics, pricing, roadmap and the funding ask.',
    'Build a Series A pitch for a clinical scheduling startup. Show the problem, product, verified growth metrics, customer quote with attribution, unit economics and an ask.',
    'Pitch a circular-packaging marketplace to impact investors with a clear business model, funnel, market landscape, milestones and cited metrics.',
    'Tell a five-slide founder story for an accessible banking product, ending with evidence, business model and a specific investor ask.',
    'Present a B2B observability company to venture partners using architecture, customer proof, pricing tiers, revenue metrics and a roadmap.',
  ],
  marketing: [
    'Launch a premium running shoe with full-bleed product photography, punchy typography, benefit proof, a gallery and a clear call to action.',
    'Create a launch presentation for a neighborhood coffee festival with an editorial image gallery, timeline, sponsor packages and attendee funnel.',
    'Introduce a sustainable skin-care brand using supplied product photography, botanical color, a testimonial and distribution strategy.',
    'Make a consumer campaign deck for an electric bicycle, alternating emotional images and hard range/price facts with source citations.',
    'Build a gallery-led brand refresh for a small museum, including moodboard, typography rationale, audience segments and rollout sequence.',
  ],
  education: [
    'Teach the history of Kyoto tea architecture with a dated timeline, sourced quotations, image comparisons and a quiet editorial aesthetic.',
    'Explain pollinator ecology to secondary-school students with botanical illustration, a life-cycle timeline and a sourced evidence slide.',
    'Tell the story of the early internet through five milestones, archival imagery, one primary-source quote and a technical comparison.',
    'Create a visual lesson on Bauhaus design with a gallery of reference works, a timeline and a 2×2 style matrix.',
    'Present the evolution of public transit in Lagos using an image-led narrative, dated milestones, a sourced chart and a policy summary.',
  ],
  executive: [
    'Prepare a board readout for a subscription business with sourced KPIs, retention chart, tradeoff table, decision matrix and next-quarter priorities.',
    'Compare three market-entry options for a manufacturing company with a pricing table, risk quadrant, funnel and recommendation.',
    'Summarize an annual sustainability program for directors with verified metrics, timeline, investment scenarios and a decision request.',
    'Show a portfolio review of five products, balancing scorecard data with one large strategic synthesis slide using custom grid.',
    'Present a quarterly operating review with sourced revenue, margin and customer metrics, risks, mitigations and concrete decisions.',
  ],
  technical: [
    'Explain a zero-trust service architecture with native graph nodes and exact directed edges, plus a code walkthrough and latency chart.',
    'Walk engineers through a PostgreSQL migration plan, preserving dependency edges, phases, rollback steps and sourced performance numbers.',
    'Describe a streaming analytics pipeline with ingest, queue, compute and store nodes, a sample code block and error-budget metrics.',
    'Teach a distributed consensus algorithm through three Magic Move architecture states and a code snippet without changing graph topology.',
    'Present an RFC for a cache invalidation service with a native architecture diagram, tradeoff table and measured benchmark data.',
  ],
  brand: [
    'Create a six-slide investor overview using a light pastel brand: primary #FACC15, warm canvas, Outfit headings and Inter body. Maintain readable contrast.',
    'Create a luxury hotel launch deck using dark navy #0F172A, Instrument Serif headings, sparse imagery and high-contrast text.',
    'Create a fintech product story using high-chroma pink #EC4899, Plus Jakarta Sans, crisp cards and strict contrast.',
    'Create an enterprise board deck for a forest-green #17644A brand with light canvas, restrained typography and no unrelated colors.',
    'Create a cultural institution presentation using deep burgundy #6D1E36, cream canvas, Playfair headings and editorial columns.',
  ],
}
const manifest = Object.entries(genres).flatMap(([genre, prompts]) => prompts.map((prompt, index) => ({ id: `${genre}-${index + 1}`, genre, prompt })))
const args = process.argv.slice(2)
const flag = (name, fallback) => { const i = args.indexOf(name); return i < 0 ? fallback : args[i + 1] }
if (args.includes('--manifest')) { console.log(JSON.stringify(manifest, null, 2)); process.exit(0) }
const decks = flag('--decks', '')
const output = path.resolve(flag('--output', '/tmp/motionslides-genre-benchmark'))
const server = flag('--server', 'http://localhost:3001')
const references = flag('--references', '')
if (!decks) throw new Error('--decks directory is required; benchmark decks must be generated from the held-out prompts first.')
if (!process.env.EXPORT_INTERNAL_SECRET) throw new Error('EXPORT_INTERNAL_SECRET is required for the snapshot service.')
await mkdir(output, { recursive: true })
await writeFile(path.join(output, 'manifest.json'), JSON.stringify(manifest, null, 2))
const knownTypes = new Set(['text', 'shape', 'image', 'chart', 'table', 'code', 'section', 'line'])
const luminance = color => {
  const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16) / 255)
  const [r, g, b] = rgb.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
const hex = value => /^#[0-9a-f]{6}$/i.test(value ?? '')
const contains = (a, b) => !!(a.position && a.size && b.position && b.size && a.position.x <= b.position.x && a.position.y <= b.position.y && a.position.x + a.size.width >= b.position.x + b.size.width && a.position.y + a.size.height >= b.position.y + b.size.height)
const blend = (foreground, background, opacity) => {
  const alpha = Math.max(0, Math.min(1, Number.isFinite(opacity) ? opacity : 1))
  return `#${[1, 3, 5].map(i => Math.round(parseInt(foreground.slice(i, i + 2), 16) * alpha + parseInt(background.slice(i, i + 2), 16) * (1 - alpha)).toString(16).padStart(2, '0')).join('')}`
}
function worstImageContrast(ink, scrim, opacity) {
  const dark = blend(scrim, '#000000', opacity)
  const light = blend(scrim, '#FFFFFF', opacity)
  const inkL = luminance(ink)
  if (inkL >= luminance(dark) && inkL <= luminance(light)) return 1
  return Math.min(contrast(ink, dark), contrast(ink, light))
}
function contrastViolations(slides) {
  return slides.flatMap((slide, index) => (slide.elements ?? []).filter(element => element.type === 'text').flatMap(text => {
    const surfaces = slide.elements.filter(element => element.type === 'shape' && ['surface', 'background'].includes(element.designRole) && element.zIndex < text.zIndex && hex(element.content?.fill) && contains(element, text)).sort((a, b) => a.zIndex - b.zIndex)
    const top = surfaces.at(-1)
    const image = slide.elements.filter(element => element.type === 'image' && element.zIndex < text.zIndex && contains(element, text)).sort((a, b) => a.zIndex - b.zIndex).at(-1)
    const ink = text.content?.color
    if (!hex(ink)) return [{ slideIndex: index, elementId: text.id, reason: 'contrast-unmeasured' }]
    let ratio
    if (image && (!top || image.zIndex >= top.zIndex)) return [{ slideIndex: index, elementId: text.id, reason: 'contrast-unmeasured-over-image' }]
    if (image && top) ratio = worstImageContrast(ink, top.content.fill, top.opacity ?? 1)
    else if (top && top.opacity < 1 && hex(slide.background)) ratio = contrast(ink, blend(top.content.fill, slide.background, top.opacity))
    else {
      const background = top?.content?.fill ?? slide.background
      if (!hex(background)) return [{ slideIndex: index, elementId: text.id, reason: 'contrast-unmeasured' }]
      ratio = contrast(ink, background)
    }
    return ratio < 4.5 ? [{ slideIndex: index, elementId: text.id, ratio }] : []
  }))
}
const results = []
for (const item of manifest) {
  const file = path.join(decks, `${item.id}.json`)
  let sceneGraph
  try { sceneGraph = JSON.parse(await readFile(file, 'utf8')) }
  catch { results.push({ ...item, status: 'missing-deck' }); continue }
  const slides = sceneGraph.project?.slides ?? []
  const elements = slides.flatMap(slide => slide.elements ?? [])
  const opaque = elements.filter(element => !knownTypes.has(element.type) || !element.id || !element.position || !element.size)
  const duplicateIds = slides.flatMap((slide, slideIndex) => {
    const seen = new Set()
    return (slide.elements ?? []).filter(element => { if (seen.has(element.id)) return true; seen.add(element.id); return false }).map(element => ({ slideIndex, id: element.id }))
  })
  const contrastIssues = contrastViolations(slides)
  const response = await fetch(new URL('/api/render/snapshots', server), {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-MotionSlides-Internal-Key': process.env.EXPORT_INTERNAL_SECRET },
    body: JSON.stringify({ sceneGraph }),
  }).catch(() => null)
  if (!response?.ok) { results.push({ ...item, status: 'render-failed', statusCode: response?.status ?? null }); continue }
  const snapshot = await response.json()
  await writeFile(path.join(output, `${item.id}-contact.webp`), Buffer.from(snapshot.contactSheetBase64, 'base64'))
  const brokenImages = snapshot.telemetry.flatMap(slide => slide.brokenImages)
  const overflowNodes = snapshot.telemetry.flatMap(slide => slide.overflowNodes)
  const referencePath = references ? path.join(references, `${item.id}.png`) : null
  const hasReference = referencePath ? await access(referencePath).then(() => true, () => false) : false
  results.push({ ...item, status: opaque.length || duplicateIds.length || contrastIssues.length || brokenImages.length || overflowNodes.length ? 'failed-static-gates' : 'awaiting-human-review', slideCount: slides.length, elementCount: elements.length, opaqueElements: opaque.length, duplicateIds, contrastIssues, brokenImages, overflowNodes, candidateContactSheet: `${item.id}-contact.webp`, referencePath: hasReference ? referencePath : null })
}
await writeFile(path.join(output, 'report.json'), JSON.stringify({ generatedAt: new Date().toISOString(), results, humanParityReview: 'pending' }, null, 2))
const failures = results.filter(item => item.status !== 'awaiting-human-review')
console.log(`${results.length} prompts: ${results.length - failures.length} passed static gates; ${failures.length} missing or failing. Human parity review remains required.`)
if (failures.length) process.exitCode = 1
