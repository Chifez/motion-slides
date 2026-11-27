# Handoff Specification: Bring Your Own Agent (Milestones 3 & 4)

**Status:** Implemented — database schema push pending a configured `DATABASE_URL`

**Scope:** Milestone 3 (PAT Auth, Monotonic Revision Concurrency, Open-Tab Sync Banner) & Milestone 4 (Remote Streamable-HTTP MCP Server `/api/mcp`, Shared Art Direction, Installable `SKILL.md`)  
**Prerequisites Completed:** Milestone 1 (Tables, Directional Flow Connectors, Code Focus) & Milestone 2 (Pure AST Tool Engine & Browser Host Adapter)

**Implementation verification (2026-11-27):** monorepo typecheck passed; web tests passed (31 files / 134 tests); production workspace build passed; ADR static audit passed. Run `npx drizzle-kit push --force` from `apps/web` in an environment with `DATABASE_URL` before deployment.

---

## 1. Overview & Completed Foundation

MotionSlides lets external AI coding agents (Claude Code, Cursor, Antigravity, Claude Desktop, Codex, CI bots) inspect and author presentations while preserving our canvas layout engine, Dagre diagramming, `magic-move` choreography, and video export pipeline.

### Already Completed (Do Not Re-Implement)

1. **Milestone 1 — Native Canvas Primitives**
   - **`TableElement`**: `TableContent` in `packages/shared/src/types.ts`, rendered by `apps/web/src/components/editor/elements/table-element.tsx`, row geometry in `apps/web/src/lib/table-geometry.ts` supporting row-level connection anchors (`row:<rowId>:left`, `row:<rowId>:right`).
   - **Animated Directional Connectors**: `LineFlowAnimation` (`'none' | 'forward' | 'reverse' | 'packet' | 'dash-and-packet'`) and `LineFlowSpeed` (`'slow' | 'normal' | 'fast'`) in `packages/shared/src/types.ts`, rendered in `LineElement` (`apps/web/src/components/editor/elements/line-element.tsx`) and tiled cleanly in `apps/export-server/renderer/HeadlessRenderer.ts`.
   - **Code Focus & Diff Tones**: `highlightLines`, `dimUnfocusedLines`, and `lineTones` in `CodeContent`, rendered in `CodeElement` (`apps/web/src/components/editor/elements/code-element.tsx`) with parsing utilities in `apps/web/src/lib/code-highlights.ts`.

2. **Milestone 2 — Pure AST Tool Engine**
   - Entry point: `apps/web/src/lib/agent/tools.ts` exports `agentToolSchemas`, `AgentToolName`, and:
     ```ts
     applyAgentTool(
       input: ToolInput,
       toolName: AgentToolName,
       args: Record<string, unknown>,
     ): Promise<ToolOutcome>
     ```
   - Engine contract (`apps/web/src/lib/agent/engine/types.ts` & `session.ts`):
     - Runs one tool invocation against an immutable `Project` snapshot.
     - Never mutates `input.project`.
     - Emits declarative `ToolEffect` objects (`commitLocally`, `startPresentation`, `saveEvaluationReport`) and `ToolUiPatch` instead of calling browser/store APIs directly.
   - Browser host adapter: `apps/web/src/lib/agent/execute-in-editor.ts`.

> **CRITICAL ARCHITECTURAL INVARIANT (`engine.test.ts`)**  
> `apps/web/src/lib/agent/engine/engine.test.ts` walks the AST import graph of `apps/web/src/lib/agent/tools.ts`, `apps/web/src/lib/agent/engine/*`, and `apps/web/src/lib/agent/tools/*-tools.ts`, failing if ANY module in that subgraph imports `useEditorStore`, `@/store/editor-store`, DOM/browser globals (`window`, `document`, `localStorage`, `indexedDB`), or server DB modules.  
> **Server and MCP code MUST call `applyAgentTool` from outside (just like `execute-in-editor.ts` does). Never import DB, HTTP, or Zustand modules inside `lib/agent/engine/*` or `lib/agent/tools/*`.**

---

## 2. Mandatory Architectural & Security Guardrails

All implementations must comply with repository Architecture Decision Records (`docs/adr/`) and React rules (`.agents/rules/react.md`):

- **ADR-0001 (Zustand Slices)**: State extensions belong in `apps/web/src/store/slices/`. Always use atomic selectors (`useEditorStore((s) => s.field)`) — never whole-store destructuring (`const { ... } = useEditorStore()`) and never synchronous `localStorage`.
- **ADR-0003 (Agent Tools & Validation)**: Validate all tool inputs and payloads with Zod (`zod@^4.3.6`). Client pulls must record `pushSnapshot()` before overwriting local slide state so `Cmd+Z` undo remains intact.
- **ADR-0005 (TanStack Start SSR & Routing)**:
  - RPC actions use `createServerFn({ method: 'GET' | 'POST' })` with `.inputValidator(zodSchema)` and `getRequest()` from `@tanstack/react-start/server`.
  - HTTP API routes use TanStack Router file conventions matching `apps/web/src/routes/api/auth.$.ts`:
    ```ts
    export const Route = createFileRoute('/api/mcp')({
      server: {
        handlers: {
          POST: async ({ request }) => { ... },
          GET: async ({ request }) => { ... },
        },
      },
    })
    ```
    Never use Next.js APIs or deprecated `createAPIFileRoute`.
- **ADR-0007 (Tailwind v4 CSS-First Styling)**: Use existing CSS custom properties (`--ms-bg-surface`, `--ms-bg-base`, `--ms-bg-elevated`, `--ms-border`, `--ms-border-strong`, `--ms-text-primary`, `--ms-text-secondary`, `--ms-text-muted`) in `apps/web/src/styles.css`. Never create `tailwind.config.*` or use dynamic template class interpolation (`text-${color}-500`).
- **React 19 Rules (`.agents/rules/react.md`)**:
  - Standard function declarations only (never `React.FC`), named exports over default exports, explicitly type `children?: React.ReactNode`.
  - Do NOT add manual `useMemo`, `useCallback`, or `React.memo` unless fixing a measured edge case (React Compiler handles memoization).
  - Keep `useEffect` strictly for external synchronization; never compute derived state or trigger user click actions in effects; async effects MUST use `AbortController` or a `let ignore = false` cleanup flag; timers/listeners MUST return explicit cleanups.
- **Security (BOLA/IDOR & Secrets)**:
  - Never store raw Personal Access Tokens (`ms_pat_...`) or reversible ciphertexts in Postgres — store only the SHA-256 hex digest (`keyHash`) plus a short non-secret `keyPrefix`.
  - Every query, mutation, commit, suggestion, resource read, and PAT revocation MUST scope strictly by authenticated `userId` (`eq(projects.ownerId, userId)` or verified `projectIds` allowlist / `apiKeys.userId`).

---

## 3. Milestone 3 — Scoped PAT Auth, Monotonic Revision Sync & Open-Tab Banner

### 3.1 Shared Types & Database Schema

1. **`packages/shared/src/types.ts`**
   - Add `revision?: number` to the `Project` interface.

2. **`apps/web/src/lib/db/schema.ts`**
   - Add monotonic `revision` column to `projects`:
     ```ts
     revision: bigint('revision', { mode: 'number' }).notNull().default(1),
     ```
   - Add the `apiKeys` table:
     ```ts
     export const apiKeys = pgTable('api_keys', {
       id:         text('id').primaryKey(), // UUID
       userId:     text('userId').notNull().references(() => user.id, { onDelete: 'cascade' }),
       name:       text('name').notNull(),
       keyPrefix:  text('keyPrefix').notNull(), // e.g. "ms_pat_ab12cd34"
       keyHash:    text('keyHash').notNull().unique(), // SHA-256 hex digest
       scopes:     jsonb('scopes').$type<Array<'read' | 'propose' | 'write'>>().notNull().default(['read', 'propose']),
       projectIds: jsonb('projectIds').$type<string[] | null>().default(null), // null = all owned projects
       lastUsedAt: timestamp('lastUsedAt'),
       expiresAt:  timestamp('expiresAt'),
       revokedAt:  timestamp('revokedAt'),
       createdAt:  timestamp('createdAt').notNull().defaultNow(),
     })
     ```
   - Push schema changes locally inside `apps/web` (or via Docker `db-init`): `npx drizzle-kit push --force`.

### 3.2 Cryptographic PAT Utilities & Bearer Guard (`apps/web/src/lib/auth-pat.ts`)

Create `apps/web/src/lib/auth-pat.ts` exporting:
- Types:
  - `PatScope = 'read' | 'propose' | 'write'`
  - `VerifiedPatContext = { apiKeyId: string; keyName: string; userId: string; scopes: PatScope[]; projectIds: string[] | null }`
- Functions:
  - `generatePatToken()`: generates `const rawToken = \`ms_pat_${crypto.randomBytes(32).toString('base64url')}\`` and computes `keyPrefix = rawToken.slice(0, 15)` (`ms_pat_` + first 8 random chars) and `keyHash = hashPatToken(rawToken)`.
  - `hashPatToken(rawToken: string): string`: returns lowercase SHA-256 hex digest via `crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex')`.
  - `hasRequiredScope(grantedScopes: PatScope[], requiredScope: PatScope): boolean`:
    - `'write'` grants `'write' | 'propose' | 'read'`
    - `'propose'` grants `'propose' | 'read'`
    - `'read'` grants `'read'`
  - `isPatProjectAllowed(projectIds: string[] | null | undefined, targetProjectId: string): boolean`: returns `true` if `projectIds == null` or `projectIds.includes(targetProjectId)`.
  - `verifyPatBearer(request: Request, requiredScope: PatScope, targetProjectId?: string): Promise<VerifiedPatContext>`:
    1. Parse `Authorization: Bearer <token>` (reject missing/non-`ms_pat_` tokens with typed error `PAT_UNAUTHORIZED` / status 401).
    2. Look up `apiKeys` by `hashPatToken(token)`. Verify digest with `crypto.timingSafeEqual` on equal-length buffers.
    3. Reject if not found, `row.revokedAt !== null`, or `row.expiresAt && row.expiresAt <= new Date()` (401).
    4. Check `hasRequiredScope(row.scopes, requiredScope)` -> if false throw `PAT_FORBIDDEN` (403).
    5. If `targetProjectId` is provided, check `isPatProjectAllowed(row.projectIds, targetProjectId)` -> if false throw `PAT_PROJECT_FORBIDDEN` (403).
    6. Update `apiKeys.lastUsedAt = new Date()` fire-and-forget (catch/log errors without failing the request).
    7. Return `{ apiKeyId: row.id, keyName: row.name, userId: row.userId, scopes: row.scopes, projectIds: row.projectIds }`.

### 3.3 Session-Authenticated PAT Server Functions (`apps/web/src/lib/actions/pat.ts`)

Create `apps/web/src/lib/actions/pat.ts` using `createServerFn` + `auth.api.getSession({ headers: request.headers })`:
- `createPatAction` (`POST`):
  - Input schema: `{ name: z.string().trim().min(1).max(64), scopes: z.array(z.enum(['read', 'propose', 'write'])).min(1), projectIds: z.array(z.string()).min(1).nullable().optional(), expiresInDays: z.number().int().min(1).max(365).nullable().optional() }`.
  - If `projectIds` is provided, verify every ID belongs to `session.user.id` (`projects.ownerId === session.user.id`) so a user cannot bind a token to someone else's project.
  - Insert hashed record into `apiKeys`; return `{ id, name, rawToken, keyPrefix, scopes, projectIds, expiresAt, createdAt }`. (`rawToken` is returned **once** and never retrievable again.)
- `listPatsAction` (`GET`):
  - Returns current user's tokens (`id, name, keyPrefix, scopes, projectIds, lastUsedAt, expiresAt, revokedAt, createdAt`) ordered by `createdAt desc`. Never select or return `keyHash`.
- `revokePatAction` (`POST`):
  - Input schema: `{ keyId: z.string() }`.
  - Updates `revokedAt = new Date()` filtered by `and(eq(apiKeys.id, keyId), eq(apiKeys.userId, session.user.id))`. Verify a row was updated (`404` otherwise).

### 3.4 Settings UI — External Agents Tab

Update `apps/web/src/components/dashboard/settings-modal.tsx` and extract a dedicated child component `apps/web/src/components/dashboard/external-agents-tab.tsx`:
- Add `'external-agents'` tab alongside `'api-keys'` and `'quota'` in `SettingsModal`.
- `<ExternalAgentsTab />` capabilities:
  - Token creation form: token name (e.g. `"Claude Code Laptop"`), scope checkboxes/preset (`Read Only`, `Read + Propose (Recommended)`, `Read + Direct Write`), optional project scope selector, expiration selector (`30 days`, `90 days`, `1 year`, `No expiry`).
  - One-time raw token reveal banner immediately after creation with **Copy Token** button and clear warning that it will not be shown again.
  - Token list table/cards showing `name`, `keyPrefix` (`ms_pat_xxxxxxxx...`), scope badges, `Last used`, `Expires`, and a **Revoke** action button (with optimistic/clean refresh).
  - Ready-to-copy MCP setup snippets (populated with current `window.location.origin`):
    - **Claude Code CLI**:
      ```bash
      claude mcp add --transport http motionslides <origin>/api/mcp \
        --header "Authorization: Bearer <YOUR_TOKEN>"
      ```
    - **Cursor / Antigravity / Claude Desktop JSON** (`mcpServers.motionslides`) + link/download button for `/skills/motionslides/SKILL.md`.

### 3.5 Monotonic `projects.revision` Optimistic Concurrency & Conflict Safety

Update:
1. **`apps/web/src/lib/actions/project.ts` (`syncProjectsAction`)**:
   - Extend `projectSchema` with `revision: z.number().int().min(1).optional()` and `baseRevision: z.number().int().min(1).optional()`.
   - Also validate `headCommitId: z.string().nullable().optional()`, `forkedFromId: z.string().nullable().optional()`, `captions: z.array(z.unknown()).optional()`.
   - Inside `db.transaction`:
     - Query existing row by `projects.id`.
     - **If missing**: insert with `revision: 1`.
     - **If exists**:
       - Enforce authorization (`existing.ownerId === userId || (existing.visibility === 'collaborative' && existing.shareKey === project.shareKey)`). If unauthorized, record skipped/error without overwriting.
       - Compute client baseline `const clientBaseRev = project.baseRevision ?? project.revision`.
       - If `clientBaseRev !== undefined && existing.revision > clientBaseRev`, **reject the blind overwrite** and push `{ id: project.id, serverRevision: existing.revision, serverUpdatedAt: existing.updatedAt, headCommitId: existing.headCommitId }` into `conflicts`.
       - If `clientBaseRev === undefined` and `existing.updatedAt > project.updatedAt`, also push to `conflicts` (legacy client fallback).
       - Otherwise update project columns and set `revision: sql\`${projects.revision} + 1\`` `.returning({ id: projects.id, revision: projects.revision, updatedAt: projects.updatedAt })`.
   - Return `{ success: conflicts.length === 0, synced, conflicts }` (keep backward-compatible shape while adding `synced` revisions and `conflicts`).
2. **`apps/web/src/lib/actions/suggestions.ts` (`resolveSuggestionAction`) & `apps/web/src/lib/actions/git.ts` (`mergePullRequestAction`)**:
   - Whenever Postgres `projects` is updated on merge, atomically increment `revision: sql\`${projects.revision} + 1\``.
3. **`apps/web/src/store/slices/auth-slice.ts` (`syncProjects`)**:
   - Send `baseRevision: local.revision` when uploading modified local projects.
   - Store the returned `revision` on local `Project` entries after upload (`synced` response) or remote pull (`remoteProjects`).
   - If `syncProjectsAction` returns `conflicts` (e.g., an external agent incremented `projects.revision` while this browser tab had unsaved local changes), keep the project unsynced (`synced: false`) and surface the conflict cleanly (`syncError` / external sync banner) rather than overwriting remote or losing local work.
4. **New server RPC `getProjectSyncHeadAction` in `apps/web/src/lib/actions/project.ts`**:
   - Input: `{ projectId: string, shareKey?: string }`.
   - Enforces same access control as `getRemoteProjectAction`.
   - Returns `{ revision: number, updatedAt: number, headCommitId: string | null, pendingSuggestionsCount: number, latestCommitAuthor?: string, latestCommitMessage?: string }`.

### 3.6 Server-Side Agent Mutation Runner (`apps/web/src/lib/agent/server-runner.ts`)

Create `apps/web/src/lib/agent/server-runner.ts` exporting `applyExternalAgentOperations`:
- Inputs:
  ```ts
  export interface ExternalOperation {
    tool: AgentToolName
    args: Record<string, unknown>
  }

  export interface RunExternalAgentInput {
    projectId: string
    userId: string
    actorName: string // e.g. `Agent (${keyName})`
    mode: 'write' | 'propose'
    operations: ExternalOperation[]
    expectedRevision?: number
    commitMessage?: string
    activeSlideIndex?: number
  }
  ```
- Behavior:
  1. Load `projects` row WHERE `and(eq(projects.id, projectId), eq(projects.ownerId, userId))` (or project allowlist already checked by `verifyPatBearer`; double-check `ownerId === userId` here for defense-in-depth). Throw `NOT_FOUND` / `FORBIDDEN` if missing.
  2. If `expectedRevision !== undefined && projectRow.revision !== expectedRevision`, throw typed `REVISION_CONFLICT` with `{ expectedRevision, actualRevision: projectRow.revision, headCommitId: projectRow.headCommitId }`.
  3. Initialize immutable `currentProject` and `currentSlideIndex` (`activeSlideIndex ?? 0`), then execute each `{ tool, args }` sequentially through pure `applyAgentTool({ project: currentProject, activeSlideIndex: currentSlideIndex }, tool, args)`:
     - Reject any unknown tool or browser-only tool (`startPresentationMode`).
     - Collect step results (`results[]`) and capture any `commitLocally` effect message.
     - Abort batch cleanly without partial DB writes if a step returns `{ success: false }`.
  4. **Persistence by mode**:
     - If **no mutation occurred** (all read-only tools or `nextProject === initialProject`): return results and current `revision` without creating commits, suggestions, or incrementing `revision`.
     - If **`mode === 'propose'`**:
       - Insert row into `projectSuggestions` (`authorId: userId`, `authorName: actorName`, `slides`, `transitions`, `prototypeLayout`, `parentUpdatedAt: projectRow.updatedAt`, `status: 'pending'`).
       - Return `{ mode: 'propose', suggestionId, baseRevision: projectRow.revision, results }`.
     - If **`mode === 'write'`**:
       - Inside `db.transaction`:
         - If `!projectRow.headCommitId`, insert a baseline `projectCommits` row preserving the pre-agent `slides`/`transitions`/`prototypeLayout` so git history rollback is always possible.
         - Insert new `projectCommits` row (`id: newCommitId`, `parentCommitId: baseHeadId`, `authorId: userId`, `authorName: actorName`, `message: commitMessage ?? derivedEffectMessage ?? 'External agent update'`, `slides: nextProject.slides`, `transitions: nextProject.transitions`, `prototypeLayout: nextProject.prototypeLayout`, `createdAt: now`).
         - Update `projects` with `.where(and(eq(projects.id, projectId), eq(projects.ownerId, userId), eq(projects.revision, projectRow.revision)))` setting `slides`, `transitions`, `prototypeLayout`, `headCommitId: newCommitId`, `updatedAt: now`, `revision: projectRow.revision + 1` `.returning(...)`.
         - If `.returning()` is empty, throw `REVISION_CONFLICT` (aborts transaction safely).
       - Return `{ mode: 'write', commitId: newCommitId, revision: updatedRow.revision, results }`.

### 3.7 Non-Destructive Open-Tab Sync Detection (`useExternalAgentSync` & `ExternalSyncBanner`)

1. **`apps/web/src/hooks/use-external-agent-sync.ts`**:
   - Custom hook taking `{ projectId, shareKey }` (returning `{ remoteHead, pendingSuggestionsCount, hasRemoteUpdate, hasLocalConflict, isPulling, syncNow, dismissBanner }` — object return per React rule #5).
   - Polls `getProjectSyncHeadAction` on `focus`, `visibilitychange` (when `document.visibilityState === 'visible'`), and on an 8-second interval while authenticated (`mode === 'edit' && !!user`).
   - Uses `let ignore = false` + explicit `clearInterval` / `removeEventListener` cleanups.
   - Detects `remoteHead.revision > (localProject.revision ?? 1)`:
     - Sets `hasRemoteUpdate = true` and `hasLocalConflict = !localProject.synced`.
     - **Never** automatically overwrites `localProject` in Zustand!
   - `syncNow()` action:
     - Calls `getRemoteProjectAction({ data: { projectId, shareKey } })`.
     - Calls `useEditorStore.getState().pushSnapshot()` BEFORE replacing local slides/transitions/prototypeLayout/revision/headCommitId so the user can undo (`Cmd+Z`) right back to their prior local canvas state!

2. **`apps/web/src/components/editor/external-sync-banner.tsx`** (mounted inside `apps/web/src/components/editor/editor-shell.tsx` above `EditorToolbar`):
   - Renders clean contextual banner when `hasRemoteUpdate` is true:
     - Clean tab (`!hasLocalConflict`): *"Updated to rev #{remoteHead.revision} by {latestCommitAuthor ?? 'External Agent'} — [Sync Now] [Dismiss]"*
     - Unsaved edits (`hasLocalConflict`): *"External update (rev #{remoteHead.revision}) conflicts with local unsaved edits — [Accept Remote (Snapshot Saved)] [Dismiss]"*
   - Also surfaces pending suggestion indicator when `pendingSuggestionsCount > 0` so the user can review proposals in `SuggestionsDropdown` / `ReviewOverlay`.

---

## 4. Milestone 4 — Remote Streamable-HTTP MCP Server (`/api/mcp`) & `SKILL.md`

### 4.1 Shared Art Direction Prompt (`apps/web/src/lib/agent/prompts/art-direction.ts`)

- Extract `SYSTEM_PROMPT` design taste, workflow guidelines, color palette rules (`#0b0c16` dark canvas, translucent blue nodes, crisp white typography, readable connector hues, Magic Move ID stability, Table + Row Port + Flow Animation + Code Focus best practices) from `apps/web/src/routes/api/chat.ts` into `apps/web/src/lib/agent/prompts/art-direction.ts` (`MOTION_SLIDES_ART_DIRECTION_PROMPT` + `buildMcpArtDirectionPrompt({ topic?, audience? })`).
- Refactor `apps/web/src/routes/api/chat.ts` to import from `@/lib/agent/prompts/art-direction` so in-app Copilot and MCP agents stay 100% aligned.

### 4.2 Remote MCP Route (`apps/web/src/routes/api/mcp.ts` + `apps/web/src/lib/mcp/*`)

Split modularly under `apps/web/src/lib/mcp/`:
- `apps/web/src/lib/mcp/protocol.ts`:
  - JSON-RPC 2.0 request/response types (`initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`, `resources/list`, `resources/templates/list`, `resources/read`, `prompts/list`, `prompts/get`).
  - Protocol version negotiation (`2025-03-26` / `2024-11-05`).
- `apps/web/src/lib/mcp/tool-registry.ts`:
  - Generates MCP `Tool` descriptors (`name`, `description`, `inputSchema` JSON Schema via Zod v4's `z.toJSONSchema(...)`) from:
    1. **`list_projects`** (`read`): lists owner/allowlisted projects `{ id, name, revision, updatedAt, slideCount }`.
    2. **`create_project`** (`write`): creates a new project initialized cleanly at `revision: 1` with starter dark `#0b0c16` slide and baseline commit.
    3. **`batch_operations`** (`propose` or `write`): accepts `{ projectId, operations: Array<{ tool, args }>, expectedRevision?, deliveryMode?: 'write' | 'propose', commitMessage? }`, runs atomically via `applyExternalAgentOperations`, and automatically appends an `aggregateDeckEvaluation` audit summary (contrast, density, orphaned connectors) to the tool response!
    4. **Domain Tools from `agentToolSchemas`**:
       - Exclude browser-only `startPresentationMode`.
       - Wrap each remaining schema from `agentToolSchemas` with `projectId: z.string()` plus optional `{ expectedRevision, deliveryMode, commitMessage }` (or `{ projectId }` only for read tools).
       - Classify read-only vs mutating tools accurately:
         - Read-only (`'read'` scope): `getProjectContext`, `getSlideContext`, `listBranches`, `agenticMergeReview`, `exportPresentation`, and `auditPresentationQuality` when `args.autoFix !== true`.
         - Mutating (`'propose'` or `'write'` scope): all remaining tools in `agentToolSchemas`, plus `auditPresentationQuality` when `args.autoFix === true`.
       - For mutating tools: if `deliveryMode === 'write'` requires `'write'` scope; if omitted, auto-selects `'write'` if PAT has `'write'` scope else `'propose'` if PAT has `'propose'` scope; if PAT only has `'read'`, reject with JSON-RPC error / 403.
- `apps/web/src/lib/mcp/resources.ts`:
  - `motionslides://projects`: JSON list of accessible projects (`id`, `name`, `revision`, `slideCount`, `visibility`, `updatedAt`).
  - `motionslides://projects/{projectId}/outline`: compact structural outline `{ id, name, revision, transitions, slides: [{ index, id, name, background, elementCount, elementTypes, script }] }` (cheap on context tokens).
  - `motionslides://projects/{projectId}/slides/{slideIndex}`: full JSON elements for the requested 0-based slide index.
- `apps/web/src/routes/api/mcp.ts`:
  - TanStack Router route `createFileRoute('/api/mcp')({ server: { handlers: { POST, GET, OPTIONS } } })`.
  - Stateless Streamable HTTP:
    - `POST`: authenticates via `verifyPatBearer(request, requiredScope, targetProjectId)` (handling `initialize`, `ping`, `tools/list`, `resources/list`, `resources/templates/list`, `prompts/list` with `'read'` scope, and scoping `tools/call` & `resources/read` per target operation and `projectId`). Returns `200 application/json` for requests (or `202 Accepted` for notifications).
    - `GET`: returns `405 Method Not Allowed` with `Allow: POST` (stateless Streamable HTTP spec compliant — no stateful SSE session table needed across serverless isolates/containers).
    - `OPTIONS`: CORS headers supporting `Authorization`, `Content-Type`, `MCP-Protocol-Version`.

### 4.3 Installable Agent Skill (`apps/web/public/skills/motionslides/SKILL.md`)

Publish `apps/web/public/skills/motionslides/SKILL.md` so any user or external CLI can inspect/download it at `/skills/motionslides/SKILL.md`:
- Frontmatter (`name: motionslides`, `description: ...`).
- Concise operational playbook:
  1. Always start with `list_projects` (or `create_project`) -> read `motionslides://projects/{projectId}/outline` -> use `getSlideContext` only on slides being edited.
  2. Prefer `batch_operations` over 10 sequential HTTP round-trips when building diagrams, tables, or multi-slide walkthroughs; pass `expectedRevision` for safe optimistic concurrency.
  3. Enforce art direction (`1280x720`, `#0b0c16` dark canvas, crisp contrast, stable element/row IDs across slides for `magic-move`).
  4. Feature playbook: `addTableElement` + `row:<rowId>:left|right` ports, `setLineFlow` (`forward`/`packet`/`dash-and-packet` with `slow`/`normal`/`fast`), and `createCodeWalkthrough` (`highlightLines`, `lineTones`).
  5. Always check the returned audit report (fix contrast/orphaned connector warnings before finishing) and respect `propose` mode when restricted.

---

## 5. Verification & Acceptance Checklist

After implementing Milestones 3 & 4, verify **all** of the following (with exact test/build outputs):

1. **Schema Sync**: `npx drizzle-kit push --force` cleanly applies `projects.revision` and `api_keys` against Postgres.
2. **Typecheck**: `npm run typecheck` exits `0` across `@motionslides/web`, `@motionslides/export-server`, `@motionslides/shared`, and `launch`.
3. **Production Build**: `npm run build` completes with exit code `0`.
4. **Pure Engine Boundary + Regression Suite**: `npm --workspace @motionslides/web run test` passes all existing tests (`engine.test.ts` AST import boundary + 28 existing suites) PLUS new unit/integration test files:
   - `apps/web/src/lib/auth-pat.test.ts`:
     - Token format (`ms_pat_...`), SHA-256 hashing determinism & mismatch rejection.
     - Scope hierarchy (`read` < `propose` < `write`), expiry check, revocation check, project allowlist rejection, BOLA ownership checks.
   - `apps/web/src/lib/agent/server-runner.test.ts`:
     - `expectedRevision` mismatch throws `REVISION_CONFLICT`.
     - `'propose'` mode writes to `projectSuggestions` without altering `projects.slides` or `projects.revision`.
     - `'write'` mode ensures baseline commit, appends new `projectCommits`, updates `projects`, and atomically bumps `projects.revision`.
     - `batch_operations` rolls back atomically on failed tool step.
   - `apps/web/src/lib/mcp/mcp-protocol.test.ts`:
     - `initialize`, `tools/list`, `resources/list`, `resources/read` (`outline` & `slides/{index}`), `prompts/list`, `prompts/get`.
     - `tools/call` enforces scope gates (`read` PAT rejected on mutations, `propose` PAT creates suggestion, `write` PAT commits & bumps revision) and strips `startPresentationMode`.
5. **ADR & React Audit**: Verify compliance with `docs/adr/0001`–`0007` and `.agents/rules/react.md` across the entire git diff before handing back for final verification.
