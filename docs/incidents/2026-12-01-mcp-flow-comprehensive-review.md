# MotionSlides MCP Flow: Comprehensive Incident Review and Audit Brief

**Prepared:** 2026-12-01  
**Purpose:** Consolidate every observed MCP, authentication, database, and diagram-generation failure into one evidence-based record for independent review.  
**Audience:** Engineers or agents auditing whether the fixes address root causes and whether important gaps remain.  
**Related incident:** [`2026-11-29-auth-mcp-database-connectivity.md`](./2026-11-29-auth-mcp-database-connectivity.md)

## Executive conclusion

The failures were not one defect. They were a sequence of independent problems that appeared related because they crossed the same authentication, Worker, and database boundaries:

1. The deployed project schema fell behind the application schema.
2. Production Google OAuth origin/state handling was unreliable.
3. Expired MCP tokens did not return the OAuth signal Claude needed to refresh them.
4. Drizzle nested connection errors under `error.cause`, so MotionSlides skipped its transient-error retry.
5. Several MCP read paths did not consistently use that retry boundary.
6. ELK was initialized at module scope in a Cloudflare Worker, allowing the `layered` algorithm registration to run outside a live request context.
7. The transient-error classifier recognized only one of four connection lifecycle codes emitted by the installed Postgres.js version.
8. Raw query details initially escaped through MCP errors, while later sanitization hid the database code needed for diagnosis.

Most shipped changes repair concrete defects at their source. The schema migration, OAuth protocol correction, nested-cause classification, lazy ELK initialization, and complete Postgres.js connection-code list are not cosmetic fallbacks.

However, the system should **not yet be described as fully closed out**. Database resilience is applied unevenly: MCP reads are better protected than OAuth issuance/refresh/revocation, project mutations, and Better Auth's internal adapter calls. The current Worker also retains a module-global Postgres client. Those are the most important areas for the independent reviewer.

## Confidence labels

- **Confirmed root cause:** The failing behavior was reproduced or directly matched to code and the targeted fix changed the result.
- **Strongly supported:** Repository evidence exposes a defect capable of producing the observed failure, but the original sanitized production response did not preserve enough detail to prove the exact inner code afterward.
- **Residual risk:** A known design gap remains, even if it has not caused a captured production incident.
- **Unverified:** A change exists locally or in Git history, but production deployment or end-to-end validation has not been independently confirmed in this document.

## MCP request path

The normal external-agent request path is:

```text
Claude or another MCP client
  -> OAuth 2.1 authorization / refresh or PAT
  -> POST /api/mcp
  -> bearer-token verification and scope/project checks
  -> MCP tool registry
  -> per-tool Zod schema validation
  -> shared pure applyAgentTool engine
  -> server runner
  -> revision check and database transaction
  -> updated project or proposal
```

The built-in agent and external MCP clients share the tool schemas and `applyAgentTool` mutation engine. They do not share every surrounding transport or persistence path. This distinction matters when making claims about equivalent safety.

## Incident timeline

| Date | User-visible symptom | Root cause or finding | Fix | Confidence / status |
| --- | --- | --- | --- | --- |
| 2026-11-28 | Editor displayed `Sync failed (Offline)` | Production `projects` schema lacked columns selected by the current application; PostgreSQL returned `42703` | Idempotent schema migration and accurate schema-error messaging (`39c211a`, `596501f`) | Confirmed root cause |
| 2026-11-29 | Email/password login failed and password-reset mail did not arrive | Authentication/email configuration was incomplete; Cloudflare Email free tier could send only to verified destinations | Hardened password recovery and returned transactional mail to Resend (`cd302f6`) | Root/configuration fixes; provider setup remains operational dependency |
| 2026-11-29 | Google login reported origin/session mismatch | Public origin, trusted origins, secure cross-domain cookies, and redirect state handling were not aligned with production | Explicit production origins and encrypted cookie-backed OAuth state (`cd302f6`) | Confirmed application defect |
| 2026-11-29 | Claude authorized the connector but reported that MotionSlides failed while connecting | One failure used an expired token, and the MCP challenge omitted `error=\"invalid_token\"` | Correct OAuth bearer challenge (`dce1ab0`) | Confirmed protocol defect |
| 2026-11-29 | Connector loaded tools but `list_projects` said the server was not responding | Later fresh-token requests failed while querying `oauth_tokens`; transient inner connection errors were hidden below Drizzle's outer error | Cause-chain inspection, bounded retry, protected MCP reads, safe errors (`bef5bdf`) | Confirmed application defect; provider interruption itself is expected distributed-system behavior |
| 2026-11-29 | Sign-out returned Cloudflare Worker Error 1101 while MCP and app auth were also unstable | Shared edge/database failures affected Better Auth and MCP; unhandled Worker exceptions amplified the blast radius | Auth hardening plus database retry improvements | Symptom recovered; Better Auth adapter-level coverage is still incomplete |
| 2026-11-29 | Claude returned raw failed SQL and parameters from `oauth_tokens` | MCP error handling forwarded Drizzle details | Sanitize database errors and attach a request ID (`bef5bdf`) | Confirmed information-exposure defect |
| 2026-11-30 | Every `generateDiagram` call failed, including a two-node probe, with `Layout algorithm 'layered' not found for Root Node root` | Module-scope ELK initialization allowed fake-worker algorithm registration to miss the Cloudflare request context | Lazy per-request initialization, await algorithm registry, verify `org.eclipse.elk.layered`, reset failed initialization (`30d1d03`) | Confirmed root cause in code; full production diagram rerun should be recorded |
| 2026-12-01 | A later smoke test again stopped on the first `list_projects` with a generic database failure | Installed Postgres.js emits four lifecycle codes; the classifier recognized only `CONNECTION_CLOSED` | Add `CONNECTION_DESTROYED`, `CONNECTION_ENDED`, and `CONNECT_TIMEOUT`; return safe `database_code`/Ray ID (`5137aa1`) | Strongly supported; original sanitized response did not preserve its inner code |

## Detailed findings and fixes

### 1. Project sync schema drift

**Observed evidence**

- The editor showed `Sync failed (Offline)` even though the browser was online.
- DevTools showed PostgreSQL code `42703`, whose routine was `errorMissingColumn`.
- The generated query selected newer `projects` fields such as revision and history-related columns.

**Root cause**

The Drizzle application model and deployed PostgreSQL table were on different schema versions. This was a deployment/migration failure, not a network failure.

**Fix**

- Commit `39c211a` added an idempotent project-persistence migration.
- Commit `596501f` stopped labeling schema errors `42703` and `42P01` as an offline condition.

**Assessment**

Applying the migration is the root fix. Improving the toast is diagnostic hardening. Future deployments still need an enforced migration gate; an idempotent migration cannot help if it is never run against production.

### 2. Application sign-in, sign-out, and password recovery

**Observed evidence**

- Email/password sign-in returned invalid credentials for the administrator address.
- Password reset mail was not delivered.
- Google sign-in reported an authentication session/origin mismatch.
- Sign-out later produced Cloudflare Error 1101 (`Worker threw exception`).

**Findings and fixes**

- Better Auth now has an explicit production `baseURL`, trusted origins, trusted proxy handling, secure cookies, and production cross-subdomain cookies.
- OAuth state remains verified but is stored in an encrypted, short-lived first-party cookie, avoiding a fragile extra database state lookup during the provider callback.
- Password recovery calls the transactional email abstraction and currently relies on Resend rather than Cloudflare Email's free verified-recipient-only service.
- Private-beta allowlisting is checked for email sign-in, user creation, and session creation. Google or GitHub does not bypass the allowlist when `PRIVATE_BETA=true`.

**Assessment**

The origin/state correction is a root fix. Resend delivery still depends on a verified sending domain, a valid Worker secret, and provider health. The Better Auth Drizzle adapter continues to make database calls outside the MCP operation-level retry wrapper.

**Security action**

An email-provider API key was pasted into a chat during the incident. Treat it as exposed: revoke/rotate it in Resend, update the Cloudflare secret, and confirm it was never committed. Do not copy the old value into this document, tickets, or logs.

### 3. Expired MCP access-token recovery

**Observed evidence**

- Disconnecting and reconnecting sometimes repaired a connector failure.
- The server returned `401`, but Claude did not reliably refresh or reauthorize.

**Root cause**

When a supplied bearer token was invalid or expired, the `WWW-Authenticate` challenge did not identify it as `invalid_token`. OAuth clients need that distinction to choose refresh/reauthorization rather than treating the request as merely unauthenticated.

**Fix**

Commit `dce1ab0` returns `error=\"invalid_token\"` for an invalid or expired supplied token, while preserving the normal challenge for a request that omitted credentials.

**Assessment**

This corrects the OAuth contract. It does not make a database failure into an authentication failure, and it did not explain subsequent errors from newly issued tokens.

### 4. Nested transient database failures bypassed retry

**Observed evidence**

- Claude could load the MCP tool schemas, proving discovery and initial connector configuration worked.
- `list_projects` failed while querying `oauth_tokens` by `accessTokenHash`.
- Direct read-only access to the production database worked while edge requests failed intermittently.
- Valid OAuth token records and required scopes existed.
- Similar failures appeared in application `account` and `session` queries.

**Root cause**

Drizzle wrapped the actual Postgres.js/socket error under `error.cause`. The retry classifier inspected only the outer `Failed query` error, so a recoverable connection interruption took the permanent-error path. Some token and resource reads also did not consistently use the helper, and a noncritical `lastUsedAt` telemetry update could reject valid authentication.

**Fix**

Commit `bef5bdf`:

- traverses the complete cause chain with cycle protection;
- recognizes a deliberately narrow set of socket, connection, and PostgreSQL availability codes;
- retries a qualifying operation once;
- applies the boundary to MCP OAuth/PAT verification and project/resource reads;
- makes last-used telemetry best effort;
- returns a retryable, sanitized MCP error instead of SQL and parameters.

**Validation**

After deployment, a Claude `list_projects` smoke test authenticated and returned one project (`Untitled Deck`, revision 1, two slides).

**Assessment**

Cause-chain inspection is a root fix for the classifier defect. One bounded retry is resilience at an unavoidable network boundary, not an attempt to conceal persistent failures. The remaining problem is that the wrapper is not yet applied to every critical database operation.

### 5. Cloudflare Worker Error 1101 and shared blast radius

**Observed evidence**

- A production sign-out request returned Cloudflare's Error 1101 page.
- At approximately the same time, MCP tool calls and app authentication were unstable.

**Interpretation**

MCP and Better Auth share the same Worker/database transport. A stale or interrupted database connection can therefore affect both surfaces. Error 1101 describes an uncaught Worker exception; it is a symptom category, not the underlying database diagnosis.

**Assessment**

The MCP read path has targeted recovery now. Better Auth's internal adapter does not uniformly call `withDbRetry`, so the shared blast-radius concern is not fully eliminated. A request-local client or Hyperdrive-backed transport is the longer-term boundary fix.

### 6. MCP database error leakage and later over-sanitization

**Observed evidence**

- Claude displayed raw SQL, selected column names, the table name, and query parameters for a failed `oauth_tokens` lookup.
- A later request returned only `MotionSlides could not complete the database request`, which was safe but insufficient to identify the underlying driver code after the fact.

**Fix**

- `bef5bdf` sanitized MCP database failures and added request correlation.
- `5137aa1` adds a safe database code and Cloudflare Ray ID for diagnosable non-transient failures without returning SQL, values, tokens, or connection strings.

**Assessment**

Sanitization is a security fix. Safe structured diagnostics are an observability fix. Neither makes a failed operation succeed, and neither replaces server-side structured logs and metrics.

### 7. ELK `layered` algorithm unavailable in production

**Observed evidence**

- A complex 16-node diagram failed with `UnsupportedConfigurationException: Layout algorithm 'layered' not found for Root Node root`.
- A minimal two-node, non-persisted probe failed identically.
- The failure therefore did not depend on graph complexity or the user's node/edge specification.

**Root cause**

`elk.bundled.js` uses asynchronous fake-worker registration. Constructing the ELK instance at module scope in a Cloudflare Worker allowed the registration timer to execute outside the live request context, leaving the instance without the layered algorithm when the tool ran.

**Fix**

Commit `30d1d03`:

- creates the ELK engine lazily during a request;
- awaits `knownLayoutAlgorithms()` before accepting it;
- verifies `org.eclipse.elk.layered` is registered;
- caches only a ready engine;
- clears a rejected initialization promise so a later request can retry.

**Validation performed before commit**

- All ten focused diagram-engine tests passed.
- A high-fan-in, 20-node graph passed.
- Type checking, production build, ADR verification, and emitted-bundle inspection passed.

**Remaining verification**

Record one production MCP test that generates, reads, patches, and rereads a layered diagram. A successful `list_projects` does not verify ELK.

### 8. Incomplete Postgres.js lifecycle-code coverage

**Observed evidence**

- After the earlier database fix, a new smoke test stopped at its first `list_projects` with the sanitized generic database message.
- The installed Postgres.js source defines four relevant lifecycle codes:
  - `CONNECTION_CLOSED`
  - `CONNECTION_DESTROYED`
  - `CONNECTION_ENDED`
  - `CONNECT_TIMEOUT`
- MotionSlides recognized only `CONNECTION_CLOSED`.

**Fix**

Commit `5137aa1` adds all four driver codes to the narrow transient allowlist and adds nested-error regression tests for them.

**Assessment**

This is a real classifier defect and its fix is correct. Because the earlier sanitized production response did not include its inner database code, it is not possible to prove retroactively which of the missing three codes caused that individual request. Deployment and production verification of this commit should be recorded explicitly.

## Current MCP tool surface

### MCP-specific tools

- `list_projects`
- `create_project`
- `batch_operations`

### Shared studio tools exposed through MCP

- **Slides/context:** `addSlide`, `deleteSlide`, `goToSlide`, `setSlideBackground`, `getProjectContext`, `getSlideContext`
- **Elements:** `addTextElement`, `updateElementText`, `deleteElement`, `addChartElement`, `updateChartElement`, `addCodeElement`, `updateCodeElement`, `createCodeWalkthrough`, `addTableElement`, `updateTableElement`
- **Diagrams:** `addShapeElement`, `addSectionElement`, `addLineElement`, `generateDiagram`, `patchDiagram`
- **Animation/transitions:** `applyAnimation`, `applyAnimationToAll`, `setTransition`
- **Deck synthesis:** `synthesizeDeckFromDocument`
- **Themes:** `applyDeckTheme`, `harmonizeSlideStyles`
- **Motion:** `choreographFlow`, `setLineFlow`, `optimizeMagicMove`, `setSlideTimingAndTransitions`
- **Branching:** `createExploratoryBranch`, `agenticMergeReview`, `switchBranch`, `listBranches`
- **Audit:** `auditPresentationQuality`
- **Presenter/export:** `generateSpeakerNotes`, `exportPresentation`

`startPresentationMode` is deliberately not exposed because it requires a browser presentation surface.

## What safety is actually shared

It is accurate to say that external agents and the built-in agent use the same per-tool Zod schemas and the same pure `applyAgentTool` mutation engine. It is **not** accurate to say that every action is universally blocked by contrast, bounds, and port validation.

| Control | Current behavior | Hard enforcement? |
| --- | --- | --- |
| Tool input schema | Every registered tool validates arguments with its Zod schema before mutation | Yes |
| Batch schema validation | `batch_operations` validates every nested operation before running the batch | Yes |
| Shared mutation semantics | External and built-in agents use `applyAgentTool` | Yes |
| Project ownership/allowlist | Token verification and server runner constrain access to the user/project set | Yes, subject to audit findings below |
| Revision concurrency | Server runner updates with a revision predicate; conflicting writes are rejected | Yes at persistence time |
| Batch atomicity | Operations are evaluated sequentially in memory and persisted in one transaction | Yes for one batch call |
| Diagram ports/routing | Diagram engine assigns and routes diagram edges using its graph model | Yes within supported diagram operations |
| Bounds | Some diagram/layout operations constrain geometry, but many general coordinate schemas are descriptive `number` fields without universal min/max guards | No universal guarantee |
| Contrast | Quality audit can detect/report contrast problems | Advisory, not a universal write blocker |
| Quality audit | `batch_operations` appends `auditPresentationQuality` with `autoFix: false` | Reports issues; does not reject the commit solely because issues exist |
| Direct single-tool calls | Do not automatically append the batch audit | No automatic end-of-call quality gate |

The correct product claim is: **the shared schema and mutation layer protects the studio regardless of which agent drives it, while higher-level visual-quality checks are currently advisory and uneven by tool.**

## Open risks and likely missed areas

### Priority 0: review before claiming the flow is fully reliable

1. **Uneven database retry coverage.** `list_projects`, resource reads, and token verification are wrapped, but several important operations are not:
   - OAuth dynamic-client registration and client lookup;
   - authorization-code consumption;
   - token insert, refresh lookup/rotation, and revocation;
   - consent-page client/project reads and authorization-code writes;
   - `create_project` transaction;
   - server-runner project load, proposal insert, commit insert, and project update;
   - Better Auth internal adapter operations.
2. **Module-global database client in a Worker.** `db/index.ts` constructs one Postgres.js client and Drizzle instance at module scope. Cloudflare isolate freeze/thaw can leave a client with a stale connection. One retry helps only if the driver reconnects cleanly.
3. **No mutation idempotency key.** If Claude times out after the server commits and retries the same call, `create_project`, element additions, or commits can be duplicated.
4. **`expectedRevision` is optional.** Persistence uses an atomic revision predicate, but a caller that omits the expected revision loses an explicit optimistic-concurrency contract at the API boundary.

### Priority 1: operational and security hardening

1. **No recorded retry metrics/canary.** Count first-attempt transient errors, successful retries, exhausted retries, database codes, OAuth refresh outcomes, and Worker exceptions. Add a deployed read-only MCP canary.
2. **Immediate single retry only.** The retry has no jitter/backoff and reuses the same module-global client. Determine whether the driver reliably creates a fresh connection for each lifecycle failure.
3. **Production runtime testing.** Node unit tests cannot fully model Cloudflare Worker request context, isolate reuse, and timers. Add Miniflare/workerd integration coverage for ELK and database reconnect behavior.
4. **Migration deployment gate.** CI/CD should fail or pause if the production schema is behind the Drizzle journal. Do not rely on a user discovering `42703`.
5. **Rate limiting and abuse controls.** Independently verify limits on OAuth dynamic registration, authorize/token endpoints, MCP requests, `create_project`, and expensive diagram/export tools.
6. **Authorization information disclosure.** Review whether loading a project by ID before returning `FORBIDDEN` reveals project existence and whether every resource URI/tool applies identical owner/project-allowlist checks.
7. **Secret rotation.** Rotate the Resend key disclosed in chat and audit Cloudflare/Git history for accidental exposure.

### Priority 2: correctness and product-claim hardening

1. **Make bounds and contrast claims precise.** Either implement universal hard validation or document which tools provide advisory checks only.
2. **Persist audit effects intentionally.** Review server-runner handling of non-project effects such as evaluation reports; most host effects are currently ignored except commit-message metadata.
3. **Return stable identifiers.** Diagram creation should consistently return slide ID, diagram group ID, node/edge counts, and resulting revision so agents do not infer them.
4. **Safe diagnostic completeness.** Ensure every database failure includes a correlation ID and, when safe, a normalized category/code in server logs and the MCP error data.
5. **Hyperdrive evaluation.** A request-local client backed by Cloudflare Hyperdrive may address connection lifecycle issues more cleanly. If adopted, revisit the current `prepare: false` option and follow the selected driver's current Cloudflare guidance.

## Independent review plan

The reviewing agent should not assume the commits are correct merely because smoke tests passed. It should perform the following work in order.

### A. Build a database-boundary matrix

Enumerate every `db`, Drizzle transaction, and Better Auth adapter call reachable from:

- MCP discovery and tool execution;
- OAuth registration, authorization, token exchange, refresh, and revoke;
- PAT authentication;
- application sign-in, callback, session lookup, and sign-out;
- project sync, project creation, batch operations, resources, and server-runner persistence.

For each call, record whether it is read/write, idempotent, retried, transactional, safe to retry, and observable.

### B. Inject each failure class

Test outer and nested forms of:

- `CONNECTION_CLOSED`
- `CONNECTION_DESTROYED`
- `CONNECTION_ENDED`
- `CONNECT_TIMEOUT`
- `ECONNRESET`, `ECONNREFUSED`, `EPIPE`, `ETIMEDOUT`
- PostgreSQL `57P01`, `57P02`, `57P03`
- schema errors `42703`, `42P01`
- genuine invalid/expired/revoked tokens
- revision conflicts and lost-response retries

Verify only transient, safe operations retry and that permanent errors remain visible and sanitized.

### C. Exercise the real Cloudflare lifecycle

- Run ELK in workerd/Miniflare with isolate reuse and request boundaries.
- Let an isolate become idle, then invoke MCP again.
- Force the database connection to close between requests.
- Confirm auth, `list_projects`, `create_project`, `generateDiagram`, `patchDiagram`, and sign-out recover or fail safely.

### D. Audit authorization and protocol behavior

- Confirm OAuth 2.1 PKCE, redirect URI matching, state/CSRF, refresh rotation, revocation, scopes, PAT hashing, and project allowlists.
- Confirm private-beta checks apply to email, Google, and GitHub entry paths.
- Confirm a token restricted to selected project IDs cannot list, read, mutate, or infer another project.
- Confirm `invalid_token` is returned only for supplied invalid credentials.

### E. Verify diagram and safety claims

- Generate a nested, high-fan-in diagram with the layered algorithm.
- Reread and verify node/edge counts, bounds, ports, and no orphaned connectors.
- Patch it using the returned group ID and a current revision.
- Attempt a stale-revision patch and confirm rejection.
- Deliberately create low contrast and out-of-bounds general elements to determine whether they are blocked, clamped, or merely reported.

### F. Test idempotency and partial failure

- Drop the client response after a successful server commit, then retry the identical request.
- Confirm whether duplicate projects/elements/commits are created.
- Fail operation N in `batch_operations` and confirm operations 1 through N-1 do not persist.
- Retry OAuth code exchange and refresh rotation and confirm one-time semantics remain correct.

## Acceptance criteria for closing this incident family

- Every critical database call has an explicit, reviewed retry/idempotency decision.
- Cloudflare-runtime tests cover ELK registration and stale database connections.
- A production canary distinguishes authentication rejection, schema drift, transient transport failure, and sustained outage.
- Mutation retries cannot duplicate user-visible work.
- Schema migrations are a deployment prerequisite.
- OAuth refresh/revoke and app sign-in/sign-out survive one transient database disconnect without weakening security.
- A production MCP run successfully lists projects, creates a test project, generates and patches a layered diagram, rereads persisted state, rejects a stale revision, and reports the final IDs/revisions.
- Product documentation accurately distinguishes hard validation from advisory quality audit.
- The exposed Resend credential is rotated.

## Evidence index

### Relevant commits

- `cb45ef9` — add project revision/history and MCP OAuth/database tables
- `050cfd6` — add atomic server-side agent runner and shared art direction
- `de2fbbe` — add OAuth 2.1 PKCE, dynamic client registration, metadata, and consent
- `9123388` — add HTTP MCP endpoint, resources, prompts, and tools
- `fcfa8fa` — add external-agent management UI and sync status
- `1263b96` — return deck links and visual guidance
- `39c211a` — add idempotent project-persistence migration
- `596501f` — surface schema failures accurately
- `cd302f6` — harden OAuth and password recovery
- `dce1ab0` — refresh expired Claude sessions correctly
- `bef5bdf` — retry nested transient MCP database failures
- `de49004` — add the original incident report
- `30d1d03` — initialize ELK safely per Worker request
- `5137aa1` — cover all installed Postgres.js connection lifecycle codes

### Relevant source areas

- `apps/web/src/lib/db/index.ts` — Postgres.js client and bounded retry helper
- `apps/web/src/lib/db/errors.ts` — transient classifier
- `apps/web/src/lib/auth.ts` — Better Auth, beta gating, social login, password reset
- `apps/web/src/lib/mcp/handler.ts` — JSON-RPC/auth/error boundary
- `apps/web/src/lib/mcp/oauth.ts` — MCP OAuth tokens and clients
- `apps/web/src/lib/auth-pat.ts` — personal access token verification
- `apps/web/src/lib/mcp/tool-registry.ts` — exposed tools and batch execution
- `apps/web/src/lib/mcp/resources.ts` — scoped project resources
- `apps/web/src/lib/agent/server-runner.ts` — proposals, revisions, and persistence
- `apps/web/src/lib/agent/tools.ts` — shared tool schemas
- `apps/web/src/lib/agent/tools/diagram-tools.ts`, `diagram-layout.ts`, `elk-runtime.ts` — ELK layout and diagram validation
- `docs/plans/byo-agent-mcp-handoff.md` — initial MCP architecture and rollout record
- `docs/plans/slide-design-diagram-engine-docs-handoff.md` — diagram-engine design record

## Copy/paste prompt for the reviewing agent

```text
Audit the MotionSlides MCP incident history and current implementation. Start with:

docs/incidents/2026-12-01-mcp-flow-comprehensive-review.md

Treat that document as a set of claims to verify, not as ground truth. Inspect the cited commits and source files. Build a complete matrix of database operations across Better Auth, MCP OAuth/PAT, MCP reads/resources, create_project, batch operations, and the server runner. Identify calls that lack a safe retry/idempotency decision.

Then review:
1. Cloudflare Worker lifecycle safety for the module-global Postgres.js client and ELK initialization.
2. OAuth 2.1/PKCE, refresh rotation, revocation, scopes, project allowlists, and private-beta enforcement.
3. Lost-response retry/idempotency behavior for every mutating tool.
4. Whether schema, bounds, contrast, ports, revision, and audit protections are truly hard enforcement or only advisory.
5. Whether all database errors are sanitized but still observable through safe codes, request IDs, Ray IDs, logs, and metrics.
6. Whether migration drift can recur in production.

Run focused tests where safe. Do not access production secrets or mutate production projects. Report findings by severity with exact file/line evidence, reproduction conditions, the existing control, the remaining gap, and a concrete fix. Explicitly call out any claim in the incident document that is incomplete or unsupported.
```

