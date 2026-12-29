/** Runtime design knowledge shared by Copilot and MCP. No browser dependencies. */
export const DESIGN_DIRECTION_IDS = ['editorial', 'vibrant', 'studio', 'botanical', 'technical', 'minimal'] as const
export type DesignDirectionId = typeof DESIGN_DIRECTION_IDS[number]

export type CardStyle = 'glass' | 'elevated' | 'hairline' | 'brutalist'
export type CanvasTexture = 'clean' | 'spotlight' | 'dot-grid'

export interface DesignDirection {
  name: string
  suitableFor: string
  composition: string
  avoid: string
  canvas: string
  surface: string
  ink: string
  muted: string
  accent: string
  accentInk: string
  secondary: string
  border: string
  headingFont: string
  bodyFont: string
  cardStyle?: CardStyle
  cardRadius?: number
  canvasTexture?: CanvasTexture
}

export const DESIGN_DIRECTIONS: Record<DesignDirectionId, DesignDirection> = {
  editorial: {
    name: 'Editorial paper', suitableFor: 'Strategy, thought leadership, research, investor narratives',
    composition: 'Warm paper, serif display headlines, asymmetric columns, fine rules and generous margins.',
    avoid: 'Glass cards, neon glows, decorative dashboard widgets.',
    canvas: '#F6F1E8', surface: '#EAE2D6', ink: '#24231F', muted: '#625B52',
    accent: '#A43D2D', accentInk: '#FFFFFF', secondary: '#315C51', border: '#C7BBAA',
    headingFont: 'Playfair Display', bodyFont: 'Inter',
    cardStyle: 'hairline', cardRadius: 10, canvasTexture: 'clean',
  },
  vibrant: {
    name: 'Vibrant launch', suitableFor: 'Creative launches, consumer products, education, energetic storytelling',
    composition: 'Cream canvas with large violet and citrus color fields; oversized type and alternating quiet slides.',
    avoid: 'Using every color on every slide, gradients behind small text, repeated identical cards.',
    canvas: '#FFF9ED', surface: '#EEE5FF', ink: '#271341', muted: '#695578',
    accent: '#6836CC', accentInk: '#FFFFFF', secondary: '#E7FA77', border: '#C9B5E4',
    headingFont: 'Outfit', bodyFont: 'Inter',
    cardStyle: 'elevated', cardRadius: 22, canvasTexture: 'spotlight',
  },
  studio: {
    name: 'Midnight studio', suitableFor: 'Cinematic product stories, events, bold executive presentations',
    composition: 'Ink canvas, coral emphasis, restrained lavender surfaces, one dominant statement per slide.',
    avoid: 'Low-contrast gray copy, indiscriminate glowing outlines, small paragraphs.',
    canvas: '#171522', surface: '#292538', ink: '#FAF7FF', muted: '#C4BACC',
    accent: '#FFB19A', accentInk: '#291810', secondary: '#C7B9FF', border: '#665B78',
    headingFont: 'Outfit', bodyFont: 'Inter',
    cardStyle: 'glass', cardRadius: 18, canvasTexture: 'spotlight',
  },
  botanical: {
    name: 'Botanical fieldnotes', suitableFor: 'Sustainability, culture, healthcare, human-centered stories',
    composition: 'Sage surfaces, forest typography, serif statements, measured rhythm and open space.',
    avoid: 'Invented organic imagery, unnecessary diagrams, pale green body text.',
    canvas: '#F0F3E8', surface: '#DDE7D1', ink: '#203A30', muted: '#506451',
    accent: '#295C43', accentInk: '#FFFFFF', secondary: '#D9A867', border: '#A8B9A1',
    headingFont: 'Playfair Display', bodyFont: 'Inter',
    cardStyle: 'hairline', cardRadius: 16, canvasTexture: 'clean',
  },
  technical: {
    name: 'Technical blueprint', suitableFor: 'Architecture, engineering walkthroughs, developer education',
    composition: 'Obsidian canvas with a faint dot grid, elevated zinc cards with hairline borders, one restrained cobalt accent for focus, native diagrams and code; color expresses roles, never new connections.',
    avoid: 'Navy-and-neon palettes, solid accent floods behind body copy, emoji numbering, decorative connectors, changing topology for symmetry, styling every node as primary.',
    canvas: '#09090B', surface: '#15171E', ink: '#FAFAFA', muted: '#A1A1AA',
    accent: '#60A5FA', accentInk: '#0A1628', secondary: '#A78BFA', border: '#2A2E3A',
    headingFont: 'Space Grotesk', bodyFont: 'Inter',
    cardStyle: 'glass', cardRadius: 12, canvasTexture: 'dot-grid',
  },
  minimal: {
    name: 'Precise minimal', suitableFor: 'Enterprise reports, analytical comparisons, formal briefings',
    composition: 'White canvas, charcoal type, cobalt emphasis, aligned grids and ample space.',
    avoid: 'Filler graphics, ornamental backgrounds, unnecessary boxed content.',
    canvas: '#FFFFFF', surface: '#EEF2F7', ink: '#172338', muted: '#556279',
    accent: '#254FC5', accentInk: '#FFFFFF', secondary: '#C9D8FF', border: '#B9C5D6',
    headingFont: 'Inter', bodyFont: 'Inter',
    cardStyle: 'hairline', cardRadius: 12, canvasTexture: 'clean',
  },
}

export const COMPOSITION_GUIDANCE = {
  hero: 'Opening claim: title, optional subtitle and kicker. Large type beside a bold color field.',
  section: 'A short chapter transition. Large type on the accent color; no body blocks.',
  statement: 'One decisive idea or quote, optional supporting subtitle. Never invent an attribution.',
  split: 'Two arguments or perspectives. Exactly two content items, each with a heading and short body.',
  bento: 'Three pillars with one dominant card. Exactly three items; the first carries the main idea.',
  roadmap: 'Two to four phases. Use only supplied phase names and descriptions; no fabricated completion status.',
  metric: 'One sourced metric. Supply one item (`value`, `heading`, `body`) plus top-level slide `source` (use a real citation, or e.g. "Illustrative back-of-the-envelope estimate" for estimates).',
  closing: 'A clear recommendation and next action. Title and subtitle; no generic thank-you filler.',
  architecture: 'Native graph with explicit nodes and directed edges; existing graph layout engine retains topology.',
  chart: 'Native chart with supplied data and a takeaway title, never decorative bars standing in for data.',
  table: 'Native comparison table with stable row IDs; keep dense detail in notes or additional slides.',
  code: 'Native syntax-highlighted code. Stable IDs and line highlights for walkthroughs, exact source code.',
  'quadrant-2x2': 'Positioning or prioritisation matrix. Supply axes {xLow,xHigh,yLow,yHigh} and exactly four items ordered top-left, top-right, bottom-left, bottom-right (top is yHigh, right is xHigh). Mark at most one item featured.',
  funnel: 'Three to five narrowing stages. Every item needs a heading and a value; body is an optional caption. When values include numbers, supply top-level slide `source` (citation or illustrative estimate label).',
  timeline: 'Three to five milestones in order. Every item needs a heading and a value holding its date or era; body is optional. Do not invent dates.',
  'pricing-tiers': 'Two or three options. Each item needs a heading (name), a value (price) and a body of three to five newline-separated features. Mark the recommended option featured.',
  'quote-portrait': 'One real quotation as the title (never fabricate), the speaker as source (required), their role as subtitle, and an optional portrait image.',
  'multi-metric': 'Two to four statistics. Every item needs `value` and `heading`; `body` gives context. Supply top-level slide `source` (use a real citation, or e.g. "Illustrative back-of-the-envelope estimate" for estimates). Mark one item featured.',
  'full-bleed-image': 'Edge-to-edge photograph (image required, alt text required) with a translucent text panel. Use for emotional openers and chapter breaks.',
  'image-gallery': 'Two or three images (supply `images`, each with alt text) with optional captions beneath. Use for moodboards, product shots and visual comparison.',
  'custom-grid': 'A 12-column by 8-row content grid. Supply non-overlapping cells with stable IDs and text, stat, list, image or callout slots. Title remains above the grid.',
  blocks: 'Gamma-style free-form flex layout (`blocks: { direction: "row" | "column", children }`) mixing stacks, elevated/accent cards, icon items, progress bars, stats, badges, callouts, and embedded ELK diagrams, charts, tables, or code inside weighted columns.',
} as const

export const COMPOSITION_IDS = Object.keys(COMPOSITION_GUIDANCE) as Array<keyof typeof COMPOSITION_GUIDANCE>
