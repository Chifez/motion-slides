# Authentication and MCP Database Connectivity Incident

**Date:** 2026-11-29  
**Status:** MCP incident mitigated; application authentication recovered; Postgres.js connection-code coverage expanded after a 2026-12-01 recurrence; transport monitoring and a longer-term connection-pooling improvement remain recommended
**Affected systems:** MotionSlides production authentication, project sync, and the Claude MCP connector

## Executive summary

Several failures appeared related because they all surfaced while authenticating or reading user data, but they were not one bug. We found four distinct problems:

1. The production project schema had previously fallen behind the application schema.
2. Google OAuth state and origin handling were not suitable for the production callback flow.
3. Expired MCP access tokens did not return the OAuth signal Claude needs to refresh them.
4. Most importantly, transient PostgreSQL connection failures were being reported as authentication or query failures. The retry helper existed, but Drizzle placed the real socket error inside `error.cause`, which the helper did not inspect. The MCP authentication and project-read paths also did not consistently use that helper.

The deployed MCP fix is a root-cause fix for the application defect we observed: it recognizes nested transport errors, retries only known transient failures once, and applies that behavior at the MCP database boundaries. A 2026-12-01 recurrence exposed an incomplete driver-code allowlist: the application recognized `CONNECTION_CLOSED`, but Postgres.js can also emit `CONNECTION_ENDED`, `CONNECTION_DESTROYED`, and `CONNECT_TIMEOUT`. Those codes are now covered as well. This is not a blanket retry of every error. Missing columns, invalid credentials, permission failures, and persistent database outages still fail normally.

The successful production smoke test after commit `bef5bdf` confirms the previously failing path now authenticates and lists the user's project. It does not prove that the database provider can never have another outage.

## User impact

- Project sync displayed `Sync failed (Offline)` even when the browser was online.
- Email/password sign-in and sign-out intermittently failed.
- Google sign-in sometimes returned an origin/state mismatch.
- Claude could authorize the connector and load its tool schemas, but `list_projects` failed before returning data.
- Raw Drizzle query text and parameters were returned to the MCP client during one failure.

## Root-cause analysis

### 1. Project sync: production schema drift

The original sync failure contained PostgreSQL error `42703` (`undefined_column`). The application queried columns that existed in the Drizzle model but had not been applied to the production `projects` table.

This was a schema-deployment problem, not an offline-browser problem.

**Root fix**

- Added the idempotent project-persistence migration in commit `39c211a`.
- Applied the migration to the local database and later verified the production table contained the expected columns.
- Mapped PostgreSQL schema errors `42703` and `42P01` to an accurate sync message in commit `596501f`, instead of describing every database failure as offline.

The migration fixes the data model. The improved message is diagnostic hardening, not the schema fix itself.

### 2. Google sign-in: callback origin and OAuth state storage

The OAuth callback depended on the public application origin and on state that survived the redirect through Google. Production proxy/origin handling and the previous state configuration made that flow unreliable.

**Root fix**

- Made the public Better Auth URL and trusted origins explicit for `motionslides.app` and `www.motionslides.app`.
- Enabled secure cross-subdomain cookies in production.
- Stored OAuth state in an encrypted, short-lived first-party cookie with `storeStateStrategy: "cookie"`.
- Kept OAuth state/CSRF verification enabled; the fix did not bypass the security check.

These changes shipped in commit `cd302f6`.

### 3. Claude reconnection: incomplete OAuth refresh challenge

One early smoke test used an access token that had just expired. MotionSlides returned `401`, but its `WWW-Authenticate` challenge did not include `error="invalid_token"`. OAuth clients use that marker to distinguish an expired/revoked bearer token from a request that has no credentials and to decide whether to refresh or reconnect.

**Root fix**

- Return `invalid_token` only when a supplied MCP bearer token is invalid or expired.
- Do not add it to a request that simply omitted authorization.

This protocol correction shipped in commit `dce1ab0`. It explains why disconnecting and reconnecting could repair one failure, but it does not explain the later failure from a newly issued token.

### 4. MCP and application database failures: nested transient socket errors bypassed retry

The later, decisive failure occurred with a fresh and valid MCP token. Claude loaded the tool definitions, then `list_projects` failed while MotionSlides queried `oauth_tokens` by the token hash. Production logs also showed intermittent failures in Better Auth queries against `account` and `session`.

Read-only queries from the development environment to the same production Neon database succeeded, the expected tables and columns existed, and valid OAuth token records were present. That ruled out a consistently missing schema, an unknown token, and a permanently unavailable database.

The shared database client already had a one-retry helper for short-lived connection failures. The defect was that:

- Drizzle wrapped the underlying connection error in `error.cause`.
- The transient-error classifier inspected only the outer error.
- MCP token verification and project reads did not consistently execute through the retry boundary.
- A noncritical `lastUsedAt` telemetry write could make an otherwise valid authentication request fail.

The result was a category error: a recoverable transport interruption was exposed as a failed authentication/database query.

**Root fix**

Commit `bef5bdf`:

- Walks the complete `cause` chain with cycle protection.
- Recognizes a narrow set of connection/socket errors and PostgreSQL availability codes.
- Retries an affected operation once, allowing Postgres.js to reconnect.
- Applies that boundary to MCP OAuth/PAT verification and project/resource reads.
- Makes `lastUsedAt` best-effort after its own bounded retry, so telemetry cannot reject valid credentials.
- Returns a safe, retryable MCP error for a temporary database disconnect and no longer exposes SQL text or parameters.

The post-deployment `list_projects` smoke test then authenticated successfully and returned one project (`Untitled Deck`, revision 1, two slides).

### 5. 2026-12-01 recurrence: incomplete Postgres.js connection-code coverage

A later production verification stopped on its first `list_projects` call with the sanitized message `MotionSlides could not complete the database request.` The response proved the outer Drizzle error began with `Failed query:`, but the underlying code was not returned, so that individual request cannot be attributed to a specific driver code after the fact.

Repository inspection found a concrete classifier gap capable of producing exactly that behavior. The installed Postgres.js driver emits four connection lifecycle codes: `CONNECTION_CLOSED`, `CONNECTION_DESTROYED`, `CONNECTION_ENDED`, and `CONNECT_TIMEOUT`. MotionSlides recognized only the first. When any of the other three was nested below Drizzle's query error, the bounded retry was skipped and the generic sanitizer ran instead.

**Root fix**

- Added all Postgres.js connection lifecycle codes to the narrow transient allowlist.
- Added regression coverage for each code nested under a Drizzle error.
- Kept schema, authorization, capacity, and query errors outside the retry allowlist.
- Added a safe `database_code` (and Cloudflare Ray ID when available) to non-transient sanitized MCP errors, without exposing SQL or parameters.

## Why this is not a “belt and suspenders” patch

| Change | Classification | Reason |
| --- | --- | --- |
| Apply the missing project migration | Root fix | Brings the deployed schema into agreement with the application model. |
| Correct trusted origins and first-party OAuth state | Root fix | Repairs the production redirect trust/state model without disabling verification. |
| Return OAuth `invalid_token` | Root fix | Implements the client/server refresh contract Claude relies on. |
| Inspect nested database causes | Root fix | Repairs the exact classifier defect that prevented the existing recovery path from running. |
| Retry known transient connection failures once | Required resilience | A short network/socket interruption is unavoidable in a distributed system; treating it as permanent is the application bug. |
| Retry every query or every error indefinitely | Deliberately not implemented | It would hide real schema, authorization, and persistent availability failures. |
| Sanitize database errors returned through MCP | Security hardening | Prevents implementation details and parameters from leaking; it does not make a failed query succeed. |

The retry is bounded and selective. If Neon remains unavailable, a migration is missing, a query is invalid, or a token is genuinely invalid, MotionSlides still returns an error.

## Validation performed

- Confirmed the production `projects` schema contains the columns queried by the application.
- Confirmed OAuth token records and required MCP scopes existed.
- Confirmed direct read-only access to the production database worked while edge requests had intermittent failures.
- Added tests for nested transient error detection, MCP error sanitization, and the OAuth `invalid_token` challenge.
- Passed 159 tests, type checking, production build, and ADR verification before deployment.
- Reconnected the Claude connector and ran `list_projects` successfully after deploying `bef5bdf`.

## Remaining risk and recommended follow-up

The immediate MCP failure is resolved. Four architectural follow-ups remain:

1. **Centralize database transport resilience for Better Auth.** MCP queries now use the corrected operation-level boundary. Better Auth's internal Drizzle adapter still relies partly on the surrounding HTTP-handler retry. That recovered in testing, but a database adapter/transport-level solution would be cleaner and would avoid retrying an entire OAuth callback.
2. **Evaluate Cloudflare Hyperdrive for production pooling.** Cloudflare recommends creating a client per Worker request while Hyperdrive maintains the underlying pool. Cloudflare supports Postgres.js, though its current guidance recommends `pg` for the best Hyperdrive compatibility. For Neon through Hyperdrive, Cloudflare recommends a normal PostgreSQL driver rather than Neon's serverless driver. See the official [Postgres.js integration](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-drivers-and-libraries/postgres-js/) and [Neon integration](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/neon/) documentation.
3. **Add metrics.** Count first-attempt transient failures, successful retries, exhausted retries, authentication failures, and database error codes. An alert should distinguish a recovered stale connection from a sustained provider incident.
4. **Add a production canary.** Periodically perform a read-only session/token lookup and project list through the deployed Worker, not directly from a development machine.

Hyperdrive is a planned hardening step, not a prerequisite for accepting the deployed incident fix. If adopted, note that Cloudflare warns against `prepare: false` with Postgres.js behind Hyperdrive; the current client uses that option and would need to be reconfigured as part of the migration.

## Recurrence runbook

If sign-in or MCP project listing fails again:

1. Capture the Cloudflare Ray ID, timestamp, route/tool name, and sanitized request ID.
2. Check whether the response is `401 invalid_token`, a schema code such as `42703`, a recognized transient connection error, or a sustained `5xx`.
3. For `invalid_token`, reconnect or refresh the connector; do not change the database.
4. For a schema error, compare the Drizzle journal and the deployed database before changing application code.
5. For transient connection errors, check retry metrics and Neon/Cloudflare service health. A successful single retry is recovered behavior; repeated exhausted retries indicate an availability incident.
6. Never paste access tokens, token hashes, database URLs, SQL parameters, or email-provider keys into tickets or chat logs.

## Relevant commits

- `39c211a` — `fix(db): add idempotent project persistence migration`
- `596501f` — `fix(sync): surface database schema failures accurately`
- `cd302f6` — `fix(auth): harden OAuth and password recovery`
- `dce1ab0` — `fix(mcp): refresh expired Claude sessions`
- `bef5bdf` — `fix(db): retry transient MCP connection failures`
