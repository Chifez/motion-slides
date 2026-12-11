// ─────────────────────────────────────────────
// Editor Configuration Constants
// ─────────────────────────────────────────────

import type { ShapeType } from '@motionslides/shared'

/** Supported programming languages for code blocks */
export const CODE_LANGUAGES = [
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'python', label: 'Python' },
  { value: 'bash', label: 'Bash' },
  { value: 'json', label: 'JSON' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'sql', label: 'SQL' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
  { value: 'java', label: 'Java' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
] as const

/** Shape type options for the inspector dropdown */
export const SHAPE_OPTIONS: { value: ShapeType; label: string }[] = [
  { value: 'rectangle', label: 'Rectangle' },
  { value: 'circle', label: 'Circle / Cycle' },
  { value: 'database', label: 'Database' },
  { value: 'server', label: 'Server' },
  { value: 'cloud', label: 'Cloud' },
  { value: 'client', label: 'Client / Screen' },
  { value: 'diamond', label: 'Diamond' },
  { value: 'user', label: 'User / Actor' },
  { value: 'bucket', label: 'Storage / Bucket' },
  { value: 'queue', label: 'Queue' },
  { value: 'document', label: 'Document' },
  { value: 'aws-icon', label: 'AWS Icon' },
  { value: 'gcp-icon', label: 'GCP Icon' },
]

/** Font weight mapping for text elements */
export const FONT_WEIGHT_MAP = {
  normal: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
} as const

/** Available font families for text elements */
export const FONT_FAMILIES = [
  { value: 'Inter', label: 'Inter', category: 'sans-serif' },
  { value: 'Outfit', label: 'Outfit', category: 'sans-serif' },
  { value: 'Playfair Display', label: 'Playfair Display', category: 'serif' },
  { value: 'Instrument Serif', label: 'Instrument Serif', category: 'serif' },
  { value: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans', category: 'sans-serif' },
  { value: 'Space Grotesk', label: 'Space Grotesk', category: 'sans-serif' },
  { value: 'JetBrains Mono', label: 'JetBrains Mono', category: 'monospace' },
  { value: 'Georgia', label: 'Georgia', category: 'serif' },
  { value: 'Arial', label: 'Arial', category: 'sans-serif' },
  { value: 'Times New Roman', label: 'Times New Roman', category: 'serif' },
  { value: 'Courier New', label: 'Courier New', category: 'monospace' },
] as const

/** Resize handle positions */
export const RESIZE_HANDLES = ['tl', 'tm', 'tr', 'ml', 'mr', 'bl', 'bm', 'br'] as const

/** Default configs for creating new elements from the toolbar */
export const DEFAULT_TEXT_ELEMENT = {
  type: 'text' as const,
  position: { x: 440, y: 330 },
  size: { width: 400, height: 60 },
  rotation: 0,
  opacity: 1,
  zIndex: 10,
  content: {
    value: 'Text',
    fontSize: 28,
    fontWeight: 'bold' as const,
    fontFamily: 'Inter',
    fontStyle: 'normal' as const,
    color: '#ffffff',
    align: 'center' as const,
    listStyle: 'none' as const,
  },
  autoHeight: true,
}

export const DEFAULT_CODE_ELEMENT = {
  type: 'code' as const,
  position: { x: 430, y: 280 },
  size: { width: 420, height: 160 },
  rotation: 0,
  opacity: 1,
  zIndex: 10,
  content: { value: '// write code here\n', language: 'javascript' },
}

export const DEFAULT_SHAPE_ELEMENT = {
  type: 'shape' as const,
  position: { x: 580, y: 300 },
  size: { width: 120, height: 120 },
  rotation: 0,
  opacity: 1,
  zIndex: 10,
  content: { shapeType: 'rectangle' as const, fill: '#1e3a5f', stroke: '#3b82f6', label: 'Service' },
}

export const DEFAULT_LINE_ELEMENT = {
  type: 'line' as const,
  position: { x: 540, y: 310 },
  size: { width: 200, height: 100 },
  rotation: 0,
  opacity: 1,
  zIndex: 5,
  content: {
    lineType: 'straight' as const,
    x1: 0, y1: 0,
    x2: 1, y2: 1,
    style: 'solid' as const,
    arrow: 'none' as const,
    color: 'rgba(255,255,255,0.5)',
    strokeWidth: 2,
  },
}

export const DEFAULT_CHART_ELEMENT = {
  type: 'chart' as const,
  position: { x: 440, y: 220 },
  size: { width: 400, height: 280 },
  rotation: 0,
  opacity: 1,
  zIndex: 10,
  content: {
    chartType: 'bar' as const,
    data: [
      { label: 'A', value: 45 },
      { label: 'B', value: 72 },
      { label: 'C', value: 38 },
      { label: 'D', value: 65 },
    ],
    showLabels: true,
    showGrid: true,
    colors: ['#3b82f6', '#10b981', '#f59e0b', '#ef4444'],
  },
}

/** Line type presets for the toolbar dropdown */
export const LINE_TYPE_OPTIONS = [
  { value: 'straight', label: 'Straight', icon: '—' },
  { value: 'elbow', label: 'Elbow', icon: '⌐' },
  { value: 'curved', label: 'Curved', icon: '∿' },
  { value: 'step-after', label: 'Step After', icon: '┐' },
  { value: 'step-before', label: 'Step Before', icon: '└' },
  { value: 'branching', label: 'Branching', icon: '⑂' },
] as const

export const CHART_TYPE_OPTIONS = [
  { value: 'line', label: 'Line', icon: '—' },
  { value: 'bar', label: 'Bar', icon: '▎' },
  { value: 'area', label: 'Area', icon: '△' },
  { value: 'pie', label: 'Pie', icon: '○' },
] as const

export const DEFAULT_TABLE_ELEMENT = {
  type: 'table' as const,
  position: { x: 240, y: 190 },
  size: { width: 800, height: 280 },
  rotation: 0,
  opacity: 1,
  zIndex: 10,
  animation: 'fade-in' as const,
  animationDelay: 0,
  content: {
    title: 'Service SLA Matrix',
    subtitle: 'us-east-1 · Production',
    variant: 'bordered' as const,
    dimUnfocused: true,
    fontSize: 13,
    columns: [
      { id: 'tier', header: 'Service Tier', align: 'left' as const, widthWeight: 1.4 },
      { id: 'latency', header: 'Latency (p99)', align: 'right' as const, widthWeight: 1 },
      { id: 'throughput', header: 'Throughput', align: 'right' as const, widthWeight: 1 },
      { id: 'status', header: 'SLA Status', align: 'center' as const, widthWeight: 1 },
    ],
    rows: [
      {
        id: 'row-edge',
        cells: {
          tier: { text: 'Edge Gateway', mono: false },
          latency: { text: '14 ms', mono: true },
          throughput: { text: '48.2k req/s', mono: true },
          status: { text: 'Healthy', badge: 'Healthy', tone: 'success' as const },
        },
      },
      {
        id: 'row-core',
        cells: {
          tier: { text: 'Core Compute API', mono: false },
          latency: { text: '38 ms', mono: true },
          throughput: { text: '21.6k req/s', mono: true },
          status: { text: 'Optimal', badge: 'Optimal', tone: 'info' as const },
        },
      },
      {
        id: 'row-batch',
        cells: {
          tier: { text: 'Ingest Workers', mono: false },
          latency: { text: '185 ms', mono: true },
          throughput: { text: '9.4k jobs/s', mono: true },
          status: { text: 'Degraded', badge: 'Degraded', tone: 'warning' as const },
        },
      },
      {
        id: 'row-replica',
        cells: {
          tier: { text: 'Read Replica Pool', mono: false },
          latency: { text: '22 ms', mono: true },
          throughput: { text: '31.0k req/s', mono: true },
          status: { text: 'Healthy', badge: 'Healthy', tone: 'success' as const },
        },
      },
    ],
  },
}

export const CURATED_IMAGE_PRESETS = [
  {
    id: 'editorial-studio',
    label: 'Architectural Light',
    src: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1200&q=80',
    alt: 'Minimalist sunlit studio workspace with glass partitions',
    attribution: 'Photo via Unsplash',
  },
  {
    id: 'product-material',
    label: 'Warm Geometry',
    src: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=1200&q=80',
    alt: 'Warm architectural interior with natural wood and clean daylight',
    attribution: 'Photo via Unsplash',
  },
  {
    id: 'botanical-leaf',
    label: 'Botanical Study',
    src: 'https://images.unsplash.com/photo-1466692476868-aef1dfb1e735?auto=format&fit=crop&w=1200&q=80',
    alt: 'Close-up green botanical foliage in soft daylight',
    attribution: 'Photo via Unsplash',
  },
  {
    id: 'abstract-flow',
    label: 'Vibrant Gradient',
    src: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1200&q=80',
    alt: 'Abstract fluid 3D ribbon waves in violet and coral tones',
    attribution: 'Photo via Unsplash',
  },
] as const

export const DEFAULT_IMAGE_ELEMENT = {
  type: 'image' as const,
  position: { x: 680, y: 120 },
  size: { width: 520, height: 480 },
  rotation: 0,
  opacity: 1,
  zIndex: 5,
  animation: 'fade-in' as const,
  animationDelay: 0,
  content: {
    src: CURATED_IMAGE_PRESETS[0].src,
    alt: CURATED_IMAGE_PRESETS[0].alt,
    decorative: false,
    objectFit: 'cover' as const,
    focalPoint: { x: 0.5, y: 0.5 },
    cornerRadius: 20,
    mask: 'rounded' as const,
    attribution: CURATED_IMAGE_PRESETS[0].attribution,
  },
}
