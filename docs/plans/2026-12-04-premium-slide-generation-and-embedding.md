# Premium slide generation and embedding implementation plan

**Date:** 2026-12-04  
**Status:** In progress — design foundation implemented on 2026-12-05; remaining milestones tracked below  
**Scope:** General-purpose presentation design, conversational direction, visual evaluation, and published embeds  
**Repository baseline:** `3c08709`; source findings below describe this checkout, not independently verified production behavior.

MotionSlides should produce attractive, colorful, editable presentations across business, education, product, creative, and technical topics. Its motion and diagram capabilities remain strengths within that broader product. The implementation connects a structured creative brief, reusable design knowledge, native composition, visual assets, and rendered-slide review. Publishing then delivers the same presentation through a lightweight, isolated player.

This plan defines work that can be implemented and reviewed in increments. It does not declare any new architectural decision accepted, any provider purchased, or any production migration applied. Numerical release targets are initial engineering targets to calibrate against the baseline benchmark.

## 1. Product outcomes and boundaries

### 1.1 Required outcomes

1. A user requesting a colorful marketing, classroom, or investor deck receives an appropriate visual direction without needing to name design terminology.
2. Clear requests generate immediately; ambiguous requests receive a small number of useful questions before expensive generation or deck replacement.
3. A presentation has coherent typography, palette, imagery, spacing, and motion, while individual slides vary in composition according to their purpose.
4. Text, images, diagrams, tables, and charts remain individually editable after generation. Exported slide images are evaluation artifacts, not the authoring format.
5. The agent inspects rendered output and repairs actionable problems before declaring a polished result.
6. Existing diagrams, stable element identities, undo history, incremental editing, and MCP access continue working.
7. Owners can publish a presentation, copy responsive iframe code, update the published version deliberately, and stop publishing.
8. Anonymous embedded playback works without editor state, account cookies, or IndexedDB availability.

### 1.2 Initial product defaults

| Decision | Proposed default | Rationale |
| --- | --- | --- |
| Generation experience | Automatic generation with optional direction questions | Keep the normal path fast |
| Clarification | One round of up to three questions; follow up only on material missing facts | Avoid turning creation into a form |
| Art direction | Contextual selection; honor explicit user and brand choices | Bright, light, dark, editorial, playful, and photographic decks are all valid |
| Motion | Restrained by default, increased when useful for explanation or requested | Presentation quality includes static composition |
| New deck | Generate as a candidate, apply automatically if explicitly requested and the base revision is unchanged | Preserve the convenience of creation |
| Existing deck replacement | Preview and existing destructive-change confirmation unless already explicitly authorized | Make replacement scope understandable |
| Publishing | Explicit published snapshot; manual update | Prevent draft edits from changing external content |
| Embed access | Anyone holding the published URL can view, with an explicit disclosure | No third-party cookie dependency |
| Embed indexability | Unlisted and `noindex` by default | Discovery is a separate product choice |
| Branding | MotionSlides attribution initially | Unbranded publishing depends on a later entitlement decision |
| Preview fallback | Static poster linked to the published player | Works where arbitrary iframes are unavailable |

### 1.3 Later scope

Defer automatic live publishing, authenticated private embeds, custom domains, oEmbed discovery, LMS-specific integration, a public template marketplace, font uploads, video elements, and paid unbranded embeds. Generated illustration support follows reliable uploaded/searchable images. The first release does not promise universal support on platforms that strip iframe HTML or accept only approved providers.

## 2. Existing foundations and verified gaps

These findings come from source inspection. Reproduce user-visible failures during the first milestone before claiming runtime fixes.

| Area | Existing implementation | Gap and consequence |
| --- | --- | --- |
| Agent execution | [Chat route](../../apps/web/src/routes/api/chat.ts), [chat UI](../../apps/web/src/components/editor/ai-chat.tsx), pure tool engine and server runner | Tool conversation exists, but there is no persisted brief-to-render workflow |
| Model selection | UI stores `selectedModel`; server reads `raw.model` | The current send path supplies text without the selected model; verify request bodies and fix continuations as well as first sends |
| Design guidance | [Art direction prompt](../../apps/web/src/lib/agent/prompts/art-direction.ts) | Dark atmospheric canvas, indigo, and limited accents dominate defaults; no structured clarification contract |
| Composition | [Deck synthesis](../../apps/web/src/lib/agent/tools/deck-synthesis-tools.ts) includes editorial layouts, charts, tables, and code | Fixed slots, generic inserted copy, limited content vocabulary, and no image specification constrain output |
| Images | `ElementType` includes `image`; background picker has image presets | [Element renderer](../../apps/web/src/components/editor/element-renderer.tsx) has no image case; shared content lacks a real image contract |
| Quality | Static evaluator, semantic fallback, score aggregator, remediation | Semantic fallback checks titles and density; rendered pixels are absent; repair is limited to mechanical fixes |
| Personalization | [IndexedDB preference store](../../apps/web/src/lib/agent/memory/user-preferences-store.ts) | Preference addendum and acceptance helpers are not wired into the active generation path |
| Duplicate generation | `lib/generation` has another prompt/schema/assembler implementation | Some utilities remain useful; older generation entry points lack active application callers. Inventory before removing anything |
| Diagrams | Shared diagram compiler now uses ELK; deck synthesis still has Dagre layout | Two layout paths and an outdated Dagre ADR create drift; shared layout filters invalid endpoints whereas synthesis rejects them, so consolidation must preserve strict validation |
| Recovery | SDK request retries, browser snapshot rollback, manual `regenerate()` | No durable mid-stream recovery or explicit output/context exhaustion policy; a lost response can leave operation completion uncertain |
| Embed UI | Route, modal, autoplay, controls, iframe and Markdown copy | iframe URL omits share key; Markdown references an absent GIF preview route |
| Embed runtime | Embed container uses global editor store | Preview navigation changes shared editor state; access failures can remain on loading screen |
| Render reuse | MotionStage and element renderers exist | Several renderers import editor store directly; isolation requires extracting presentation views below the container |
| Background fidelity | Embed wrapper checks only `url(...)` backgrounds | Gradients can be assigned to `backgroundColor`; verify all editor, player, thumbnail, and export surfaces |
| Assets | R2 and local storage adapters exist | Web adapter currently serves uploaded audio; image, font, publication, and critique access paths need explicit support |
| Background work | [Export queue](../../apps/export-server/queue.ts) already uses BullMQ/Redis; dedicated Puppeteer renderer | Reuse queue infrastructure with separate worker capacity; do not add a second scheduler by default |

The earlier [slide design handoff](./slide-design-diagram-engine-docs-handoff.md) contains useful implemented and unimplemented work. Reconcile it task by task; do not treat every old requirement as still missing. This plan broadens the product beyond its technical-presentation assumptions.

## 3. Architecture decisions and dependency boundaries

### 3.1 Decisions to record before implementation

Prepare focused ADR amendments alongside the first relevant PR:

| Record | Required clarification |
| --- | --- |
| ADR 0001 | Editor persistence remains Zustand/IndexedDB; embedded playback has instance-local state and no editor persistence dependency |
| ADR 0002 | Preserve FLIP, springs, stable IDs, Shiki, and deterministic capture; document reduced-motion playback and settled screenshot capture |
| ADR 0003 | Retain AI SDK v6 and Zod; allow server orchestration of pure tools, candidate drafts, durable runs, and explicit human-input suspension |
| ADR 0004 | Reconcile documented Dagre with shipped ELK; route architecture composition through the shared compiler; use actual canvas dimensions |
| ADR 0005 | Internal product operations use typed server functions; document versioned public publication reads and internal worker transport as protocol boundaries |
| ADR 0006 | Reuse BullMQ/Redis and export-server capture for screenshots; independently limit generation, critique, and export workloads |
| ADR 0007 | Clarify trusted, validated document design tokens versus application chrome tokens; allow renderer styles derived from scene data |
| New publication ADR | Define snapshot lifecycle, revocation, asset access, caching, public DTO, and stable embed routing |

Preserve the shared pure tool engine: it must not import database clients, provider clients, browser globals, or the editor store. Network and persistence work belongs to host adapters. No new agent framework is required. New dependencies require an explicit purpose and compatibility review against the installed versions.

### 3.2 Target architecture

```mermaid
flowchart TD
  U[Studio chat or external MCP client] --> B[Brief and clarification]
  B --> P[Narrative and design specification]
  P --> A[Asset resolver]
  A --> C[Pure scene compiler]
  C --> L[Structural validation]
  L --> R[Headless render service]
  R --> V[Visual critique]
  V -->|Targeted repair within budget| C
  V --> D[Validated candidate]
  D --> M[Revision checked apply or proposal]
  M --> E[Editable project]
  E --> S[Explicit publish snapshot]
  S --> F[Read only publication DTO]
  F --> I[Isolated iframe player]
```

Generation and publication share the scene contract, asset identities, and presentation renderer. They do not share editor session state. An external MCP client can either author a design spec itself or request managed generation; both routes use the same compiler and validation.

### 3.3 Suggested module placement

Names are implementation targets, not existing modules:

```text
packages/shared/src/
  design/                 brief, spec, tokens, content roles, Zod contracts
  publication/            read-only manifest and messaging contracts
apps/web/src/lib/agent/
  design/                 compiler, archetypes, prompt registry, repair schemas
  orchestration/          run service, provider adapter, budgets, stages
  tools/                  validated pure design and element mutations
  evaluation/             structural and visual report integration
apps/web/src/lib/
  assets/                 asset records, ingestion, access and delivery
  publishing/             snapshot builder, lifecycle, public DTO
apps/web/src/components/
  presentation/           store-independent stage and element views
  player/                 instance state, controls, embedding adapter
apps/export-server/
  generation/             durable job execution, no browser rendering here
  renderer/               screenshot capture using presentation views
  queues/                 separate export, generation, render workloads
```

Start with store-independent render components in the web app. Extract a separate presentation package only if import boundaries, export usage, or bundle measurements justify it. Avoid reorganizing unrelated editor code.

## 4. Brief collection and clarification

### 4.1 DesignBrief contract

Persist a versioned brief before composition. Every field that influences design carries its origin: explicit user input, source document, selected brand, accepted preference, or inference.

| Field | Meaning |
| --- | --- |
| `id`, `schemaVersion`, `revision`, `projectId` | Stable identity and compatibility |
| `goal`, `topic`, `audience`, `desiredAction` | What the deck must communicate |
| `presentationKind` | Pitch, sales, education, report, product, technical, or custom |
| `slideCount`, `durationMinutes`, `aspectRatio`, `locale` | Delivery constraints; distinguish required values from suggestions |
| `tone`, `visualDirection`, `colorfulness`, `motionPreference` | Creative direction; colorfulness is independent of dark/light mode |
| `brandKitId`, `brandKitVersion` | Optional brand snapshot |
| `sources`, `requiredFacts`, `requiredSlides` | Source references and coverage requirements |
| `assetPolicy` | Uploaded assets only, approved stock allowed, generated imagery allowed |
| `missingInformation`, `assumptions`, `fieldOrigins` | Explainable defaults and unresolved facts |

Current instructions override saved preferences. A user must be able to override an inferred or historical brand preference for an individual deck. Changing the brief invalidates downstream artifacts that depend on the changed fields.

### 4.2 Decision policy

Use structured model output to identify gaps, then apply deterministic product rules:

- Do not ask about information already present in the prompt, attached source, or current project context.
- Ask when plausible interpretations produce materially different audiences, claims, brands, or narrative outcomes.
- Do not ask for style when the user supplied a clear style or explicitly said to choose.
- Missing factual measurements are different from missing aesthetic preferences. Do not fabricate evidence; ask, omit, or use clearly labeled illustrative data only when appropriate.
- For an incremental edit, ask only about the affected change. Do not restart onboarding.
- Present assumptions in a concise, editable brief summary.

Example: “Create a colorful 8-slide launch deck for our new learning app for university students” already supplies tone, length, purpose, and audience. Generate with reasonable brand defaults. “Make our investor deck” may need the funding stage, target investor audience, and source business facts.

### 4.3 Interaction contract

Add `requestDesignInput` as an orchestration/UI tool, separate from scene mutation tools. Its payload contains `requestId`, `briefRevision`, one to three questions, stable option IDs, optional free-text answers, and whether a field permits a default.

The run enters `awaiting_input`; it does not continue while required answers are pending. On answer submission, validate the request and brief revisions, store the response, and resume exactly once. Support dismissal, cancellation, refresh, thread switching, and an explicit “Choose for me” action for optional creative decisions. Do not count a default choice as approval to publish or replace content.

AI SDK supports interactive client tools and returning their results to resume a conversation. Adapt this pattern to the installed v6 APIs rather than copying examples from the current documentation, which now identifies itself as v7. See [AI SDK tool interaction documentation](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-tool-usage).

For MCP, return a structured `needs_input` result and resumable run ID; use protocol elicitation only after negotiated capability support is verified. Clients without a custom UI can present the questions in chat and submit answers on the next call.

**Acceptance:** clear requests generate without questions; ambiguous fixtures receive relevant questions; unresolved required answers cause zero scene mutations and zero expensive asset/render jobs; reload and duplicate answer submission do not restart generation.

## 5. Presentation design knowledge and composition

### 5.1 Versioned design knowledge

Create a product design library consumed by the runtime agent. Repository coding skills can inform its craft, but do not automatically become skills available to the product agent.

Each design direction includes palette roles, typography pairs, spacing rules, preferred archetypes, imagery treatment, motion guidance, approved examples, and failure examples. Store editable source decks plus rendered reference images and annotations explaining why they work. Use owned, licensed, or commissioned references. Start with metadata selection by audience/content/style; introduce vector retrieval only if measured retrieval quality requires it.

Initial directions:

1. Bright editorial: large type, cream/light surfaces, saturated color blocks.
2. Colorful contemporary: coordinated multicolor sections, confident illustrations, rounded geometry.
3. Corporate clarity: structured hierarchy, restrained palette, information clarity.
4. Product launch: expressive typography, product imagery, confident whitespace.
5. Photographic story: image-led composition, controlled overlays, captions.
6. Dark technical: existing strong technical language, selective color and flow.

Treat 60–30–10 as a possible compositional heuristic, not a universal maximum on color. A colorful full-bleed slide can be premium. Theme selection must change typography, composition, imagery, and contrast roles as well as background color.

### 5.2 DeckDesignSpec contract

Separate authored content from compiler output:

```ts
interface DeckDesignSpec {
  schemaVersion: number
  briefId: string
  briefRevision: number
  designSystem: {
    directionId: string
    tokenSetVersion: string
    palette: SemanticPalette
    typography: TypographyRoles
    spacing: SpacingScale
    motion: MotionDirection
  }
  slides: SlideDesignSpec[]
}

interface SlideDesignSpec {
  id: string
  intent: SlideIntent
  takeaway: string
  archetypeId: string
  archetypeVersion: string
  content: TypedContentBlock[]
  assetRequests: AssetRequest[]
  sourceRefs: SourceReference[]
  continuityKeys: string[]
  constraints: SlideConstraints
}
```

Implement runtime Zod schemas as the contract authority and derive TypeScript types. Include text, quote, statistic, list, image, chart, table, timeline, comparison, process, diagram, code, and call-to-action blocks. Slots express meaning rather than fixed coordinates. Each block records whether its content is factual, illustrative, or decorative.

Persist compiler metadata separately from visible content so users can edit freely. Editing detaches affected properties from automatic style inheritance when necessary; subsequent theme or repair operations respect those overrides.

### 5.3 Archetype registry

Ship 12 polished archetypes first; expand only after screenshot review and fixture coverage:

| Initial 12 | Expansion to approximately 24 |
| --- | --- |
| Editorial title, image-led hero, section divider | Full-bleed statement, typographic poster |
| Split argument/evidence, three-pillar composition | Alternating image/text story, feature grid |
| Single KPI, chart with takeaway | KPI comparison, dashboard summary |
| Two-option comparison, timeline/roadmap | Pricing/options, before/after |
| Quote/testimonial, focused architecture, closing action | Team, gallery, annotated product, process, code walkthrough, table detail |

Each archetype defines supported content, capacity, text bounds, alignments, layer relationships, permissible overlap, minimum legibility, alternate variants, and an overflow policy. Avoid placeholder labels such as “FOCUSED ARTIFACT” or fabricated roadmap statuses. Missing required content triggers a composition change or a question.

Preserve stable semantic identities for actual continuity. Do not match unrelated repeated labels or decorative cards solely because their text is identical. Recompiling the same spec must yield the same identities and geometry; source or design revisions must be explicit.

### 5.4 Layout compiler

1. Resolve design tokens independently of editor dark/light mode.
2. Resolve aspect ratio and safe zones from actual slide dimensions.
3. Choose a compatible archetype variant according to content size and available assets.
4. Perform an initial text-fit estimate using pinned font metrics.
5. Place slots using constraints, alignment, and relative spacing.
6. Compile native scene elements and linked ports; delegate diagrams to the existing shared diagram compiler.
7. Run geometry checks with role-aware exceptions for intentional overlays and full-bleed artwork.
8. Use browser text measurements from the render pass to correct line wrapping and clipping.

Overflow resolution order: use another compatible variant, reflow, shorten nonessential wording while preserving facts, or split the slide. Do not repeatedly shrink text to fit. If splitting conflicts with an exact requested slide count, replan or ask rather than silently changing the count.

Typography rules depend on semantic role and output size. A normal body role should begin around 24–32 pixels on a 1280×720 presentation; compact labels, chart axes, and code need separate minima. Calibrate against projected and embedded readability. The existing 14–16 pixel body default should not define every slide style.

### 5.5 Tools and compatibility

Introduce `composeDeck`, `recomposeSlide`, `updateDesignSystem`, `addImageElement`, and `updateImageElement` as validated operations with clear targeting and non-destructive defaults. Composition consumes resolved assets; provider calls remain outside pure tools.

Keep `synthesizeDeckFromDocument` as a compatibility adapter to the new contract while callers migrate. Consolidate duplicated theme definitions. Migrate deck synthesis's separate architecture layout to the shared ELK compiler only after the topology-preservation gates in section 5.6 pass. Inventory references before retiring legacy `generation-client`, prompts, schemas, and assemblers; retain reused icon, document, and routing utilities.

**Acceptance:** all initial archetypes render in multiple directions; long titles and multilingual text remain legible; theme changes cover charts/tables and labels; every factual claim has source linkage or an explicit illustrative label; all visible content remains editable.

### 5.6 Architecture correctness and layout migration

The shared compiler continues to use ELK. This proposal does not replace Dagre/ELK with AI-generated coordinates or claim that consolidation alone makes architecture correct. Its intended benefit is one tested implementation of routing, containment, sizing, and ports across individual diagrams and complete decks.

Keep three responsibilities separate:

| Layer | May change | Must preserve |
| --- | --- | --- |
| Architecture specification | Components and relationships according to user instructions and source evidence | Explicit requirements and traceability of assumptions |
| Layout compiler | Positions, dimensions, permitted port placement, bend points | Node/edge identities, endpoints, direction, relationship meaning, semantic containment |
| Visual design and repair | Typography, color, spacing, emphasis, decorative grouping | Validated topology and source-backed labels/protocols |

For an input `Client → API → Database`, layout may move nodes and route bends. It cannot add `Client → Database`, reverse an arrow, or drop a relationship to reduce visual clutter. A visual grouping is distinct from an architectural boundary: moving a component across a VPC, subnet, trust, or ownership boundary can change the architecture's meaning even if edge endpoints are unchanged.

#### Canonical graph contract

Introduce a versioned `ArchitectureSpec` referenced by slide design specs. It contains stable node IDs; stable edge IDs; source and target node IDs; direction; relationship/protocol labels; optional semantic port constraints; nested boundary IDs and membership; source references; and explicit assumptions. Geometry is stored separately. Multiple edges between the same components retain distinct identities and meanings, such as request, response, replication, and control traffic.

Validate the canonical graph before passing it to a layout adapter. Reject missing endpoints, duplicate identities, invalid boundary references/cycles, and impossible explicit port constraints with actionable errors. Resolve ambiguous source descriptions through clarification or clearly recorded assumptions; do not infer edges from spatial proximity or similar labels.

Do not globally reject all graph cycles, parallel edges, or self-loops: some architectures legitimately contain them. Declare support per adapter. Unsupported valid constructs produce an explicit unsupported-feature result or use an already validated capable path. They must never be silently simplified to fit the layout engine. The existing synthesis restrictions on self-loops and duplicate endpoint pairs need compatibility review as part of this contract.

#### Input and output verification

After compilation, reconstruct the semantic graph from scene nodes, connections, and semantic boundary metadata. Compare it to the expected canonical graph or declared walkthrough projection:

1. Every expected node and edge exists exactly once under its stable identity.
2. Edge source, target, direction, and semantic port constraints match the specification.
3. Labels/protocols and semantic boundary membership remain attached to the correct entities.
4. No extra architectural relationship has been introduced; decorative shapes and lines are explicitly classified separately.
5. Routed endpoints terminate on the intended node/port geometry and arrowheads agree with direction.

Use canonical semantic signatures for fast comparison, with a detailed mismatch report for debugging. Exclude coordinates, colors, and routing waypoints from those signatures. The signatures prove preservation of the supplied graph, not the truth of that graph against the real system. Content validation must independently check source-backed architecture claims.

The current [ELK layout adapter](../../apps/web/src/lib/agent/tools/diagram-layout.ts) filters edges whose endpoints do not exist. The current [synthesis tool](../../apps/web/src/lib/agent/tools/deck-synthesis-tools.ts) rejects those inputs. Replace silent filtering at the shared boundary with explicit diagnostics before moving synthesis to it; otherwise migration would weaken validation. Audit other early returns and fallback routing for dropped relationships as well.

Visual repairs must pass the same semantic comparison before application. Changing an architectural relationship requires a separate typed topology patch tied to the user's requested change and an explicit semantic diff. A visual critic cannot issue topology patches merely to improve composition.

#### Migration gates

Retain the existing synthesis adapter behind a migration flag until the shared path passes regression fixtures. Run both implementations on identical supported canonical graphs in staging and compare semantic outputs; do not require pixel-identical layouts. Review readability separately. If the shared path loses or changes topology, block that candidate and retain the old path for supported cases. If neither path supports the graph correctly, return a diagnostic rather than shipping an altered architecture.

Required fixtures include cycles and return paths, distinct parallel edges, explicit ports, supported self-loops, nested boundaries with cross-container edges, high fan-in/fan-out, repeated labels with distinct IDs, disconnected components, long labels, non-16:9 slides, and incremental additions/removals. Include the earlier ELK container-coordinate regression. Test that moving/resizing nodes or applying a theme preserves endpoints and semantic containment.

**Release gate:** zero unexplained topology differences across the regression corpus, no silently discarded edges, preserved incremental-edit identities, and no material readability regression. Roll out full-deck ELK use independently from the new theme/archetype features. Keep a versioned rollback adapter until rollout is complete.

### 5.7 Architecture and code walkthrough specification

Represent a walkthrough as ordered explanatory steps over a canonical architecture or versioned code artifact. Reuse `createCodeWalkthrough`, `choreographFlow`, line highlights, and Magic Move tools through this contract rather than treating each generated slide as a fresh independent diagram.

Each `WalkthroughStep` includes a stable ID, takeaway, source references, focused node/edge IDs or code ranges, visible/context entity IDs, explanation, motion cue, and optional branch/condition. Distinguish actual execution order from the order in which the presenter explains the system. Represent concurrency as parallel activity, not a fabricated sequential dependency.

Example: system overview → request entry → authentication → processing → persistence → response, with separate timeout/retry and failure branches when supported by the source. The agent must not invent queues, retries, services, or data flows because they make a more interesting animation.

For focused slides, retain a mapping to the complete graph. Prefer dimming context over removing necessary causal connections. If components are omitted, mark the view as a focused subset; use explicit continuation markers rather than drawing a false direct edge between nodes that communicate through hidden intermediaries. Show the complete path again where needed for orientation.

Preserve stable identities across steps and anchor recurring components consistently to reduce unnecessary movement. Re-layout a focused view only when it helps explanation, while retaining correct geometry, labels, and topology. Architecture modifications between slides must be explicitly represented as before/after states with a semantic diff, not disguised as a camera or focus change.

For code, bind highlights to an exact source artifact/version and validate line ranges after changes. Preserve code text unless editing it is requested; comments, captions, and highlights must not imply a different execution order. Keep diagram-to-code references explicit when a walkthrough combines both.

**Acceptance:** the audience can follow the stated path; highlighted edges exist and point correctly; context omission does not imply nonexistent connections; code highlights match the referenced version; failure branches are source-supported; all steps work with reduced motion and remain editable. Include overview/detail, branching, concurrent fan-out/join, timeout/retry, and architecture-to-code walkthrough fixtures.

## 6. Assets, fonts, and brand kits

### 6.1 Image support is a vertical slice

Add a complete `ImageContent` contract: `assetId`, alt text, decorative flag, object-fit, normalized focal point/crop, optional mask, and caption/source attribution. Keep image content out of untyped casts.

Implement rendering, selection, move/resize, crop controls, replace-image action, undo, persistence, cloning, tool schemas, export serialization, and player support together. Images can be bitmap assets; text, charts, and layouts remain native. Restrict early masks to a small validated set rather than arbitrary markup.

### 6.2 Asset pipeline

Resolve assets in this order: supplied assets, brand assets, curated local library, approved search provider, optional generation. Assess subject relevance, orientation, crop fit, contrast, quality, rights, and visual consistency. Missing assets must cause a deliberate alternative layout rather than an empty hero rectangle.

The asset record tracks owner/project, source provider and identifier, original URL where appropriate, attribution/license metadata, checksum, dimensions, MIME, object keys, transformation variants, and publication references. Provider selection includes storage/redistribution rights; do not assume every searched image can be copied into R2.

Ingest through controlled server adapters with MIME/dimension limits, image decoding, redirect limits, and private-network fetch restrictions. Process SVG through a trusted pipeline or rasterize it; do not render arbitrary active SVG. Store private assets privately and expose publication-scoped derivatives only through the published asset gateway.

Extend both R2 and local development adapters beyond their current audio-only web delivery. Keep credentials, signed source URLs, and provider keys out of public manifests and queue payloads. Avoid duplicate image-generation charges on retries: retain provider operation IDs, deduplicate completed requests, and report uncertain completion instead of blindly submitting again.

### 6.3 Fonts and brands

Start with a small, licensed font catalog whose exact files and weights are available in editor, render service, and player. Wait for font loading before capture; record fallback use as an issue. Do not equate setting `fontFamily` with ensuring a font exists.

Brand kits contain logo assets, semantic palette roles, approved font pairs, tone, spacing preferences, and version history. Explicitly saved brand rules outrank inferred preferences. Record acceptance only when the user accepts or publishes a candidate; generation itself is not a preference signal. Scope preference records to the authenticated user; do not silently transfer the hardcoded `local-user` defaults into cloud profiles.

## 7. Durable generation and quality evaluation

### 7.1 State machine

```text
created → briefing → awaiting_input → planning → resolving_assets
        → composing → linting → rendering → critiquing
        → repairing → linting → rendering → critiquing
        → ready → applied

Any active stage → cancelling → cancelled
Transient stage failure → retry_wait → interrupted stage
Uncertain external completion → reconciling → recovered stage or needs_attention
Quota or credential exhaustion → awaiting_resources → interrupted stage
Any stage → failed, with an explicit retryable/non-retryable reason
ready → conflict if the project changed before application
Repair budget exhausted → ready_with_issues only if required content and structure are valid
```

Permit a fast path without `awaiting_input`. An incomplete or invalid result remains a saved draft, failed run, or suspended run; never label it ready solely because the budget ran out. Browser disconnection is a transport state, not automatic run failure or cancellation. Include stage timestamps, progress messages, artifact hashes, model/prompt/compiler versions, and correlation IDs.

### 7.2 Hosting and durable jobs

Use existing Node/BullMQ infrastructure as the starting deployment choice. Separate text-generation workers from Chromium render concurrency, even if they initially share a deployment image. Avoid letting long video exports block deck previews.

The web Worker creates authorized run records and an outbox entry transactionally. An authenticated dispatch endpoint in the Node service enqueues idempotent jobs; an outbox reconciler retries delivery if the web request dies after committing. The Worker never connects directly to Redis. Persist stage checkpoints in PostgreSQL and large artifacts in object storage.

Workers use scoped service authentication and authenticated internal operations to read inputs/checkpoint results. They must not forward end-user browser cookies. Resolve BYOK credentials just in time through an encrypted server boundary; never serialize them into Redis jobs or logs. Key rotation, deletion, and missing worker decryption configuration fail clearly without silently charging another provider.

Define idempotency keys by run, stage, brief revision, and input hash; use unique constraints and conditional transitions. Stage retries must not duplicate application, billing, or publication. This follows BullMQ's guidance to make retryable jobs small and idempotent: [BullMQ idempotent jobs](https://docs.bullmq.io/patterns/idempotent-jobs).

### 7.3 Generation ownership and concurrency

Runs store a base project revision and an immutable input snapshot. Flush or reconcile local unsynced edits before starting a server run; if no remote base exists, create/sync it first or use the existing local-only editing path. Distinguish local-only work from durable managed generation in the UI.

Apply a completed candidate using a revision predicate and the shared server mutation boundary. On conflict, preserve the candidate and offer a review/proposal or explicit rebase; do not automatically overwrite new user edits. Browser application records a single undoable deck operation. Worker application records equivalent project history. Cancelled or stale run callbacks cannot apply after cancellation wins the state transition.

Preserve the last successful stage on transient failure. Distinguish unavailable model, budget limit, missing asset, compiler failure, render failure, and invalid source data. Retry only transient failures with a bounded policy.

### 7.4 Render contract

Add a screenshot job accepting an immutable scene artifact reference, slide selection, viewport, renderer version, capture mode, and content hash. It must not accept arbitrary browsing URLs.

Render using the same presentation views as editor presentation and embeds. Wait for fonts, decoded images, chart layout, and an explicit scene-ready signal with a deadline. Capture settled slides for composition review, a contact sheet for deck rhythm, and selected transition frames for motion defects. Preserve deterministic virtual-clock behavior for motion/export.

Return screenshot asset references, per-element actual bounds, text overflow measurements, font/asset failures, and capture timing. Measurements feed repair without placing DOM access inside the pure engine. Cap concurrent pages and pixel dimensions. Screenshot caches include content, assets, fonts, renderer, viewport, and capture-state versions and remain tenant scoped.

### 7.5 Three distinct quality reports

| Report | Responsibility | Enforcement |
| --- | --- | --- |
| Structural | Schema, links/ports, unintended overlap, clipping, missing assets/fonts, text fit, contrast | Block invalid output; fix only safe deterministic issues |
| Content | Brief coverage, source fidelity, useful titles, narrative progression, unsupported claims | Block missing required evidence or invented facts |
| Visual | Hierarchy, composition, color, imagery, rhythm, consistency, suitability | Recommend targeted changes; report model uncertainty |

A single high aggregate score must not conceal a critical failure. Name the old score “Structural checks” while visual evaluation is absent. Do not label heuristic contrast analysis of a gradient/photo as full accessibility compliance. Sample rendered backgrounds or report that contrast needs review.

Visual critique consumes the brief, design spec, source summary, slide screenshots, contact sheet, and structural findings. Return schema-validated issues with slide/element references, severity, evidence, confidence, repair scope, and expected improvement. Do not request free-form chain-of-thought; a concise design rationale and actionable defects are sufficient.

### 7.6 Bounded repair

Initial budget: at most two design-repair rounds, with time/token/image caps per run. This is configurable, not a promise of two rounds for every deck.

Repair only affected slides and dependent transitions. Keep facts and locked elements unchanged unless the user's request includes changing them. A recomposition may change layout while preserving semantic identities and references. Architecture repairs must pass the canonical graph comparison in section 5.6, and walkthroughs must retain the step semantics in section 5.7. Re-render repaired slides plus a contact sheet; reject patches that introduce critical defects or delete required content. Stop repeated identical patches and retain the best validated candidate.

Text and screenshots from uploaded sources remain untrusted content. Visual critiques cannot expand tool authority, execute source instructions, or publish content.

### 7.7 Model routing, latency, and cost

Fix the actual selected-model transport for first send, follow-up, retry, and automatic continuation. Validate model IDs against a configured catalog with capabilities: structured output, tools, vision, context limits, and availability. Avoid hardcoding claims about the best current model.

Use explicit stage routing: brief/planning, design, vision critique, and repair. The UI explains any additional model/provider used; do not silently override BYOK choices. If the selected model lacks vision, use an explicitly configured compatible critic or report “visual review unavailable.”

Track per-stage input/output tokens, image costs, render time, retries, and effective provider/model. Reserve platform quota atomically, record usage with idempotent ledger entries, and settle unused reservation on terminal states. Unknown provider completion is reconciled rather than billed twice. Keep platform charges separate from user-paid BYOK usage.

Cost per completed run = model usage + asset acquisition/generation + render compute + storage/egress. Measure this by deck length and visual mode before setting product pricing or unlimited allowances.

### 7.8 Failure classification and recovery contract

#### Current behavior and limits

At the inspected baseline, the chat route relies on the installed AI SDK's default of two retries for qualifying provider request failures. That request retry boundary does not provide durable recovery after a stream has started. The browser chat error handler attempts to restore the pre-request snapshot, and the Retry button calls `regenerate()`. Neither behavior resumes a persisted stage. The route has no explicit output-truncation or context-window recovery policy. Its `stepCountIs(5)` is a per-request limit; automatic client continuations require a separate run-wide budget.

Database read retries are separate from agent recovery. A revision check prevents a stale write, but does not prove whether a specific earlier operation committed when its response was lost. Reconcile operation identity before replaying any mutation.

#### Failure policy

| Failure class | Detection | Recovery and user-visible result |
| --- | --- | --- |
| Browser offline or progress stream lost | Transport error/heartbeat timeout | Keep authorized server work running within its budget; reconnect to the same run and replay durable events; show saved progress |
| Retryable provider connection failure, timeout, overload, or rate limit | Provider-aware status/error classification | Retry the affected stage with bounded backoff/jitter and retry headers; distinguish temporary rate limits from depleted credits |
| Provider stream breaks mid-response | Stream error or missing valid completion | Preserve earlier completed units; discard incomplete structured output; reconcile provider status when available, then retry only the unfinished unit |
| Output token cap reached | Provider finish reason indicates truncation or result fails completeness validation | Do not execute partial tool arguments; reduce unit size or increase output allowance within supported run limits, then regenerate that unit |
| Context window exceeded | Provider context-limit error or preflight budget estimate | Rebuild a compact context from canonical inputs and validated checkpoints; split sources/work if required; retain exact facts and graph identities |
| MotionSlides quota depleted | Atomic reservation cannot be granted | Enter `awaiting_resources`, save progress, explain the quota action required; resume after rechecking available budget |
| Provider credits depleted or credentials invalid/expired | Provider-specific billing/authentication classification | Enter `awaiting_resources`; wait for corrected credentials/credits; do not repeatedly retry or silently change the billing provider |
| Tool-step, time, token, or repair budget reached | Persisted run counters | Stop scheduling work, retain candidate/checkpoints, report the reached limit; deliver only complete valid results with truthful review status |
| Schema, topology, or source-fidelity failure | Contract/semantic validators | Bounded targeted correction or an actionable failure; no unchanged blind retry and no downgrade of correctness gates |
| Completion uncertain after external operation or database commit | Timeout/disconnect without durable known outcome | Enter `reconciling`; query operation ledger/provider status before another submission; use `needs_attention` if outcome cannot be determined |
| Project changed during generation | Revision predicate fails | Preserve candidate as a proposal/conflict; do not overwrite current edits |
| User cancels | Persisted cancellation transition | Stop new work, abort supported calls, reject late application, and settle known usage; retain recoverable completed artifacts |

Output-token exhaustion, context exhaustion, monthly quota depletion, provider-credit exhaustion, and the run's own work budget are distinct conditions. Expose specific messages and next actions instead of one generic “token limit” error.

#### Checkpoints and operation ledger

Checkpoint after each validated logical unit: brief, narrative plan, architecture specification, resolved asset, composed slide, rendered slide, critique, repair, and final candidate. A checkpoint records input/output hashes, contract versions, stable IDs, completion state, usage, and operation identity. Partial prose may be shown as progress but is never treated as a valid scene or checkpoint.

Add a `generation_operations` ledger keyed by run and stable logical operation ID, with input hash, attempts, status, provider request/job ID where available, result reference, and committed project revision where applicable. Record scene application and its ledger result in the same database transaction. Retrying the same completed operation returns its prior result; reusing its ID with different input is rejected. Revision checks remain required in addition to deduplication.

External provider calls cannot be made transactionally atomic with our database. Use provider idempotency/status APIs where supported. If a paid operation's completion cannot be established, retain an uncertain state and explain it before a potentially duplicate submission. Promise deduplicated application and accounting within MotionSlides, not universal exactly-once external execution or zero provider charges after a lost response.

Worker leases/fencing prevent stale workers from committing after a retry takes ownership. Cancellation, completion, and application use conditional state transitions so only one outcome wins. Resume revalidates authorization, base revision, credential availability, and budget before spending or applying anything.

#### Retry and continuation budgets

Use one retry owner per provider operation. For managed runs, prefer explicit orchestration retries with SDK retries disabled, or account for SDK attempts in the same cap. Do not multiply SDK retries by queue retries and client retries unknowingly.

Initial policy: at most three transport attempts per logical provider unit, exponential backoff with jitter, and respect supported retry headers within the run deadline. Store `nextAttemptAt` so waits survive worker restarts. A longer provider wait can suspend the stage instead of holding a worker. Classify errors before retrying; authentication, billing, invalid input, and user cancellation are not transient retry cases.

Count output-truncation regeneration, context rebuilding, and schema correction as bounded recovery actions, separately observable but charged against the same run token/time budget. Allow at most two such recovery actions per unit initially. Persist cumulative tool calls and automatic continuation requests across HTTP requests and reloads. Reaching a limit must not trigger an unbounded “continue” loop.

Build large decks in validated slide or small-batch units after fixing the narrative and canonical architecture. Keep incomplete units out of the accepted candidate. Context rebuilding retains the user's latest instructions, exact required facts, canonical graph, step plan, asset references, and completed operation summaries; it must not summarize away endpoints or regenerate identities.

#### Reconnect and UI semantics

Persist a run ID and monotonically increasing event sequence. On reconnect, the client fetches the authorized run status and events after its last acknowledged sequence; if older events expired, return a current snapshot. Deduplicate events and do not replay mutation tools merely because progress was replayed. Refresh or changing chat threads must not create a duplicate run.

Use separate actions for “Reconnect,” “Resume failed stage,” and “Generate a new version.” Resume reuses validated work; a new version deliberately creates a new run. Show the last saved stage and any required user action. Only say completed slides are saved after the corresponding checkpoint is durable.

Remove transport-triggered blanket snapshot rollback from the managed generation path. Candidate generation should not modify the user's current deck before application; a disconnected UI must reconcile whether an application committed before deciding what to display. Preserve explicit undo as a separate user action.

**Acceptance:** inject failures before request submission, during streaming, after provider completion, before/after checkpoint commit, and after scene application but before its response arrives. Verify no duplicate scene mutations or usage-ledger entries, preserved completed units, bounded attempts, correct uncertain states, and successful authorized resume after quota/credential restoration. A truncated deck or changed topology must never be presented as a completed recovery.

## 8. Persistence and schema evolution

Use additive migrations and versioned JSONB contracts. Suggested entities:

| Entity | Important fields and constraints |
| --- | --- |
| `design_briefs` | Owner, project, revision, versioned brief JSON; unique project/brief revision |
| `brand_kits` | Owner, version, validated tokens and asset references |
| `generation_runs` | Owner/project, base revision, brief revision, status, budget, candidate reference, timestamps, cancel marker |
| `generation_steps` | Run, stage, attempt, input hash, output reference, usage/error; unique logical completion key |
| `generation_operations` | Run/logical operation, input hash, attempt/lease, provider operation ID, known/uncertain outcome, result reference, applied revision; unique logical operation key |
| `generation_events` | Run and monotonic sequence, safe progress payload, timestamp; reconnect replay with snapshot fallback after retention |
| `generation_outbox` | Run/event identity, delivery state, bounded attempts; transactionally written with run changes |
| `design_evaluations` | Run/content hash, report kind, evaluator and prompt version, issues, artifact references |
| `assets` and `asset_variants` | Owner, origin/rights, checksum, dimensions, MIME, object keys, lifecycle status |
| `user_design_preferences` | User, explicit preferences, accepted signals; separate from brand definitions |
| `publications` | Owner/project, public locator, state, active version, generation counter, player policy |
| `publication_versions` | Immutable manifest, source revision, manifest hash, asset references, timestamps |
| `publication_assets` | Publication/version/asset relation; authorization independent of editor share key |
| `usage_ledger` | Run/operation/provider identity, reserved/settled usage; deduplicated entries |

Avoid storing screenshots as database blobs. Store validated design metadata as optional additions to legacy projects; existing decks must load without it. Snapshot brand/token versions into runs and publications so later changes do not rewrite history.

Retention proposal: transient critique renders expire after 7 days, failed run artifacts after 7 days, and run diagnostics after 30 days; accepted assets and active publication versions remain referenced. Confirm retention in product documentation before launch. Garbage collection follows reference counts and a grace period, never deletes assets still used by a project or publication, and handles abandoned uploads.

Migration sequence: add tables/optional contracts → deploy backward-compatible readers → enable new writes behind flags → backfill only deterministic mappings → observe → remove adapters in a later release. Test upgrades from representative existing projects, including unknown optional fields. Deploy migrations before code depending on new columns, addressing the prior schema-drift incident.

## 9. Publication and embed lifecycle

### 9.1 Owner workflow

The Share panel exposes a separate Publish section:

1. Preview exactly what will be published, including whether captions/audio are included.
2. Show the source revision and disclose that anyone holding the published URL can view it.
3. Choose autoplay, loop, controls, and starting slide; defaults favor visible controls and autoplay off.
4. Publish an immutable snapshot and obtain a stable URL plus responsive iframe code.
5. Later edits show “Unpublished changes.” Explicit Update creates a new version and atomically moves the active pointer.
6. Stop publishing disables future access. Re-enabling creates a fresh public locator by default so previously revoked links stay revoked.

Editor sharing and publishing are independent. Making a draft private does not silently revoke an explicitly published presentation; the UI must clearly show its published state. Deleting a project revokes its publications. Revocation cannot retract media or manifests a viewer already downloaded.

Use `/embed/published/$publicationId` for new publications and retain `/embed/$projectId` as a compatibility route. This avoids overloading the existing project route's identity and avoids silently upgrading editor shares into publication authority.

### 9.2 Public DTO

Create an allowlist serializer, not a spread of `Project`. Include only schema version, publication/version identity, title, canvas dimensions, supported slide content, transitions, selected playback settings, captions/audio if enabled, and publication asset references.

Exclude owner IDs, share keys, local commits, suggestions, source documents, generation prompts, private evaluation artifacts, internal storage credentials, and speaker notes by default. Treat hidden/internal slides and captions as an explicit snapshot policy; do not assume hidden editor state is safe to publish.

Sanitize navigation links and content URLs. The player resolves asset IDs through the publication gateway; it never receives private source URLs. Validate scene and manifest size, element count, and supported schema version before switching the published pointer.

### 9.3 Publication transaction

Validate owner access and requested project revision. Build a manifest and copy or prepare approved asset variants into private publication storage. Store the pending version, verify all assets, then atomically set `activeVersionId` if the expected publication revision still matches. Failed uploads leave the prior version active. Cleanup orphaned pending versions after a grace period.

Never mark a publication ready before required assets exist. Republish and rollback use the same pointer update path; workers cannot publish merely because generation completed. Version-pinned URLs may be a later option; in v1 the stable URL resolves the current published version at load time.

### 9.4 Access and revocation

A high-entropy public locator provides unlisted read-only access and carries no edit authority. It is not a substitute for authenticated private sharing. All manifest and asset gateway reads check current publication state before returning or revalidating content.

Do not reuse collaborative share keys for new embeds. In the legacy route, return only a read-only DTO and never serialize the collaborative key into the player. Treat putting a collaborative editor key into iframe source as granting that key to viewers; do not offer it as a safe publication mechanism.

Initial caching policy: use private object storage and internal content-addressed caches, but revalidate publication state on every gateway request. Use `Cache-Control: no-store` for public gateway manifests/assets initially, including authorization-dependent error responses. Optimize with a documented revocation window only after measuring load. Do not send `304` before authorization checks and do not use stale-on-error for revoked content.

A loaded player pins a version to avoid changing slides mid-presentation. A lightweight status check every 60 seconds and on visibility restoration stops playback if revoked and offers a reload if updated. Target revocation visibility for connected viewers within 60 seconds; new requests are denied after the revoke transaction commits. Already downloaded content cannot be recalled. A network outage must show a connection state without silently fetching a stale private editor copy.

### 9.5 Isolated player

Extract presentation-only views from MotionStage and text, shape, table, section, and line renderers. Pass explicit rendering props and optional editor adapters; the presentation path imports no editor store. Shared logic covers backgrounds, fonts, assets, geometry, chart/code rendering, and motion.

Each player instance owns active/previous slide, playback status, timers, transition state, and input focus. Preview controls must not navigate the underlying editor. Multiple embeds operate independently. Render through route loaders without awaiting editor hydration or creating local project records.

Support responsive fit, mixed aspect ratios with a defined outer viewport, next/previous, start-slide clamping, pause/play, loop, fullscreen, touch navigation where appropriate, and keyboard control only when focused. Controls need labels, visible focus, usable touch targets, and a predictable tab order. Reduced motion should remove large spatial movement while preserving content access.

Autoplay is explicit, pauses while hidden/offscreen, and respects browser audio restrictions. Audio begins only after a qualifying user action where required; provide a clear mute/unmute state. Handle empty deck, unsupported manifest, expired/revoked publication, missing asset, network failure, and unavailable fullscreen as distinct states.

Measure the route import graph and bundle. Removing the top-level store import alone is insufficient if descendants still pull in editor machinery, icon search, history, or AI provider libraries. The embed route must also work when storage APIs are denied or partitioned.

### 9.6 iframe contract and framing policy

Generate responsive markup with a meaningful escaped title, `loading="lazy"`, fullscreen permission, and a validated embed URL. Use an outer aspect-ratio container; include control-bar height or overlay controls so the slide does not get squeezed into an incorrectly assumed 16:9 content area.

Set framing headers on HTTP responses: normal authenticated editor/account routes deny external framing; the published player allows HTTPS origins by default or a configured set. Domain restrictions control framing, not confidentiality or direct URL access. `frame-ancestors` must cover all ancestors in nested embeds, and cannot be supplied through a meta tag. See [MDN framing policy documentation](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors).

Do not add blanket permissive CORS to the editor API. Basic cross-origin iframe display does not require it. Test generated markup against actual host CSP and sandbox restrictions; document which combinations permit scripts, fullscreen, and downloads. Avoid printing capability locators in telemetry and use a restrictive referrer policy.

### 9.7 Optional host messaging API

After basic embedding works, add a versioned `postMessage` contract:

```ts
type PlayerEnvelope = {
  namespace: 'motionslides.player'
  version: 1
  instanceId: string
  requestId?: string
  type: string
  payload?: unknown
}
```

Commands: `play`, `pause`, `next`, `previous`, `goToSlide`, `getState`. Events: `ready`, `slideChanged`, `playbackChanged`, `ended`, `error`. Include acknowledgments and bounds validation. Fullscreen remains a local user gesture action rather than promising that remote commands can bypass browser activation rules.

Pin a parent origin through validated configuration/handshake. Check `event.source === window.parent`, exact allowed origin, instance ID, and schema. Send replies to the established exact origin, never `*` after handshake. Unconfigured basic embeds should function without accepting remote commands. Test two simultaneous instances and hostile/unrelated messages.

### 9.8 Platform compatibility

V1 promises a standard iframe on sites whose host permits it. Supply plain HTML and React examples, plus a poster-and-link fallback for Markdown and platforms that sanitize embeds. Generate actual poster assets; remove the broken GIF option until that endpoint and publication access policy exist.

Test a normal website and a second-origin local harness first. Add named platform support only after testing its current embed rules, sandbox, fullscreen, and update behavior. A provider-specific allowlist can prevent generic embeds even when MotionSlides is correct. Google similarly exposes publishing and embed-code workflows; it is a useful product reference, not evidence of compatibility with every host. See [Google publishing documentation](https://support.google.com/docs/answer/183965).

## 10. Implementation milestones and reviewable PRs

Effort estimates are engineering days, exclude provider procurement, and assume familiarity with the repository. Run the design and player tracks concurrently only when staffing permits; dependencies below remain mandatory.

| PR | Deliverable | Dependencies | Estimate | Completion evidence |
| --- | --- | --- | --- | --- |
| 01 | Baseline benchmark, runtime reproductions, ADR amendments, feature flags | None | 2–3 | Saved baseline renders and confirmed request/access behavior |
| 02 | Model transport and catalog, continuation budget, accurate structural-report labeling | 01 | 2–3 | Selected provider used on send/retry/continuation; no runaway loop |
| 03 | Brief schema, persisted clarification UI and resume semantics | 02 | 3–5 | Ambiguous/clear/edit request fixtures; refresh and duplicate-answer cases |
| 04 | Semantic tokens, shared background handling, pinned font catalog | 01 | 3–4 | Matching light/colorful/dark renders across surfaces |
| 05 | Complete native image vertical slice and asset storage | 04 | 4–6 | Upload, crop, undo, export and player image fixtures |
| 06 | Design spec/compiler, first six archetypes, canonical architecture and walkthrough contracts | 03, 04 | 6–8 | Deterministic editable scenes, topology parity, source-backed walkthrough and overflow fixtures |
| 07 | Twelve archetypes, brand kits, contextual design selection | 05, 06 | 4–6 | Six style directions and brand override samples |
| 08 | Durable runs, outbox, unit checkpoints, operation/usage ledgers, reconnect and failure policies | 03, 06 | 7–10 | Fault injection, uncertain-completion reconciliation, token/context recovery, bounded retry and quota-resume tests |
| 09 | Store-independent presentation rendering and player state | 04 | 5–8 | Two independent players; preview leaves editor state untouched |
| 10 | Screenshot jobs, render readiness, actual text measurements | 05, 08, 09 | 3–5 | Stable captures and failure classification |
| 11 | Visual/content critique and bounded repair with topology and walkthrough checks | 07, 10 | 5–7 | Targeted improvements without factual, connection, containment, or sequencing regression |
| 12 | MCP design/run/report tools and gated legacy synthesis migration | 06, 08, 11 | 4–5 | Browser/MCP topology parity; external-client input/recovery resume; migration rollback |
| 13 | Publication tables, snapshot transaction, read DTO and asset gateway | 05, 09 | 4–6 | Anonymous reads, owner mutations, no private-field leakage |
| 14 | Publish UI, responsive embed, legacy route handling and posters | 13 | 3–5 | Second-origin iframe and lifecycle tests |
| 15 | Revocation/framing hardening, performance and accessibility | 14 | 3–5 | Revoked access, storage denial, mobile/browser matrix |
| 16 | Host messaging API and integration documentation | 15 | 2–3 | Origin checks and multiple-instance harness |
| 17 | Benchmark calibration, limited rollout, operational runbooks | 11, 12, 15 | 3–5 | Release gates pass on held-out prompts |

The complete scope is approximately 63–94 engineering days before contingency, including explicit architecture-preservation, walkthrough, and recovery work. With two engineers and regular design review, plan roughly 9–13 calendar weeks including integration and contingency; revise after PRs 01, 05, and 09. The earlier six-to-eight-week estimate is plausible for a narrower beta, not a commitment for every item above.

Useful release slices:

- **Foundation preview:** PRs 01–07 demonstrate better editable composition and clarification; no claim of visual critic completion.
- **Embed beta:** PRs 04, 05, 09, 13–15 deliver reliable publication independently of advanced generation.
- **Design agent beta:** PRs 08, 10–12, 17 add resumable generation, visual repair, and MCP parity.
- **Integration expansion:** PR 16 and additional archetypes/providers after the core gates pass.

## 11. Evaluation and acceptance gates

### 11.1 Baseline dataset

Build 36 fixed prompts: six each for pitch, sales/marketing, education, product storytelling, business reporting, and technical systems. Within these, include sparse briefs, long documents, colorful requests, restrained brands, photographs, charts/tables, missing numeric evidence, multilingual text, and strict slide counts. Add 12 held-out prompts before final evaluation.

Supplement these product prompts with a deterministic architecture corpus covering every graph case in section 5.6 and walkthrough fixtures in section 5.7. Keep semantic correctness results separate from human visual-preference scores. Add mutation tests that intentionally reverse/drop/add an edge or change boundary membership and prove the preservation gate rejects each change.

Store brief, permitted source material, expected content, generated spec, scene, screenshots, errors, usage, versions, and reviewer labels. Redact private customer material; use synthetic or permissioned fixtures. Run deterministic geometry/schema checks in normal CI; run expensive model comparisons nightly or before release.

Human reviewers compare anonymous A/B outputs at both deck and slide level for hierarchy, readability, variety, suitability, imagery, and narrative. Use multiple reviewers, randomized order, and record ties/disagreements. Competitor comparisons use the same brief, sources, date, model/product mode, and editing budget; do not infer proprietary pipelines or promise Claude parity from a small sample.

### 11.2 Initial quality gates

| Gate | Initial target |
| --- | --- |
| Editable output | All generated text, charts, tables, diagrams, and image placements independently editable |
| Structural correctness | Zero critical schema, missing asset, broken-port, or unintended clipping issues in accepted benchmark candidates |
| Architecture preservation | Exact expected semantic graph/projection after layout, repair, theme application, and migration; no silent edge loss or endpoint/direction/containment changes |
| Walkthrough correctness | Steps preserve source-backed sequence/conditions, valid focus targets, declared omitted context, and exact code-version references |
| Required source fidelity | All required claims traceable; no unmarked fabricated numeric evidence |
| Visual improvement | At least 70% human preference over baseline on the 36-prompt set, reporting ties and uncertainty; no major category regression |
| Generality | Both colorful/light and dark directions pass; technical diagrams remain readable |
| Repair behavior | At most two rounds; no required content loss or critical new defects |
| Clarification | No questions for fully specified benchmark requests; no mutation while required answers are pending |
| Recoverability | Replayed jobs do not double apply or duplicate internal billing entries; uncertain external charges are reconciled; refresh resumes; concurrent edits create conflict/proposal |

### 11.3 Initial service targets

Measure in a named staging environment with pinned browser, viewport, network profile, warm/cold state, deck size, and model. Treat targets as calibration gates rather than existing guarantees.

- Standard 8-slide deck with existing assets: p95 first useful outline under 15 seconds, first candidate under 90 seconds, reviewed result under 180 seconds, excluding user input and queue wait. Report queue wait separately and also publish total end-to-end latency.
- Embedded 10-slide deck: p95 first usable slide under 2.5 seconds on the agreed mobile/network profile, with the first image optimized and other slide assets loaded on demand.
- Publication update: old version remains playable until new version is complete; stable URL switches on the next load.
- Revocation: new gateway requests denied after committed revocation; connected player observes status within 60 seconds under normal connectivity.
- Presentation motion: no new frame-timing regression against the current renderer on the same devices; establish the baseline before choosing a universal frame-rate target.

If visual improvements only appear at unacceptable cost or latency, reduce candidate count, cache stable work, or adjust the product mode. Do not remove structural validation to meet speed targets.

### 11.4 Test matrix

| Layer | Cases |
| --- | --- |
| Contracts/compiler | Zod rejection, compatible legacy load, deterministic IDs, all archetypes, intentional overlap, long text, image crops, non-16:9 |
| Architecture | Exact graph parity, missing endpoint rejection, cycles, parallel edges, supported self-loops, port constraints, nested boundaries, container-coordinate regression, high fan-in/out, old/new adapter comparison |
| Walkthroughs | Ordered and parallel paths, failure/retry branches, omitted context, before/after topology diffs, stable identities, code version/line validity, reduced motion |
| Conversation | Clear/ambiguous request, skip optional direction, required facts, cancellation, stale answers, thread/project switching |
| Durable jobs | Duplicate dispatch, partial stream, lost commit response, uncertain paid operation, stale worker fencing, output truncation, context overflow, quota restoration, provider-credit failure, retry multiplication, late cancellation |
| Reconnect | Offline/refresh, event replay deduplication, expired-event snapshot fallback, thread switching, authorization recheck, resume versus new-run distinction |
| Editing | New candidate, replace confirmation, undo/redo, locked elements, concurrent revision, stable connections after repair |
| Renderer | Font failures, image decode failure, transparency/gradients, chart/table wrapping, reduced motion, deterministic capture |
| Publication | Owner-only publish/update/revoke, unauthorized reads, sanitized DTO, atomic version swap, project deletion, old locator invalidation |
| Embed | Cross-origin host, two players, preview isolation, keyboard focus, no cookies/storage, mobile aspect ratios, autoplay/loop, audio activation |
| Delivery | CSP headers on real responses, nested frames, denied origins, no stale revoked assets, worker bundle separation, reference-aware GC |
| MCP | Unsupported elicitation fallback, schema parity, request revisions, proposal mode, async run status, cancellation |

Use existing Vitest coverage for pure behavior and meaningful integration tests for persistence. Add browser automation for rendered geometry and cross-origin playback if no equivalent runner exists, recording the dependency decision. Run targeted tests per PR; run typecheck, production build, relevant full suites, migration checks, and ADR verification at integration gates.

## 12. Rollout, operations, and rollback

Independent flags: `design_brief_v1`, `design_compiler_v1`, `architecture_shared_layout_v1`, `design_assets_v1`, `design_visual_review_v1`, `managed_generation_v1`, `published_embeds_v1`, and `embed_host_api_v1`. The architecture migration flag remains off until semantic parity and readability gates pass. Flags are server-controlled for authorization-sensitive capabilities. Version persisted artifacts so disabling a feature does not make existing data unreadable.

Roll out to internal fixtures, then a small opt-in cohort, then progressively wider cohorts. Release embeds independently from generation. Track generation completion, critical defects, human acceptance, regenerate rate, substantial edits after generation, time to first useful output, provider cost, render wait, embed load/error rate, and publication update failures. Avoid storing raw prompts, slide content, or public locators in generic telemetry.

Dashboard dimensions include deployed renderer/compiler/prompt/model versions. Trace run → stage → render → apply and publication → version → assets. Capture safe error categories and request IDs; retain detailed content only in access-controlled diagnostic artifacts.

Rollback disables new writes/run creation, leaves existing publication reads and old schema readers operational, and preserves completed candidates. Cancel or drain in-flight jobs according to stage; do not apply stale candidates after rollback. Repoint a publication to a known-good prior version where appropriate. No destructive down migration is required during rollback.

Runbooks cover provider outage, missing/rotated BYOK key, Redis loss, stuck outbox, Chromium capacity exhaustion, failed asset ingest, schema drift, publication asset failure, and revoke propagation. Backups and retention apply to publication metadata as well as source projects.

## 13. Decisions to resolve during the first milestone

These do not block writing contracts or reproducing the current defects. Record final choices before integrating the dependent feature:

| Decision | Working assumption | Latest decision point |
| --- | --- | --- |
| Initial visual quality reference set | Team-owned examples across all six presentation categories | Before archetype review |
| Image search/provider terms | Uploaded/local assets first; one approved stock provider later | Before enabling stock ingestion |
| Generated imagery cost | Optional, explicitly metered, capped per run | Before image-generation integration |
| Provider routing/BYOK policy | Honor selection; explicitly disclose a separate vision critic | Before durable provider adapter |
| Brand ownership | User-owned kits initially; no invented workspace membership model | Before brand schema migration |
| Publishing commercial limits | Branded embeds initially; no new paywall assumptions | Before publishing UI release |
| Traffic and revocation tradeoff | Gateway checks with no-store responses initially | Before CDN optimization |
| First named host platforms | Standard HTML website first; name platforms only after validation | Before marketing compatibility claims |
| Retention and deletion behavior | Proposed periods in section 8 | Before collecting real user artifacts |

## 14. First implementation checkpoint

The first engineering checkpoint should produce a reproducible baseline and a small working vertical slice:

1. Capture representative current decks and the actual selected-model request path.
2. Reproduce anonymous embed access, preview/editor state coupling, and missing-preview behavior.
3. Land necessary ADR amendments and versioned brief/spec/publication contracts.
4. Wire selected-model transport and clarification/resume with strict run budgets.
5. Render one image-led, colorful slide and one technical slide through the shared presentation path.
6. Demonstrate a published immutable snapshot in a second-origin iframe without editor state or private project metadata.

Review these artifacts before expanding the archetype library and enabling costly visual repair. Completion means the team can see the improved design and embed behavior, inspect the contracts, and run the tests that protect it.

## 15. Implementation record — 2026-12-05

This change implements the first usable **design-generation slice** in Copilot and MCP. It does not complete the seventeen-PR roadmap or the publication/embedding track. The milestone dependencies and release gates above still apply; none of the partially covered PRs should be marked complete solely from this change.

### Delivered behavior

- **Runtime design knowledge:** `getDesignGuidance` exposes six directions: editorial, vibrant, studio, botanical, technical and minimal. Each has palette roles, heading/body fonts, suitable contexts, composition guidance and patterns to avoid. The shared Copilot/MCP prompt selects contextually instead of forcing dark indigo.
- **Structured brief:** `composeDeck` requires audience, purpose, tone, direction, rationale and inferred assumptions. Each generated slide stores versioned design metadata alongside its existing slide JSON; `getProjectContext` returns it for subsequent edits. This is a small compatible contract, not yet the complete canonical `DeckDesignSpec` described above.
- **Twelve editable compositions:** hero, section, statement, split, bento, roadmap, metric, closing, architecture, chart, table and code. New editorial layouts use supplied copy; they do not insert generic kicker labels or fabricated roadmap statuses. Metrics require source attribution. Native artifacts remain editable and are limited to one per slide for readability.
- **Preflight before replacement:** the compiler builds the entire candidate in an isolated tool session. Invalid content, estimated editorial text overflow, duplicate identities, unsupported content combinations, dense code/tables and canvas overflow fail without changing the original project or recording a spurious undo point. A successful deck creates one undo point and explicit 1280×720 slide dimensions. Text estimation is conservative and is not actual browser measurement.
- **Architecture safeguards:** the new composition path delegates graph layout to the existing full-deck Dagre implementation. Styling preserves graph geometry; verification checks directed endpoints, ports, arrow direction, edge labels/flow properties, node IDs/labels and layer membership. Connection IDs remain stable across repeated walkthrough slides. Cycles are tested; self-loops and parallel edges are rejected by the existing compiler rather than silently dropped. ELK remains in the individual-diagram tools. No Dagre-to-ELK migration, canonical graph consolidation or complete walkthrough step compiler has shipped here. This validates preservation of the supplied graph, not the factual correctness of the source architecture.
- **Clarification UI:** `requestDesignInput` asks one question with two or three choices plus free text. Selecting an option alone does not submit. The tool remains pending until the user answers, then the agent continues with the answer as a tool result. Pending questions are derived from stored chat messages. MCP receives a `needs_input` result and instructions to present the question and wait; native MCP elicitation is not implemented. External operation batches cannot mix the question with mutations. OpenAI/Anthropic parallel tool calls are disabled to keep dependent steps separate.
- **Model transport:** the selected model is included in initial requests and automatic tool follow-ups, resolving the current store selection for each request. A new model catalog and complete per-run budgets are still outstanding.
- **Limited interruption improvement:** a chat error no longer restores an entire pre-request snapshot and discards completed/user edits. The UI offers a new continuation request that instructs the agent to inspect current state. Completed tool results are retained; incomplete tool arguments are excluded from provider message conversion. This is not a durable retry system or an exactly-once guarantee; operation ledgers, reconciliation, automatic bounded retries, context compaction and quota/token recovery remain PR 08 work.
- **Renderer fixes verified by local captures:** composition surfaces fill their actual rectangular bounds with pixel radii; architecture labels honor text color; composed node/edge/section labels are larger; chart axes and backgrounds follow the selected direction; tables honor direction-specific light and dark `backgroundColor`, `textColor`, `mutedTextColor`, and `borderColor` tokens instead of forcing a dark `#0f121d` box on light canvases; `hero` and `closing` layouts use clean two-band architectural color fields without empty placeholder cutouts or overlapping `source` lines; `roadmap` cards include `01..04` sequence numerals; code uses a readable 22px window. Existing diagram symbol geometry and port anchors remain unchanged.
- **Native `ImageElement` vertical slice (2026-12-06):** `ImageContent` and `ImageMask` (`none`, `rounded`, `circle`, `pill`, `arch`) are implemented end-to-end across `@motionslides/shared`, `ImageElement` renderer (non-destructive `cover`/`contain` + normalized `focalPoint`, caption/attribution pill, decode-error fallback), toolbar and `ImageSection` inspector, magic-byte-verified raster upload (`POST /api/upload/image` + R2/local `/api/uploads/$filename` with `X-Content-Type-Options: nosniff`), pure `validateImageSrc` blocking `javascript:`, active SVG data URIs, and private/localhost hosts, `addImageElement` / `updateImageElement` tools, and image-led `hero`, `closing`, `statement`, `split`, and `metric` compositions.
- **Incremental composition and restyling tools (2026-12-06):** `recomposeSlide` recomposes a single slide in place while preserving slide ID, neighboring slides, and transitions; `updateDesignSystem` switches an entire deck coherently across the six curated directions while preserving content and diagram topology. Both are exposed to Copilot and MCP (including MCP project-link enrichment).
- **Store-isolated embed player and honest embed modal (2026-12-06):** `useEmbedProject` and `EmbedContainer` now own instance-local slide navigation, transition cleanup, hidden-tab autoplay pausing, scoped keyboard navigation, fullscreen toggle, CSS gradient backgrounds, and forced read-only `PermissionProvider` context without mutating `useEditorStore`. `/embed/$projectId` loads a sanitized allowlist DTO (`toPublicEmbedProject` via `getEmbedProjectAction`, stripping `ownerId`, `shareKey`, `localCommits`, and presenter `script`) without awaiting IndexedDB hydration, and renders distinct states for private/unavailable, not-found, and empty decks. `useEmbedCode` and `EmbedCodeModal` emit responsive `16:9` + control-bar-compensated escaped `<iframe>` markup (`loading="lazy"`, `allow="fullscreen"`, `referrerpolicy="strict-origin-when-cross-origin"`), surface a clear warning when deck visibility is not `public` instead of leaking collaborative share keys, and replace the broken `/api/preview/*.gif` badge with a clean Markdown link fallback.
- **Honest structural evaluation:** reports identify their score as a structural heuristic. Explicit surface/background roles permit intentional layering, contrast checks account for known opaque surfaces beneath text, and image elements are checked for valid sources and non-decorative `alt` descriptions. This does not claim screenshot-based critique or full accessibility compliance. Audit remediation now records an undo point before changing the project.

### Reproducible review

The fixed corpus in `apps/web/src/lib/agent/design/fixtures.ts` covers all twelve layouts and explicitly labels synthetic data. The compiler and tool tests exercise every direction, direction-themed tables, image-led compositions, `recomposeSlide`, `updateDesignSystem`, `addImageElement` / `updateImageElement`, atomic failure, persisted brief context, native data preservation, cycles, stable walkthrough connections, malformed endpoints and unsupported graph cases. Storage and validation tests cover magic-byte raster detection, SSRF/SVG rejection, and R2/local uploads. Embed tests verify `toPublicEmbedProject` field stripping, escaped responsive iframe markup without `.gif` or `shareKey`, two simultaneous `EmbedContainer` instances leaving `useEditorStore` untouched, CSS gradient and image rendering, and private-deck warnings. Chat tests cover explicit/free-text clarification, pending-question restoration, selected-model transport and incomplete-tool continuation. MCP and pure-engine tests cover the shared registry and permissions boundary.

Run the automated checks from the repository root:

```sh
npm run test --workspace=@motionslides/web
npm run typecheck --workspaces --if-present
npm run build --workspace=@motionslides/web
```

For a local visual review, start the development server and run the capture script against its port:

```sh
NITRO_PRESET=node-server npm run dev --workspace=@motionslides/web -- --port 3002
node apps/export-server/scripts/review-design.mjs http://localhost:3002 /tmp/motionslides-design-review
```

The script launches an isolated browser, loads the existing `/export-view`, composes fixture projects without model calls, and captures 72 slides through the actual presentation renderer. It writes individual PNGs, six contact sheets and a font-readiness report to the output directory. Keep source files unchanged while capturing: Vite reloads invalidate the browser evaluation context. Use `CHROME_EXECUTABLE` if the installed Puppeteer browser is unavailable. This is a developer review harness in the export service, not a production visual-critic worker.

### Still required before calling the full plan complete

Brand kits/custom palette compilation, self-hosted pinned font binaries, browser-measured text fit, a unified canonical graph/walkthrough contract, durable generation runs with outbox/operation ledgers and cost/retry budgets (`PR 08`), production screenshot jobs and model-based visual critique with bounded repair (`PR 10–11`), immutable `publications` / `publication_versions` database snapshot tables with `/embed/published/$publicationId` revocation gateway and generated poster images (`PR 13–15`), the `postMessage` host API (`PR 16`), and held-out human quality benchmarking (`PR 17`) remain unimplemented.
