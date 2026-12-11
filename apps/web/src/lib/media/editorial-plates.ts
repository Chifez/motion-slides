import { DESIGN_DIRECTIONS, DESIGN_DIRECTION_IDS, type DesignDirectionId } from '../agent/design/directions.ts'

export const EDITORIAL_MOTIFS = ['arches', 'orbit', 'steps', 'contours'] as const
export type EditorialMotif = typeof EDITORIAL_MOTIFS[number]

const TAGS: Record<EditorialMotif, string[]> = {
  arches: ['architecture', 'interior', 'culture', 'city', 'heritage', 'space'],
  orbit: ['science', 'technology', 'system', 'network', 'future', 'ideas'],
  steps: ['growth', 'strategy', 'business', 'progress', 'roadmap', 'product'],
  contours: ['nature', 'landscape', 'climate', 'research', 'water', 'earth'],
}

export const CURATED_EDITORIAL_LIBRARY = DESIGN_DIRECTION_IDS.flatMap(direction =>
  EDITORIAL_MOTIFS.map(motif => ({
    id: `${direction}-${motif}`,
    direction,
    motif,
    src: `/images/library/${direction}-${motif}.webp`,
    width: 1280,
    height: 720,
    alt: `${DESIGN_DIRECTIONS[direction].name} geometric ${motif} illustration`,
    attribution: 'MotionSlides editorial library',
    dominantColor: DESIGN_DIRECTIONS[direction].canvas,
    tags: TAGS[motif],
  })),
)

/** Pure vector source for the pinned first-party WebP plates. Never inserted as a slide blob. */
export function editorialPlateSvg(direction: DesignDirectionId, motif: EditorialMotif): string {
  const d = DESIGN_DIRECTIONS[direction]
  const frame = `<rect width="1280" height="720" fill="${d.canvas}"/><rect x="52" y="52" width="1176" height="616" fill="${d.surface}"/>`
  const shapes: Record<EditorialMotif, string> = {
    arches: `<circle cx="960" cy="230" r="172" fill="${d.secondary}"/><path d="M178 618V356a180 180 0 0 1 360 0v262Z" fill="${d.accent}"/><path d="M316 618V378a80 80 0 0 1 160 0v240Z" fill="${d.canvas}"/><path d="M604 618V290a230 230 0 0 1 460 0v328Z" fill="${d.ink}" opacity=".82"/><path d="M730 618V326a106 106 0 0 1 212 0v292Z" fill="${d.surface}"/>`,
    orbit: `<circle cx="640" cy="360" r="244" fill="none" stroke="${d.border}" stroke-width="4"/><circle cx="640" cy="360" r="170" fill="none" stroke="${d.accent}" stroke-width="42"/><circle cx="640" cy="360" r="94" fill="${d.secondary}"/><circle cx="640" cy="360" r="32" fill="${d.ink}"/><circle cx="874" cy="288" r="36" fill="${d.accent}"/><circle cx="282" cy="172" r="24" fill="${d.secondary}"/><circle cx="1002" cy="558" r="18" fill="${d.ink}"/>`,
    steps: `<path d="M80 600h260V442h230V312h242V178h388v442H80Z" fill="${d.accent}"/><path d="M80 600h260V442h230V312h242V178h388" fill="none" stroke="${d.ink}" stroke-width="8"/><rect x="120" y="480" width="116" height="116" fill="${d.secondary}"/><circle cx="960" cy="312" r="100" fill="${d.canvas}"/><path d="M134 168h530M134 202h400M134 236h280" stroke="${d.border}" stroke-width="8"/>`,
    contours: `${Array.from({ length: 9 }, (_, i) => `<path d="M${-110 + i * 28} ${522 + i * 25}C${160 + i * 24} ${290 - i * 10} ${360 + i * 27} ${740 - i * 30} ${650 + i * 21} ${420 - i * 20}S${1020 + i * 19} ${160 + i * 18} 1390 ${360 + i * 26}" fill="none" stroke="${i % 3 === 0 ? d.accent : d.ink}" stroke-width="${i % 3 === 0 ? 8 : 3}" opacity="${i % 3 === 0 ? 0.8 : 0.35}"/>`).join('')}<circle cx="980" cy="226" r="90" fill="${d.secondary}"/>`,
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">${frame}${shapes[motif]}</svg>`
}
