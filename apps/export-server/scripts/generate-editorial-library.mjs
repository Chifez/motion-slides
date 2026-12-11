/** Regenerate the 24 pinned first-party WebP plates used when stock APIs are unavailable. */
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { CURATED_EDITORIAL_LIBRARY, editorialPlateSvg } from '../../web/src/lib/media/editorial-plates.ts'

const directory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web/public/images/library')
await mkdir(directory, { recursive: true })
for (const plate of CURATED_EDITORIAL_LIBRARY) {
  const svg = editorialPlateSvg(plate.direction, plate.motif)
  await sharp(Buffer.from(svg)).webp({ quality: 84, effort: 6 }).toFile(path.join(directory, `${plate.id}.webp`))
}
console.log(`Generated ${CURATED_EDITORIAL_LIBRARY.length} editorial WebP plates in ${directory}`)
