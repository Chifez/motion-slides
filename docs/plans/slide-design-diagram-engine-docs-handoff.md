# Handoff Specification: Keynote-Grade Slide Design Engine, Eraser-Grade Diagram Layout Kernel & Public Documentation (`/docs`)

**Target Audience:** Autonomous Coding Agent / Engineer implementing the next major milestone phase of MotionSlides.  
**Reviewer / Verifier:** Antigravity Architect (will perform zero-regression verification, monorepo typecheck, test suite execution, and ADR static audit upon completion).  
**Status:** Ready for Implementation.  
**Prerequisites Completed:** Milestones 1 & 2 (Native Primitives, Pure AST Tool Engine) and Milestones 3 & 4 (Hashed PATs, MCP Streamable HTTP `/api/mcp`, OAuth 2.1 Discovery & Consent, Revision Concurrency, Review UI).

---

## 1. Executive Summary & Goals

MotionSlides is designed to be the modern motion-first presentation engine for engineering and product teams—combining spatial canvas freedom, Keynote-grade typographic elegance, Eraser.io-grade automated architectural diagramming, git-style version control, and external agent automation via Model Context Protocol (MCP).

While previous milestones established the AST agent engine, streamable HTTP MCP server, and versioning primitives, this phase addresses three fundamental user needs:

1. **Keynote-Grade Slide Design Engine**: Eliminate the "monotone blue card" aesthetic. Upgrade slide synthesis and styling with atmospheric CSS gradient backdrops, 60-30-10 semantic palette distributions, refined typography (letter-spacing tracking, variable line heights, kicker pills, stat callouts), elevated glass surfaces, and 5 distinct presentation archetypes.
2. **Eraser.io-Grade Complex Diagram Layout Kernel**: Replace the rigid `dagre` layout with a pure TypeScript/JavaScript `elkjs` (Eclipse Layout Kernel) layered engine. Support multi-tier nested container sections with true internal padding, content-aware node sizing, obstacle-avoiding orthogonal edge routing with waypoint storage, and port spreading for high-fan-in nodes, backed by a 15–25 node geometric stress test.
3. **Architectural Dark Public Documentation Portal (`/docs`)**: Build a comprehensive, public-facing documentation system within the web app matching the `#070709` landing aesthetic, featuring responsive sidebar navigation, copyable snippets, and exhaustive walkthroughs of all product capabilities (Canvas, Motion/Magic Move, Git Version Control, In-App Copilot, Remote MCP & OAuth 2.1, and Headless Video Export).

---

## 2. Inviolable Architectural & Engineering Rules

Any agent implementing this specification MUST strictly follow these repository constraints:

1. **Pure Agent Engine Boundary (`engine.test.ts`)**:
   - `apps/web/src/lib/agent/tools.ts`, `apps/web/src/lib/agent/engine/*`, and `apps/web/src/lib/agent/tools/*-tools.ts` must remain **100% pure**.
   - **NEVER** import `useEditorStore`, `@/store/editor-store`, browser/DOM globals (`window`, `document`, `localStorage`, `indexedDB`), or server database modules (`@/lib/db/*`) inside that subgraph.
   - Any layout engine integrated into `diagram-tools.ts` must run purely in memory (like `elkjs/lib/elk.bundled.js`).
2. **React 19 & ADR Rules (`.agents/rules/react.md` & `docs/adr/`)**:
   - **Atomic Zustand Selectors (ADR-0001)**: Always use `useEditorStore((s) => s.field)`. Never destructure the full store: `const { ... } = useEditorStore()`.
   - **No Manual Memoization**: Do NOT write manual `useMemo`, `useCallback`, or `React.memo` unless fixing an identified profiling bottleneck. Trust the React Compiler.
   - **Strict `useEffect` Rules**: Never calculate derived state in effects; never trigger user actions in effects; async effects must use `AbortController` or `let ignore = false`; all timers and subscriptions must return explicit cleanups.
   - **Component Conventions**: Standard function declarations only (`export function MyComponent(...)`); never `React.FC`; named exports over default exports; explicit `React.ReactNode` typing.
   - **Tailwind v4 CSS-First (ADR-0007)**: Use CSS custom properties in `apps/web/src/styles.css` (`--ms-bg-surface`, `--ms-bg-base`, `--ms-bg-elevated`, `--ms-border`, etc.). Never create `tailwind.config.*` and never use dynamic template class interpolation (`text-${color}-500`).
   - **TanStack Start Routes (ADR-0005)**: New routes use `createFileRoute('/path')({...})`. Never use Next.js APIs.

---

## 3. Milestone 1 — Keynote-Grade Slide Design System

### 3.1 Root Cause Analysis of Current Deficiencies

1. **Gradient Dropping Bug**:
   - In `apps/web/src/components/editor/canvas-board.tsx` (lines 46–47), `apps/web/src/components/editor/presentation-overlay.tsx` (lines 492–496), and `apps/web/src/components/editor/motion-stage.tsx` (lines 188–189):
     ```tsx
     backgroundColor: (slide.background || '#0a0a0a').startsWith('url') ? 'transparent' : (slide.background || '#0a0a0a'),
     backgroundImage: (slide.background || '#0a0a0a').startsWith('url') ? slide.background : 'none',
     ```
     When `slide.background` is set to a CSS gradient (e.g. `linear-gradient(135deg, #0b0c16 0%, #151828 100%)`), `.startsWith('url')` is `false`. React sets `backgroundColor: 'linear-gradient(...)'`, which is invalid CSS. The browser drops it, rendering plain black.
2. **Hero Subtitle Misplacement Bug**:
   - In `apps/web/src/lib/agent/tools/deck-synthesis-tools.ts` (lines 502–536), `subtitleBox` is computed for hero slides (`x: 160, y: 345, fontSize: 26, align: 'center'`), but the element creation block hardcodes:
     ```ts
     position: { x: 80, y: 100 },
     size: { width: 900, height: 32 },
     fontSize: 18,
     align: 'left',
     ```
     This displaces hero subtitles above the title on the top left.
3. **Monotone Color Flattening**:
   - In `apps/web/src/lib/agent/tools/theme-tools.ts`, `applyDeckTheme` overrides all shapes with a single `cardFill` and `cardStroke`, erasing semantic distinctions between databases, services, and gateways.
4. **Missing Typography Tracking & Card Styling**:
   - `TextContent` lacks `letterSpacing` and `lineHeight`. Headings feel loose, and kicker labels lack the uppercase tracked look (`letter-spacing: 0.1em`).
   - `ShapeContent` lacks corner radius customization, glass blur, and accent rim lighting.

---

### 3.2 Type System Extensions (`packages/shared/src/types.ts`)

Update `packages/shared/src/types.ts`:

```ts
export interface TextContent {
  value: string
  fontSize: number
  fontWeight: 'normal' | 'medium' | 'semibold' | 'bold'
  fontFamily: string
  fontStyle: 'normal' | 'italic'
  color: string
  align: 'left' | 'center' | 'right'
  listStyle?: 'none' | 'bullet' | 'numbered'
  // Typography enhancements:
  lineHeight?: number | string
  letterSpacing?: string // e.g. '-0.02em', '0.12em'
  badge?: boolean        // Renders as a compact kicker pill/capsule
  badgeVariant?: 'subtle' | 'outline' | 'pill'
  textGradient?: string  // e.g. 'linear-gradient(to right, #ffffff, #94a3b8)'
}

export interface ShapeContent {
  shapeType: ShapeType
  fill: string
  stroke: string
  textColor?: string
  label?: string
  iconPath?:     string
  iconCategory?: string
  iconLabel?:    string
  strokeWidth?: number
  sublabel?: string
  isCluster?: boolean
  clusterCount?: number
  stackDirection?: 'right' | 'down' | 'behind'
  // Visual polish & glassmorphism:
  cornerRadius?: number   // Custom rounded corners (default 12 for rounded-rect)
  glass?: boolean         // Enables backdrop-blur and subtle translucent noise
  backdropBlur?: number   // Blur radius in px (default 12)
  accentBar?: 'top' | 'left' | 'none' // Editorial accent color bar
  accentColor?: string    // Color of the accent bar or rim highlight
  shadow?: 'none' | 'sm' | 'md' | 'lg' | 'glow'
}
```

---

### 3.3 Background Helper & Renderer Fixes

Create a shared helper `apps/web/src/lib/canvas-background.ts`:

```ts
import type { CSSProperties } from 'react'

export function getSlideBackgroundStyle(background?: string): CSSProperties {
  const bg = background?.trim() || '#0a0a0a'
  const isImage = bg.startsWith('url')
  const isGradient = bg.includes('gradient(')

  if (isImage || isGradient) {
    return {
      backgroundColor: 'transparent',
      backgroundImage: bg,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
    }
  }

  return {
    backgroundColor: bg,
    backgroundImage: 'none',
  }
}
```

Apply `getSlideBackgroundStyle(slide.background)` across:
1. `apps/web/src/components/editor/canvas-board.tsx`
2. `apps/web/src/components/editor/presentation-overlay.tsx`
3. `apps/web/src/components/editor/motion-stage.tsx`
4. `apps/web/src/routes/export-view.tsx`
5. `apps/web/src/components/editor/prototype/slide-node.tsx`

---

### 3.4 Element Component Enhancements

1. **`apps/web/src/components/editor/elements/text-element.tsx`**:
   - In `commonStyle`:
     ```ts
     lineHeight: content.lineHeight ?? 1.3,
     letterSpacing: content.letterSpacing ?? 'normal',
     ...(content.textGradient ? {
       backgroundImage: content.textGradient,
       WebkitBackgroundClip: 'text',
       WebkitTextFillColor: 'transparent',
     } : {}),
     ```
   - If `content.badge`:
     - Wrap in a pill container with inline padding (`px-3 py-1 rounded-full border`), background (`rgba(255,255,255,0.06)`), and tracked uppercase typography (`letterSpacing: '0.12em'`, `fontSize: 12`, `fontWeight: 'semibold'`).
   - Fix ADR-0001 violation: replace `const { isEditingId, setEditingId } = useEditorStore()` with atomic selectors:
     ```ts
     const isEditingId = useEditorStore((s) => s.isEditingId)
     const setEditingId = useEditorStore((s) => s.setEditingId)
     ```

2. **`apps/web/src/components/editor/elements/shape-element.tsx`**:
   - When rendering `rounded-rectangle` or cards, honor `content.cornerRadius ?? 12`.
   - When `content.glass` is true:
     - Apply CSS backdrop filter `backdrop-filter: blur(${content.backdropBlur ?? 12}px)`.
     - Render subtle 1px inner rim highlight (`box-shadow: inset 0 1px 1px 0 rgba(255, 255, 255, 0.15)`).
   - When `content.accentBar === 'left'` or `'top'`:
     - Render a crisp 3px accent bar in `content.accentColor ?? content.stroke`.

---

### 3.5 Asymmetric Slide Archetypes in `deck-synthesis-tools.ts`

Update `apps/web/src/lib/agent/tools/deck-synthesis-tools.ts`:

1. **Fix `subtitleBox` bug** (line 536):
   - Replace hardcoded `{ x: 80, y: 100 }` with `subtitleBox.position`, `subtitleBox.size`, `subtitleBox.fontSize`, and `subtitleBox.align`.
2. **Add Archetype Blueprints to `DeckSlideSchema`**:
   - Expand `blueprint`:
     ```ts
     z.enum([
       'hero-title',
       'kpi-spotlight',
       'bento-pillars',
       'split-narrative',
       'architecture-diagram',
       'code-deepdive',
       'action-roadmap',
     ])
     ```
3. **Archetype Generation Rules**:
   - **`hero-title`**:
     - Background: Atmospheric radial vignette (`radial-gradient(ellipse at 50% 30%, rgba(99, 102, 241, 0.15) 0%, #070709 70%)`).
     - Kicker pill: `x: 540, y: 180, width: 200, height: 32`, badge: `true`, text: `COMPANY VISION / ANNOUNCEMENT`.
     - Display Title: `x: 140, y: 230, width: 1000, height: 110`, `fontSize: 58`, `fontWeight: 'bold'`, `letterSpacing: '-0.02em'`, `align: 'center'`.
     - Subtitle: `x: 200, y: 355, width: 880, height: 50`, `fontSize: 22`, muted `#94a3b8`, `align: 'center'`.
   - **`kpi-spotlight`**:
     - Top-left header: Title (`x: 80, y: 50, fontSize: 34`) and Subtitle (`x: 80, y: 95, fontSize: 16`).
     - 3 or 4 metric cards spread horizontally across `x: 80` to `1200` (`y: 190, height: 380`):
       - Card shape: `glass: true`, subtle border `rgba(255,255,255,0.08)`.
       - Stat number element: `fontSize: 64`, `fontWeight: 'bold'`, accent colored (`#10b981` / `#6366f1`).
       - Delta badge element: `+142% YoY` in green pill.
       - Metric label: `fontSize: 13`, `letterSpacing: '0.1em'`, uppercase `#94a3b8`.
       - Description: `fontSize: 14`, `#cbd5e1`.
   - **`bento-pillars`**:
     - 3-card asymmetric grid:
       - 1 large hero card spanning 2 columns (`x: 80, y: 180, width: 680, height: 460`).
       - 2 stacked cards on the right (`x: 780, y: 180, width: 420, height: 215` and `x: 780, y: 425, width: 420, height: 215`).
       - Cards include icon badge, heading (`fontSize: 20`), description, and an embedded micro-artifact (code snippet, mini-table, or pill list).
   - **`split-narrative`**:
     - 40/60 horizontal split:
       - Left column (`x: 80, y: 140, width: 440, height: 500`): Kicker, prominent title (`fontSize: 32`), 3 bulleted takeaway points with icons.
       - Right column (`x: 560, y: 140, width: 640, height: 500`): Rich visual artifact (architecture sub-diagram, comparison table, or focused code diff).
   - **`action-roadmap`**:
     - 4 horizontal chronological phase cards across the canvas with status indicators (`COMPLETED`, `IN PROGRESS`, `UPCOMING`), timeline dates, and key deliverable lists.

---

### 3.6 Refined 60-30-10 Design Themes in `theme-tools.ts`

Update `apps/web/src/lib/agent/tools/theme-tools.ts`:

1. Replace flat palettes with full 60-30-10 semantic systems:
   - `linear-obsidian`:
     - 60% Canvas & Surface: `#070709` with radial glow `radial-gradient(circle at 50% 0%, #151828 0%, #070709 65%)`
     - 30% Structural Neutral: `#1e2238` border, `#94a3b8` muted text, `#0f121d` card fill
     - 10% High-Energy Accent: `#6366f1` (Indigo), `#818cf8` highlight
   - `midnight-indigo`:
     - 60% Canvas & Surface: `#0b0c16`, card surface `rgba(18, 20, 38, 0.7)`
     - 30% Structural Neutral: `rgba(255, 255, 255, 0.08)` border, `#cbd5e1` text
     - 10% Accent: `#38bdf8` (Cyan) and `#6366f1` (Indigo)
   - `editorial-ivory`:
     - 60% Canvas & Surface: `#fbfbfd`, card surface `#ffffff`
     - 30% Structural Neutral: `#e2e8f0` border, `#475569` text
     - 10% Accent: `#0f172a` (Deep Slate) and `#2563eb` (Royal Blue)
   - `emerald-telemetry`:
     - 60% Canvas & Surface: `#040d0a`, radial glow `#0a241c`
     - 30% Structural Neutral: `rgba(16, 185, 129, 0.15)` border, `#93c5fd` text
     - 10% Accent: `#10b981` (Emerald) and `#34d399` (Mint)
   - `amber-studio`:
     - 60% Canvas & Surface: `#0e0b07`, radial glow `#261c0d`
     - 30% Structural Neutral: `rgba(245, 158, 11, 0.15)` border, `#d4d4d8` text
     - 10% Accent: `#f59e0b` (Warm Amber) and `#fbbf24` (Gold)
2. **Stop Color Flattening**:
   - In `applyDeckTheme`:
     - Do NOT overwrite every node with identical `t.cardStroke`.
     - Inspect node shape/role:
       - Database / Bucket: subtle amber or emerald accent rim.
       - Core Service / API Gateway: primary theme accent.
       - Client / User: neutral slate rim.
     - Apply 60-30-10 distribution: majority cards remain structural neutral glass (`rgba(255,255,255,0.03)` with `1px rgba(255,255,255,0.08)` border), while only primary/focal nodes receive the 10% vibrant accent stroke!

---

### 3.7 Art Direction & MCP Payload Updates

1. **`apps/web/src/lib/agent/prompts/art-direction.ts`**:
   - Update `MOTION_SLIDES_ART_DIRECTION_PROMPT` to mandate:
     - Asymmetric slide compositions over centered bullet walls.
     - High typographic contrast (Title `56-64px` bold tight tracking, body `14-16px`, kickers `12px` tracked).
     - 60-30-10 color rule.
     - Use of new archetypes (`kpi-spotlight`, `bento-pillars`, `split-narrative`).
2. **`apps/web/src/lib/mcp/handler.ts`**:
   - In MCP `initialize` response, populate `instructions` with the updated art-direction guidelines so Claude Desktop, Claude Web, and Cursor automatically adopt these aesthetics.
   - In MCP tool responses (`create_project`, `batch_operations`, `addSlide`, `synthesizeDeckFromDocument`), return:
     ```ts
     {
       projectId: project.id,
       projectUrl: `https://${origin}/p/${project.id}`,
       embedUrl: `https://${origin}/embed/${project.id}`,
       // ... other data
     }
     ```
     This allows agents in chat interfaces to provide direct clickable links to the live deck and embed previews!
3. **`apps/web/public/skills/motionslides/SKILL.md`**:
   - Update the downloadable skill with the new archetypes, styling rules, and gradient background examples.

---

## 4. Milestone 2 — Eraser.io-Grade Complex Diagram Layout Kernel

### 4.1 Why Dagre Fails on Complex Diagrams

1. **Rigid Hardcoded Node Sizes**: Dagre runs with fixed `140x80` bounds. Long labels clip, icon nodes waste horizontal space, and multi-port nodes crowd their connectors.
2. **Post-Hoc Container Overlaps**: Dagre computes container section boundaries *after* node layout by taking min/max bounding boxes and adding 24px padding. Because the layout engine didn't allocate room for container padding and header labels, containers overlap neighboring nodes and sections.
3. **No Multi-Level Container Hierarchy**: Dagre cannot cleanly handle nested boundaries (e.g., `Cloud Provider -> VPC -> Private Subnet -> Microservices -> Replica Pods`).
4. **Port Stacking & Collisions**: All incoming lines route to `left` or `top`; multiple edges enter at the exact same pixel coordinate, collapsing into an illegible single line.
5. **Lack of Waypoint Routing**: Dagre does not perform obstacle avoidance; connectors slice directly through intervening shapes.
6. **`patchDiagram` Layer Stripping**: When incrementally updating diagrams, `patchDiagram` reads existing shapes into `allActiveNodes`, but `ShapeContent` does not persist `layer`. The existing containers are dropped or misplaced.

---

### 4.2 Layout Engine: Pure `elkjs` Integration

Install `elkjs` in `@motionslides/web`:
```bash
npm --workspace @motionslides/web install elkjs
npm --workspace @motionslides/web install -D @types/elkjs
```

> [!IMPORTANT]
> **Pure Bundled Import**:
> Import ELK from `elkjs/lib/elk.bundled.js`:
> ```ts
> import ELK from 'elkjs/lib/elk.bundled.js'
> ```
> `elk.bundled.js` is pure JavaScript with zero DOM, zero web-worker thread dependencies, zero canvas, and zero native bindings. It executes deterministically via Promises in Node, edge servers, and browsers, preserving the `engine.test.ts` AST purity invariant.

---

### 4.3 Architecture & Implementation of `diagram-tools.ts`

Replace the Dagre implementation in `apps/web/src/lib/agent/tools/diagram-tools.ts` with the new ELK-based engine:

#### 4.3.1 Hierarchical Graph Construction

Construct an `ElkNode` hierarchy supporting arbitrary nesting:

```ts
export interface ElkNodeLayoutInput {
  id: string
  label?: string
  sublabel?: string
  shapeType: ShapeType
  iconPath?: string
  layer?: string        // e.g. "AWS Cloud / VPC / Public Subnet"
  parentLayer?: string  // For multi-level nesting
  fill?: string
  stroke?: string
}

export interface ElkEdgeLayoutInput {
  from: string
  to: string
  label?: string
  style?: 'solid' | 'dashed' | 'dotted'
  flowAnimation?: LineFlowAnimation
  flowSpeed?: LineFlowSpeed
}
```

Layout parameters for `elk.layered`:
```ts
const defaultLayoutOptions = {
  'elk.algorithm': 'layered',
  'elk.direction': direction === 'TB' ? 'DOWN' : 'RIGHT',
  'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
  'elk.spacing.nodeNode': '48',
  'elk.layered.spacing.nodeNodeBetweenLayers': '64',
  'elk.spacing.edgeNode': '32',
  'elk.spacing.edgeEdge': '20',
  'elk.layered.spacing.edgeNodeBetweenLayers': '32',
  'elk.padding': '[top=44,left=28,bottom=28,right=28]',
  'elk.layered.compaction.postCompaction.strategy': 'EDGE_LENGTH',
  'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
  'elk.edgeRouting': 'ORTHOGONAL',
}
```

#### 4.3.2 Content-Aware Dynamic Node Sizing

Calculate dimensions before layout based on content:

```ts
function estimateNodeDimensions(node: ElkNodeLayoutInput): { width: number; height: number } {
  const isIconOnly = node.shapeType === 'aws-icon' || node.shapeType === 'gcp-icon' || node.shapeType === 'icon'
  if (isIconOnly && !node.label) {
    return { width: 64, height: 64 }
  }

  const labelLength = (node.label || '').length
  const sublabelLength = (node.sublabel || '').length
  const maxChars = Math.max(labelLength, sublabelLength)

  // Dynamic width: min 130px, max 240px
  const width = Math.min(240, Math.max(130, Math.round(maxChars * 8.5 + 48)))
  // Dynamic height: single-line 68px, with sublabel 84px
  const height = node.sublabel ? 84 : 68

  return { width, height }
}
```

#### 4.3.3 Port Spreading Algorithm

To eliminate port collisions on nodes with high in-degree or out-degree:
1. Count total outgoing edges per node (`outDegree`) and total incoming edges per node (`inDegree`).
2. Assign spread handle identifiers or relative fractional port offsets:
   - For left-to-right flow, spread outgoing handles across `'right'` boundary with vertical distribution.
   - Spread incoming handles across `'left'` boundary with vertical distribution.
3. If node in-degree > 1, generate distinct handle IDs (e.g. `left-0`, `left-1`, `left-2`) or calculate fractional Y offsets (`node.y + (height / (inDegree + 1)) * (index + 1)`).

#### 4.3.4 Orthogonal Edge Routing & Waypoint Preservation

1. Extend `LineContent` in `packages/shared/src/types.ts`:
   ```ts
   export interface LineContent {
     // ... existing fields
     routedPoints?: Array<{ x: number; y: number }>
   }
   ```
2. In `ELK` output, extract `edge.sections[0].bendPoints` and `startPoint` / `endPoint`.
3. Save these absolute/canvas coordinates into `LineContent.routedPoints`.
4. In `apps/web/src/components/editor/elements/line-element.tsx`:
   - If `content.routedPoints && content.routedPoints.length >= 2`:
     - Construct SVG path using rounded orthogonal corner fillets (`rx: 6`):
       `M p0.x p0.y L p1.x p1.y ...`
5. In `apps/web/src/lib/connection-geometry.ts`:
   - Ensure `recalculateLines` does **NOT** overwrite or nullify `routedPoints` unless connected elements have been moved or dragged!

#### 4.3.5 Layer Preservation in `ShapeContent` & `patchDiagram`

1. Add `layer?: string` to `ShapeContent` in `packages/shared/src/types.ts`.
2. When creating shapes in `generateDiagram`, set `content.layer = n.layer`.
3. In `patchDiagram`:
   - Read `sc.layer` from existing shapes so existing layer groupings persist across patches.
   - Retain existing container sections instead of deleting them.
   - Allow incremental node additions, edge additions, node removals, and edge removals while recalculating clean collision-free layout.

---

### 4.4 Automated Geometric Stress Test (`diagram-layout.test.ts`)

Create `apps/web/src/lib/agent/tools/diagram-layout.test.ts`:

1. **Complex Topology Test (20 Nodes, 4 Tiers, 2 Nested Sections)**:
   - Ingestion: API Gateway, Rate Limiter, Auth Service.
   - Compute Tier (inside "VPC Core / Private Subnet"): Ingestion Worker, 3 Microservices, Redis Cache, Event Bus (Kafka).
   - Persistence Tier (inside "Database Cluster"): Primary DB, Read Replica 1, Read Replica 2, Blob Storage.
   - Analytics Tier: Stream Processor, Metric Sink, Dashboard Service.
   - Edges: 24 directed edges with varying fan-in and fan-out (e.g., API Gateway -> 3 services; 3 services -> Redis; Kafka -> 2 consumers).
2. **Geometric Assertions**:
   - **Zero Node Overlaps**: For any two nodes $A$ and $B$, $\text{Rect}(A) \cap \text{Rect}(B) = \emptyset$ (distance $\ge 16\text{px}$).
   - **Zero Node-Container Boundary Violations**: If Node $A$ is in Container $C$, $\text{Rect}(A) \subset \text{InnerRect}(C)$.
   - **Strict Canvas Bounding Box**: All elements (nodes, sections, lines) must fit completely within `x: 30..1250, y: 30..690` on the `1280x720` canvas.
   - **Zero Edge Stacking**: No two incoming edges to the same node share identical start and end points.

---

## 5. Milestone 3 — Architectural Dark Public Documentation Portal (`/docs`)

### 5.1 Route & Layout Architecture

1. **Route File**: `apps/web/src/routes/docs.tsx` (using TanStack Router `createFileRoute('/docs')`).
2. **Access Control**: Publicly accessible. No authentication required. No session redirect.
3. **Design Aesthetic**:
   - Background: Dark `#070709` with subtle dot grid or radial aura.
   - Typography: `Outfit` for display headings, `Inter` for prose, `Fira Code` / `JetBrains Mono` for code snippets.
   - Accent: Indigo/cyan subtle glows (`#6366f1` / `#38bdf8`), zinc borders (`border-white/[0.08]`).
4. **Layout Components**:
   - **Header**: Sticky top bar with Logo, version badge (`v1.0`), search filter input, GitHub link, and "Open Editor" CTA.
   - **Sidebar (Left, 260px)**: Sticky table of contents with category grouping, active scroll spy indicator, and quick-filter search.
   - **Main Article Content (Center, max-w-4xl)**: Markdown/prose styling with copyable code blocks, parameter tables, callout notes, and interactive visual previews.
   - **On This Page (Right, 200px, hidden on mobile)**: Floating sub-heading anchor links (`H2` / `H3`).

---

### 5.2 Documentation Content Specification

The `/docs` page must provide exhaustive, production-grade documentation across 7 core modules:

#### 1. Quick Start & Architecture Overview
- **What is MotionSlides?** Spatial canvas meets Keynote motion and git branching.
- **Tech Stack Overview**:
  - Frontend: TanStack Start (React 19), Tailwind CSS v4, Zustand with atomic slices, Framer Motion.
  - Diagramming: Eclipse Layout Kernel (`elkjs`) pure layered engine.
  - Persistence: Neon / PostgreSQL with Drizzle ORM, optimistic revision concurrency.
  - Auth: Better-Auth (session-based) + Hashed Personal Access Tokens (PATs) + OAuth 2.1 PKCE.
  - Headless Video: Remotion headless rendering server (`apps/export-server`) with FFmpeg MP4 encoding.

#### 2. Spatial Canvas & Native Primitives
- **Shapes & Architecture Nodes**: AWS/GCP cloud icons, database cylinders, servers, queues, elevated glass cards.
- **Dynamic Tables with Connection Ports**:
  - Creating tables (`addTableElement`).
  - Row-level connection handles: `row:<rowId>:left` and `row:<rowId>:right`.
  - Column weightings, tones (`success`, `warning`, `danger`, `muted`), and spotlighting.
- **Animated Directional Connectors**:
  - Connector styles (`straight`, `elbow`, `curved`).
  - Flow animation types: `none`, `forward`, `reverse`, `packet`, `dash-and-packet`.
  - Flow speed controls: `slow`, `normal`, `fast`.
- **Code Elements & Diff Focus**:
  - Syntax highlighting via Shiki.
  - Highlighting specific lines (`highlightLines: [4, 5, 8]`).
  - Line diff tones (`lineTones: { 3: 'removed', 4: 'added' }`).

#### 3. Motion Choreography & Magic Move
- **Magic Move Engine**:
  - How element IDs match across consecutive slides to create morph transitions.
  - Preserving node IDs across diagram revisions.
- **Spring Physics & Timing**:
  - Duration control, ease curves, presentation mode choreography.

#### 4. Git-Style Version Control for Decks
- **Commits & History**: Every major change forms an immutable commit snapshot.
- **Branches & Pull Requests**: Forking slides into feature branches; submitting suggestions.
- **Review UI**: Diff visualizer comparing base vs proposed changes with one-click Accept/Reject.
- **Optimistic Concurrency**: Monotonic `revision` numbering preventing silent overwrite collisions between multi-tab editors and external agents.

#### 5. In-App AI Copilot & Bring-Your-Own-Key (BYOK)
- **Model Support**: Claude 3.5 Sonnet, GPT-4o, and local/open-source models (Ollama, Groq, Llama 3.3, Qwen 2.5).
- **Art Direction System**: How the prompt engine enforces Keynote-grade contrast, 60-30-10 palettes, and asymmetric layouts.
- **Document Ingestion**: Uploading PDFs, Markdown, and Word docs to synthesize complete decks via `synthesizeDeckFromDocument`.

#### 6. Remote MCP & External Agent Automation
- **Remote Streamable HTTP Endpoint**: `/api/mcp`.
- **Authentication**:
  - Personal Access Tokens (PATs) with scoped permissions (`read`, `propose`, `write`).
  - OAuth 2.1 + PKCE for seamless connection with Claude Web, Cursor, and Antigravity.
- **Agent Skill Setup**:
  - Claude Code CLI configuration:
    ```bash
    claude mcp add --transport http motionslides https://your-domain.com/api/mcp \
      --header "Authorization: Bearer ms_pat_..."
    ```
  - Cursor / Antigravity / Claude Desktop `claude_desktop_config.json`:
    ```json
    {
      "mcpServers": {
        "motionslides": {
          "url": "https://your-domain.com/api/mcp",
          "headers": {
            "Authorization": "Bearer ms_pat_..."
          }
        }
      }
    }
    ```
- **Live Previews**: How agents receive `projectUrl` and `embedUrl` in tool outcomes to render immediate previews in agent chats.

#### 7. Headless Video Export & Embeds
- **Remotion Export Server**: Headless browser capture of slide animations into 60fps MP4 video.
- **Interactive Embeds**: Embedding live interactive decks via `<iframe src="https://your-domain.com/embed/:projectId" />`.

---

### 5.3 Landing Page Navigation Integration

1. **`apps/web/src/components/landing-navbar.tsx`**:
   - Add `{ label: 'Docs', href: '/docs' }` to `NAV_LINKS`.
   - Ensure the Link renders with TanStack Router `<Link to="/docs" />` for client-side navigation.
2. **`apps/web/src/components/landing-footer.tsx`**:
   - In `FOOTER_LINKS.Resources`, update `{ label: 'Documentation', href: '/docs', isRoute: true }` so it routes directly to `/docs` instead of external GitHub.

---

## 6. Implementation Phases & Commit Strategy

To maintain clean git history and ensure testability at every stage, implement across 6 atomic commits:

- **Commit 1: `fix(canvas): correct css gradient rendering across editor, presentation, and export views`**
  - Implement `apps/web/src/lib/canvas-background.ts`.
  - Fix `.startsWith('url')` gradient dropping bug in `canvas-board.tsx`, `presentation-overlay.tsx`, `motion-stage.tsx`, and `export-view.tsx`.
- **Commit 2: `feat(design): expand text and shape primitives with glass styling, typography tracking, and 60-30-10 themes`**
  - Update `packages/shared/src/types.ts` (`letterSpacing`, `lineHeight`, `badge`, `glass`, `accentBar`).
  - Update `text-element.tsx` and `shape-element.tsx`.
  - Refactor `theme-tools.ts` with 60-30-10 palettes (`linear-obsidian`, `emerald-telemetry`, `amber-studio`, etc.) and non-flattening semantic role styling.
- **Commit 3: `feat(synthesis): fix hero subtitle alignment and add asymmetric slide archetypes`**
  - Fix `subtitleBox` bug in `deck-synthesis-tools.ts`.
  - Implement `kpi-spotlight`, `bento-pillars`, `split-narrative`, and `action-roadmap` archetypes.
  - Update `art-direction.ts`, MCP `initialize` instructions, and return `projectUrl`/`embedUrl` in MCP tool payloads.
- **Commit 4: `feat(diagram): implement pure elkjs layered diagram layout kernel with obstacle avoidance`**
  - Install `elkjs` and `@types/elkjs`.
  - Implement pure ELK layout in `apps/web/src/lib/agent/tools/diagram-tools.ts`.
  - Implement dynamic node sizing, port spreading, nested container sections, and `routedPoints` edge routing in `LineContent` and `LineElement`.
  - Fix `ShapeContent.layer` persistence in `patchDiagram`.
- **Commit 5: `test(diagram): add 20-node complex architecture stress test and design regression tests`**
  - Add `apps/web/src/lib/agent/tools/diagram-layout.test.ts`.
  - Add deck synthesis and theme unit tests.
  - Verify zero overlaps, zero container violations, and strict 1280x720 canvas bounding box.
- **Commit 6: `feat(docs): create architectural dark public documentation portal at /docs and link from landing`**
  - Implement `apps/web/src/routes/docs.tsx` with complete documentation for all 7 product areas.
  - Update `LandingNavbar` and `LandingFooter` links.
  - Run route tree generator (`npm run build` or `npx tsr generate`).

---

## 7. Verification & Acceptance Checklist

Before handing the implementation back for review, verify **all** of the following:

1. **Pure Engine Invariant**:
   - Run `npx vitest run apps/web/src/lib/agent/engine/engine.test.ts`.
   - Confirm AST boundary passes with zero forbidden store/DOM/DB imports.
2. **Typecheck**:
   - Run `npm run typecheck` across all packages (`@motionslides/web`, `@motionslides/shared`, `@motionslides/export-server`, `launch`). Must exit `0`.
3. **Unit & Integration Test Suite**:
   - Run `npm --workspace @motionslides/web run test`.
   - All tests must pass (including existing 32 test files + new diagram stress tests and design tests).
4. **Production Build**:
   - Run `npm run build`.
   - Build must succeed with exit code `0` and generate valid server and client bundles.
5. **Visual & Behavioral Verification**:
   - Test CSS gradient backgrounds: ensure radial and linear gradients render in canvas and presentation overlay.
   - Test diagram generation: generate a 15+ node diagram with nested sections; confirm zero overlapping nodes, zero overlapping containers, and clean orthogonal lines.
   - Test `/docs`: navigate to `http://localhost:3100/docs`, verify sidebar navigation, code snippet copy buttons, and responsive layout.
   - Test MCP: verify MCP tool call responses return `projectUrl` and `embedUrl`.
6. **ADR & React Audit**:
   - Run ADR verification script and check diff against `docs/adr/0001`–`0007` and `.agents/rules/react.md`.
