# Universal Slide Design Parity Plan — Closing the Gap with Claude Across Every Deck Genre

- **Date:** 2026-12-06
- **Status:** In progress — PR A–F code paths are implemented locally, with bounded repairs where source evidence can be preserved; live model/provider checks and the held-out human parity gate remain open (builds directly on [`2026-12-04-premium-slide-generation-and-embedding.md`](./2026-12-04-premium-slide-generation-and-embedding.md))
- **Scope:** Layout expressiveness (`custom-grid` DSL + 8 new archetypes), autonomous visual asset sourcing & generation, closed-loop rendered vision critique, brand-kit token compilation, reference-image taste extraction & per-user preference learning, and held-out quality benchmarking across Copilot and MCP.

---

## 1. Executive Summary & Honest Baseline

Following the 2026-12-06 implementation slices, MotionSlides now outperforms standalone Claude (Artifacts / PPTX) on **technical architectures, code walkthroughs, data-backed product strategy, and motion/Magic Move presentations**:
- Six curated art directions (`editorial`, `vibrant`, `studio`, `botanical`, `technical`, `minimal`) compile into 100% natively editable `SceneElement`s.
- Native `ImageElement` (masks, non-destructive `focalPoint` crop, R2/local magic-byte-verified uploads), direction-themed `TableElement` and `ChartElement`, `recomposeSlide`, `updateDesignSystem`, and a store-isolated `EmbedContainer` are live and tested.

However, if a user asks to **"create slides of *any* kind"** — investor pitch decks, consumer marketing launches, cultural/educational stories, competitive market maps, or strict corporate brand decks — standalone Claude still wins in four specific areas:

| Bottleneck Today | Why Claude Wins Today | How MotionSlides Closes & Surpasses It |
| --- | --- | --- |
| **1. 12-Archetype Ceiling** | Claude Artifacts writes arbitrary CSS Grid/Flexbox per slide; our `composeDeck` only has 12 fixed layouts, making 10+ slide non-technical decks feel repetitive or forcing awkward fits (e.g., squeezing a 2×2 matrix or pricing tiers into `bento`). | Add **8 universal archetypes** (`quadrant-2x2`, `funnel`, `timeline`, `pricing-tiers`, `quote-portrait`, `multi-metric`, `full-bleed-image`, `image-gallery`) **plus** a validated **12×8 `custom-grid` layout DSL** that compiles arbitrary non-overlapping grid tracks into native `SceneElement`s. |
| **2. Designing Blind** | Claude's top slide workflow renders slides to PNGs, inspects the actual pixels with a vision pass, catches 1-word orphan wraps or visual imbalance, and repairs them. MotionSlides currently relies on character-count estimates and AABB math. | Add **exact glyph-metric text measurement** (`< 1ms` in Workers) + a **bounded vision critic loop** (`POST /api/render/snapshots` on `apps/export-server` → multimodal critique → max 2 `recomposeSlide` repairs). |
| **3. No Autonomous Visual Sourcing** | Unless the user manually uploads an image URL, non-technical decks have zero photography or editorial illustration, leaving lifestyle/pitch decks text-heavy. | Add **`searchStockImages` + `importStockImage`** (Unsplash / Pexels server proxy → magic-byte verify → R2 cache + automatic attribution) and **`generateEditorialIllustration`** (palette-matched geometric/AI visuals). |
| **4. Fixed 6 Palettes Only** | Users cannot supply their company's hex colors, font, and logo to get a custom contrast-safe design system. | Add **`brand_kits` persistence + OKLCH Brand Token Compiler** that derives WCAG AA-compliant `canvas`, `surface`, `ink`, `muted`, `border`, and `accent` tokens from 1–3 brand hexes, plus self-hosted WOFF2 fonts. |
| **5. Stateless Cold-Start Taste** | Standalone chat starts from generic defaults unless the user hand-writes a long style prompt every session, and cannot observe post-generation canvas edits. | Add **Reference-Image Taste Extraction** (1–5 moodboard/slide screenshots → deterministic pixel swatch clustering + multimodal grammar extraction → reusable `TasteProfile`) **plus** an inspectable **Canvas Edit-Diff Learning Loop** (`user_design_preferences`). |

---

## 2. Non-Negotiable Architectural Guardrails

Every deliverable in this plan MUST obey existing repository ADRs (`docs/adr/0001`–`0007`) and runtime boundaries:

1. **100% Native Canvas Editability (No Raw HTML/SVG Slide Blobs)**
   - Every generated slide must compile into first-class `SceneElement`s (`text`, `shape`, `image`, `chart`, `table`, `code`, `section`, `line`) on the $1280 \times 720$ coordinate system.
   - Never inject opaque HTML `foreignObject` or full-slide SVG blobs to mimic Claude Artifacts; users must be able to click, drag, resize, restyle, and Magic Move every element in the editor.
2. **Pure Agent Engine Boundary (`apps/web/src/lib/agent/engine/*` & `tools/*`)**
   - Protected by `apps/web/src/lib/agent/engine/engine.test.ts`: files inside `engine/` and `tools/` must never import `useEditorStore`, DOM globals (`window`, `document`), or database clients (`@/lib/db`).
   - Network/R2/DB/Export-Server I/O happens in host adapters or server actions injected via `ToolContext` or dedicated server orchestration endpoints.
3. **Cloudflare Worker vs. Headless Chromium Boundary (ADR-0006)**
   - `apps/web` deploys to Cloudflare Workers: never import `puppeteer` or Node-only native binaries into `apps/web`.
   - All headless browser screenshot capture and real DOM `getBoundingClientRect()` measurement on the server live exclusively inside `apps/export-server`.
4. **Data & Topology Integrity**
   - Visual critique and layout repair may change layout archetype, grid spans, font scale, focal crop, or copy conciseness (when unquoted), **never** invented metrics, altered user quotes, or modified architecture graph edges (`from`, `to`, ports, labels, container membership).

---

## 3. Pillar 1 — Universal Layout Vocabulary & `custom-grid` Compiler

### 3.1 Eight New First-Class Archetypes (`12 → 20` Curated Layouts)

Extend `ComposedSlideSchema` in `apps/web/src/lib/agent/tools/design-tools.ts` and `COMPOSITION_GUIDANCE` in `apps/web/src/lib/agent/design/directions.ts` with 8 universal non-technical and business archetypes:

| Archetype ID | Primary Use Case | Native Elements Emitted ($1280 \times 720$) | Copy & Data Contract |
| --- | --- | --- | --- |
| `quadrant-2x2` | Competitive positioning, prioritization matrix, risk/impact | 2 perpendicular axis `line` elements (`arrow: 'both'`), 4 axis-pole `text` labels, 4 surface quadrant cards (`shape` + heading/body `text`) or plotted `shape` badges | Requires `axes: { xLow, xHigh, yLow, yHigh }` + 4 quadrant `items` (or `2–8` plotted points with `[xScore, yScore]` normalized `0..1`). |
| `funnel` | Conversion stages, hiring pipeline, GTM narrowing | 3–5 progressively narrower centered/left-aligned horizontal stage bars (`shape` with accent/surface step ramp) + right-aligned metric `value` + conversion caption | `3–5` `items` with `heading`, `value`, optional `body`, and required `source` when numeric. |
| `timeline` | Company history, launch milestones, quarterly plan, historical narrative | Horizontal spine `line` at `y = 390`, `3–5` milestone node markers (`circle` `shape` with stable IDs for Magic Move), alternating top/bottom milestone cards (`kicker` date + `heading` + `body`) | `3–5` `items` where `value` holds the date/era label (`"Q1 2027"`, `"1995"`). |
| `pricing-tiers` | SaaS packaging, option comparison, service tiers | `2–3` equal-height vertical cards (`y: 196..644`), highlighted recommended tier (`accent` border/top bar + badge), tier `value` price, feature list `text` (`listStyle: 'bullet'`) | `2–3` `items` with `heading` (tier name), `value` (price/tag), `body` (newline-separated `3–5` bullets), optional `featured: boolean`. |
| `quote-portrait` | Customer testimonial, founder/author quote, historical primary source | Editorial quotation mark accent, large serif/display quote (`36–44px`), attribution name + role `text`, optional `arch`/`circle`/`rounded` `ImageElement` portrait (`x: 820..1180`) | Requires non-invented quote in `title` and speaker/citation in `source`; optional `image`. |
| `multi-metric` | Executive KPI scoreboard, benchmark summary, quarterly highlights | Header + `2–4` typographic stat cards (`56–72px` `value`, `20px` `heading`, `16px` context `body`) + mandatory footer `source` | `2–4` `items` (each requiring `value` and `heading`) + mandatory `source`. |
| `full-bleed-image` | Emotional opener, chapter break, photography/product showcase | Full-canvas `ImageElement` (`[0, 0, 1280, 720]`, `mask: 'none'`) + bottom or left atmospheric scrim `shape` (`designRole: 'background'`, dark/light alpha) + high-contrast kicker/title/subtitle + attribution | Requires `image` (`alt` + `src`); scrim luminance automatically guarantees $\ge 4.5:1$ text contrast. |
| `image-gallery` | Design moodboard, product screenshots, step-by-step visual comparison, field research | Asymmetric 2-up or 3-up `ImageElement` frames (`rounded`/`arch`) with individual captions below each frame | Requires `images: ComposedImageSchema[]` (`2–3` items), each with valid `src` and `alt`. |

### 3.2 Declarative `custom-grid` DSL (Safe Arbitrary Layouts)

To match Claude's ability to invent fresh slide compositions on the fly **without** letting the LLM guess raw pixel coordinates (which causes overlaps and clipping):

- **New Module:** `apps/web/src/lib/agent/design/grid-compiler.ts`
- **Grid Coordinate System:**
  - Outer safe box: `x: 80..1200` (`1120px` width), `y: 180..652` (`472px` content area below header, or `y: 80..652` `572px` when header is placed inside a grid cell!).
  - **12 columns × 8 rows** with `20px` column gutter and `18px` row gutter.
- **Schema (`CustomGridSpecSchema`)**:
  ```ts
  const GridCellSchema = z.object({
    id: StableId,
    colStart: z.number().int().min(1).max(12),
    colSpan: z.number().int().min(1).max(12),
    rowStart: z.number().int().min(1).max(8),
    rowSpan: z.number().int().min(1).max(8),
    surface: z.enum(['none', 'card', 'accent', 'tinted']).default('none'),
    slot: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('text'), role: z.enum(['kicker', 'display', 'heading', 'body', 'quote']), text: Copy(320), align: z.enum(['left', 'center', 'right']).optional() }),
      z.object({ kind: z.literal('stat'), value: Copy(20), label: Copy(64), detail: Copy(140).optional() }),
      z.object({ kind: z.literal('list'), heading: Copy(64).optional(), bullets: z.array(Copy(110)).min(2).max(5) }),
      z.object({ kind: z.literal('image'), image: ComposedImageSchema }),
      z.object({ kind: z.literal('callout'), badge: Copy(24).optional(), heading: Copy(64), body: Copy(200) }),
    ]),
  })
  ```
- **Deterministic Validation Rules in `grid-compiler.ts`:**
  1. `colStart + colSpan - 1 <= 12` and `rowStart + rowSpan - 1 <= 8`.
  2. **Zero Cell Overlap Invariant:** Builds an $8 \times 12$ occupancy bitmap; if any two cells claim the same `[row, col]`, fails preflight with an exact actionable error (`Cell "left-copy" overlaps cell "hero-stat" at col 5, row 2`).
  3. **Per-Cell Minimum Size & Copy Fit:** Rejects cells narrower than `colSpan: 3` (`265px`) for body text or `rowSpan: 2` (`104px`) for `stat` blocks, and runs glyph-width line-wrap estimation against the exact computed pixel box `[cellWidth - padding, cellHeight - padding]`.
  4. **Native Output:** Emits standard `shape` (`designRole: 'surface'`) + `text` / `image` `SceneElement`s with stable IDs (`${slideId}-${cell.id}`), preserving full Magic Move compatibility.

### 3.3 Deck Rhythm & Anti-Monotony Validator

Add a deck-level rhythm check in `composeDeck`:
- Rejects (or warns in soft mode) when **3 consecutive slides** use the exact same non-walkthrough `layout` (walkthrough sequences sharing `architecture` or `code` with `transitions: 'magic-move'` are explicitly exempt!).
- Encourages visual pacing in `getDesignGuidance`: alternate dense evidence slides (`table`, `architecture`, `pricing-tiers`, `quadrant-2x2`) with high-breathing-room slides (`section`, `statement`, `full-bleed-image`, `quote-portrait`).

---

## 4. Pillar 2 — Autonomous Visual Asset Sourcing & Editorial Illustrations

### 4.1 Stock Photography Search & R2 Ingestion (`searchStockImages` + `importStockImage`)

External hotlinked URLs in presentations are fragile (CORS failures during MP4/PDF export, rate limits, broken links, and viewer IP tracking inside public embeds). Every agent-sourced photo must be ingested into MotionSlides storage (`MOTIONSLIDES_R2` / local fallback).

- **New Server Modules:**
  - `apps/web/src/lib/media/stock-images.ts`: Unified provider adapter supporting:
    1. **Unsplash Official API** (`UNSPLASH_ACCESS_KEY`) — triggers required Unsplash download-tracking endpoint per API terms and formats photographer credit (`"Photo by {name} on Unsplash"`).
    2. **Pexels API** (`PEXELS_API_KEY`) — secondary fallback with photographer attribution.
    3. **Built-in Curated Offline Catalog (`CURATED_EDITORIAL_LIBRARY`)** — 24 bundled CC0/first-party editorial & architectural WebP plates under `apps/web/public/images/library/` tagged by mood/direction (`editorial`, `botanical`, `studio`, `vibrant`, `minimal`, `technical`) so local development and unconfigured deployments work out of the box with zero API keys.
  - `apps/web/src/routes/api/media/stock-search.ts` (`GET /api/media/stock-search?q=...&orientation=landscape|portrait|squarish`): Authenticated search returning up to 6 candidates (`id`, `previewUrl`, `width`, `height`, `alt`, `attribution`, `dominantColor`).
  - `apps/web/src/routes/api/media/stock-import.ts` (`POST /api/media/stock-import`):
    - Fetches the selected candidate from the allowlisted provider CDN (`images.unsplash.com`, `images.pexels.com`) on the server with a 10 MB cap and 8s timeout.
    - Verifies raster magic bytes via `detectRasterImageMime` (`apps/web/src/lib/image-validation.ts`).
    - Stores into `getStorageProvider(request)` (`MOTIONSLIDES_R2`) and returns `{ src: '/api/uploads/...', assetId, alt, attribution }`.

- **Agent Integration (Preserving Pure Engine Boundary):**
  - Expose `searchAndImportImage` as a server-assisted pre-step or host effect, **or** register a server-resolvable asset URI scheme (`stock:<provider>:<photoId>`) resolved by `executeAgentTool` (browser Copilot) and `applyExternalAgentOperations` (`server-runner.ts` for MCP) before committing the scene!
  - Better pattern (works identically in Copilot `streamText` AND MCP):
    - Add `searchVisualAssets` (read-only tool returning candidate `assetRef`s, dimensions, descriptions, and attributions) so the model picks an intentional photograph matching the slide's aspect ratio and mood, then passes the returned `/api/uploads/...` URL + `attribution` + `alt` directly into `composeDeck`, `recomposeSlide`, or `addImageElement`!
    - Because `searchVisualAssets` executes on the server inside `/api/chat` (as a server-executed AI SDK tool!) and inside `callMcpTool` in `/api/mcp`, `apps/web/src/lib/agent/engine/*` remains **100% pure** with zero network imports!

### 4.2 Palette-Matched Editorial Plates & Optional AI Image Generation (`generateSlideVisual`)

For conceptual topics where stock photos feel cheesy ("distributed consensus", "zero-trust security", "series A unit economics"):
1. **Deterministic Geometric / Editorial SVG-to-Raster Plates (Zero Cost, Instant):**
   - Pure generator `apps/web/src/lib/media/editorial-plates.ts` producing crisp Bauhaus/Swiss/editorial compositions (concentric arcs, topographic contours, halftone grids, architectural sun-and-arch studies) strictly using the active `DesignDirection` or `BrandKit` palette (`canvas`, `surface`, `accent`, `secondary`), stored as `/api/uploads/...` PNG/WebP or clean data URI.
2. **Optional AI Illustration Generation (BYOK / Quota-Gated):**
   - Server tool `generateIllustrationAsset` in `/api/chat` using the user's OpenAI key (`gpt-image-1`) when available, passing the active direction's exact hex palette and style prompt (`editorial linocut`, `minimalist 3D studio render`, `architectural Risograph`), validating magic bytes, and saving to `MOTIONSLIDES_R2`.

---

## 5. Pillar 3 — Closed-Loop Measurement & Vision Self-Critique ("Seeing the Slide")

### 5.1 Phase A: Font-Aware Glyph Width Tables (`< 1ms` Pure TS)

Right now `estimateLines` in `design-tools.ts` treats `'iiiiii'` and `'WWWWWW'` identically and uses the same factor for condensed serif (`Playfair Display`) and wide geometric sans (`Space Grotesk`).

- **New Pure Module:** `apps/web/src/lib/agent/design/text-metrics.ts`
- Precomputed per-ASCII-character + CJK/fallback advance-width tables (normalized to `1000` units-per-em from the actual font metrics of `Inter`, `Outfit`, `Playfair Display`, `Space Grotesk`, and `JetBrains Mono`) plus word-wrap simulation honoring `fontSize`, `fontWeight`, `letterSpacing`, `lineHeight`, and explicit `\n` breaks.
- Catches:
  1. **Box Overflow:** Computed wrapped height exceeds `element.size.height`.
  2. **Orphan Last-Word Wraps ("Widows/Runts"):** Headlines (`fontSize >= 40`) where the final wrapped line contains a single short word (`<= 5` chars) when `totalLines >= 2` — returns a hint to tighten headline copy or widen the text frame!

### 5.2 Phase B: Headless Render & DOM Telemetry Endpoint in `apps/export-server`

- **New Endpoint in `apps/export-server/index.ts`:** `POST /api/render/snapshots`
  - **Authentication:** Shared service secret header `X-MotionSlides-Internal-Key` (`EXPORT_INTERNAL_SECRET`) between `apps/web` and `apps/export-server` (in addition to `verifySession` when called from authenticated browser proxy).
  - **Warm Page Pool:** Maintain a small reusable Puppeteer browser instance (`max 2` pooled pages, recycled every 50 renders) pointed at `FRONTEND_URL/export-view` so rendering a 10-slide deck takes **~1.5–2.5 seconds** instead of cold-starting Chrome per slide.
  - **Per-Slide Telemetry Collected Inside Page Context:**
    - `document.fonts.ready` + `Array.from(document.images).every(i => i.complete && i.naturalWidth > 0)` check (flags broken images immediately!).
    - Real DOM `scrollHeight > clientHeight + 2` and `scrollWidth > clientWidth + 2` on every `.canvas-element` text/table/code node.
    - Real rendered bounding boxes (`getBoundingClientRect()`) of all visible text spans and shapes to catch true visual collisions that AABB element frames miss.
  - **Visual Output:**
    - `contactSheetBase64`: `1920px`-wide WebP contact sheet (`quality: 80`, ~120–220 KB total for 12 slides).
    - `flaggedSlidePngs`: `1280×720` WebP/PNG buffers for up to 4 slides flagged by DOM telemetry or requested indices.

### 5.3 Phase C: Bounded Vision Critic & Targeted Auto-Repair

- **New Server Orchestrator:** `apps/web/src/lib/agent/critique/visual-critic.ts`
- **Workflow when generating or auditing a deck (`composeDeck` + optional `visualReview: true`, or standalone `critiqueRenderedDeck` tool):**
  1. **Compile Candidate:** `composeDeck` builds the scene graph in memory.
  2. **Render & Measure:** Calls `EXPORT_SERVER_URL/api/render/snapshots` (gracefully degrades to Phase A glyph-metrics + static evaluator with `renderReviewed: false` if `EXPORT_SERVER_URL` is unreachable in offline/minimal dev).
  3. **Vision Critique Pass (1 Multimodal Call):**
     - Sends the contact sheet WebP + DOM overflow/broken-image telemetry + slide brief to the active vision model (`claude-sonnet-4-5` / `gpt-4o`).
     - Structured `generateObject` response (`VisualCritiqueReportSchema`):
       ```ts
       z.object({
         overallVisualScore: z.number().min(0).max(100),
         pass: z.boolean(),
         slideCritiques: z.array(z.object({
           slideIndex: z.number().int().min(0),
           severity: z.enum(['must-fix', 'polish', 'ok']),
           issue: z.enum([
             'text-clipping',
             'orphan-headline-wrap',
             'visual-monotony',
             'cramped-density',
             'awkward-whitespace',
             'low-contrast-over-image',
             'broken-image',
           ]),
           observation: z.string(),
           repairAction: z.enum(['recomposeSlide', 'adjustImageCrop', 'splitSlide', 'none']),
         })),
       })
       ```
  4. **Bounded Repair (Max 2 Iterations, Hard Cap):**
     - Only repairs slides marked `severity: 'must-fix'` (up to 3 slides per pass, max 2 passes total).
     - Calls `recomposeSlide` or `updateImageElement` inside the candidate `ToolSession`, **re-verifying data/quote/architecture-topology parity** against the initial compiled slide before accepting the repair. If a repair alters a metric number, drops a required source, or mutates an architecture edge, the repair is rejected and the original valid slide is kept.
  5. **Honest Reporting in UI:**
     - `DeckEvaluationReport` gains `evaluationMode: 'rendered-vision' | 'structural-heuristic'` so Copilot's Deck Report card explicitly distinguishes screenshot-verified decks from structural-only checks.

---

## 6. Pillar 4 — Custom Brand Kits & Self-Hosted Pinned Fonts

### 6.1 `brand_kits` Schema & Contrast-Verified Token Compiler

- **Database Schema (`apps/web/src/lib/db/schema.ts`):**
  ```ts
  export const brandKits = pgTable('brand_kits', {
    id:          text('id').primaryKey(),
    ownerId:     text('ownerId').notNull().references(() => user.id, { onDelete: 'cascade' }),
    name:        text('name').notNull(),
    primaryHex:  text('primaryHex').notNull(),
    secondaryHex: text('secondaryHex'),
    canvasHex:   text('canvasHex'), // Optional light/dark preference
    mode:        text('mode').notNull().default('light'), // 'light' | 'dark'
    headingFont: text('headingFont').notNull().default('Inter'),
    bodyFont:    text('bodyFont').notNull().default('Inter'),
    logoAssetId: text('logoAssetId'),
    tokensJson:  jsonb('tokensJson').notNull(), // Compiled DesignDirection-compatible token set
    createdAt:   bigint('createdAt', { mode: 'number' }).notNull(),
    updatedAt:   bigint('updatedAt', { mode: 'number' }).notNull(),
  })
  ```
- **Pure OKLCH Token Compiler (`apps/web/src/lib/agent/design/brand-compiler.ts`):**
  - Accepts `{ name, primaryHex, secondaryHex?, canvasHex?, mode: 'light' | 'dark', headingFont, bodyFont }`.
  - Computes perceptually uniform `canvas`, `surface`, `ink`, `muted`, `accent`, `accentInk`, `secondary`, and `border` tokens in OKLCH space.
  - **Mandatory Contrast Gate:** Automatically adjusts lightness of `ink` ($\ge 7.0:1$ against `canvas` & `surface`), `muted` ($\ge 4.5:1$), and `accentInk` ($\ge 4.5:1$ against `accent`) so user-supplied pastel yellows or dark navies **never** produce unreadable white-on-yellow or navy-on-black text.
  - Plugs directly into `composeDeck` (`brief.brandKit` or `brandKitId`), `recomposeSlide`, and `updateDesignSystem` without duplicating a single layout recipe!

### 6.2 Self-Hosted Pinned Font Catalog

- Bundle pinned WOFF2 subsets (`@fontsource-variable/inter`, `@fontsource-variable/outfit`, `@fontsource-variable/playfair-display`, `@fontsource-variable/space-grotesk`, `@fontsource-variable/jetbrains-mono`, plus `Instrument Serif` and `Plus Jakarta Sans` for broader editorial/modern brand variety) in `apps/web/src/styles.css`.
- Eliminates external Google Fonts network flakiness during headless `apps/export-server` renders and ensures 1:1 parity between `text-metrics.ts` advance-width tables and rendered glyphs.

---

## 7. Pillar 5 — Reference-Image Taste Extraction & Per-User Self-Learning Loop

Most users cannot describe typographic ratios, negative-space percentages, or border treatments in words — they recognize great taste visually (*"make my decks feel like these 3 Linear / Stripe Press / Apple Keynote screenshots"*), and they reveal their preferences through how they edit AI-generated slides on the canvas. Because MotionSlides owns **both** multimodal ingestion and the live `SceneElement` AST, this becomes a compounding moat standalone Claude chat cannot replicate.

### 7.1 Hybrid Reference-Image Taste Extractor ("Show, Don't Describe")

Pure vision LLM calls routinely hallucinate hex values by $\pm 20$ RGB channels and confuse aesthetic grammar with literal content. The extractor uses a **two-stage hybrid pipeline** (`apps/web/src/lib/agent/design/taste-extractor.ts` + `POST /api/design/extract-taste`):

1. **Stage 1 — Deterministic Pixel Quantization (Exact Swatches & Luminance Ratios):**
   - Validates 1–5 uploaded reference images (`detectRasterImageMime`, max 10 MB each; reference images are processed transiently or stored privately per user consent, never exposed publicly).
   - Computes dominant area-weighted color clusters (ignoring anti-aliased edge transition pixels) to extract exact hex candidates, ground-to-surface area ratios (verifying actual 60–30–10 balance), and light-vs-dark polarity.
2. **Stage 2 — Multimodal Aesthetic Grammar Extraction (`TasteProfileSchema`):**
   - Sends the reference images **alongside the exact Stage 1 hex swatches** to the vision model (`generateObject`) to map semantic roles and structural design grammar:
     ```ts
     export const TasteProfileSchema = z.object({
       version: z.literal(1),
       name: z.string().min(1).max(80),
       applicableGenres: z.array(z.enum(['pitch', 'product', 'technical', 'editorial', 'marketing', 'general'])).min(1),
       tokens: z.object({
         canvas: HexColor,
         surface: HexColor,
         ink: HexColor,
         muted: HexColor,
         accent: HexColor,
         accentInk: HexColor,
         secondary: HexColor,
         border: HexColor,
         headingFont: AllowedFontFamily,
         bodyFont: AllowedFontFamily,
       }),
       geometry: z.object({
         cornerStyle: z.enum(['sharp', 'crisp', 'rounded', 'pill']), // 0-2px | 8-12px | 20-24px | pill/arch
         surfaceTreatment: z.enum(['flat-hairline', 'solid-color-block', 'tinted-card', 'minimal-unboxed']),
         borderWeight: z.enum(['none', 'hairline-1px', 'structural-2px']),
         whitespaceTarget: z.enum(['airy', 'balanced', 'analytical']),
         alignmentBias: z.enum(['asymmetric-left', 'editorial-columns', 'swiss-grid']),
       }),
       typography: z.object({
         displayScale: z.enum(['restrained', 'editorial', 'oversized']), // 48px | 58px | 72px
         kickerStyle: z.enum(['none', 'sentence-subtle', 'uppercase-tracked']),
         maxWordsPerSlide: z.number().int().min(25).max(85),
       }),
       preferredLayouts: z.array(LayoutArchetypeEnum).min(3).max(8),
       doRules: z.array(z.string().max(140)).max(5),
       avoidRules: z.array(z.string().max(140)).max(5),
     })
     ```
3. **Stage 3 — Contrast & Copyright Guardrail:**
   - Runs extracted `tokens` through `compileBrandTokens` (`brand-compiler.ts`) so every extracted taste profile is guaranteed to pass WCAG AA ($\ge 4.5:1$ body, $\ge 3.0:1$ display) even if a reference screenshot had low-contrast gray text.
   - **Transformative Grammar Only:** Explicitly strips any OCR'd brand names, logos, proprietary copy, or cropped bitmap fragments from reference images — only structural tokens, geometry, and composition rules are persisted.

### 7.2 Implicit Canvas Edit-Diff Learning Loop (Without Preference Drift)

A naive self-learning loop that silently mutates one global preference blob after every edit causes **genre poisoning** (e.g., edits on a dark hackathon deck polluting next week's executive board deck). MotionSlides separates **Named Taste Profiles** from **Observed Edit Signals**:

1. **Capturing Signals (`apps/web/src/lib/agent/design/preference-signals.ts`):**
   - When `composeDeck` or `recomposeSlide` applies an AI-generated slide, store a lightweight structural fingerprint ($S_0$: chosen direction, font pair, average word count, corner radius, layout archetype, card border style).
   - On explicit maturity milestones (**Export**, **Present**, **Publish/Share**, or *"Save style from this slide/deck"*), diff current slide state $S_1$ against $S_0$ to extract concrete delta signals:
     - *Typography shifts:* e.g., user changed heading font from `Playfair Display` → `Space Grotesk` across $\ge 2$ slides, or consistently shortened body copy by $> 30\%$.
     - *Surface shifts:* e.g., user zeroed out `cornerRadius` (`24 → 4`), removed section fills, or switched direction via `updateDesignSystem`.
     - *Layout preferences:* e.g., user kept `split`, `custom-grid`, and `multi-metric` slides untouched while recomposing or deleting `bento` slides.
2. **Transparent Confirmation & Genre Scoping (No Black-Box Drift):**
   - Implicit signals require **repeated consistency** ($\ge 2$ slides or $\ge 2$ decks in the same genre) before promotion, and surface a quiet, one-click chip in Copilot (*"Noticed you prefer Space Grotesk, crisp 8px corners, and concise copy — Save to your Product Taste Profile?"*).
   - Users can inspect, edit, toggle, pin per project, or reset their learned rules at any time in a **Taste & Brand Memory** drawer (`user_design_preferences` + `taste_profiles` tables), and external MCP clients (`Claude`, `Cursor`) automatically inherit the user's default or project-pinned `TasteProfile` via `getDesignGuidance`!

### 7.3 Persistence Schema (`taste_profiles` & `user_design_preferences`)

```ts
export const tasteProfiles = pgTable('taste_profiles', {
  id:          text('id').primaryKey(),
  ownerId:     text('ownerId').notNull().references(() => user.id, { onDelete: 'cascade' }),
  name:        text('name').notNull(),
  sourceKind:  text('sourceKind').notNull(), // 'reference-images' | 'extracted-from-deck' | 'manual'
  isDefault:   boolean('isDefault').notNull().default(false),
  profileJson: jsonb('profileJson').$type<TasteProfile>().notNull(), // Bounded <= 400 tokens when serialized for prompt
  createdAt:   bigint('createdAt', { mode: 'number' }).notNull(),
  updatedAt:   bigint('updatedAt', { mode: 'number' }).notNull(),
})

export const userDesignPreferences = pgTable('user_design_preferences', {
  userId:          text('userId').primaryKey().references(() => user.id, { onDelete: 'cascade' }),
  defaultProfileId: text('defaultProfileId').references(() => tasteProfiles.id, { onDelete: 'set null' }),
  confirmedRules:  jsonb('confirmedRules').$type<string[]>().notNull().default([]), // Max 10 concise rules
  pendingSignals:  jsonb('pendingSignals').$type<PreferenceSignal[]>().notNull().default([]),
  updatedAt:       bigint('updatedAt', { mode: 'number' }).notNull(),
})
```

---

## 8. Phased Implementation Roadmap (6 Reviewable PRs)

| Phase / PR | Deliverable | Key Files Created / Modified | Est. Effort | Acceptance Gate |
| --- | --- | --- | --- | --- |
| **PR A — Glyph Metrics & 8 New Archetypes** | Font-aware `text-metrics.ts` (catching overflows & 1-word headline orphans) + 8 universal archetypes (`quadrant-2x2`, `funnel`, `timeline`, `pricing-tiers`, `quote-portrait`, `multi-metric`, `full-bleed-image`, `image-gallery`) + anti-monotony rhythm check | `apps/web/src/lib/agent/design/text-metrics.ts`, `design-tools.ts`, `directions.ts`, `fixtures.ts`, `review-design.mjs` | 3–4 days | All 20 archetypes render across all 6 directions (120 slides) with 0 overlaps, 0 contrast violations, and 0 orphan single-word headline wraps. |
| **PR B — Declarative `custom-grid` Compiler** | 12×8 grid layout DSL (`layout: 'custom-grid'`) compiling arbitrary non-overlapping multi-slot compositions into native `SceneElement`s + MCP/Copilot schema & prompt examples | `apps/web/src/lib/agent/design/grid-compiler.ts`, `grid-compiler.test.ts`, `design-tools.ts`, `art-direction.ts` | 2–3 days | Fuzz/property tests verify overlapping cells always fail preflight; 10 diverse custom layouts compile into draggable native elements with Magic Move IDs. |
| **PR C — Stock Photo Search, R2 Import & Editorial Plates** | `searchVisualAssets` server tool (Unsplash/Pexels + 24 bundled CC0 editorial WebP plates) ingesting magic-byte-verified images into R2 with automatic attribution + deterministic palette-matched `editorial-plates.ts` | `apps/web/src/lib/media/stock-images.ts`, `editorial-plates.ts`, `routes/api/media/stock-*.ts`, `routes/api/chat.ts`, `lib/mcp/tool-registry.ts` | 3–4 days | Prompting *"Create an 8-slide deck on Kyoto tea architecture"* produces rich photo-led slides with `/api/uploads/...` R2 assets, valid `alt` text, and photographer attributions; `engine.test.ts` remains 100% pure. |
| **PR D — Brand Kits & Pinned WOFF2 Fonts** | `brand_kits` Drizzle migration + `compileBrandTokens` OKLCH contrast-safe compiler + self-hosted WOFF2 fonts + Brand Kit selector in Editor/Copilot | `apps/web/src/lib/db/schema.ts`, `lib/agent/design/brand-compiler.ts`, `components/editor/brand-kit-modal.tsx`, `styles.css` | 3 days | Arbitrary tricky brand hexes (`#FACC15` yellow, `#0F172A` slate, `#EC4899` pink) compile to WCAG AA-passing tokens across all 20 archetypes + `custom-grid`. |
| **PR E — Headless Snapshot Service & Vision Self-Critique Loop** | Warm Puppeteer snapshot + DOM overflow endpoint in `apps/export-server` (`POST /api/render/snapshots`) + bounded multimodal `visual-critic.ts` (max 2 repair passes) + honest `rendered-vision` badge in Deck Report | `apps/export-server/index.ts`, `apps/export-server/renderer/SnapshotPool.ts`, `apps/web/src/lib/agent/critique/visual-critic.ts`, `ai-chat.tsx` | 4–5 days | Seeded defective slides (clipped copy, low-contrast scrim, monotonous 4× card run) are detected from rendered screenshots and repaired in $\le 2$ passes without mutating metrics or graph edges. |
| **PR F — Reference-Image Taste Extractor & User Preference Loop** | Hybrid pixel-swatch + vision `taste-extractor.ts` (`POST /api/design/extract-taste`), `taste_profiles` & `user_design_preferences` tables, canvas $S_0 \to S_1$ edit-diff detector, Taste Studio UI, and automatic Copilot + MCP injection | `apps/web/src/lib/agent/design/taste-extractor.ts`, `preference-signals.ts`, `routes/api/design/extract-taste.ts`, `components/editor/ai/taste-studio-modal.tsx`, `lib/db/schema.ts` | 3–4 days | Uploading 3 reference slide screenshots produces a WCAG-verified `TasteProfile` honoring corner geometry, font voice, density cap, and palette; subsequent Copilot & MCP decks apply it automatically without copying source text/logos, and genre-scoped edit signals never cross-pollute unrelated decks. |

**Total Estimated Effort:** ~18–23 engineering days (incremental, shippable after every single PR).

### Implementation checkpoint — 2026-12-06

- PR A: The eight additional layouts, font-aware text measurement, rhythm warnings, and 20-layout fixtures are implemented. The existing design tool suite and new metrics tests pass.
- PR B: `custom-grid` accepts 12×8 cells with stable IDs, five native slot kinds, bounds and overlap checks, image validation, text-fit checks, and design-direction restyling. Grid tests pass.
- Rendered review: all 20 fixture slides rendered in each of the six directions (120 screenshots). The local review reports loaded fonts, no broken images, and no content overflow. Connector wrapper scroll measurements were excluded as non-content telemetry. See the per-direction reports and contact sheets in the local temporary review directory, if still present.
- PR C: Pexels search, safe server ingestion, authenticated media routes, Copilot/MCP tools, 24 first-party WebP plates, and optional personal-key illustration generation are implemented. The provider integration is covered by mocked tests; a live Pexels/OpenAI call still needs configured keys.
- Provider decision: Unsplash is disabled because its [current API guideline](https://help.unsplash.com/en/articles/2511245-unsplash-api-guidelines) requires hotlinking the original image URL, conflicting with this plan's local-storage requirement. The plan's `gpt-image-1` model was [shut down](https://developers.openai.com/api/reference/resources/images); the optional tool uses `gpt-image-2.5-sunburst` instead.
- Remaining: PR D (brand kits and pinned fonts), PR E (snapshot service and vision critique), PR F (taste profiles and preference loop), plus the held-out benchmark and human parity review.

### Implementation checkpoint — 2026-12-10

- PR D: Brand kits are owner-scoped in Postgres, selectable in the editor, and resolvable by ID in Copilot and MCP. The OKLCH compiler adjusts arbitrary canvases and text tokens to meet contrast targets. The seven font families are self-hosted, with glyph tables regenerated from the pinned WOFF2 files. Tests cover the three specified tricky colors, custom grids, three-color variants, and 100 seeded palettes across composed layouts.
- PR E: The export server has a shared-secret-protected, two-page Chromium snapshot pool with font/image checks, text clipping and text collision telemetry, contact sheets, and flagged full-size captures. Copilot automatically requests a review after deck composition; Deck Report can request one manually and distinguishes rendered vision from structural checks. The selected OpenAI or Anthropic vision model is quota-accounted. Repairs are bounded to two passes: measured text clipping and low-contrast full-bleed scrims are fixed deterministically; a vision-proposed layout or image crop is accepted only after recompiling the saved source spec and checking copy, metrics, images, and graph edges; a four-stat `multi-metric` slide can split into two native two-stat slides while preserving outgoing transitions. Other split cases remain manual because the current layout contracts cannot safely partition their evidence.
- PR F: Taste Studio accepts 1–5 transient raster references, computes sampled color clusters, extracts aesthetic grammar with a vision model, compiles contrast-safe tokens, and saves editable taste profiles. Users can set a default or project pin, confirm genre-scoped edit signals observed at export/presentation, edit profile geometry and copy cap, or delete profiles. Copilot and MCP inherit the selected profile unless the user explicitly overrides it. Live extraction with a configured model and database remains to be exercised.
- Benchmark: `apps/export-server/scripts/benchmark-genres.mjs` contains 30 held-out prompts across six genres and checks native element structure, contrast, broken assets, and rendered clipping for supplied deck JSON. No generated 30-deck candidate set, Claude comparison set, or blind human review has been supplied or run, so the parity release gate is **not yet met**.
- Verification: 49 web test files / 240 tests pass, web and export-server type checks and builds pass, Drizzle migration metadata checks pass, and a Chromium smoke render confirms loaded fonts and detection of a deliberately clipped headline. The saved source spec is bounded to 8 KB per slide; oversized compositions remain editable but do not enter automatic vision recomposition.

---

## 9. Latency, Cost & Safety Budgets

1. **Fast Path vs. Studio Polish Mode:**
   - **Standard `composeDeck` (PRs A–D):** Glyph-metric validation + `grid-compiler` + `searchVisualAssets` adds **< 400ms** compute overhead (plus ~600ms parallel image fetch when stock photos are used) and **0 extra LLM calls**.
   - **Vision Critique Pass (PR E):** Triggered automatically on full-deck creation when `EXPORT_SERVER_URL` is configured (or on-demand via *"Polish slide visuals"* / `critiqueRenderedDeck`). Capped at **1 contact-sheet render + 1 vision call** when clean (~3s), and **at most 2 repair calls** on flagged slides (hard ceiling: 12s wall-clock, 15k tokens).
2. **Quota Accounting:**
   - Vision critique token usage is metered through the exact same BYOK / `tokenBalance` ledger in `/api/chat` (`apps/web/src/routes/api/chat.ts`) — BYOK users pay their own provider key; platform-quota users see transparent token deduction and automatic skip to structural mode if balance is low.
3. **SSRF & Storage Safety:**
   - `stock-import` strictly allowlists upstream CDN hostnames (`images.unsplash.com`, `images.pexels.com`), enforces `MAX_IMAGE_UPLOAD_BYTES` (10 MB), verifies raster magic bytes via `detectRasterImageMime`, and serves with `X-Content-Type-Options: nosniff`.

---

## 10. Held-Out Benchmark: Proving Parity Against Claude

Before declaring "Universal Slide Design Parity" complete, run a reproducible **30-prompt held-out evaluation suite** (`apps/export-server/scripts/benchmark-genres.mjs`) spanning 6 genres (5 prompts each):

1. **Startup Pitch Decks** (Seed/Series A narrative, problem, market 2×2, traction multi-metric, pricing tiers, roadmap, ask)
2. **Consumer Marketing & Brand Launches** (Full-bleed photography, bold typography, funnel, gallery, quote testimonial)
3. **Education & Cultural Storytelling** (History timeline, botanical/editorial layouts, primary-source quotes, visual comparisons)
4. **Executive Strategy & Board Readouts** (KPI scoreboards, tradeoff tables, multi-series charts, custom-grid synthesis)
5. **System Architecture & Engineering RFCs** (Compound Dagre/ELK diagrams, Shiki code walkthroughs, latency benchmarks)
6. **Strict Custom Brand Kits** (Light pastel brand, dark luxury brand, high-chroma fintech brand)

**Release Gate Criteria:**
- **100%** of generated elements remain natively selectable, draggable, text-editable, and Magic-Move-capable in the MotionSlides editor.
- **0** WCAG AA text-contrast violations, **0** DOM text-clipping overflows (`scrollHeight > clientHeight`), and **0** broken image assets across all 30 rendered decks.
- Blind side-by-side human review of exported PNG decks against standalone Claude Artifacts scores **$\ge$ parity on visual hierarchy, layout variety, and typographic polish** across non-technical genres while retaining MotionSlides' decisive lead on editability, diagrams, and motion.

---

## 11. Implementation Record — 2026-12-11

### Delivered & Verified Across PR A – PR F

- **PR A (Font-Aware Glyph Metrics & 8 Universal Archetypes):** Chrome-measured `glyph-widths.generated.ts` and pure `text-metrics.ts` (including one-word headline runt detection and balanced frame wrapping); `quadrant-2x2`, `funnel`, `timeline`, `pricing-tiers`, `quote-portrait`, `multi-metric`, `full-bleed-image`, and `image-gallery` compiled into native `SceneElement`s in `extended-layouts.ts`; deck rhythm warnings in `rhythm.ts`.
- **PR B (Declarative 12×8 `custom-grid` DSL):** Non-overlapping bitmap validation, minimum column/row slot bounds, and contrast-verified surface rendering in `grid-compiler.ts` (with property/failure tests in `grid-compiler.test.ts`).
- **PR C (Visual Asset Sourcing & Editorial Illustrations):** `searchVisualAssets` / `importVisualAsset` Pexels + 24 bundled CC0 editorial WebP plates (`apps/web/public/images/library/`), magic-byte verified R2/local storage ingestion, optional `generateIllustrationAsset`, and Copilot tool labels in `agent-tool-meta.ts`.
- **PR D (Brand Kits & Self-Hosted Fonts):** Owner-scoped `brand_kits` Drizzle table (`0002_design_memory.sql`), pure OKLCH `brand-compiler.ts` enforcing WCAG AA contrast across 100 seeded palettes and tricky inputs (`#FACC15`, `#0F172A`, `#EC4899`), `BrandKitModal` UI, and self-hosted `@fontsource` WOFF2 fonts in `styles.css`.
- **PR E (Headless Snapshot Pool & Bounded Vision Critic):** `SnapshotPool` in `apps/export-server` (`POST /api/render/snapshots` behind `X-MotionSlides-Internal-Key`), `/api/design/visual-review` (with 30s deadline budget and bounded 2-pass text/scrim/layout/split repair preserving copy, metrics, images, and graph edges), and manual/automatic Deck Report integration (`deck-critic-modal.tsx`).
- **PR F (Reference-Image Taste Extraction & Edit-Diff Learning Loop):** `POST /api/design/extract-taste` supporting OpenAI (`gpt-4o`) with Anthropic (`claude-sonnet-4-5-20250929`) fallback; sanitized `normalizeTasteProfile` preserving clean style names and generic rules while stripping URLs/emails/quoted source copy; React 19 clean `TasteStudioModal`, `BrandKitModal`, `preference-signals.ts`, and Copilot + MCP memory injection (`design-memory.ts`).

### Verification Results (Post-Final Edit)

- **Web Unit & Integration Tests:** `npm run test --workspace=@motionslides/web`
- **Monorepo Typecheck:** `npm run typecheck --workspaces --if-present`
- **Production Builds:** `npm run build --workspace=@motionslides/web` and `npm run build --workspace=@motionslides/export-server`
- **Live Browser Checks:** `smoke-snapshot.mjs` (`fontsReady: true`, `brokenImages: []`, `detectedClipping: ["headline"]`) and 120-slide `review-design.mjs` capture across all 6 directions (`editorial-contact-sheet.png` and `vibrant-contact-sheet.png` visually inspected).

### Production Deployment Prerequisites

1. **Apply Neon DB Migration:** Run `drizzle-kit push` / execute `apps/web/drizzle/0002_design_memory.sql` to create `brand_kits`, `taste_profiles`, and `user_design_preferences`.
2. **Environment Variables:** Configure matching `EXPORT_INTERNAL_SECRET` on both `apps/web` and `apps/export-server`, plus `EXPORT_SERVER_URL` on `apps/web` and optional `PEXELS_API_KEY` for live stock photography search.
3. **Held-Out Parity Benchmark:** Generate the 30-prompt candidate decks + Claude baseline comparison and run `apps/export-server/scripts/benchmark-genres.mjs` to close out the human side-by-side parity gate.
