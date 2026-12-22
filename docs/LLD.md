# TravelFit · Low-level design

## Current revision boundary

[Navigation](../apps/web/src/main.tsx) switches between [Home](../apps/web/src/Home.tsx) at `/` and the auditor at `/audit` using history and popstate. Keep editors mounted, defer catalogue requests until the first editor visit and invoke existing loaders with replacement confirmation. A private draft must return to the guest workspace before demo replacement. The [ingress allowlist](../apps/api/src/production.ts) covers both routes without a wildcard. Reloading loses unsaved work.

[Engineering index](ENGINEERING_GUIDE.md) · [HTTP limits](API.md#implemented-routes) · [Demo](PREVIEW.md). The numbered sections preserve incremental designs and historical measurements. The [frozen beta scope](RELEASE_NOTES.md) includes Phase 12 accounts. Local tests and hosted acceptance are separate.

- [Editor](../apps/web/src/Editor.tsx) and [reducer](../apps/web/src/editorState.ts) separate successful submitted input from edits. After accepting a selection or sequence, [validation](../apps/web/src/validate.ts) checks both projected departure bounds including openings, durations and breaks. The ordinary single-day audit wire format has no window fields. Null unsupported fares and durations in the detached request. Unbounded later departures cannot validate time-limited quotes. Retain the original editable fields. The server evaluates remaining evidence, including independent conflicts.
- [Weekend editor](../apps/web/src/Weekend.tsx) clears adjacent windows on rename and point applicability on departure edits. Anchored intervals stay fixed. A changed date requires explicit review. [Validation](../apps/web/src/weekendDraft.ts) withholds unconfirmed journey amounts and durations from audit and sequencing. Accepted order revisions remount the sequencing panel, resetting permissions, alternatives and preview.
- [Single-day](../apps/web/src/Report.tsx) and [weekend](../apps/web/src/WeekendReport.tsx) reports format validated results and submitted assumptions. [Export](../apps/web/src/Export.tsx) shares one text representation between a UTF-8 Blob and a print-only text node. Cleanup removes listeners and the node. Editing removes the report. Accepted optimization qualifications follow the audited revision, never an unaccepted preview. No HTML injection, server export or storage.
- The outcomes, search limits and comparative timings below describe specific local builds. See [11.5 local results](PROGRESS.md). Hosted checks remain pending.

## Account database foundation

**Hosted accounts.** [Configuration and rollback](DEPLOYMENT.md#phase-12-activation-gate). [Composition](../apps/api/src/accounts/hosted.ts) reuses session, durable quota and Brevo services. The [writer](../apps/api/src/accounts/database.ts) has two connections and four waiters, separate from catalogue reads. Each new connection checks the live TLS channel, hostname, PG18 identity, grants, owner, RLS, revision trigger and quota key. The migration verifier checks history because runtimes cannot read the ledger. Protected readiness probes both pools when enabled. Failed writer checks deny database work while guest tools and liveness remain independent. Anonymous CSRF bootstrap can still succeed. Public mode requires the account configuration and an independent readiness credential.

**12.2 · Local only.** [Provisioning](../db/local/README.md#account-isolation--task-122) creates the schema and login separately from [004](../db/migrations/004_accounts.sql). The existing migrator owns both schemas. Its transaction covers tables, indexes, trigger, grants, policy and ledger entry under the existing advisory lock. The account writer cannot create objects, assume the migrator, bypass RLS or access catalogue data or the ledger. The reader cannot access accounts.

| Table | Guarantees and service responsibilities |
|---|---|
| users | Generated UUID, unique lower-case email, bounded Argon2id hash field, verification timestamp. Format checks do not hash passwords or prove email ownership. |
| sessions | 32-byte digest key, last activity and absolute expiry within 720 hours. Index by user and activity, plus expiry. Task 12.3 enforces seven-day idle expiry, session count and revocation. |
| account_tokens | Unique 32-byte digest, verification ≤24 h or recovery ≤20 min. One unconsumed row per user and purpose. Replace expired rows explicitly. Consumption must atomically check purpose, expiry and unused status. |
| saved_trips | UUID, immutable owner and kind, title, positive format version, nonempty JSONB object ≤65,536 bytes in PostgreSQL text form, DB-managed revision and timestamps. Index by owner, newest update and ID. All three child tables cascade on user deletion. |

[Pool](../apps/api/src/accounts/database.ts) uses up to two connections (local sockets or verified hosted TLS), four waiters, 2 s acquisition and statement limits, 5 s idle transaction timeout and 10 s idle connection timeout. Each transaction pins a client and sets a transaction-local user UUID or an empty value. [Forced row security](https://www.postgresql.org/docs/17/ddl-rowsecurity.html) checks the verified owner on reads, edits, inserts and deletes. The ALL policy reuses USING for [write checks](https://www.postgresql.org/docs/18/sql-createpolicy.html). Rollback failure discards the client. Account SQL must remain parameterized. A role able to run arbitrary SQL could change the principal setting. Only trusted server session resolution may supply it.

## Saved itinerary persistence

**Versioned storage.** The [version 1 contract](../packages/contracts/src/trips.ts) allows blank fields and unfinished itineraries with bounded, structurally valid inputs. Keep exact decimal text, inactive high values, explicit zeros and unknown modes. Store stable occurrence IDs and counters, directed adjacent journeys, confirmed calendar windows, synthetic markers and dated assumptions. Weekend dates derive from start date plus ordered day offsets in Asia/Kolkata. Retain daily and total budgets, overnight edges, rollover flags, pending date review and invalidated windows. Reject mismatched endpoints, stale format versions and extra fields.

[Editor conversion](../apps/web/src/savedDraft.ts) stores release, place and entrance identities or landmark ID and revision. On restore provide freshly validated source responses. Missing references return `unavailable`, changed versions, entrances or landmark identity return `changed`. Neither builds a usable draft. A resolved draft still needs an idle editor and fresh audit. Reapply departure coverage and pending-date checks, leave cleared estimates inactive and resolve evidence expiry at audit time. No report, session, permission, preview or prior audit authority survives.

The [controller](../apps/api/src/accounts/trip-controller.ts) checks origin, cookie shape, CSRF on writes and [request limits](API.md#saved-trips). The [service](../apps/api/src/accounts/trips.ts) locks the session's user, rechecks the live session under lock, checks verification and account quota, then sets the transaction-local owner. Owner predicates supplement forced RLS. This serializes a single owner's operations, including the count before insert, at the cost of same-owner concurrency. UPDATE and DELETE match the expected revision in SQL. The existing trigger advances it. Immutable creation timestamp with microseconds and UUID give stable pagination across edits. A maximum of 20 rows per account keeps the sort bounded.

[Ten-visit fixtures](../packages/contracts/test/trips.fixture.ts), each with 11 journeys and 100-character multilingual names, measured 15,912 / 16,672 bytes for one day and 10,490 / 11,436 bytes for three days (compact JSON / PostgreSQL JSONB text). These are representative measurements. [HTTP and database tests](../apps/api/test/trips.db.test.ts) also check exact and over-limit boundaries, race outcomes, isolation and unsupported stored versions. [Restore tests](../apps/web/test/savedDraft.test.ts) cover evidence and fresh editor state.

## Private dashboard

**Dashboard.** [Setup](API.md#local-authentication). Edit a guest day or weekend, sign in to a verified account, then choose **Save trip**, enter a title and confirm. Authentication alone never uploads the draft. **My trips** shows five summaries at a time and usage out of 20. Create a private day or weekend, reopen with **Resume**, edit and choose **Update trip** or **Save a copy**. Deletion requires confirmation. Exact `/dashboard` and `/trips/<uuid>` serve the app shell behind existing preview protections. Account data still requires separate verified API access.

[Dashboard](../apps/web/src/Trips.tsx) snapshots the visible editor only on save. A private editor remounts on each validated restoration, clearing prior audits, export state and optimization permissions. Guest editors stay mounted separately. Review the trip and run a fresh audit. A stale revision keeps local edits available for a copy. Reload, logout or session loss can discard unsaved private edits. Guest drafts remain in the tab until reload.

[Trip requests](../apps/web/src/tripClient.ts) are same-origin, no-store, deadline-bound and session-proof-bound. Dismissal and owner changes cancel pending requests. Compare draft identity before applying a restore. A cancelled write may already have committed, so refresh the list before retrying. The account dialog broadcasts session changes without credentials to same-origin tabs. Server revocation is discovered on a subsequent request.

[Compiled Chrome tests](../apps/web/test/dashboard.local.ts) create synthetic accounts through the existing test service and mock verification codes in travelfit_test. No live provider. With local test DB access, run from the root using the pinned Node version.

```sh
npm run build -w @travelfit/api
npm run build -w @travelfit/web
(cd apps/web && ../../node_modules/.bin/playwright test --config dashboard.config.ts)
```

## Authentication frontend

**Account dialog.** [Setup](API.md#local-authentication). The [dialog](../apps/web/src/Account.tsx) lives alongside the auditor. Opening or closing it leaves the current editors mounted. A full navigation or reload still loses in-memory drafts. Exact `/account` serves the same HTML under existing Basic and CSP controls in the restricted preview. Hosted account APIs require complete restricted opt-in. Verified sign-in closes the dialog without navigation. Unverified users see code entry and resend. Account management retains password recovery.

The [client](../apps/web/src/authClient.ts) uses relative same-origin requests, cookies, redirect rejection, no-store, an eight-second timeout and shared request/response schemas. Read session status at startup and on opening. Ignore stale responses. Session 404 hides the entry. Failed discovery clears private state. A lost revocation response clears the workspace and asks the user to recheck the session. Restoring a browser-cached page triggers session discovery. Guest use and manual retry remain available. Mutations use in-memory CSRF proof. A 403 refreshes session state without replaying the action. Credentials stay in form inputs until submission or dismissal. Only the server issues session cookies.

Discard legacy fragments before initial session discovery and on hash changes. Accept the full 256-bit code through manual entry only. Discard the token on dismissal, leaving the flow or success. Use explicit confirmation for deletion. Password changes and code consumption return to sign-in. [Chrome tests](../apps/web/test/auth.spec.ts) simulate the account API, including expiry and outages. Real delivery and hosted behaviour remain unverified.

## Authentication and session management

**Password and session controls.** [Routes and approved limits](API.md#local-authentication). [Password module](../apps/api/src/accounts/password.ts) uses [Node 24 asynchronous Argon2id](https://nodejs.org/docs/latest-v24.x/api/crypto.html#cryptoargon2algorithm-parameters-callback) with a fixed PHC v19 profile, 19,456 KiB, two passes, one lane, random 16-byte salt and 32-byte tag. See [OWASP password guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Only canonical encodings with that cost are accepted. Missing or malformed credentials still pay for one derivation and constant-time tag comparison. Duplicate registration hashes before conflict-safe insert. One active hash per process and no wait queue. No row locks or pooled connections during hashing.

[Session service](../apps/api/src/accounts/sessions.ts) locks the user row and rechecks the hash after verification. One transaction removes the previous cookie digest, removes expired sessions for that owner, retains four most recently active and inserts the new fifth or earlier session. Only SHA-256 digests of random 256-bit bearer values enter PostgreSQL. Each successful login also cleans a materialized batch of up to 16 absolutely expired sessions across users. Activity reads check both seven-day idle and 30-day absolute expiry. Last activity persists at most once per five minutes, so idle expiry can be conservative by that interval. Logout deletes before acknowledging success. Password changes and resets revoke **all** sessions atomically.

[Browser protection](../apps/api/src/accounts/csrf.ts) uses a 15-minute HMAC proof bound to either a random HttpOnly pre-auth cookie or the current session. Successful login discards the pre-auth cookie. HTTPS uses Secure, HttpOnly, SameSite=Lax, Path=/, no Domain and `__Host-travelfit_session`. Local HTTP uses separate loopback-only names without Secure. No session identifiers in JSON or logs. [CSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).

Each in-memory limiter holds at most 1,024 keys. Email keys and the bounded logout replay cache use keyed digests. Restart resets local counters, replay memory and CSRF signing material. Database sessions persist and require a fresh CSRF proof. Unverified sessions cannot save trips.

### Durable abuse controls

Task 12.8A. [Migration 005](../db/migrations/005_auth_attempts.sql) adds a database-generated key and an attempt ledger independent of users, tokens and sessions. [Reservations](../apps/api/src/accounts/attempts.ts) use purpose-separated HMAC buckets, UUIDs and database timestamps. The key is readable by the account runtime, so these identifiers are pseudonymous. Do not expose database dumps. The catalogue reader has no access.

Keep the cheap process guards. After origin, CSRF and shape checks, enforce the [critical rolling limits](API.md#authentication-limits) across processes sharing one database. Reserve failed-login capacity before hashing and refund successful or interrupted work where possible. A lost refund expires after 15 minutes. Registration and code requests count normalized emails regardless of account existence. Token consumption counts IP, change and deletion count IP and account. Status, logout noise, trip throughput and guest counters remain local. They do not grant credentials or lift SQL ownership or quota constraints.

Use one transaction advisory lock for short reservations under READ COMMITTED. Check up to 50 newest timestamps after lock acquisition. Stop new ordinary reservations at 8,192 total rows, leaving headroom for mail up to 8,242. Reclaim at most 64 expired rows per reservation or sweep. A shared cap can deny legitimate requests during abuse. Storage failures fail closed. Hashing and email transport run outside transactions. Reserve mail before token replacement and commit both together. No provider call on denial. A crash after commit may spend capacity without delivery.

[Database regressions](../apps/api/test/attempts.db.test.ts) use real limits with independent pools and routers. Earlier clock-controlled fixtures isolate process counters with mock reservations. Run the ledger tests serially on an idle test database. Real dashboard browser logins consume the loopback allowance across restarts. Allow a rolling minute between repeated login-heavy runs.

### Account lifecycle

**Verification and recovery.** [HTTP contract](API.md#local-authentication) and [service](../apps/api/src/accounts/lifecycle.ts). New registration, explicit resend and recovery generate a random 32-byte bearer value when eligible and admitted. Only SHA-256 digests reach SQL. The user lock serializes same-purpose replacement. Verification lasts up to 24 hours within the seven-day registration lifetime. Only verified users qualify for 20-minute resets. Generic 202 responses use a 100 ms minimum for ordinary successful requests. Delivery is asynchronous. This reduces obvious timing differences without claiming constant-time HTTP. See [OWASP recovery guidance](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).

The mailbox owner must choose a different password, preventing a prior registrant's password and sessions from surviving verification. Hashing runs outside the database. Inside the final transaction recheck the locked user's hash and status, then delete the matching unexpired, unused, purpose-bound digest with RETURNING. No matched row means no mutation. Replace credentials and revoke every outstanding token and session before commit. Login takes the same user lock and rechecks its hash. Authenticated changes and deletion also recheck the still-live session under lock after confirming the current password. Deletion relies on the existing three cascade FKs. No automatic login.

[Cleanup](../apps/api/src/accounts/cleanup.ts) runs once per minute after local opt-in storage opens. Hosted opt-in schedules a bounded batch only after account route activity to avoid idle keepalives. Page through 64 UUIDs at a time, deleting at most eight unverified accounts aged ≥168 hours plus their dependents, 16 stale sessions and 16 expired tokens per sweep. Skip locked rows and overlapping sweeps. Physical cleanup is eventual. [12.8A tests](../apps/api/test/auth.db.test.ts) observed 17 → 1 → 0 expired rows across two login passes. A locked expired row survived until released, and a live session remained valid. No single-pass over-delete reproduced. Historical cause unknown.

**Delivery boundary.** [Adapter](../apps/api/src/accounts/email.ts) reserves one slot before replacement, no queue or automatic retry. Busy requests preserve the prior code. Once committed, a replacement invalidates the old code even if delivery subsequently fails. The provider gets a two-second abort signal. Delivery failures never return provider text. No durable outbox. A lost message requires a fresh request.

**Local quota enforcement verified with mocks.** Hosted activation still requires validation of the shared ledger, an isolated free allowance, a dedicated server-side key, verified sender, trusted HTTPS origin and review of provider retention. The [Brevo API](https://developers.brevo.com/reference/send-transac-email) adapter sends a plain-text code without links and requires explicit [provider policy acknowledgement and hosted inspection](DEPLOYMENT.md#phase-12-activation-gate). Provider access to codes and tracking metadata remains possible. No live provider verification.

### Local password and sequencing measurements

Node 24.24.0, Apple M4, [synthetic benchmark](../apps/api/test/auth.benchmark.ts), 15 samples per condition. Alternating solo and overlapping requests, 2,048-node eight-visit HTTP sequencing, loopback in the same process, original admission limits. Password verification median/max 11.74/12.30 ms alone and 22.89/26.71 ms paired. Sequencing median/max 22.63/26.79 ms alone and 23.03/26.93 ms paired. Maximum 1 ms timer gaps 26.59 and 26.61 ms respectively. Sampled RSS 86.6 MiB before hashing, 107.3 MiB peak during isolated hashing and 188.5 MiB peak across the run. Whole-process samples include runtime and test client. Synchronous sequencing can delay native completion callbacks. No Render capacity inference.

```sh
nvm use
npm run build -w @travelfit/contracts
node_modules/.bin/tsc -p apps/api/tsconfig.json --rootDir . --noEmit false --noEmitOnError --outDir dist/auth123
node dist/auth123/apps/api/test/auth.benchmark.js
```

### Historical first slice

**Approved · 14 December 2026.** Implements the first slice of [HLD](HLD.md) and [FR01–07](PRD.md#requirements-and-traceability). One traveller enters four ordered visits, five directed journeys, an INR cap and a return deadline. Edit and recheck without saving. No independent transport verification.

## Boundaries and types

One npm workspace with one lockfile and strict TypeScript. Create directories only as needed.

| Proposed path | Owns | Reason and cost |
|---|---|---|
| `packages/engine/src` | Domain, interval arithmetic, cost, schedule, verdict and tests | Pure functions enable replay. Requires a normalization boundary. |
| `packages/contracts/src` | Zod wire schemas and inferred client types | Prevents API drift. No engine or SQL dependencies. |
| `apps/api/src` | Express routes, audit service, catalogue repository and evidence resolver | One request coordinator. Keep mapping out of rules. |
| `apps/web/src` | React form, API client and result views | Session memory only. Reload loses guest drafts. |
| `db/migrations`, `tests/fixtures`, `tests/e2e` | SQL history, synthetic inputs and Playwright journeys | Repeatable tests without private research data. |

The sketches below describe responsibilities. See the implemented [audit types](../packages/engine/src/audit.ts) for the normalized engine contract. Domain numbers are distinct branded safe integers. No packages, web globals, filesystem, database, randomness, timers or environment reads inside the engine.

```ts
type Span<T> = readonly [T, T] // inclusive bounds, exact when equal
type Fact<T> =
  | { kind: 'verified' | 'estimate' | 'traveller', value: T, refs: readonly string[] }
  | { kind: 'unknown' | 'expired' | 'conflict' | 'reported', refs: readonly string[] }
type Visit = { id: string, start: EpochMinute, duration: Minutes, breakAfter: Minutes }
type Leg = { duration: Fact<Span<Minutes>>, cost: Fact<Span<Paise>> }
type Trip = { depart: EpochMinute, deadline: EpochMinute, cap: Paise,
  extras: Fact<Span<Paise>>, stops: readonly Visit[], legs: readonly Leg[] }
type WindowRule = { open: EpochMinute, close: EpochMinute, lastEntry?: EpochMinute,
  ticketCutoff?: EpochMinute, closed: boolean }
type Snapshot = { version: string, asOf: string, rulesVersion: string,
  visitWindow?: Span<EpochMinute>,
  entries: { get(id: string): { fee: Fact<Span<Paise>>, hours: Fact<WindowRule> } | undefined } }
type Finding = { code: string, status: 'conflict' | 'unknown' | 'advisory',
  path: string, refs: readonly string[], reason: string, action: string }
type Result = { verdict: 'conflict' | 'needs_confirmation' | 'meets_checked',
  knownCostPaise: Span<Paise>, costComplete: boolean,
  returnAt: Span<EpochMinute> | null, findings: readonly Finding[] }
declare function audit(trip: Trip, snapshot: Snapshot): Result
```

- Wire dates use ISO local date and explicit offset timestamps to minute precision, with IANA zone Asia/Kolkata and +05:30. Validate real dates, offset, same input day and deadline after departure. Use absolute epoch minutes internally. Calculated arrivals may roll past midnight. Never wrap at 24 hours. Only v1 admission limits input to one day.
- Parse INR decimal text directly into paise using digits and at most two fractional places. Reject negatives, exponential notation, unsafe totals and reversed ranges. No floating-point currency conversion. Exact values use identical endpoints. Null means unspecified, never free or instantaneous.
- Visit ID is the catalogue attraction ID. Array position identifies each occurrence. Leg 0 leaves the origin, leg i connects adjacent visits and leg n returns home. Origin is implicit because the guest supplies complete leg times and costs, including waits and access. Extras cover all non-admission, non-leg expenses. The single visitor uses standard adult entry requiring a ticket. Unsupported tariff or multiple incompatible windows remain unresolved.

## Storage and replay

Use ordered, checksum-tracked SQL files, each applied transactionally once. Correct errors with a new migration. Use separate migration and SELECT-only runtime roles. No guest or trip tables.

| Migration | Minimum columns and constraints |
|---|---|
| 001_catalogue | Require administrator-provisioned PostGIS. destination(id text PK, name, zone), attraction(id text PK, destination_id FK, name), access_point(id text PK, attraction_id FK, kind, label, location geography(Point,4326) nullable). Separate entrance, parking and transit. No spatial index before proximity queries. |
| 002_evidence | source(id text PK, citation, reuse_basis, cleared boolean). release(version text PK, published_at timestamptz, dataset real or synthetic). entry(version, attraction_id, entrance_id, display_name, zone) with composite PK on version and attraction, matching FKs. claim(version, attraction_id, claim_id, source_id, field, value jsonb, status, valid_from date, valid_to date, checked_at timestamptz, review_by timestamptz). Composite FK to entry, FK to source and PK on version and claim_id. Check field, status, date and review ordering. |
| 003_visit_duration | Add visit_duration to the field constraint. Reuse ordered integer range checks and require positive known minutes. |

**Implemented storage · Task 2.2.** See [001](../db/migrations/001_catalogue.sql), [002](../db/migrations/002_evidence.sql) and [migration commands](../db/local/README.md#catalogue-migrations--task-22). Identity, access and source rows are append-only. Use new IDs for revised access or source metadata. The entry freezes the display name and selected entrance per version. A composite foreign key checks both ownership and entrance kind. Bounds-checked longitude and latitude generate the WGS 84 geography point together, or both remain null. The attraction and claim indexes serve destination and field lookups. GiST is deferred until proximity queries exist.

Create a draft with null published_at. Write entries and claims, then set published_at in the same transaction. Child edits increment draft_revision on the parent row, serializing edits with publication. Publication requires entries, cleared sources for every claim and at most 16 claims per field per entry. Published data is frozen except for one-way withdrawn_at. Runtime policies hide drafts and withdrawn versions of releases, entries and claims, and hide uncleared sources. Identity and access tables remain readable. Application-level public mode must still exclude synthetic data.

Store unknown as SQL NULL with status unknown. A free admission is [0,0] in paise. Competing claims have different IDs. Expiry and disagreement are derived later. SQL checks basic payload shape and inclusive validity dates. The application validates complete windows and resolves claims on read.

**Read boundary · Task 2.3.** [Repository](../apps/api/src/catalogue/repository.ts) pools up to four local runtime connections with a five-second connect and one-second statement timeout. Real releases are the default. Synthetic reads require explicit test mode. Release selection is exact. Missing, draft, withdrawn and ineligible versions share RELEASE_UNAVAILABLE to avoid disclosing hidden records. Historical replay requires separate authorization. No privilege escalation or fallback to the latest release.

[SQL](../apps/api/src/catalogue/queries.ts) returns sorted summaries or details for up to ten supplied IDs in one query per operation. Repeated IDs fetch one record. Preserve visit order and occurrence counts separately. Missing members fail the batch. [Zod mapping](../apps/api/src/catalogue/records.ts) validates source metadata, decimal-degree coordinates, local dates, UTC instants with microseconds, fee and visit ranges, and single-window local HH:mm hours with explicit null cutoffs. Claims retain original status. Review deadlines and disagreements feed the resolver below.

Use Zod to check fee and hours payloads on publication and read. Publish entries, source revisions and claims atomically. Freeze referenced labels, access data and source revisions. Deny changes to published records. Keep withdrawal status separately so revoked data cannot be served. Index claim lookup by version, attraction and field. One parameterized join loads selected entries and claims at the requested version. Small snapshots trade storage for consistent reads.

### Evidence resolution and replay · Task 2.4

[Resolver](../apps/api/src/catalogue/evidence.ts) policy `evidence-1` approved in D66. Each attraction and field is independent. Keep original cleared claims, status, values, sources and exclusion reasons in diagnostics, ordered by field then ASCII claim ID. No score or source ranking.

1. Require source clearance. For a restricted input retain only IDs, field and restriction. Apply `validFrom ≤ travel date ≤ validTo`, then `checkedAt ≤ asOf < reviewBy`. Treat equality at review as expired conservatively. Compare UTC text at six fractional digits, padding the supplied seconds or milliseconds. Time since verification never breaks ties.
2. An explicit unknown supplies no competing value. If no current value remains, return unknown for a current explicit gap, otherwise expired for applicable stale claims, otherwise unknown with no supporting IDs. A current value can coexist with excluded claims.
3. Only a verified single-date closure supersedes broader opening hours. An opening specific to that same day competes. All remaining values must agree exactly, including both range endpoints and all cutoffs. Any disagreement, even with a report, gives an unresolved conflict with all competing IDs.
4. For equal values require an actual verified claim for verified status, otherwise use an available estimate, otherwise reported without a usable value. An estimated closure stays unknown because the engine treats closure as a hard violation. A single local HH:mm window uses the travel date and +05:30. Explicit null means no separate cutoff. Reject missing keys and unsupported windows. Store uncertain hours as unknown.
5. [Snapshot builder and coordinator](../apps/api/src/catalogue/snapshot.ts) use one exact-version batch statement under runtime policies. Withdrawal before its read snapshot blocks selection. Later withdrawals block subsequent reads. Reject substitutions and publication after `asOf`. The private lookup exposes only `get`, with detached frozen values. Deduplicate reads while retaining charges and duration choices per occurrence. Only explicit `"catalogue"` selects a recommendation. Guest durations remain assumptions, including when they differ. Unresolved guest inputs stay unresolved.
6. Validate same-day inputs and bound visits to that local day, including known projected ranges. With gaps, check what can be established at the earliest possible start and keep unknown projections unresolved. Reject unsupported visit rollover. A late return alone can cross midnight.

Replay `audit(trip, snapshot)` with the frozen normalized trip, release, dataset, publication instant, date, zone, server-supplied `asOf`, resolver and engine revisions. Guests retain their drafts. No guest history, public clock override or withdrawn-release retrieval. The future HTTP boundary must reject stale client versions on new checks.

With n visits, C total claims and at most k claims per attraction, sorting and evaluation take O(n + C log(k+1)) time and O(n + C) space. The 16-per-field cap bounds k at 48.

**Trace** — In [the acceptance test](../apps/api/test/audit.db.test.ts), follow `tf23_demo` → `tf23_A_fee` from `tf23_primary` → `snapshot.evidence.tf23_A` → `stops[0].fee` in `result.costEvidence` → `OVER_CAP.refs`. Each occurrence contributes 25,000 paise even when the reference is cited once.

## Local HTTP foundation · Task 3.1

[Startup](../apps/api/src/main.ts) validates [local configuration](../apps/api/src/config.ts), opens a single application-role repository and injects readiness and logging into [createApp](../apps/api/src/app.ts). The [listener](../apps/api/src/server.ts) owns the socket. See [local commands](../README.md#choose-a-local-server).

- Request order is server-generated UUID and deadline → safe headers and exact-origin CORS → media and 16 KiB JSON checks → route → 404 or sanitized error. Each response carries `X-Request-Id`. Log only that ID, fixed operation, status (499 for disconnect) and elapsed milliseconds. Proxy trust is off. No credentialed CORS.
- `GET /api/v1/health/live` returns 200 without SQL. `GET /api/v1/health/ready` checks runtime read access to the release table, including when empty. Concurrent callers share one query. Readiness does not certify data coverage or all migrations.
- Errors have `{code, message, requestId}`. Malformed input returns 400, unknown route 404, too large 413, unsupported encoding or media 415, unexpected exception 500, unavailable dependency or deadline 503. The 3 s application deadline aborts the request signal and drops late results. A shared probe can finish independently under existing 5 s connection and 1 s statement limits. Transport failures before Express may terminate at Node.
- SIGINT and SIGTERM stop acceptance, drain active requests and close the pool once. Force remaining sockets closed after 3.5 s. A 10 s process watchdog bounds stuck shutdown. Tests bind ephemeral loopback ports.
- See [guest audit](#guest-audit--task-33) for audit-specific limits.

## HTTP contracts

Same-origin JSON. The following examples use **synthetic** data only. The fixture has four open entries A–D, 09:00–18:00, no separate cutoffs and ₹250 admission each. Never seed from the private pilot. Isolate fixtures in test or explicitly labelled local demo databases. Public mode must refuse synthetic releases and uncleared sources.

### Catalogue read · Task 3.2

**GET /api/v1/catalogue** returns 200 with the latest eligible release. [Shared Zod schemas](../packages/contracts/src/index.ts) define the query, JSON and error types. The illustrative response below shows one option with the full public fields.

```json
{"version":"demo-1","dataset":"synthetic","items":[
  {"id":"A","name":"Demo A","destination":{"id":"north","name":"Demo North"},
   "zone":"Asia/Kolkata","entrance":"A gate","entranceId":"A_gate",
   "coordinates":{"longitude":0.01,"latitude":0.02},
   "evidence":{"fee":"recorded","hours":"recorded","visitDuration":"recorded"}}
]}
```

- Optional `?version=ID` pins one eligible release. No fallback. Default selection uses descending publication time then ascending ASCII version at one statement snapshot. No eligible default gives `version: null` and `items: []`. Dataset always comes from the injected reader.
- [SQL](../apps/api/src/catalogue/queries.ts) aggregates presence only for cleared sources. `recorded` means some non-unknown claim, including zero, estimates, reports, stale or competing claims. `unknown` means only explicit gaps. `missing` means no visible claim. Resolve details at audit time. Unknown coordinates are null as a pair.
- The [service](../apps/api/src/catalogue/service.ts) maps named public fields and sorts unique attraction IDs globally. The [controller](../apps/api/src/catalogue/controller.ts) validates the envelope before JSON serialization. A future browser can parse JSON with the same schemas without importing server modules.
- Reject bodies, malformed encoding, repeated or unsupported keys with 400. An invalid version value gives 422 with path `version`. Draft, withdrawn, absent or ineligible exact versions all give 409. Database failure gives 503 and invalid internal output gives 500.
- The [rolling limiter](../apps/api/src/rate-limit.ts) admits 60 GET/HEAD attempts per socket address in 60 seconds, before parsing. On access it reclaims expired counters. At 1,024 active addresses, new clients receive 429 with `Retry-After` in seconds until a slot expires. Each process has independent state. Shared IPs share quota. No forwarded headers. Health checks and preflight stay outside this limit.
- A timeout or disconnect aborts further response handling. In-flight PostgreSQL work continues under the existing pool and statement timeouts. No SQL cancellation claim.

### Guest audit · Task 3.3

**POST /api/v1/audits** is read-only. Strict objects, required fields, 1–10 visits at this boundary, n+1 legs. Form defaults to four. Duration values 1–1,440 minutes per visit, 0–1,440 per leg or break. Each monetary input 0–100,000,000 paise. Allow null for leg durations, fares and extras. Keep unsorted planned times in supplied order to expose conflicts.

```json
{
 "version":"demo-1","date":"2026-12-20","zone":"Asia/Kolkata",
 "depart":"2026-12-20T09:00+05:30","deadline":"2026-12-20T14:00+05:30",
 "capPaise":120000,"extrasPaise":[5000,5000],
 "stops":[
  {"id":"A","start":"2026-12-20T09:30+05:30","duration":45,"breakAfter":0},
  {"id":"B","start":"2026-12-20T10:30+05:30","duration":45,"breakAfter":0},
  {"id":"C","start":"2026-12-20T11:30+05:30","duration":45,"breakAfter":0},
  {"id":"D","start":"2026-12-20T12:30+05:30","duration":45,"breakAfter":0}
 ],
 "legs":[
  {"duration":[30,30],"costPaise":[5000,5000]},
  {"duration":[15,15],"costPaise":[5000,5000]},
  {"duration":[15,15],"costPaise":[5000,5000]},
  {"duration":[15,15],"costPaise":[5000,5000]},
  {"duration":[40,60],"costPaise":null}
 ]
}
```

[Shared schemas](../packages/contracts/src/index.ts) extend the example with explicit `"catalogue"` as an alternative to positive visit minutes. Use null for unknown leg ranges or extras. A null visit duration is invalid. No query parameters, client classifications, clocks or snapshots.

- [Controller](../apps/api/src/audits/controller.ts) returns 422 for invalid fields, missing attractions or unsupported visit dates. Exact unavailable versions return 409. A successful evaluation returns 200 even for a conflict. The [service](../apps/api/src/audits/service.ts) captures UTC once, normalizes units and assumptions, and invokes the existing immutable snapshot workflow. No guest persistence.
- Response fields include version, dataset, date, zone, publication and evaluation instants, resolver and rules revisions, verdict, knownCostPaise, costComplete, returnAt, budget and schedule. Each evaluator includes a verdict and per-path evidence classifications. Stop projections preserve order and use dated +05:30 minute ranges or null. The combined findings retain engine codes such as COST_UNRESOLVED, paths, references, reasons and actions. Cleared claim summaries provide IDs, source IDs, status, review metadata, resolution reasons and applicable numeric claim values. Source text and private provenance stay internal.
- The [rolling limiter](../apps/api/src/rate-limit.ts) admits 30 attempts per socket address per minute separately from catalogue reads. Eight validated operations can run per process. Further requests receive 503 AUDIT_BUSY with Retry-After of one second, without queuing. The 3 s deadline and disconnect suppress late responses. SQL may continue under configured timeouts. Release capacity only in finally after settlement.
- [HTTP acceptance](../apps/api/test/audits.db.test.ts) uses the [test fixture](../packages/contracts/test/example.ts) and fixed clock. The original gives a known ₹1,250 subtotal, missing fare, ₹50 minimum overrun and 13:55–14:15 return. Corrected inputs give meets_checked under supplied assumptions.

**Task 3.4 integration.** [Frontend guide and measurements](API.md). Catalogue and audit signals reach the pool checkout boundary. At eight waiting acquisitions, additional product reads receive 503. Check cancellation again after acquisition and return the client without product SQL for abandoned requests. Running statements retain their timeout. No wire shape change.

## Calculation order and recovery

1. Validate shape before I/O. Load one release, resolve claims and capture inputs as traveller assumptions. For each applicable limit, compare both bounds. A minimum above a maximum is a conflict, a straddle needs confirmation, equality passes. A confirmed closure is a conflict even without arrival data.
2. Iterate in order from departure. Add incoming leg bounds. Flag late arrival relative to the original start, then project each start as max(arrival, planned start, supported opening time). Report an early planned visit separately. Check cutoffs at projected entry, closing at visit end. Add break after exit. Never overwrite the draft. If arrival becomes unknown, stop projecting dependent times and still check explicit planned overlaps, closures and costs. Missing limits leave checks unresolved. Return times describe the supplied schedule under stated assumptions.
3. Add return bounds and compare with deadline. Sum supported admission per occurrence, leg and extras bounds once. Show the known subtotal separately. A missing fare leaves the total incomplete even if the known minimum already violates the cap. Record estimates and assumptions in the display. Never call an estimated result verified.
4. Stable order by visit or leg index, then budget, then return, with code as tie-break. Any conflict dominates unknowns, otherwise unresolved mandatory checks give needs_confirmation, else meets_checked. Keep all issues. Linear work in stops and claims.

**Budget implementation · Task 1.2.** [evaluateBudget](../packages/engine/src/budget.ts) accepts a cap in paise, expenses with a field path and cost fact, and an explicit `collectionComplete` flag. The caller must account for expected items. An empty list is always incomplete. Use `knownExpenseCount` to distinguish no priced items from an explicit zero. `costComplete` means every expected item has usable bounds. Estimates and traveller inputs retain advisories even on a pass. `knownCostRefs` lists contributing references or field paths once, while repeated charges count per occurrence. Expense findings precede cap findings. The HTTP example above abbreviates these details.

**Scheduling implementation · Task 1.3.** [evaluateSchedule](../packages/engine/src/schedule.ts) takes [normalized inputs](../packages/engine/src/schedule-input.ts) by occurrence. Epoch minutes are non-negative, measured from 1970-01-01T00:00Z. Exact and ranged visits and legs use duration facts. Breaks are explicit minutes. One hours fact per visit gives a closure, a single dated window or unresolved evidence. In an open window, explicit null means no separate cutoff. Leave the fact unresolved when restrictions are unclear. Ticket purchase and entry use projected start. Projections describe the timing of the submitted activities even when a closure or unresolved hours prevent confirming access.

Missing duration makes dependent projections null. Internally, non-negative journeys and positive visits still give a lower bound for independently provable violations. Findings reference paths or citations. The evidence list maps paths to classifications and references, including assumptions. No evidence resolution or calendar parsing occurs here.

**Property assumptions.** With fixed order, commitments, windows, breaks and safe integer sums, addition and maximum preserve endpoint order. Increasing duration bounds cannot advance either return bound. Waiting may absorb a delay. The deadline only classifies the result, so relaxing it cannot worsen a deadline finding. Missing durations cannot establish a pass. Replay uses the same normalized inputs without mutation.

**Unified audit · Task 1.4.** `audit(trip, snapshot)` accepts a catalogue lookup of resolved entries, a version, UTC `asOf` (seconds or milliseconds with Z) and matching `rulesVersion` (`audit-1`). Supply visit durations as facts. Missing IDs and malformed facts are errors. Omitted fee, leg cost or extras become unknown. One admission per occurrence, one charge per leg and one extras slot give 2n + 2 expected expenses. The caller must exclude fares and admissions from extras.

Both evaluator results are retained. The frozen summary includes per-charge evidence, known cost bounds, completeness, return projection and replay metadata. Findings follow incoming leg then visit, return leg, budget and deadline, ordered by code within each group. The engine uses `COST_UNRESOLVED` for missing fares. The HTTP response preserves this code. Retain the original normalized trip and matching immutable snapshot for replay. Metadata alone cannot reconstruct them.

**Approved guardrails for the slice.** Reject compressed bodies, non-JSON and payloads over 16 KiB. Bound IDs to 64 ASCII letters, digits, underscore or hyphen. No public writes or arbitrary queries. Limit per client to 30 audits and 60 catalogue reads per minute using a bounded expiring counter in one process. Trust only configured proxy hops. Limit to eight simultaneous audits, 1 s database statement timeout and 3 s overall request deadline with cancellation. The engine uses bounded input and work, never an internal timer. Shared IPs can hit these conservative caps. Reassess before scaling.

Return JSON errors with code, message, optional field path and request ID. Use 400 malformed, 413 oversized, 415 unsupported encoding or media, 422 invalid fields or unknown IDs, 409 changed release (refresh and reconfirm), 429 throttled with Retry-After, 503 unavailable or timed out and 500 unexpected. No stack traces or raw drafts in logs. Keep draft on failure. Send no-store for audits. A failure must never display a successful verdict.

## UI and tests

Historical first-slice proposal. AuditPage owns one useReducer for draft, catalogue, field errors, request state and last result. TripFields, StopList, LegFields and FindingsPanel receive props. Use stable row keys. Editing invalidates old findings and affected legs. Cancel obsolete requests and ignore stale responses. Display uncertainty in text, format paise as INR, focus the first error and support keyboard editing. Local state avoids a global store but does not survive reload.

| Layer | Required evidence before slice sign-off |
|---|---|
| Vitest | Replay the worked example. Check exact cap, ₹0.01, zero versus missing, stale and contradictory claims, ticket cutoff, closure, overlap, unknown return and midnight rollover. |
| fast-check | Identical snapshots repeat without mutation. Increasing a cap cannot create an overrun. Increasing a duration cannot advance projected return. Removing a known fare cannot turn incomplete evidence into a confident pass. |
| PostgreSQL + Supertest | Apply migrations to isolated test DB, verify constraints, read permissions and release isolation. Test valid requests, stale version, malformed ranges, wrong leg count, size, throttling, timeout and blocked synthetic publication. |
| Playwright | Enter fixture, inspect both issues, change deadline to 14:15, supply zero return fare and raise cap to ₹1,250. Recheck that no original conflict remains. Simulate outage and edit while pending. |

## Approved implementation order

1. Pin Node 24, initialize local Git and npm workspace with only engine, strict TypeScript and tests. Exclude secrets and private pilot material before staging anything. No remote push. Test interval comparison and cost aggregation first.
2. Add schedule propagation and ordered replay tests, including one and four stops. Explain why late bounds and unknown amounts behave differently.
3. Add local PostgreSQL/PostGIS, migration scripts, isolated fixtures and parameterized catalogue reads. Trace a source join and test immutable releases.
4. Add shared Zod contracts, Express handlers, guards and Supertest cases. Verify both operations before UI work.
5. Add React, Vite and Tailwind, then Playwright. Demonstrate correction and retry end to end. Review rights separately before using real records. Re-estimate remaining preview work.

Later increments own discovery, greedy selection, profiles, group splitting, maps, routing adapters, AI and deployment. No optimizer or repair code belongs in this slice.

### Staged local prerequisites

- Step 1 uses existing Git and nvm. Install Node 24 via nvm with bundled npm. Pin the resolved patch. Add TypeScript, @types/node, Vitest and fast-check as development dependencies. No global npm packages.
- Step 3 uses Postgres.app with a PostgreSQL server, matching PostGIS extension and psql on PATH. See [local setup](../db/local/README.md) for verified roles and PostGIS in isolated development and test databases. The local JavaScript probe uses pg. Add @types/pg when a TypeScript consumer needs it.
- Step 4 adds Express, Zod, Supertest and relevant type packages. Step 5 adds React, React DOM, Vite, React plugin, Tailwind Vite integration, types and Playwright with Chromium. No Docker, paid account or inference key required.

### Task 4.1 · web foundation

[Run guide](API.md#run-the-web-app). [AuditPage](../apps/web/src/main.tsx) starts one catalogue request per generation. [Fetch client](../apps/web/src/client.ts) → Express guards and catalogue controller → catalogue service → read-only PostgreSQL release query → server response schema → browser contract validation → [reducer](../apps/web/src/state.ts) → [destination groups](../apps/web/src/Catalogue.tsx). Connection status reflects the last catalogue attempt. Health probes are available separately. No polling or local persistence.

Cleanup aborts transport. Generation checks reject late completions even if transport has finished. The five-second browser deadline leaves room for a structured three-second server timeout. Keep the version and integer units intact. Future edits must invalidate pending audits and prior findings. POST has no automatic retry.

[Styles](../apps/web/src/style.css) and [controls](../apps/web/src/ui.tsx) use forest #105548, muted #506762, canvas #f8faf7, white cards and 44px controls. Pair text with green checked, amber uncertain or red conflict indicators. A successful connection says nothing about feasibility. Use system sans, Georgia headings, native labelled controls, visible focus and disclosures. Two columns at 768px, one below. Sticky synthetic warning survives refresh and errors. The illustration is decorative.

### Task 4.2 · structured editor

[Editor](../apps/web/src/Editor.tsx) remains mounted across catalogue refreshes. It pins the first populated release until explicit replacement. [Fields](../apps/web/src/Fields.tsx) retain editable strings. [Validation](../apps/web/src/validate.ts) joins decimal digits into paise, checks dates, ranges and selections, builds same-day +05:30 timestamps and validates the exact shared request. The UI never infers verdicts.

[Draft reconciliation](../apps/web/src/draft.ts) generates ordered edges from origin through visit occurrences and back. Keys include occurrence, attraction and entrance. Keep only exact directed matches from the immediately previous route. New edges start unknown. For example, removing B from A → B → C retains origin → A and C → origin while A → C starts unknown. The empty draft has no journeys until the first visit.

[Editor reducer](../apps/web/src/editorState.ts) increments the revision on edits. Abort active transport and discard findings. Accept completion only for the pending submission token and current revision. Tokens distinguish retries of an unchanged revision. No automatic POST retries or storage.

### Task 4.3 · report presentation

[Report](../apps/web/src/Report.tsx) reads the accepted response and the normalized request stored together by the revision/token guard. Use the request for departure, traveller amounts, breaks and journey assumptions absent from the response. Use the pinned release for display names. Editing immediately clears both snapshots and prompts a new check. No persistence.

[Presentation helpers](../apps/web/src/presentation.ts) format integer paise, preserve Kolkata clock components and date changes, and translate approved path patterns to focus targets. The API owns verdicts and projections. Task 4.4 uses [structured differences](API.md#finding-values) and keeps the original reason as a fallback. Group advisory findings separately. Display claim diagnostics independently of resolution. Only attributed verified/estimated values are eligible for the subtotal breakdown. No extra source fetches.

Trace a fee through [synthetic SQL](../db/test/synthetic.sql), the [resolver](../apps/api/src/catalogue/evidence.ts), [budget evaluator](../packages/engine/src/budget.ts), [response mapping](../apps/api/src/audits/service.ts), [contract](../packages/contracts/src/index.ts) and the report. Browser edge tests pin the existing eligible test release on GET. POST uses the unchanged server.

### Synthetic slice acceptance

16 December 2026 · Task 4.4 · Scope is the guest audit described in [HLD](HLD.md#first-vertical-slice--audit). Status refers to the listed subset of [requirements](PRD.md#requirements-and-traceability).

| Requirement | Status | Evidence and boundary |
|---|---|---|
| FR01 eligible attraction and selected entrance | Verified | [Catalogue HTTP](../apps/api/test/catalogue-http.db.test.ts), exact versions and no implicit substitution |
| FR02 evidence eligibility, disagreement and expiry | Verified | [Edge report](../apps/web/test/report.spec.ts), zero, missing, unknown, expired and conflicting values |
| FR03 guest entry and validation | Verified | [Manual acceptance](../apps/web/test/acceptance.spec.ts), [editor tests](../apps/web/test/editor.test.ts), 1–10 stops, repeated visits and exact money |
| FR04 supplied outbound, intermediate and return legs | Verified | Directed edge reconciliation and unknown ranges in [draft](../apps/web/src/draft.ts) and editor tests |
| FR05 single cap and incomplete costs | Verified | [Budget properties](../packages/engine/test/budget.property.test.ts), [HTTP audit](../apps/api/test/audits.db.test.ts) and structured report checks |
| FR06 dates, hours, cutoffs, breaks, uncertain return | Verified | [Schedule suite](../packages/engine/test/schedule.test.ts), [properties](../packages/engine/test/schedule.property.test.ts) and next-day IST browser test |
| FR07 report, trace, manual correction and replay | Verified | [Four-stop and edge workflows](../apps/web/test/report.spec.ts), [workflow replay](../apps/api/test/workflow.db.test.ts) |
| Failure recovery, privacy and bounded work | Verified | [Editor failures](../apps/web/test/editor.spec.ts), [HTTP safeguards](../apps/api/test/http.test.ts), [saturation and disconnect](../apps/api/test/audits.test.ts), [database isolation](../db/test/catalogue.test.mjs) |
| Accessibility, responsive layouts and compatibility | Implemented but partially verified | Chrome 159 at 320, 390, 768, 1024, 1366 and 1728 px. Keyboard, control labels, error descriptions, visible focus, sticky warning, reduced motion, 2× visual zoom and separate 200% CSS reflow probe. No page overflow. Minimum sampled solid text contrast 5.78 to 1. Native macOS WKWebView passed catalogue, conflict and correction. Still check physical devices, screen readers, native browser zoom, Firefox and Safari. No WCAG conformance claim. |
| Cleared real catalogue and readable attribution | Deferred by approved scope | Publication blocked until rights, citation, field scope and freshness pass [data review](DATA_SOURCES.md). No real records ingested. |
| Public portfolio preview, full regional planning and flagship | Deferred by approved scope | [Roadmap](ROADMAP.md) retains separate optimization, deployment, group travel, routing and agentic milestones. |

No unresolved blocker for local synthetic use. This technical check does not replace primary traveller validation.

**Bounded local sample** · Chrome 159, production Vite preview on loopback, Node 24.24.0, local PostgreSQL 17.12/PostGIS 3.5.6, synthetic demo. One run, no load test. Load event 37.6 ms, catalogue ready 99.9 ms from navigation, refresh 56.8 ms, four-stop report 107.5 ms, tenth blank visit 60.0 ms. Interaction timings include Playwright actions and two animation frames. One GET per load or refresh and one POST per check plus browser preflight. Production JS 347.15 kB (106.11 kB gzip), CSS 20.53 kB (6.23 kB gzip). No production latency or scalability claim.

## Temporary guest audit

Task 5.3.1 · [Contracts](API.md#guest-only-contracts) → [auditGuest](../apps/api/src/audits/guest.ts) → [audit](../packages/engine/src/audit.ts) → [shared projection](../apps/api/src/audits/shared.ts). No database, clock, Express or AI dependency. Validation creates a detached value. Use opaque per-visit IDs as keys, never names. The caller retains names for display. Do not log raw inputs or validation exceptions.

- The catalogue adapter still resolves one published version. The guest adapter builds a private Map of recursively frozen entries. Only a frozen get-only lookup escapes because freezing a Map alone cannot prevent set or delete. The normalized trip and snapshot are frozen. Only the parsed response is for eventual transport.
- Admission flows from feePaise through checked paise and span constructors to a traveller fact. The engine charges that occurrence once at stops[i].fee, then evaluateBudget sums known bounds. Null becomes unknown and leaves the total incomplete. Keep extras separate.
- The scheduler accepts the existing atomic WindowRule fact or a fields variant. Resolve each limit through the same evidence recorder before comparing times. Explicit absence contributes a traveller advisory. Unknown contributes a mandatory gap. Both skip just that limit. A known closing violation survives an unknown cutoff. No change to catalogue null semantics.
- For replay supply the same input, UTC asOf, guest-1 normalization and audit-1 rules. The engine version slot identifies guest input semantics in this mode. No stored release or recoverable history. Future extraction must produce a user-reviewed draft through the same strict boundary.

## Guest HTTP boundary · Task 5.3.2

[Express](../apps/api/src/app.ts) → one rate guard for both audit paths → uncompressed JSON up to 16 KiB → [shared controller](../apps/api/src/audits/controller.ts) checks media, query and strict schema → acquire one of eight permits or return 503 immediately → capture the injected guest UTC clock → [auditGuest](../apps/api/src/audits/guest.ts) → validated response only. The service retains its own input check for direct callers. Guest and catalogue DTOs are unchanged. See the [tested request](API.md#reusable-guest-example).

One counter per app, released in finally when work actually settles. A timeout or disconnect stops delivery while unfinished database reads retain capacity. The three-second timer cannot preempt synchronous JavaScript. A monotonic elapsed check before admission and before sending drops a late result. Input bounds limit CPU work. No worker or waiting queue. Shared saturation can delay availability during a database outage even though guest evaluation itself performs no SQL. Existing app composition still loads local repository settings. Readiness continues to reflect database access.

### Local measurements · 16 December 2026

Node 24.24.0, macOS arm64, compiled app and fetch client in one process, IPv4 loopback, fixed evaluation timestamp, synthetic inputs, empty development catalogue. Times in ms as median / nearest-rank p95. Each size had 20 warm-ups and 100 samples per synchronous column. HTTP used one warm-up and six sequential samples per size including JSON response parsing, so its p95 is the observed maximum.

| Visits | Engine on prepared snapshot | Full synchronous auditGuest | HTTP |
|---|---:|---:|---:|
| 1 | 0.011 / 0.017 | 0.056 / 0.085 | 0.607 / 0.756 |
| 4 | 0.019 / 0.029 | 0.101 / 0.141 | 0.456 / 0.797 |
| 10 | 0.035 / 0.045 | 0.189 / 0.223 | 0.582 / 0.707 |

One eight-request burst of ten-stop inputs completed in 6.56 ms wall time, 3.99 ms median per request. All returned 200. This does not demonstrate simultaneous CPU execution or production throughput. Instrumented pg Client.query counted three calls during control checks, zero additional calls over 30 guest evaluations. Attempt 31 returned 429. Listener closed after the sample.

## Custom itinerary editor

- [Editor](../apps/web/src/Editor.tsx) keeps separate reducers mounted for each mode. A null release selects guest fields. Shared validation rejects mismatched visit shapes. Mode-tagged successes pair the submitted request with its own response. Edits advance the revision and clear results. Switching cancels pending work. Only the current pending token and revision can finish.
- [Draft](../apps/web/src/draft.ts) assigns stable temporary IDs independent of name and position. Each nonempty route has n+1 directed legs. Reuse estimates only for matching endpoints including raw guest names. Even spelling changes clear adjacent legs because identity is ambiguous. Other legs survive.
- [Validation](../apps/web/src/validate.ts) converts controlled strings into integer paise and dated IST times before schema parsing. Unanswered restrictions stay unknown. Explicit absence requires a choice. Closed visits send only the closure flag. Expand the first invalid section for keyboard correction.
- [Client](../apps/web/src/client.ts) validates both shapes and matches schedule IDs, starts, date, deadline and cap. The shared report displays all conflicts and gaps, with advisory findings expandable. Submitted IDs identify names and duration assumptions. Structured paths and operating references map to controls. Expand collapsed fields before focus. Never derive verdicts from formatted ranges. Future extraction can populate an editable draft for traveller review and the same explicit submission.

## Guest auditor acceptance

17 December 2026 · Local Chrome · Task 5.3.4 approved at `94f7d2c`

| Verified workflow | Observed result |
| --- | --- |
| [Manual entry and deterministic evaluation](../apps/web/test/custom.spec.ts) | Normal API with empty development catalogue accepted one and ten visits. Identical names retained independent fees. Unknown duration and return remained unknown. Zero, ranged and excluded costs stayed distinct. |
| [Illustrative report](API.md#reusable-guest-example) | ₹1,375–₹1,475 against ₹2,000, return 18:15–18:45 before 19:00 IST. Ten-minute closing violation and unknown ticket cutoff shown together. |
| Manual correction and re-evaluation | Closing 12:30 left a missing cutoff. Entering 10:55 produced five minutes of lateness. At 11:00 checks passed subject to assumptions. No automatic changes. |
| Explanation and recovery | One-paise overrun, next-day return in a non-IST browser, keyboard correction, long names, no horizontal overflow at 320/390/768/1366 px. Simulated bad response, network failure, timeout, 422/429/503 and delayed submissions preserved drafts. |
| Catalogue isolation | Explicit demo launcher covers synthetic conflicts, correction, evidence IDs and release recovery. Guest assumptions never enter the catalogue. |

Entry, evaluation, explanations and manual resubmission are complete locally. Subsequent increments added bounded optimization and user-accepted repair. Operational catalogue clearance, production AI and public release remain outside the compact MVP.

## Offline itinerary extraction

[extract](../apps/api/src/extraction/extract.ts) validates input and server settings, calls one injected provider and races its result against cancellation and a deadline of at most 30 seconds. An adapter must cap the response stream before buffering, normalize to JSON text (at most 48,000 UTF-16 units) and optionally supply integer token counts. No retries. Aborting bounds the wait, without guaranteeing remote cancellation. Provider exceptions, bad envelopes, malformed JSON, invalid candidates and failed source checks return fixed error codes without raw contents.

[Candidate fields](../packages/contracts/src/extraction.ts) carry literal excerpts. Null represents missing information. Ambiguous paths must exist and remain null. Times are local IST HH:mm, separate from the calendar date. A future reviewed conversion will allocate editor IDs, preserve unknowns, validate guest input and require explicit submission. See [evaluation and limitations](EXTRACTION.md).

## Task 6.2 · Protected adapter

[Controller](../apps/api/src/extraction/controller.ts) → [extract](../apps/api/src/extraction/extract.ts) → [Groq transport](../apps/api/src/extraction/groq.ts) → envelope → bounded counts → [Groq shape and named bound conversion](../apps/api/src/extraction/bounds.ts) → shared shape → [unknown leg construction](../apps/api/src/extraction/normalize.ts) → authoritative candidate → unique original quotation recovery → revalidation and source checks. Only text enters the model's user message. Prompt extraction-v4 requires named bounds and permits empty legs without transport details. Keep complete arrays intact and reject partial routes. Evaluation traces stay outside public responses and logs. Schema travelfit_candidate_v2 inlines local definitions and preserves required keys, closed objects, nullable unions and enums. Patterns, bounds and refinements are enforced locally. Keep the app pair order even when reversed so local validation rejects it. [Runtime diagnostics](EXTRACTION.md#offline-validation-diagnostics--17-december-2026) are separate.

Use the approved 20B model, low reasoning effort, 2,048 completion tokens, no tools, redirects or retries. Limit the decoded response stream to 96 KiB. Reject wrong model, missing choices, refusal, tool calls, non-stop completion or malformed content. For failures classify status or read up to 8 KiB of JSON for allowlisted categories. Private evaluation may retain categories, fixed paths, counts, bound presence, HTTP status, timing and confirmed model. Do not log request or response content.

The HTTP process reserves 7,000 estimated tokens per dispatch including failures, up to 182,000 per rolling day. This is a conservative planning allowance, not a tokenizer. The single in-flight slot remains occupied until the provider settles even if the caller leaves. Provider Retry-After can extend the minute cooldown. Restart clears counters. Other applications share organization limits. See [API](API.md#extraction-contracts--offline-only).

### D92 · Fact prototype

Trusted opt-in selects [facts.ts](../apps/api/src/extraction/facts.ts) via the existing adapter. Envelope → strict list (1–128 facts) → resolve source spans and occurrence anchors → check target and interpret → shared normalization and candidate validation → original quotation, context and value checks → evaluation. Each fact has a kind, bounded zero-based index and excerpt (180 characters maximum). No client path or ID assignment. Only explicit outbound, return or positionally anchored transfer facts populate journey slots. Duplicates, invalid associations and unrecognized expressions fail closed. Evaluation traces contain fixed paths, counts and exact-match flags only.

### D94 · Offline semantic safeguards

After authoritative parsing and source checks, fact mode calls [review](../apps/api/src/extraction/semantics.ts). A flagged name or possible omission returns the existing sanitized failure. Review metadata is private to offline evaluation. No draft mutation, completion inference or automatic audit. See [limits and examples](EXTRACTION.md#task-62-experimental-closure). Task 6.2 is closed experimentally, disabled and deferred.

**Browser observation.** Three bounded instrumented trials retained explicit zero. Animation-frame focus moved from a start input to the name. The test waits for intended focus and asserts zero before submission. The original zero disappearance was not conclusively reproduced or proven resolved.

## Task 7.1 · Single-visit repair

[repair(trip, snapshot, permissions)](../packages/engine/src/repair.ts) audits once. Permissions use zero-based index, matching attraction ID and branded maxDelay in minutes. They belong to that ordered trip revision. Repeated IDs require separate permissions. Omitted or zero means locked. Reject duplicate indexes, extra keys, stale IDs and non-integer or out-of-range delays. Use a stable snapshot lookup throughout.

Only a confirmed OVERLAP, LATE_ARRIVAL or BEFORE_OPEN on the occurrence's start makes it eligible. Delaying another visit cannot advance arrival or change this commitment or opening. Group all such conflicts on one occurrence and require every one to clear. A possible violation alone is never targeted. Enumerate positive minutes first then original indexes. Generate a fresh stop and array for each same-day edit, share all other inputs, re-audit and retain only the first safe proposal. Complete the search for statistics. No duplicate edits. Respect +05:30 day boundaries, dated visit windows and projected completion.

Compare code and occurrence path, then status and references. Reject even a potential new violation or a status change. Keep unknowns and advisories. Compare lateMinutes and overrunPaise plus available upper projections against fixed limits. CLOSED is invariant. Unedited BEFORE_OPEN has identical hours and planned time. An edited opening conflict must clear. Withhold uncomparable violations. Require a known arrival range. If execution shifts, withhold when a missing duration prevents return projection or downstream operating data is unresolved. Unchanged gaps remain visible when waiting absorbs the delay.

The proposal includes target findings, original and proposed starts, delay, occurrence, resolved findings and candidate audit with all remaining findings. Only meets_checked clears all checked requirements. partial_conflict takes precedence over partial_unknown if both remain. Residual independent findings never break ties. no_target and locked skip search. exhausted applies only to permitted one-start delays. Inspect first rejection counts (target_remains, new_violation, worsened, insufficient_information, date_boundary) and skippedBoundary for pre-generation exclusions. Never infer global infeasibility. Future consumers must revalidate trip revision and request explicit acceptance.

### Verification and measurement

[Unit tests](../packages/engine/test/repair.test.ts), [reference properties](../packages/engine/test/repair.property.test.ts), [fixtures](../packages/engine/test/repair.fixture.ts) and [benchmark](../packages/engine/test/repair.benchmark.ts). Seeded independent arithmetic checks cover 80 spaced trips and 100 ranged arrival cases. Baseline enumerates at most M × F edits for M eligible occurrences and F ≤ 30. Time O(A + M × F × (A + N + K)) for audit cost A, N visits and K findings plus their references. Linear working space in trip and audit size. No list of all candidate audits retained.

Compiled TypeScript on Apple M4 macOS arm64, Node 24.24.0. Ten warmups then 100 sequential samples per scenario, full repair including baseline. Median and nearest-rank p95 in ms. All used 30 minutes per occurrence and finished the permitted search. Local synthetic timings only.

| Scenario | Generated / audited / accepted | Median | p95 |
| --- | --- | ---: | ---: |
| One arrival 15 min late | 30 / 30 / 16 | 0.278 | 0.402 |
| Four openings 5 min late | 120 / 120 / 104 | 2.340 | 2.645 |
| Ten openings 5 min late | 300 / 300 / 260 | 12.588 | 12.957 |
| Ten openings 31 min late | 300 / 300 / 0 | 12.744 | 13.020 |

Run from the root with nvm use. Keep generated tests outside workspace test discovery.

```sh
node_modules/.bin/tsc -p packages/engine/tsconfig.test.json --noEmit false --noEmitOnError --outDir dist/travelfit-repair71
node dist/travelfit-repair71/test/repair.benchmark.js
```

**Exercise.** A 09:10 start faces arrival at 09:20–09:25. Ten minutes on site and five minutes travelling put the next arrival at 09:35–09:40. Its 09:37 ticket cutoff is already at risk. Moving the first start to 09:25 fixes the first arrival but makes the second arrival 09:40, three minutes late even in the best case. Reject the newly confirmed breach.

## Task 7.2 · Guest repair application service

[previewGuestRepair](../apps/api/src/audits/repair.ts) parses the strict [request](API.md#guest-repair-service-contract), maps unique guest occurrence IDs into ordered engine permissions and calls [prepareGuest](../apps/api/src/audits/guest.ts) once. A private map exposes only frozen entries via get. repair() owns all audits and ranking. projectGuest uses engine projections for planned times and unchanged trip IDs and limits. projectRepair validates the delta, outcomes, finding identities, counts and both guest reports together. No additional final audit or provider call.

**Revision.** SHA-256 with guest-v1 prefix over canonical JSON containing the parsed itinerary (including trimmed names), effective permissions in visit order, repair-1 and audit rules version. Sort object keys recursively. Preserve array order including legs and stops. Map omitted allowance to zero. asOf is explicit evaluation metadata outside the digest. Equivalent drafts can share a revision across evaluations. Treat fingerprints as potentially linkable data and keep them out of logs. Changing a budget or reordering occurrences invalidates the old preview even if the same delay still looks plausible. Never trust a client-supplied fingerprint or change.

### Local guest repair measurements

[Standalone benchmark](../apps/api/test/repair.benchmark.ts), Node 24.24.0, Apple M4 macOS arm64. Ten warmups and 100 sequential measurements per function and scenario. Stage medians measured separately in ms. Total includes parsing through response validation, excluding transport and serialization. No production latency claim.

| Visits / case | Audited / accepted | Validation + binding | Normalization + snapshot | Engine | Projection | Total median / p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 / arrival | 30 / 16 | 0.025 | 0.005 | 0.372 | 0.046 | 0.429 / 0.575 |
| 4 / openings | 120 / 104 | 0.035 | 0.010 | 3.958 | 0.100 | 4.078 / 4.164 |
| 10 / openings | 300 / 260 | 0.062 | 0.052 | 22.563 | 0.199 | 23.084 / 23.644 |
| 10 / exhausted | 300 / 0 | 0.061 | 0.021 | 22.537 | 0.101 | 22.839 / 23.218 |

All allow 30 minutes per occurrence. Opening deficits are five minutes or 31 for exhaustion. Reproduce from the root after building contracts.

```sh
node_modules/.bin/tsc -p apps/api/tsconfig.json --rootDir . --noEmit false --noEmitOnError --outDir dist/repair72
node dist/repair72/apps/api/test/repair.benchmark.js
```

### Protected HTTP measurements

Task 7.3 uses the [repair controller](../apps/api/src/audits/repair-controller.ts). Five attempts per rolling minute by direct socket address before parsing, up to 1,024 live keys. Refuse new keys at capacity. Ignore forwarded addresses. Parse the shared schema once before reserving one of 30 rolling app-wide slots. Return 429 immediately on either limit. One server instant enters previewValidatedGuestRepair, the same core used by previewGuestRepair. Response contract errors stay internal. No shared audit permits.

One search can cost 301 audits. Five attempts allow iterative edits while 30 admissions bound aggregate work across addresses at 9,000 candidate audits plus 30 originals per minute per app. At ~24 ms per maximum request, 30 could occupy roughly 720 ms in a tight burst. No smoothing, cross-process protection or distributed abuse guarantee. Counters reset on restart. No application waiting queue. Socket and event-loop backlogs remain possible. A synchronous handler runs to completion before other callbacks can execute, so an active counter would miss queued requests. Check elapsed time before search and before sending the result. The three-second deadline starts in middleware. A disconnect during upload avoids work. A timer or disconnect during CPU work cannot interrupt it. Late results can be suppressed once control returns.

[Loopback benchmark](../apps/api/test/repair-http.benchmark.ts), 17 December 2026, Apple M4 macOS arm64, Node 24.24.0. One warmup per payload. Fresh app per scenario with both limits active. Same-process client, fresh socket per POST, latency through full body receipt, nearest-rank p95. Synthetic socket identities for multi-client runs. Mixed rows share one alternating run. Each 200 completed, each rejection was 429. Timer column measures the largest gap between 1 ms callbacks including scenario edges, shared by mixed rows. Local observations only.

| Workload | Clients / concurrent | Attempts / 200 / 429 | Candidates per 200 | 200 median / p95 / max ms | Timer gap ms |
|---|---:|---:|---:|---:|---:|
| Guest audit | 6 / 1 | 30 / 30 / 0 | 0 | 0.40 / 0.74 / 2.05 | 1.21 |
| One visit | 6 / 1 | 30 / 30 / 0 | 30 | 0.74 / 1.34 / 1.55 | 1.69 |
| Four visits | 6 / 1 | 30 / 30 / 0 | 120 | 4.76 / 5.32 / 5.38 | 5.34 |
| Ten visits | 6 / 1 | 30 / 30 / 0 | 300 | 23.99 / 33.66 / 35.52 | 34.90 |
| Exhausted | 6 / 1 | 30 / 30 / 0 | 300 | 23.52 / 23.99 / 24.43 | 24.21 |
| Mixed repairs | 12 / 4 | 30 / 30 / 0 | 300 | 48.10 / 49.33 / 49.51 | 24.81 |
| Mixed audits | 12 / 4 | 30 / 30 / 0 | 0 | 48.15 / 49.64 / 72.84 | 24.81 |
| Single address burst | 1 / 12 | 12 / 5 / 7 | 300 | 72.71 / 120.40 / 120.40 | 24.45 |
| Global burst | 8 / 10 | 40 / 30 / 10 | 300 | 241.18 / 265.63 / 265.66 | 45.02 |

429 median / p95 / max ms were 121.57 / 121.79 / 121.79 for one peer and 109.03 / 217.18 / 217.18 across eight. Rejections avoided 2,100 and 3,000 candidate audits respectively. Even rejections and health probes can wait behind admitted work.

```sh
nvm use
npm run build -w @travelfit/contracts
node_modules/.bin/tsc -p apps/api/tsconfig.json --rootDir . --noEmit false --noEmitOnError --outDir dist/repair73
node dist/repair73/apps/api/test/repair-http.benchmark.js
```

### Guest repair interface

[Repair](../apps/web/src/Repair.tsx) exists only inside a visible, current guest report. Offer controls for confirmed LATE_ARRIVAL, BEFORE_OPEN and OVERLAP findings at structured stop start paths. The engine decides safety. Each occurrence ID defaults to zero. A single select explicitly chooses 1–30 whole minutes without granting an implicit allowance. A new report, draft edit, example replacement or mode switch discards all permissions. Changing an allowance preserves the audit and invalidates the preview.

[Request binding](../apps/web/src/repairState.ts) captures a frozen ticket with the editor revision, request token and immutable JSON of the schema-parsed guest request including mode and permissions. Keep the returned fingerprint as metadata. No browser SHA-256 implementation. On permission edit, dismissal, cancellation or unmount, increment the token and abort. A budget edit during a search increments the editor revision, removes the report and invalidates its token. Even a response already in transit cannot populate a later panel.

Check the ticket and normalized inputs on completion and again before applying. Confirm occurrence, original start and authorized delay. Replace only that start, consume the token and dispatch the editor edit. React batches updates, so submit the new draft and next revision explicitly. A failed fresh check preserves the edit and offers manual retry. Dismissal preserves the original audit. No storage or server mutation.

[Chrome tests](../apps/web/test/repair.spec.ts) use real guest audits and repairs with controlled interception for 429, a delayed response and a failed fresh audit. [Unit tests](../apps/web/test/repair.test.ts) use the deterministic service as a test-only oracle. Production JS 373.60 kB (114.05 gzip), CSS 23.20 kB (6.79 gzip), up 2.08 and 0.12 kB gzip from Task 7.3.

### Repair acceptance

17 December 2026 · Local evidence only. [Browser checks](../apps/web/test/repair.spec.ts) passed against ordinary startup with empty catalogue and the isolated demo. Controlled interception covered delayed responses, 429 and failed fresh audit. Separate loopback checks used real Express admission with an injected monotonic clock.

| Area | Status | Evidence |
|---|---|---|
| Engine, ranking and evidence | Verified | [Independent reference](../packages/engine/test/repair.property.test.ts) over 80 spaced and 100 ranged cases, downstream cutoff rejection and immutable snapshot tests |
| Service, revision and HTTP validation | Verified | Six endpoint outcomes, strict contracts, one clock, canonical input binding, malformed and boundary cases |
| Preview, consent and fresh audit | Verified | 09:00 → 09:15 within 20 minutes. Entire payload equal except one start. Fresh report equal to candidate except permitted evaluation time |
| Partial results | Verified | Budget overrun and unknown cutoff retained. Unknown-only preview requires confirmation. No proposal for locked, exhausted or no target |
| Staleness and recovery | Verified | Permission and draft edits, older response released last, mode switch, replacement, deletion, duplicate clicks and manual retry with unchanged accepted payload |
| Resource controls | Verified | Five attempts, sixth 429, ordinary audit 200, Retry-After 60 then 1, explicit retry at 60,000 ms succeeded. Global 31st rejected and recovery checked using simulated peers |
| Credential independence and local privacy | Verified | No provider credentials, disabled extraction, sanitized request logs and no-store. No storage added |
| Accessibility and responsive UI | Partially verified | Chrome 320/390/768/1280 widths, native select type-ahead, Enter, focus, status text, ten repeated 100-character literal names |
| Cross-browser, devices, assistive technology and production capacity | Not verified | No WCAG or production claim |
| CPU isolation | Deferred | [Existing measurements](#protected-http-measurements) still apply. Per-process admission cannot preempt work |

The native select test uses type-ahead because ArrowDown alone left the original selection unchanged in local Chrome. Minor retry wording uses plural seconds even at one second. No runtime change.

## Ordered shortlist optimization

Call [optimize](../packages/engine/src/optimize.ts) with a [Shortlist](../packages/engine/src/shortlist.ts), one immutable Snapshot and "greedy" or "exhaustive". Version ordered-1 covers 1–8 same-day occurrences, fixed starts and original order. A visit is mandatory unless marked optional with integer priority 1–100. This keeps explicit positive preferences comparable and caps the sum at 700. Require at least one mandatory occurrence. Invalid input throws, including duplicate occurrence keys or arcs, unsupported dates, missing catalogue entries and malformed evidence. Use unresolved facts for unknown values.

**Route projection.** Unique occurrence keys identify nodes. Visit IDs address snapshot entries and may repeat. Separate IDs allow different assumptions for repeated places. Origin and destination may coincide. Each directed pair has at most one leg and an inclusive departure window. Missing edges block construction. A → C must be supplied to skip B in A → B → C. Reverse edges and summed legs cannot substitute. There is no explicit unavailable-edge state. Retained stops preserve duration, start and following break, even after the last visit. Removed stops lose their break and fee. Fixed extras persist. Only required legs are charged. Audit paths use subset positions, mapped to selected keys and zero-based original ordinals. The returned trip shares readonly input facts.

**Evidence.** Validate supplied facts up front, including unused alternatives. Check departure at origin and each projected completion range plus its break against the selected journey window. Incomplete coverage or an unknown departure withholds a conclusion. Missing cost differs from zero. Honor audit conflicts and preserve uncertain results separately. Only meets_checked with complete cost and return bounds enters ranking. The optimizer never repairs a conflict, fills evidence gaps or relaxes a cap.

**Search.** Greedy tests mandatory visits first, then tries each optional once by descending priority and original position. Keep an addition only on a checked pass. Continue after a blocked or conflicting base. Two additions can jointly restore connectivity even when neither succeeds alone. Exhaustive visits every optional bit mask with no pruning. Compare feasible choices by higher priority sum, lower upper expense in paise, earlier upper return in epoch minutes, then lexicographically earlier original ordinals. No weighted trade against constraints.

**Accounting.** For k optional visits, theoretical = 2^k. Generated counts distinct trials. For greedy and exhaustive, complete means generated equals theoretical. Missing counts blocked subsets once regardless of missing edge count. Constructed = generated − missing. Audits count invocations, including invalid dated projections rejected by VisitDateError. Constructed = feasible + infeasible + uncertain + invalid. EvidenceLimited flags encountered missing or uncertain trials only. Invalid also blocks proof. Greedy returns best_known or greedy_miss, even if coverage happens to be complete. Exhaustive returns proven_optimum or proven_infeasible only when all trials are decisive. Otherwise return best_known or none_found. No proof extends beyond these inputs, order, timing, evidence and rules.

**Cost.** With n visits, E edges and A the cost of one audit, graph setup takes O(n + E) for bounded evidence. Greedy sorts in O(k log k) and runs k + 1 trials. Exhaustive runs 2^k. Each trial costs O(n + A) or less when blocked. Returned traces retain feasible audits and selected keys, so output memory grows with the number of trials. Eight visits cap exhaustive work at 128, preserving a reference independent of pruning.

### Local selection measurements

Apple M4 macOS arm64, Node 24.24.0, 17 December 2026. [Synthetic benchmark](../packages/engine/test/optimize.benchmark.ts), 20 warmups then 200 timed calls per algorithm per case, including validation. Median and nearest-rank p95 in ms. Cells show generated / audits / feasible, then objective (priority, rupees, minutes after 09:00), then median / p95.

| Case | Greedy | Exhaustive |
|---|---|---|
| Mandatory | 1/1/1 · 0,0,25 · .0132/.0255 | 1/1/1 · 0,0,25 · .0112/.0299 |
| Pair | 2/2/2 · 10,900,85 · .0206/.0313 | 2/2/2 · 10,900,85 · .0201/.0335 |
| Four fit | 4/4/4 · 24,1900,205 · .0452/.0812 | 8/8/8 · 24,1900,205 · .0769/.1257 |
| Counterexample | 4/4/2 · 10,900,85 · .0398/.0722 | 8/8/5 · 14,1000,205 · .0794/.1464 |
| Missing anchor → B | 4/4/2 · 10,900,85 · .0379/.0525 | 8/6/3 · 10,900,85 · .0547/.0917 |
| Deadline | 4/4/0 · none · .0355/.0541 | 8/8/0 · none · .0741/.1162 |

Greedy covers all subsets only for the first two cases. Exhaustive coverage is complete throughout. The missing edge blocks two subsets, preventing proof. The deadline case proves bounded infeasibility only with exhaustive evaluation. Other exhaustive optima are conclusive under the synthetic assumptions. Local timings do not establish deployment capacity.

The free anchor and explicit five-minute free legs leave ₹1,000. Greedy keeps A (₹900, 10), then rejects A+B and A+C at ₹1,400 each. Exhaustive also tests B+C (₹500 and 7 each), retaining 14. [Independent checks](../packages/engine/test/optimize.property.test.ts) use 200 seeded small cases with recursive enumeration and arithmetic for complete synthetic costs, priority and fixed spaced times. They check ranking, order, mandatory inclusion, replay and immutability. [Scenario tests](../packages/engine/test/optimize.test.ts) cover ranges, restrictions, missing evidence and asymmetric journeys. These checks do not prove arbitrary routing or real-world data accuracy.

```sh
nvm use
node_modules/.bin/tsc -p packages/engine/tsconfig.test.json --rootDir packages/engine --noEmit false --noEmitOnError --outDir dist/ordered81
node dist/ordered81/test/optimize.benchmark.js
```

## Bounded backtracking

Use `optimize(input, snapshot, "bounded", {nodeLimit: 15})`. The limit is a required integer 1–255. Existing three-argument greedy and exhaustive calls remain available. [Traversal](../packages/engine/src/bounded.ts) starts without a seed. Decide optional visits by descending priority, original position on ties, include before exclude. Masks still denote original positions. [Selection](../packages/engine/src/optimize.ts) constructs trips only at completed leaves. The first feasible result and each later lexicographic improvement count once.

With k optional occurrences there are 2^k subsets and 2^(k+1) − 1 nodes at depth up to k. Entering any node costs one, including the root, evaluated leaf or pruned root. A leaf uses no extra node for its audit. A pruned root excludes 2^(k − depth) subsets without entering descendants. At the limit, stop before the next entry. Exhaustion requires unaccounted subsets, so completing on the last allowed node is valid.

- tree.visited = internal decisions expanded + evaluated leaves + pruned roots.
- search.theoretical = leaves + prunedSubsets + unvisitedSubsets. The last term is budget-limited work.
- search.generated = leaves = missing + constructed. Constructed = audits = feasible + infeasible + uncertain + invalid. Only evaluated leaves appear in trials.

All optional priorities are positive. Including every undecided occurrence maximizes possible additional priority before constraints. Prune only if retained plus remaining is strictly below the incumbent priority. An illustrative 8 + 4 + 5 = 17 cannot beat 20. At equality, cost, return or original order may still improve. The equal-priority fixture explores B (10) before A+C (5+5). No shortcut, deadline, cost or other feasibility-based pruning. A blocked direct journey may become evaluable via two intermediate visits.

Proof requires completed coverage and no evaluated missing, uncertain or invalid trials. Dominated subsets cannot win even with perfect evidence. Their evidence is unverified and excluded from classification counts. Thus bounded can prove the same winning selection where exhaustive explicitly encountered a dominated gap and conservatively withheld proof. A cutoff returns best_known or none_found regardless of incumbent quality. A complete, conclusive search with no feasible result proves infeasibility only in this fixed domain.

After input indexing and O(k log k) sorting, work is O(visited + leaves × (n + audit cost)). Worst case visits the full binary tree. Stack depth is O(k), plus existing leaf traces. No wall-clock cutoff. [Scenario tests](../packages/engine/test/bounded.test.ts) cover strict ties, limits and non-monotonic routes. [Independent arithmetic](../packages/engine/test/optimize.property.test.ts) checks 200 cases (seed 8101) and directly sums each omitted subset to verify strict dominance. [Evidence cases](../packages/engine/test/bounded.property.test.ts) check 100 inputs (seed 8202) at all 15 budgets against exhaustive trials, including repeatability and audit replay.

### Three-strategy measurements

17 December 2026, Apple M4 macOS arm64, Node 24.24.0. Same [benchmark](../packages/engine/test/optimize.benchmark.ts) and commands as above with output folder `dist/ordered82`. Each cell gives generated/audits, priority/upper rupees/latest minutes after 09:00, median/p95 ms. 20 warmups and 200 samples per row and strategy. Bounded uses 15 nodes unless specified. Final column gives visited/pruned subsets/budget-unvisited subsets.

| Fixture | Greedy | Exhaustive | Bounded | Tree |
|---|---|---|---|---|
| Anchor | 1/1 · 0/0/25 · .0133/.0258 | 1/1 · 0/0/25 · .0113/.0279 | 1/1 · 0/0/25 · .0083/.0123 | 1/0/0 |
| Pair | 2/2 · 10/900/85 · .0197/.0240 | 2/2 · 10/900/85 · .0198/.0337 | 1/1 · 10/900/85 · .0116/.0185 | 3/1/0 |
| All fit | 4/4 · 24/1900/205 · .0428/.0805 | 8/8 · 24/1900/205 · .0733/.1185 | 1/1 · 24/1900/205 · .0175/.0255 | 7/7/0 |
| Counterexample | 4/4 · 10/900/85 · .0421/.0851 | 8/8 · 14/1000/205 · .0775/.1245 | 5/5 · 14/1000/205 · .0537/.0860 | 13/3/0 |
| Tie | 4/4 · 10/1000/205 · .0363/.0517 | 8/8 · 10/1000/205 · .0708/.1002 | 5/5 · 10/1000/205 · .0509/.0792 | 13/3/0 |
| Missing | 4/4 · 10/900/85 · .0517/.2335 | 8/6 · 10/900/85 · .0551/.1033 | 5/4 · 10/900/85 · .0416/.0505 | 13/3/0 |
| Deadline | 4/4 · none · .0331/.0496 | 8/8 · none · .0694/.1087 | 8/8 · none · .0687/.0988 | 15/0/0 |
| Counterexample, 7 nodes | same | same | 3/3 · none · .0333/.0517 | 7/0/5 |
| Counterexample, 8 nodes | same | same | 4/4 · 10/900/85 · .0420/.0527 | 8/0/4 |

Greedy returns best_known except deadline (greedy_miss). Exhaustive and full-budget bounded return proven_optimum except missing (best_known) and deadline (proven_infeasible). Restricted runs return none_found then best_known. Only bounded uses decision nodes. All exhaustive and full-budget bounded traversals completed. Greedy covers all subsets for anchor and pair only. Small local samples cannot establish larger-domain throughput or a universal speedup.

## Eight-visit validation

Task 8.3 raises only the engine limits. Each additional optional occurrence doubles the choices. Seven optional visits yield 128 leaves plus 127 internal decisions. Without a feasible incumbent there is no pruning. Missing direct legs or expensive returns can be replaced by adding stops, so partial infeasibility cannot safely cut a branch.

For n occurrences the validated list accepts 0 through n(n+1) unique journeys. Eight allow 8 outbound, 8 return and 56 directed inter-visit entries (72 total). Only 28 inter-visit directions follow the order, giving 44 possible forward legs before mandatory restrictions. Each new visit can connect to every earlier one. Never require all pairs. In the sparse chain regression all nine consecutive legs are necessary together. Greedy misses, exhaustive encounters 127 gaps, bounded proves the all-in winner after one audit and seven dominated roots.

[Scaling tests](../packages/engine/test/scaling.test.ts) and [independent checks](../packages/engine/test/scaling.property.test.ts) add 40 inputs per size 5–8, seeds 8305–8308. Include-first enumeration prices each route and checks fixed starts arithmetically. Compare all three strategies, one sampled smaller limit and 255, replay incumbents, check input stability and sum priorities for every omission after full coverage. Earlier seeds remain unchanged.

### Local scaling results

17 December 2026 · Apple M4 macOS arm64 · Node 24.24.0. [Synthetic benchmark](../packages/engine/test/scaling.benchmark.ts) runs 20 warmups then 100 timed calls per row, including validation through result creation. Timings in ms, median / nearest-rank p95 / max. Reproduce all 104 rows from root, including individual limits, counts, objectives and serialized bytes, under ignored output outside test discovery.

```sh
nvm use
node_modules/.bin/tsc -p packages/engine/tsconfig.test.json --rootDir packages/engine --noEmit false --noEmitOnError --outDir dist/ordered83 &&
node dist/ordered83/test/scaling.benchmark.js > dist/ordered83/measurements.txt
```

Eight visits, bounded limit 255. All completed, zero unvisited or invalid. Constructed equals audits. Counts show feasible / infeasible / missing / uncertain. Objective gives priority / upper paise / latest minutes after 09:00. Greedy and exhaustive columns give comparative median ms.

| Case | Nodes / leaves / audits / pruned subsets | Counts | Objective | Status | Bounded ms | Greedy / exhaustive |
|---|---|---|---|---|---|---|
| All fit | 15/1/1/127 | 1/0/0/0 | 28/190000/445 | proven_optimum | .0310/.0335/.0505 | .1057/1.4864 |
| Zero cap | 233/113/113/15 | 1/112/0/0 | 4/0/445 | proven_optimum | 1.2889/1.3516/1.4826 | .0749/1.4200 |
| Deadline +85 | 205/90/90/38 | 1/89/0/0 | 10/90000/85 | proven_optimum | 1.0890/1.3801/1.8404 | .0728/1.4116 |
| ₹1,000 cap | 119/50/50/78 | 2/48/0/0 | 18/100000/445 | proven_optimum | .6417/.6888/.7188 | .0855/1.4346 |
| Tie | 255/127/127/1 | 7/120/0/0 | 1/45000/445 | proven_optimum | 1.4109/1.4810/1.5470 | .0730/1.4136 |
| Missing anchor → B | 141/65/49/63 | 1/48/16/0 | 14/90000/445 | best_known | .6280/.6720/.7322 | .0856/1.0891 |
| Unknown extras | 255/128/128/0 | 0/0/0/128 | — | none_found | 1.3919/1.4511/1.5006 | .0611/1.3863 |
| Deadline +24 | 255/128/128/0 | 0/128/0/0 | — | proven_infeasible | 1.4086/1.4589/1.5150 | .0616/1.4143 |

**Budget recommendation.** Explicit 255 for a future eight-visit preview. At limits 15/31/63/127/255, the impossible case used 5/14/30/63/128 audits with medians .0912/.2113/.4041/.7692/1.4086 ms. Only 255 proved infeasibility. The first three budgets found only the all-fit winner across the eight scenarios. At 127 the zero cap, +85 deadline and tie still had no incumbent. In the ₹1,000 case greedy kept 14. Bounded found 14 at 102 nodes, 18 at 113 and proved 18 at 119. The full allowance preserves quality without charging unused nodes. Synchronous calls can still queue on the event loop. Local synthetic timings establish no production capacity.

**Retention.** Trials / UTF-8 JSON bytes measured outside timing. Each feasible trial holds a full selection and audit. Other trials hold compact diagnostics.

| Visits / optional / subsets / nodes | Fit exhaustive | Fit bounded | Impossible bounded | Unknown bounded |
|---|---|---|---|---|
| 4/3/8/15 | 8/73672 | 1/22562 | 8/972 | 8/1092 |
| 6/5/32/63 | 32/334407 | 1/31221 | 32/2355 | 32/2859 |
| 8/7/128/255 | 128/1572713 | 1/39881 | 128/8253 | 128/10293 |

JSON repeats shared facts and the recommendation, and excludes runtime object overhead. These are size proxies only. Trace space can grow with subsets times per-route detail even though recursion depth grows linearly. Preserve diagnostic records for independent comparisons at this ceiling. Avoid transporting or caching full traces. Actual heap peaks, concurrent load and larger evidence payloads remain unmeasured.

## Guest optimization service

[Service](../apps/api/src/audits/optimization.ts) · [contract](API.md#guest-optimization-preview) · [replay tests](../apps/api/test/optimization.test.ts)

1. Parse and detach the guest request. Sort preferences and alternatives by original occurrence position. Preserve stop, original leg and interval order. [Canonical SHA-256](../apps/api/src/audits/revision.ts) binds the normalized input plus guest, audit and optimization versions, strategy and explicit node limit. The optimization-v1 namespace separates repair bindings. Evaluation time stays outside identity. A fingerprint gives no authorization and cannot detect an unseen edit. Future clients must invalidate previews on edits and compare current submitted assumptions.
2. Prepare the frozen guest trip and single snapshot once. Convert each original leg position to ordered occurrence endpoints before selection. Assign unused internal anchor IDs. Share money, duration and timestamp normalization. For each run of k consecutive optional visits, each nonempty contiguous skipped interval supplies one possible shortcut, k(k+1)/2. At most 28 shortcuts plus nine originals equals 37 edges, below 44 unrestricted forward or 72 engine entries.
3. Run bounded optimization with 255 nodes. The engine checks each projected departure range including the retained break. If B is optional and the full A–B–C trip exceeds budget, dropping B needs A→C. Missing blocks construction, insufficient coverage withholds a conclusion, and a covered shortcut allows ordinary constraint evaluation. A checked all-in winner can dominate a missing shortcut without trying it.
4. Project by exact normalized leg object identity to preserve original or alternative source. Validate one compact change description and the selected audit using the selected trip for evidence positions. No duplicated names, trace or map. Tests round-trip the preview, reconstruct the ordinary guest request and independently audit it. The original request remains unchanged.

### Service measurements

17 December 2026 · Node 24.24.0 · Apple M4 macOS arm64. [Benchmark](../apps/api/test/optimization.benchmark.ts) uses 20 warmups and 100 samples per function. Median / nearest-rank p95 ms. Independent samples need not sum. Total includes strict input through response validation. Bytes are separate compact UTF-8 JSON measurements for request / preview / bounded internal result. No HTTP, heap or production capacity measurement.

| Case | Nodes / audits | Bind incl. validation | Prepare | Engine | Project | Total | Bytes |
|---|---|---|---|---|---|---|---|
| One | 1/1 | .031/.038 | .008/.014 | .019/.031 | .031/.045 | .077/.149 | 685/4309/12800 |
| Four | 7/1 | .062/.077 | .022/.035 | .032/.048 | .061/.077 | .171/.290 | 2600/11458/36248 |
| Eight fit | 15/1 | .160/.202 | .051/.090 | .051/.069 | .096/.110 | .341/.550 | 7018/20995/67514 |
| Eight tie | 255/127 | .136/.198 | .050/.059 | 2.068/2.219 | .036/.039 | 2.512/5.338 | 7060/6768/91069 |
| Tie, one gap | 255/95 | .128/.152 | .049/.055 | 1.621/1.764 | .035/.041 | 1.818/2.043 | 6927/6793/81718 |
| Unknown extras | 255/128 | .129/.137 | .050/.053 | 2.042/2.236 | .006/.006 | 2.181/2.405 | 7017/502/12533 |
| Impossible | 255/128 | .131/.140 | .050/.056 | 2.014/2.125 | .003/.004 | 2.207/2.396 | 7018/510/10493 |
| 28 gaps | 255/1 | .060/.066 | .026/.026 | .121/.128 | .019/.022 | .235/.262 | 3288/1402/15466 |

Wide eight-stop requests with 64-character IDs, all 28 alternatives and maximal numeric widths measured 14,262 bytes with 100 three-byte characters per name and 16,662 with escaped lone surrogate units. These stress compact JSON. Arbitrary whitespace and alternative encodings can grow further. Propose a separate 24 KiB request limit for testing. Keep existing audit and repair caps. The full selected audit drives successful response size. Synchronous CPU cost still needs admission tests.

```sh
nvm use
npm run build -w @travelfit/contracts
node_modules/.bin/tsc -p apps/api/tsconfig.json --rootDir . --noEmit false --noEmitOnError --outDir dist/optimization84
node dist/optimization84/apps/api/test/optimization.benchmark.js
```

## Optimization HTTP measurements

[Controller](../apps/api/src/audits/optimization-controller.ts) and repair each instantiate the [shared preview handler](../apps/api/src/audits/preview-handler.ts). The route guard tags the operation before selecting a parser. Schema validation runs once before global admission. Elapsed checks around the synchronous service suppress late success. A timer cannot interrupt JavaScript already running. No extra queue or concurrency promise. [HTTP tests](../apps/api/test/optimization-http.test.ts) accepted 14,262 multilingual and 16,662 escaped compact bytes, exactly 24,576 padded bytes and rejected 24,577 by header and streamed count. Controlled clocks verified same-instance recovery at 60 seconds and independent quotas.

[Benchmark](../apps/api/test/optimization-http.benchmark.ts), 19 December 2026, Node 24.24.0, Apple M4 macOS arm64. One warmup per payload, then separate app per scenario with active quotas. Same-process loopback, fresh sockets, simulated peer addresses on server sockets only. Latency through body receipt in ms, median / nearest-rank p95 / max. Gap is the largest interval between 1 ms timer callbacks including run edges. Client work and runtime pauses also affect it.

| Sequential, six peers | Nodes / candidate audits | Request / response bytes | HTTP ms | Gap ms |
|---|---|---|---|---|
| Guest audit | — | 1109/8136 | .40/.63/1.00 | 1.20 |
| Four-stop repair | —/120 | 1563/22091 | 4.94/6.91/8.23 | 6.04 |
| One | 1/1 | 685/4309 | .36/.50/1.04 | 1.17 |
| Four | 7/1 | 2600/11458 | .51/.85/1.03 | 1.54 |
| Eight fit | 15/1 | 7018/20995 | .74/1.12/1.15 | 1.63 |
| Eight tie | 255/127 | 7060/6768 | 2.92/3.25/3.48 | 3.33 |
| Impossible | 255/128 | 7018/510 | 2.76/3.65/6.00 | 4.59 |
| Competitive gap | 255/95 | 6927/6793 | 2.29/2.80/3.01 | 2.93 |
| Escaped wide | 255/128 | 16662/561 | 2.25/2.85/2.85 | 2.57 |

Each sequential or concurrent operation below and above completed 30/30 with HTTP 200, except bursts. All admitted searches completed. Mixed tests alternate operations with 17 simulated peers. Baselines use six. Concurrency four throughout this table. Payloads and search counts as above.

| Workload | Audit ms | Repair ms | Eight tie ms | Gap ms |
|---|---|---|---|---|
| Audit only | 1.07/1.65/1.94 | — | — | 1.17 |
| Repair only | — | 18.17/22.13/22.34 | — | 9.39 |
| Audit + tie | 5.98/10.09/10.34 | — | 5.97/10.03/10.37 | 4.67 |
| All three | 7.93/12.16/14.26 | 12.06/14.60/15.18 | 10.05/11.48/11.63 | 7.23 |

One peer, 12 concurrent tie requests, five 200 (10.36/19.44/19.44), seven 429 (20.38/20.71/20.71), gap 4.75. Eight peers, 40 requests at concurrency ten, 30 returned 200 (28.50/31.28/31.34), ten 429 (10.90/22.27/22.27), gap 3.62. Rejections were 122 bytes with zero searches. Keep initial limits given observable audit contention and bounded bursts. Lower mixed repair latency reflects a different mix of work. Neither distributed admission nor production capacity was tested.

```sh
nvm use
npm run build -w @travelfit/api
node_modules/.bin/tsc -p apps/api/tsconfig.json --rootDir . --noEmit false --noEmitOnError --outDir dist/optimization85
node dist/optimization85/apps/api/test/optimization-http.benchmark.js
```

## Guest optimization workflow

[Panel](../apps/web/src/Optimization.tsx) · [Reconstruction](../apps/web/src/optimizationState.ts) · [Editor transitions](../apps/web/src/editorState.ts) · [Example](API.md#browser-optimization-and-acceptance)

- A current custom report opens settings. Priorities follow stable occurrence IDs. The existing ordered journey keys bind original windows. Date or journey changes invalidate affected confirmations. Shortcuts use directed occurrence pairs and reset when the route changes. The coverage helper also surfaces relevant alternatives before search. Defaults are mandatory and unknown. Input changes discard the active preview.
- Settings → pending → qualified result or error. Hold one request controller, generation, editor revision and serialized validated submission. The server revision travels with the preview. Locally compare the submitted inputs and current ticket instead of reimplementing the server fingerprint. Cancellation, dismissal, hiding and edits invalidate work. No automatic retry.
- Acceptance stages selected stops in original order, validates mandatory membership, omitted IDs, priorities, limits, times and exact supplied edge data, then reconstructs the ordinary request. Keep dated windows and source on each local journey. Validate both the preview and fresh audit. For outbound use the trip departure. Otherwise add the retained break to both projected completion bounds and require full inclusive coverage. Unknown or uncovered departures require reconfirmation.
- Only commit a current checked replay matching the preview except for assessment time. Replace draft and report together and increment revision. Otherwise keep the current editor untouched. Subsequent edits revoke the optimization badge. Ordinary audits filter unsupported inputs before submission as described in the current revision boundary.
- [Unit tests](../apps/web/test/optimization.test.ts) and [Chrome workflows](../apps/web/test/optimization.spec.ts) use fictional trips. Browser sessions isolate quotas. Real desktop and 375px Chrome previews and fresh audits exercise the endpoint. Controlled service responses cover additional statuses, changed projections, delays and errors. Run `TRAVELFIT_REVIEW=tmp/workflow-review86 npm run browser -w @travelfit/web` for ignored screenshots under apps/web/tmp. Chrome viewport checks do not establish physical-device or assistive technology coverage.

## Optimization acceptance

19 December 2026 · [Reproduction](API.md#browser-optimization-and-acceptance). All trips fictional.

**Ordinary local development API, built React, desktop Chrome, no interception.** With an empty catalogue and provider keys unset, the four-stop conflict became `none_found` until the requested directed shortcut was supplied. Then `proven_optimum` retained v1/v3/v4, ₹200–300 extras and a return of 18:15–18:45. Known cost changed from ₹1,375–1,475 to ₹1,150–1,250. Dismissal preserved the draft. Explicit acceptance replayed the selection through the guest auditor. Switching modes retained it. A five-minute repair exceeded the confirmed window. The preview now warns before applying it and the report still needs confirmation. Changing the shortcut to ₹10 yielded ₹1,160–1,260 with the warning intact.

Same process and client, five 200s then 429 with 59 seconds indicated. Audit and repair remained available. No automatic retry. Manual retry after 59.265 s returned 200 and the same revision. Counted HTTP integration tests verify rejection before service execution. Local logs contained only operation, status, elapsedMs and requestId across 33 envelopes. No external traffic or JS errors observed. Browser storage and cookies empty, reload cleared the draft.

**Independent checks.** Three identically named occurrences and distinct directed fares gave ₹60 + ₹4 + ₹0 + ₹7 + ₹1–3 = ₹72–74. Equal 10:50 returns chose earlier ordinals. A minute changed the winner, one paise outweighed an earlier return, and higher priority outranked time. Each reconstructed audit matched. Nine and ten stops remain audit-only for optimization purposes.

**Chrome suite.** Isolated real test API for desktop and 375px flows. Controlled previews and failures cover additional statuses, 320px repair, stale edits, duplicate actions, invalid or unavailable responses and failed replay. A rapid close/reopen regression initially reproduced a late result. Immediate cancellation fixed it. Ran browser servers sequentially after a Vite lock collision. Keyboard focus visible, validation linked to priority, comparison announced and 320px layout checked for overflow. Manual windows still require traveller knowledge. No screen reader, physical device, non-Chromium or traveller comprehension claim. Ignored apps/web/tmp/acceptance87 contains dev-* for ordinary runs and separate suite images.

**Interview summary.** Stable IDs preserve repeats and order. For k optional stops, at most 2^k subsets and 2^(k+1) − 1 nodes (128 and 255 here). Depth-first traversal needs O(k) stack beyond input, working data and retained results. Worst-case candidate work is O(2^k × (n + audit cost)) after setup. Prune strictly lower priority bounds only. Equal bounds still compete on upper cost, latest return and original positions. Conclusive coverage gives proven_optimum or proven_infeasible. Incomplete search or unresolved relevant evidence gives best_known with a checked candidate or none_found without one. Guarantees cover supplied fixed times and directed journeys only. [Local HTTP measurements](#optimization-http-measurements) support retaining current limits. Synchronous CPU contention remains a deployment risk.

## Two-place reference selection

[Repository](../apps/api/src/references/repository.ts) validates the regional point bounds before binding longitude, latitude twice. ST_MakePoint takes x then y. ST_SetSRID labels the existing WGS84 degrees. Casting to geography gives spheroidal metres. One symmetric distance suffices because each point has exactly one other neighbour. Round only for the response. No fallback to invented distances on query failure.

[Selector](../apps/web/src/References.tsx) mounts on explicit browse in a non-illustrative custom draft below the ten-visit limit. Unmount aborts pending reads and late results cannot write to a new panel. Adding goes through the normal draft edit path, allocates a fresh occurrence and invalidates the prior report and affected journeys. Renaming drops the local citation. Explicit guest request projection excludes reference metadata. Keyboard and failure regressions live in [browser tests](../apps/web/test/references.spec.ts). Manual entry remains available if discovery fails.

## Task 9.3 · Reference assistance

[Assistance](../apps/web/src/Assistance.tsx) derives missing fields from the current successful guest draft. Include only reference visits and adjacent directed journeys, each once. Use the editor’s indexed data-field keys and existing review callback to open collapsed controls, focus and scroll without writing to the draft. Suppress irrelevant cutoff fields for a closed date. Zero costs and explicit absent restrictions are supplied values. Official URLs are fixed by reference ID. Renaming drops the guide. All original audit findings remain available.

[Chrome tests](../apps/web/test/references.spec.ts) cover repeated names, guidance, manual fallback, partial edits, zero, absent restrictions and uncertain repair/optimization. Run geographic tests in an independent server session to preserve normal quotas. [Measured navigation](FEASIBILITY.md#reduce-manual-effort).

## Direct estimate entry

Task 9.4 · 19 December 2026. [Shared fields](../apps/web/src/Fields.tsx) retain input strings until [validation](../apps/web/src/validate.ts). The low input keeps its data-field key across modes for report navigation. Blank single or two blank bounds represent unknown. A partial range blocks submission. A supplied maximum stays in memory while excluded in single mode. The hint and Restore range expose it. A guest stay is optional with a one-minute minimum when supplied. Catalogue stays still offer catalogue evidence. [Wire semantics](API.md#direct-estimate-entry).

Journey edits replace only that leg, dropping its previous confirmation. Existing revision checks reject obsolete responses. A shortcut time or cost edit clears its own window. Reconfirm before preview. Repeated names never share inputs by name.

### Chrome comparison

Ordinary development API and built React, 1366×900 and 320×900. Load the illustrative example and reset all five legs by temporarily changing each name then restoring it. Exclude identical setup. Enter minutes 120, 25, 15, 20, 120 and INR fares 400, 100, 100, 100, 400 in order, then check once. Leave the ₹200–300 additional expense range intact. Both widths returned identical leg payloads and the expected trip conflict before and after.

| Per run | 01848c1 | Task 9.4 |
|---|---:|---:|
| Mode choices (one automation selection each) | 10 | 0 |
| Input focus clicks | 10 | 10 |
| Submit button activations | 1 | 1 |
| Typed characters | 27 | 27 |
| Total | 48 | 38 |
| Visible journey section controls, blank → completed | 13 → 23 | 23 → 23 |
| Visible editor controls, completed before submit | 70 | 66 |

Counts include visible input, select and button elements. Optional range buttons add visible controls upfront. No scrolling, user timing, physical-device or satisfaction claims. Local screenshots under apps/web/tmp/review94.

### Production composition · Task 9.6

[Configuration and guards](../apps/api/src/production.ts) validate explicit hosted inputs and snapshot index plus two regular fingerprinted assets before connecting. No dynamic filesystem paths. A changed Vite chunk layout requires reviewing the allowlist. [Preview](../apps/api/src/preview.ts) injects the ingress guard ahead of admission and serves assets after API handling. Existing request deadlines and signal drain apply. Local entry stays separate.

[Hosted reader](../apps/api/src/catalogue/hosted.ts) supplies a pg pool to the existing query layer. Each new session checks TLS, identities, read-only mode, memberships, ownership, effective table and column privileges, ledger denial, active RLS and a PostGIS calculation. The exact eight-table check deliberately requires review for schema changes. Existing sessions require draining on grants changes. See [local evidence and gates](DEPLOYMENT.md).

**Historical Stage A finding.** Neon quota suspension can return SQLSTATE 53000 during startup. The current transient allowlist includes 53300, a different code. Test quota exhaustion offline before release and review guest availability separately from credential or identity failure. No behaviour changed.

20 December 2026 · SQLSTATE 53000 joins the temporary startup allowlist. No immediate retry. Database access still requires session validation. [PG18 first-install review](../db/preview/README.md).
Console migration uses neondb_owner session and NOLOGIN migrator current role. Embedded SHA-256 checked again inside PostgreSQL. Runtime TLS unchanged.

### Directed journey coverage

Task 10.1 · [journeyCoverage](../packages/contracts/src/index.ts) parses the existing guest optimization request and returns a detached inventory of potential shortcuts in path order. For each origin or stop, advance over consecutive optional occurrences. Emit the next endpoint after each omission and stop at a mandatory barrier. Each emitted pair can occur by omitting exactly that run. Every eligible shortcut must omit such a run. Original adjacent legs are already present in the request.

Missing means no directed record. Incomplete means null duration or fare. Supplied means both ranges are present, including zero. Preserve exact dated intervals. A supplied shortcut can still be inapplicable after projecting departure and break bounds. The engine alone decides feasibility and proof status. No wire changes.

For n stops, m submitted shortcuts and k returned pairs, the scan with ID and edge maps takes expected O(n+m+k) time and space, k ≤ 28. Existing validation can additionally scan n stops per submitted shortcut. [Tests](../packages/contracts/test/coverage.test.ts) compare against retained subsets across all valid eight-stop masks.

### Proactive shortcut estimates

[Submission](../apps/web/src/optimizationState.ts) feeds validated options to journeyCoverage. If a shortcut draft is invalid, leave that row out of the display calculation only and count the open draft as incomplete. Only the original full validation can authorize a request. No substitute timestamps or amounts. Missing journeys and valid windows with unknown fare or duration permit preview. Invalid input requires correction or removing that shortcut.

[Optimizer](../apps/web/src/Optimization.tsx) derives counts on edit, lists three missing connections ordered by fewest skipped visits then path order, and places the rest in a disclosure. Keyboard focus moves to the first estimate on addition and the summary on removal. Existing estimate controls reset departure windows on change. After preview show only server-encountered gaps. Acceptance still checks revision, generation, request body, departure coverage and fresh audit.

### Fixed-slot sequencing baseline

[sequence](../packages/engine/src/sequence.ts) accepts a validated single-day shortlist of 1–4 mandatory occurrences, a snapshot and directed grants `[occurrenceKey, originalSlotOwnerKey]`. Staying is implicit. Unknown, duplicate and self grants are rejected. No grants locks every visit. For example, swapping A and B requires both [A,B] and [B,A]. No grant moves a third locked visit. A cycle requires every move to be authorized.

Depth-first enumeration fills slots in input order with unused permitted occurrences in original ordinal order. Each complete assignment appears once. Slot starts stay fixed. The occurrence keeps its key, site evidence, duration and break. Each trial looks up every directed edge including outbound and return. Missing edges are reported before construction. The ordered optimizer's evaluator audits each constructed trip and checks the full projected departure interval after breaks. An uncovered window cannot establish a conflict.

All priorities are equal. Compare feasible trials by lower maximum cost, earlier latest return, then lexicographic original ordinals. A feasible result may still have evidence gaps elsewhere. Only conflicts in every eligible trial prove infeasibility. Otherwise no recommendation means `none_found`. Inspect trial statuses for missing edges, uncertainty or invalid dates. No wider optimality claim.

At most 4! = 24 leaves and 20 directed edges. For n visits with bounded evidence, a conservative time bound is O(n² · n!) including linear membership scans at each branch. Space is O(n²) for indexed inputs and search plus O(n · n!) for retained trials and audits. [Tests](../packages/engine/test/sequence.test.ts) define the small exhaustive reference for 10.5. A future bounded run should match it on completion and disclose exhaustion separately. No optional selection, time shifts, routing, HTTP or UI integration.

### Bounded visit sequencing

[boundedSequence](../packages/engine/src/bounded-sequence.ts) takes the same shortlist, snapshot and directed slot grants as the reference, plus an explicit `{nodeLimit}` from 1 to 109601. Accept 1–8 mandatory occurrences. No optional selection, start-time shifts, inferred journeys, cross-day schedules, API or UI. The [reference](../packages/engine/src/sequence.ts) retains its independent four-stop enumeration. Shared preparation handles validation and fixed-slot construction. Both reuse the existing evaluator and comparator.

1. Count permission-compatible completions by used-occurrence bit mask. Its bit count fixes the next slot. Sum over unused authorized occupants. A full assignment contributes one. A zero count proves no legal completion and safely prunes that prefix. Different prefix orders may share a mask but have different legs and costs. Only the permission count is memoized.
2. Traverse slots in original occurrence order, charging one node per entered prefix including root, pruned roots and leaves. Evaluate each eligible leaf separately. Missing edges prevent construction. Every constructed trip gets a fresh audit and full departure-window checks. Retain only the best checked selection by upper cost, upper return, then original ordinals.
3. `eligible = evaluated + unvisited`. `audits = evaluated - missing`. Completion requires zero unvisited orders, even if the node limit was reached exactly. Evidence limitation describes evaluated orders only. Unfinished search, missing edges, uncertainty or invalid dates restrict results to best_known or none_found. Otherwise proven_optimum or proven_infeasible applies only to the supplied fixed slots, permissions and evidence.

Counting costs O(n · 2^n) outside the node budget. For V visited nodes and A audits, search costs O(nV + A · audit cost). Worst case V = sum of n!/(n−k)! for k from 0 to n. Space O(2^n + n²) with bounded evidence, including journey index, recursion and incumbent. No wall-clock timeout or cost-based pruning. Fully movable inputs still grow factorially.

#### Local sequencing measurements

20 December 2026 · Node 24.24.0 · Apple M4 macOS arm64. [Synthetic benchmark](../packages/engine/test/sequence.benchmark.ts), all directed journeys five minutes and free, all orders tied. One warmup per row, 21 measured calls except five for full eight. Median / maximum ms including validation. Local engine timings only.

| Case | Visited / pruned roots | Audits / eligible | Complete | ms |
|---|---|---|---|---|
| 4 reference | — / 0 | 24 / 24 | yes | 0.436 / 0.960 |
| 4 bounded | 65 / 0 | 24 / 24 | yes | 0.361 / 0.521 |
| 8 adjacent grants | 141 / 20 | 34 / 34 | yes | 0.793 / 1.154 |
| 8 fully movable | 255 / 0 | 92 / 40320 | no | 1.889 / 2.418 |
| 8 fully movable | 2048 / 0 | 751 / 40320 | no | 13.979 / 15.636 |
| 8 fully movable | 109601 / 0 | 40320 / 40320 | yes | 708.493 / 714.097 |

Reproduce from the root. Node may report module detection for the emitted benchmark.

```sh
nvm use
node_modules/.bin/tsc -p packages/engine/tsconfig.test.json --rootDir packages/engine --noEmit false --noEmitOnError --outDir dist/sequence105 && node dist/sequence105/test/sequence.benchmark.js
```

### Guest sequencing integration

[Contract](../packages/contracts/src/index.ts) · POST `/api/v1/guest-sequences` accepts a guest itinerary with 1–8 mandatory occurrences, `permissions` (directed pairs of occurrence ID and original slot owner ID), `originalDepartures` and `alternatives`. Staying is implicit. For example `[["A","B"],["B","A"]]` permits exchanging A and B only. Reject repeated, unknown or self grants, irrelevant edges, optional preferences and client budgets. Existing selection requests retain their own route and schema.

[Coverage](../packages/contracts/src/index.ts) walks reachable prefixes, memoizing used mask and last occurrence. Record an edge only if some completing suffix exists. Include changed first/last legs and exclude original pairs. Up to 56 grants, 63 alternatives. O(n² · 2ⁿ) transitions and O(n · 2ⁿ) states. This identifies structural requirements before evidence checks. Missing legs allow preview. Blank duration or fare stays unknown. A supplied interval must cover actual departure after breaks.

[Service](../apps/api/src/audits/optimization.ts) binds sequence-v1 SHA-256 to canonical parsed input, sorted grants and alternatives, sequence-1, guest-1, audit version and the fixed 2048-node policy. Preserve original slot and leg order. Return the four bounded outcomes, search counts, encountered missing pairs, unknown input inventory, departure-window uncertainty and any checked recommendation. No per-trial audits on the wire. Proof applies only within granted fixed slots under supplied evidence.

[UI](../apps/web/src/Optimization.tsx) · Check a custom itinerary, open Optimize my trip and choose Reorder visits. Start locked. Expand visits to grant moves, confirm original windows and add applicable estimates. Preview compares both orders and expense and return bounds. Partial original totals cannot establish savings. Selection and sequencing keep separate alternative drafts. Sequence permissions reset on itinerary revision. Before display and acceptance, check slot grants, occurrence IDs, legs, windows and fixed starts. Bind the preview to local revision, generation and exact submitted body. Only a matching fresh guest audit (apart from asOf) can replace the draft. No combined selection, flexible slots, routing or overnight handling.

#### Local HTTP measurements

20 December 2026 · Node 24.24.0 · Apple M4 macOS arm64. [Benchmark](../apps/api/test/optimization-http.benchmark.ts) uses synthetic same-process loopback, fresh sockets, active quotas, one warmup per payload then ten sequential requests per row across two simulated peers. Median / maximum through body receipt. Timer gap includes client and runtime work.

| Fixture | Nodes | Orders examined / audited | Median / max ms | Largest 1 ms timer gap |
|---|---:|---:|---:|---:|
| 4 unrestricted | 65 | 24 / 24 | 1.57 / 2.61 | 1.83 ms |
| 8 unrestricted | 2048 | 751 / 751 | 23.12 / 26.23 | 25.67 ms |
| 8 original legs only | 2048 | 751 / 1 | 2.81 / 3.42 | 3.35 ms |

Both eight-visit runs left 39,569 orders unchecked. Six audits mixed with six dense searches at concurrency six returned HTTP 200 with audit median 60.59 ms and sequencing median 69.15 ms. Keep 2048 as a local cap. Synchronous work can delay unrelated requests. Verify contention on hosted CPU before public release. Node may report module detection for the emitted benchmark.

```sh
nvm use
npm run build -w @travelfit/contracts
node_modules/.bin/tsc -p apps/api/tsconfig.json --rootDir . --noEmit false --noEmitOnError --outDir dist/sequence106 && node dist/sequence106/apps/api/test/optimization-http.benchmark.js --sequence
```

### Multi-day temporal foundation

10.7A adds a [trip calendar](../packages/engine/src/domain/calendar.ts) and a separate [multi-day-1 schema](../packages/contracts/src/multi-day.ts). The 10.8A audit and 10.8C sequencing preview consume it. Existing single-day validation and audit rules stay in force.

- **Calendar.** Two or three consecutive Gregorian dates in Asia/Kolkata. The index in days is the zero-based offset. Derive it from local midnight boundaries, never from elapsed 24-hour blocks after departure. Require YYYY-MM-DDTHH:mm+05:30. Use existing nonnegative epoch minutes for arithmetic, from 1970-01-01T00:00Z through local year 9999. No host zone, implicit clock, inferred rollover or modulo-day duration. Point windows are valid. Reversed spans and instants outside the selected calendar are rejected.
- **Plan.** One to ten strictly ordered occurrences across the trip, unique IDs even for repeated names. Exactly n+1 dated directed legs from @origin to @return. The first leg sets departure on day zero. The deadline is on the final date. Each planned departure falls between adjacent commitments. Duration ranges use integer minutes (0–1440, minimum 1 for visits). Explicit dates are bounded, while calculated arrivals can overrun and must remain visible to a future auditor.
- **Evidence.** Parsed records and ranges are detached and recursively frozen. Null preserves unknowns. A zero range is known. Each visit has its own closure and hours. Opening belongs to the visit date, closing may extend into the following trip date. Cutoffs cannot exceed closing. “none” explicitly removes a limit. Leg departure windows are inclusive and cover the planned departure date or straddle one midnight touching that date. Checking actual projected departure bounds and next-day closures is deferred.
- **Nights and costs.** One entry per midnight in date order. Null means unresolved. A fixed stay spans adjacent dates with a unique ID, a start-inclusive, end-exclusive commitment and one cost range. An overnight journey references the existing directed leg and has no duplicate fare. Unknown duration or a range straddling midnight cannot confirm arrival. Daily caps and extras are keyed by date. The independent whole-trip cap applies to cumulative expenses. Money uses integer paise up to 100,000,000 per input. Zero is binding, null is unknown. D151 approves charging visits and stays on their start date, journeys on departure, extras on the declared date, each once. Do not infer daily caps from the trip cap.

**Examples.** 2026-12-31 23:40 → 2027-01-01 00:20 IST takes 40 minutes. With a 0–40 minute estimate, the arrival spans day offsets 0 and 1. 2028-02-28 00:00 → 2028-03-01 00:00 takes 2,880 minutes. Identical clock times alone cannot identify either interval.

[Calendar tests](../packages/engine/test/calendar.test.ts) and [contract tests](../packages/contracts/test/multi-day.test.ts) cover boundaries and compatibility. A valid plan can still be infeasible. No feasibility verdict, spending calculation, booking, routing, optimization or UI in this checkpoint.

### Deterministic multi-day audit

10.7B · Pass `multiDayItinerary.parse(raw)` to [auditMultiDay](../packages/engine/src/multi-day.ts). Parsing and deep freezing remain the caller's responsibility. The [engine input](../packages/engine/src/multi-day-input.ts) is a readonly structural view checked against parsed fixtures. The contracts build runs before engine tests and type checks. No runtime schema import in the engine. Replay uses the same immutable input and multi-day-audit-1 rules.

**Schedule.** Walk each directed leg and visit in order. Compare readiness with the planned departure, wait until departure, then require the entire projected departure interval inside its inclusive dated window. Missing or uncovered windows leave the ETA and supported fare unresolved. Preserve the original quote. Check visit starts, dated closure, opening, ticket and entry limits, completion, close and break. A changed or uncertain visit date needs new hours evidence. Never reuse a previous date's limits on a different date.

Insert each fixed stay before the next scheduled event. Check arrival against its start and wait through its end. Check a committed overnight journey against the referenced projection. It must depart before the boundary and arrive at or after midnight. An uncertain crossing or missing night requires confirmation. A missing arrangement leaves spending incomplete. A stay after the return leg starts is a conflict. The final deadline is inclusive. An earliest return after it proves lateness even if the upper bound is missing. Only an upper-bound overrun needs confirmation. Preserve projected overruns without wrapping midnight.

**Accounting.** The [ledger](../packages/engine/src/multi-day-budget.ts) lists each expense once. Assign visit fees and fares by projected start and departure, stays by fixed start and extras by declared date. A journey night never adds a second fare. If a single accounting date cannot be established, keep the supported amount in the cumulative subtotal once, flag ACCOUNTING_DATE and mark affected daily ledgers incomplete with unassigned references. Unknown prices never count as free. A missing cap prevents confirmation but does not erase the subtotal. A known minimum above a cap proves conflict even with missing prices. A maximum-only excess is uncertain. Findings use stable visit IDs, directed occurrence pairs, stay IDs and dated or trip scopes. Conflict takes precedence over unknowns.

**Worked fixture.** 31 Dec 23:40 → 1 Jan 00:20 is 40 min. Day one totals 410 paise including a single 300-paise train fare. Day two totals 260–310, giving 670–720 overall. A 700-paise trip cap needs confirmation. A 669-paise cap fails. The three-day variant adds a 500–600 paise stay on day two, moves the return fare to day three and adds 10 paise of extras. Total 1,180–1,330.

**10.7C boundary rules.** Keep the earliest possible departure internally even if the projected interval is unknown. Departure at or after midnight cannot cover that night. When the earliest start is on the planned date, a minimum start or completion already past its dated limit proves a missed commitment. Keep HOURS_DATE for uncertain dates. An earliest start on a later date still requires fresh hours. Correlated charges can share possible dates. Each appears once in cumulative spending and remains unassigned in each affected daily ledger. No joint daily allocation is inferred.

**Complexity.** For N visits, L = N + 1 legs, D days, H = D − 1 nights and S stays, C = N + L + S + D charges include daily extras. Let U count undated charges. With bounded fields and expected constant-time map access, contract validation takes O((N+L+H)D + H(N+L)) for date and overlap scans. Evaluation takes O((N+L+H+C)D + UD²) including daily scans and up to D possible dates per undated charge per day. Space including output is O(N+L+H+D+CD). Both are linear in visits at D ≤ 3.

[Tests](../packages/engine/test/multi-day.test.ts) include two seeded 100-case accounting properties. The evaluator assumes submitted data and checks a fixed plan. No routing, alternate schedules, UI or overnight booking.

### Multi-day guest audit boundary

10.8A · The [controller](../apps/api/src/audits/controller.ts) parses and freezes the request before admission. The [adapter](../apps/api/src/audits/multi-day.ts) runs auditMultiDay and validates a public projection before serialization. Epoch minutes preserve overruns outside the calendar. Omit names, private evidence objects and duplicate per-scope findings. Validate directed occurrence order, dated scopes, overnight references and unique charge paths. See the [API](API.md#multi-day-guest-audit).

For compact UTF-8 JSON, allow 700 bytes per fully populated visit (100 UTF-16 name units, 64 ASCII ID characters), 330 per leg, 210 per stay and 600 for days and envelope. This totals 11,650 bytes within 16 KiB. Extra whitespace and escaping consume the same limit. At most 10 visits, 11 legs, 2 nights and 26 charges enter one fixed-order evaluation. No search. Shared admission limits concurrent unfinished work. Disconnects and elapsed deadlines suppress results before or after synchronous work. Running JavaScript cannot be interrupted mid-evaluation.

### Multi-day editor and report

10.8B · [Weekend](../apps/web/src/Weekend.tsx) retains a separate in-memory draft across mode switches. [Draft conversion](../apps/web/src/weekendDraft.ts) derives consecutive local dates using UTC calendar arithmetic, combines them with IST times and validates the frozen multi-day contract. Visits have increasing occurrence IDs independent of array position. Structural edits keep only still-adjacent directed estimates and clear detached night references. Removing day three asks for confirmation.

Reuse single-day estimate readers, rupee conversion, fields and operating controls. Window ends and applicable closing or entry cutoffs can explicitly cross midnight. Request identity and abort signals discard stale responses on edits. The common client validates results and checks dates, caps, ordered IDs, nights and deadline. Same-origin credentials only. [Report](../apps/web/src/WeekendReport.tsx) formats epoch minutes in IST, displays the API cumulative scope directly and links findings to inputs inside disclosures. No local re-audit. See [walkthrough](API.md#multi-day-editor-walkthrough).

### Weekend sequencing

10.8C · [Engine](../packages/engine/src/weekend-sequence.ts) reuses the bounded permission traversal and comparator. Each position keeps its start and each leg its planned departure. Occurrences retain fees, duration, break and dated hours. Stay intervals, charges, trip dates, caps and deadline remain unchanged. Pin both visit endpoints of each overnight journey. A missing night remains unresolved.

The coverage walk memoizes used mask and last occurrence, collecting only directed pairs with a completable suffix. Reuse existing applicable windows. For changed positions needing a new quote, the editor requests one estimate covering the listed earliest through latest departures per pair. The original slot retains its original evidence. The auditor checks projected window coverage again. No reverse inference. No charge added for overnight travel.

Count eligible permutations by used mask. Depth-first traversal in original ordinal order prunes only impossible assignments. Missing journeys skip the leaf. Each connected leaf runs the whole multi-day audit. Any unknown finding conservatively prevents proof even alongside a conflict. Rank fully checked plans by lowest upper trip cost, earliest upper return and lexicographic original ordinals. Original order is first. A complete search means all eligible leaves examined, including missing ones. The server reconstructs and re-audits the winner for the public DTO.

For n ≤ 8, D ≤ 3, E supplied edges, B = 512 visited nodes and A audited leaves, order count is at most the product of daily factorials. Coverage is O(n³ 2ⁿ) time with linear edge lookups per transition and O(n 2ⁿ + n³) space including collected slot times. Engine time O(E + n 2ⁿ + Bn + A × audit cost), space O(E + n² + 2ⁿ + one audit). See the multi-day ledger bounds above. No audit cache by mask.

[Editor](../apps/web/src/WeekendSequence.tsx) binds preview to the exact submitted input and current request. The server fingerprints canonical options, plan and policy. Any edit invalidates preview or aborts pending acceptance. [Reconstruction](../apps/web/src/weekendOrder.ts) rechecks permissions and evidence, round-trips through draft validation and compares the fresh audit before replacement. The server revision is diagnostic, not an authorization token.

**Local measurements · 21 December 2026.** Apple M4 arm64, Node 24.24.0, synthetic loopback, ten sequential HTTP calls per case after warmup. Median / p95 ms (p95 is the maximum at n=10).

| Case | Audited orders | HTTP ms | Max 1 ms timer gap |
|---|---:|---:|---:|
| Ordinary 8-visit audit | — | 0.77 / 1.69 | 1.61 |
| 4 dense | 24 | 1.60 / 2.27 | 1.93 |
| 8 dense | 186 | 13.18 / 14.08 | 13.99 |
| 8 missing alternatives | 1 | 1.99 / 2.62 | 2.57 |

Seven dense engine runs per budget gave medians of 11.31 ms at 512 nodes and 43.95 ms at 2,048 (751 audits). Choose 512 to reduce synchronous blocking. Both truncate 40,320 eligible orders. Mixed concurrency six, six audits plus six dense previews, all 200, median 33.81 / 39.62 ms respectively, maximum timer interval 13.59 ms. Cancellation can prevent dispatch and suppress late responses but cannot interrupt running JavaScript. Measurements are local, with no hosted throughput guarantee.

```sh
npm run build -w @travelfit/contracts
node_modules/.bin/tsc -p apps/api/tsconfig.json --rootDir . --noEmit false --noEmitOnError --outDir dist/weekend
node dist/weekend/apps/api/test/optimization-http.benchmark.js --weekend
```

### Phase 10 release verification

10.8D · [Release commands](DEPLOYMENT.md#future-manual-service-settings) are listed immediately above the service settings. The API suite now includes multi-day HTTP and weekend sequencing tests. Verify both sequencing modes against the same busy reservation in both directions, 40 KiB fixed and streamed boundaries, shared address quota, server-owned 2,048 / 512 node caps and complete versus evidence-limited results. Audit accepts ten occurrences, sequencing eight. Tests exercise all four statuses.

Use fresh local servers for rate-sensitive browser groups. Task 11.5 also separates report.spec.ts from the default group after new export scenarios exhausted the shared local audit allowance. The [authenticated rehearsal](../apps/web/rehearsal.config.ts) separates general workflows, single-day sequencing and weekend cases. This prevents prior preview traffic consuming another group’s allowance. No clock bypass, retries or quota changes. Chrome checks include narrow layouts, labelled inputs, focus, keyboard acceptance and stale replay. These checks do not establish full accessibility compliance or hosted proxy behavior. See [handoff](PROGRESS.md) for counts and [hosted gates](DEPLOYMENT.md#outstanding-hosted-gates).
