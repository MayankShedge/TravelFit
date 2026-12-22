# TravelFit · High-level design

**Frozen beta scope · 22 December 2026.** [D157–D159](DECISIONS.md) supersede earlier release targets. The [engineering guide](ENGINEERING_GUIDE.md) maps this design to source. The first slice and numbered tasks below are design history.

## System boundary

A traveller submits an itinerary for deterministic feasibility checks. The Docker service serves React and the API from one Express process. A guest draft is transient. Verified users can separately save private inputs. Report export stays in the browser.

```mermaid
flowchart LR
  T[Traveller] --> UI[React editors]
  UI -->|HTTPS| API[Ingress and bounded JSON requests]
  API --> G[Guest services]
  API --> C[Catalogue and reference reads]
  API --> A[Optional accounts and saved trips]
  A -->|Separate writer pool| DB
  A -->|Post-commit codes| M[Brevo or mock]
  C --> DB[(PostgreSQL and PostGIS)]
  C --> S[Resolved evidence snapshot]
  S --> E[Pure audit engine]
  G --> E
  G --> B[Repair and bounded optimization]
  B -->|Check candidates| E
  UI -->|Current audit only| X[Print and text export]
```

- The client owns editable estimates, permissions, request cancellation and revision checks. Suggestions change the itinerary only on acceptance. The API validates strict contracts and enforces admission and search policy.
- The engine receives explicit evidence and time inputs. Directed estimates have no automatic reverse. Unknown evidence limits projections and proof. Supplied estimates do not establish operator availability.
- The database supports catalogue and spatial lookups. A running guest workflow needs no SQL, inference, geocoder or routing service. See [failure boundaries](DEPLOYMENT.md#release-gates).

## Account boundary · Phase 12

The [Docker entry](../apps/api/src/production-main.ts) composes the API with a read-only catalogue pool and an optional [account service](../apps/api/src/accounts/hosted.ts). Render Basic access and TravelFit sessions are independent. The shared ingress precedes account authorization. Restricted mode challenges visitors. Explicit public mode allows reviewed paths after ingress and keeps readiness under independent Basic credentials. The homepage and auditor share one React root. [Local opt-in](API.md#local-authentication) uses a Unix socket and mock mail. [Hosted opt-in](DEPLOYMENT.md#phase-12-activation-gate) requires separate verified TLS connections to the same Neon database. Protected readiness checks enabled pools. Guest computation needs neither pool.

Passwords use bounded Argon2id. Registration and recovery reserve durable delivery capacity before issuing single-use manual codes. Verification replaces the registrant’s password and revokes prior sessions. Session-bound CSRF proofs protect private writes. [Ownership guide](ENGINEERING_GUIDE.md#accounts-and-private-trips) traces these controls.

The [account dialog](LLD.md#authentication-frontend) runs independently of the mounted guest editors. Opaque server sessions allow central revocation. The [lifecycle service](../apps/api/src/accounts/lifecycle.ts) changes credentials and revokes sessions in one transaction. Mail is dispatched only after commit using an injected adapter. The local entry point discards mock messages and never constructs a live provider. The [trip service](LLD.md#saved-itinerary-persistence) uses verified session ownership, transaction-local row security and optimistic revisions. Save only versioned editor inputs. Reopening requires fresh evidence checks and a new audit. The [dashboard](LLD.md#private-dashboard) opens a fresh private editor while retaining the original guest workspace. Account storage grants no catalogue rights. See [database safeguards](LLD.md#account-database-foundation).

## Temporary guest path · D76

The React shell offers Catalogue and Custom itinerary independently. A separate weekend editor handles two or three days. Two in-memory instances of the [shared editor](LLD.md#custom-itinerary-editor) isolate drafts and results. Only the active form renders. Catalogue status describes catalogue access only. A guest submission uses the same Fetch client directly, even with an empty or failed catalogue. No automatic fallback, mixed stops or browser persistence. The [shared report](../apps/web/src/Report.tsx) joins a submitted snapshot to its server result. Guest reports describe traveller assumptions. Only catalogue reports display published evidence and source identifiers.

[Guest normalization](../apps/api/src/audits/guest.ts) turns a validated request into a detached trip and per-visit lookup, using the same engine and result projection as the catalogue service. No catalogue read, persistence, source claims or implicit clock. Mode selection is explicit. Never switch to this path on catalogue failure. Task 5.3.2 exposes [POST /api/v1/guest-audits](API.md#guest-only-contracts) alongside catalogue audits. Both share a rolling quota and unfinished-operation limit. A running app can handle guest requests when database readiness fails, subject to available capacity. Standard startup still constructs the configured repository.

## First vertical slice · Audit

Historical catalogue scenario. One guest, same-day Maharashtra trip, four ordered stops, five directed legs including outbound and return, one INR cap and a return deadline. Include departure, dated planned starts, durations, costs, breaks and known operational limits. Accept explicit unknowns. Limit the first form to one traveller. No login, trip storage, map, optimizer, agents or routing service.

```mermaid
sequenceDiagram
  actor Guest
  participant UI as Web form
  participant API as Audit use case
  participant DB as Catalogue SQL
  participant E as Shared engine
  UI->>API: Request reviewed attraction options
  API->>DB: Read permitted catalogue
  DB-->>API: Choices and evidence status
  API-->>UI: Display selectable stops
  Guest->>UI: Enter four stops, leg inputs, cap and deadline
  UI->>API: Submit versioned catalogue audit
  API->>API: Validate and normalize
  API->>DB: Load scoped claims and versions for selected IDs
  DB-->>API: Evidence snapshot
  API->>E: Evaluate fixed order with supplied legs
  E-->>API: Findings, totals, arrival range and gaps
  API-->>UI: Return explanation without saving guest data
  UI-->>Guest: Inspect each conflict, edit and resubmit
```

**Worked acceptance case, synthetic.** Depart 09:00. Four 45-minute visits start at 09:30, 10:30, 11:30 and 12:30. Allow 30 minutes outbound and 15 minutes between stops. The last visit ends at 13:15. A 40–60 minute return yields 13:55–14:15 against a 14:00 deadline, so return needs confirmation. Known costs of ₹1,250 exceed a ₹1,200 cap by ₹50 even with an unknown return fare. Show both findings and an overall conflict. Changing the deadline to 14:15 resolves only the timing check under those assumptions.

**Minimum build** — initial migrations and cleared seed set, read-only SQL catalogue access, list and audit operations, supplied-leg normalization, pure evaluator, form and findings view, automated tests. A late arrival must propagate to subsequent stops without silently moving fixed commitments. No generated repair in this slice.

## Discover and Plan flows

The earlier proposal for automatic discovery and generation is deferred. Today the traveller supplies stops. Limited reference lookup can prefill names. One-day selection, mandatory sequencing and weekend sequencing are distinct operations.

```mermaid
flowchart TD
  A[Current guest audit] --> P[Choose permissions and confirm directed journeys]
  P --> B[Bounded candidate search]
  B --> C[Audit connected candidates]
  C --> R[Show proof status and gaps]
  R -->|Dismiss| A
  R -->|Accept recommendation| V[Reconstruct and recheck]
  V -->|Matching fresh result| N[Replace itinerary and enable export]
  V -->|Stale or failed| K[Keep current draft]
```

| Evidence at termination | Report |
|---|---|
| Valid incumbent and work limit reached | Feasible under checked assumptions, budget exhausted, optimality unknown |
| No incumbent and work limit reached | Budget exhausted, no solution found yet |
| Complete proof under a fully specified model | Proven optimal for stated objective or proven infeasible, as applicable |
| Essential evidence missing | Conditional result with gaps. Never infer infeasibility from missing data alone |

Single-day repair is separate. It changes one permitted start after acceptance and triggers an ordinary audit. If that audit fails, the edited draft remains available to recheck.

## Data and trust boundaries

```mermaid
erDiagram
  DESTINATION ||--o{ ATTRACTION : contains
  ATTRACTION ||--o{ ACCESS_POINT : has
  ATTRACTION ||--o{ ENTRY : appears_in
  ACCESS_POINT ||--o{ ENTRY : anchors
  RELEASE ||--o{ ENTRY : publishes
  ENTRY ||--o{ CLAIM : records
  SOURCE ||--o{ CLAIM : supports
```

The catalogue schema contains seven tables and a separate migration ledger. Versioned entries reference an attraction and entrance. Claims retain source, scope and review metadata. The API resolves applicable claims before auditing. Parameterized SQL, constrained roles and publication checks limit access. Only cleared evidence may be published. Local account tables are separate. Guest audits remain transient.

**Experimental and deferred.** [Extraction](EXTRACTION.md) has a guarded backend experiment. Ordinary, demo and restricted preview composition have no live provider. Accounts, LangGraph, retrieval, automated maintenance and trip generation are future proposals.

## Failure, deployment and verification

Invalid input returns field errors. A valid but infeasible draft returns findings. Missing or expired claims propagate to dependent checks. Database failure returns a retryable error and preserves browser edits. Never imply a successful audit on failure. Manual legs and structured input are the implemented path. Bound request sizes, rates and search work.

One Docker service and one managed database keep the topology small. Synchronous search can delay other requests. Use node budgets, rolling limits and bounded concurrency. Hosted performance and ingress isolation require independent checks. Preserve sanitization and keep itinerary bodies and secrets out of logs.

Test fixed cases and interval boundaries with Vitest, invariants with fast-check, SQL and API behaviour with Supertest against isolated data, and guest edit/recheck with Playwright. Exercise stale evidence, false zeroes, conflicting fees, late connections and outages. Retain [synthetic benchmarks](FEASIBILITY.md) separately. Repeat AT19 on real workflows before performance claims.

**Implementation history** · [LLD and current UI rules](LLD.md#current-revision-boundary).

**Experimental extraction boundary (D92).** The server can request a flat list of quoted observations. Only local code assigns candidate paths, interprets supported expressions and constructs journey slots. The same authoritative checks and human review boundary apply. No automatic edits or audit dispatch. See [evaluation](EXTRACTION.md#fact-prototype).

**D94 closure.** The protected Groq integration remains an experimental backend capability. Normal and demo startup inject no provider. Manual guest auditing remains independent. Defer extraction UI and live evaluation beyond the initial deterministic preview. Long-term evidence-grounded LangGraph orchestration and controlled replanning remain flagship objectives.

**Task 7.1.** The [repair engine](../packages/engine/src/repair.ts) is a pure consumer of the same normalized trip, snapshot and audit function. It returns one proposed start delta and the before/after audits. No writes or automatic changes. Transport, editing, acceptance and snapshot selection stay outside this engine. See [LLD](LLD.md).

**Task 7.2.** The [stateless guest repair service](../apps/api/src/audits/repair.ts) owns validation, revision binding and projection. It shares normalization with manual auditing and gives the engine one private immutable snapshot per invocation. No database, credentials, external model or clock lookup. A proposal is a reviewable delta. The HTTP layer handles transport. The guest editor owns local acceptance.

**Task 7.3.** [Express repair controller](../apps/api/src/audits/repair-controller.ts) → validated guest service → bounded engine → public preview. Isolate admission from ordinary audits and extraction. A single event loop still shares CPU across routes. No repair queue, retries, database queries, model calls or stored drafts. Ordinary startup still constructs a catalogue repository and readiness checks PostgreSQL. No-store discourages caches from retaining sensitive itineraries. Logs contain only operation, request ID, status and elapsed time.

**Task 7.4.** Current guest report → opt-in delay limits → protected preview → traveller accepts or dismisses. Acceptance updates one local start and sends the revised draft through ordinary guest auditing. The server remains stateless. The client retains the original report until an edit and never promotes the preview to an authoritative audit.

[Task 7.5](LLD.md#repair-acceptance) verified the existing flow locally. The repair boundary remains one authorized delay with unchanged directed journeys. Broader selection needs explicit alternative leg evidence.

**Task 8.1.** [Ordered selection](LLD.md#ordered-shortlist-optimization) is a pure engine operation alongside repair. A shortlist, directed journeys and fixed evidence snapshot feed two search strategies. Both construct ordinary Trip values and delegate all schedule and expense judgments to audit. Only fully checked results enter ranking. No new API, persistence, provider or UI boundary. Repair retains the original visits and may delay one start. Selection preserves starts and may omit explicitly optional visits.

**Task 8.2.** [Bounded backtracking](LLD.md#bounded-backtracking) adds a third traversal for ordered selection. It consumes a node budget and supplies complete masks to the existing construction, audit and ranking pipeline. Greedy and exhaustive remain independently callable. Only a checked feasible incumbent can justify pruning. No transport or storage changes.

**Task 8.3.** [Eight-visit validation](LLD.md#eight-visit-validation) bounds pure ordered selection at seven binary choices, 128 subsets and 255 nodes. Synchronous work and retained diagnostics depend on the number of evaluated leaves and feasible audits. Keep traces internal. Guest audit and repair still support ten visits. The engine supplies no implicit budget.

**Task 8.4.** [Optimization service](LLD.md#guest-optimization-service) validates and binds one guest draft, prepares one frozen evidence context and supplies the approved 255 nodes. The engine owns feasibility, traversal and proof. The service returns the chosen journey data and one guest audit alongside aggregate diagnostics. The service has no database or provider dependency.

**Task 8.5.** [Optimization POST](API.md#optimization-http) → socket guard → dedicated bounded parser → shared preview handler → validated service → compact response. Repair and optimization share the synchronous handler pattern with independent counters. The endpoint skips catalogue and provider calls. Normal API startup still opens the catalogue and readiness still depends on it. Quotas are local to one process. Synchronous searches share the event loop with unrelated traffic.

**Task 8.6.** Custom guest report → optimization preferences and confirmed windows → protected preview → explicit acceptance → staged local route → ordinary guest re-audit and independent window checks → atomic editor replacement. The original draft remains active through verification. All state is in memory. Nine- and ten-stop audits remain available. Catalogue and repair workflows remain separate.

### Optimization across editor operations

The service owns search and the audit owns feasibility under supplied inputs. The browser owns the retained departure windows that ordinary audit and repair requests omit. Qualify proposed delays and filter unsupported inputs before an ordinary re-audit. See the [revision boundary](LLD.md#current-revision-boundary). Acceptance of a delay changes only the permitted start and cannot certify a journey. Closing the optimization disclosure invalidates its request on activation because the browser may coalesce toggle events. Revision checks still guard late responses. [Acceptance evidence](LLD.md#optimization-acceptance).

### Geographic discovery boundary

Custom editor → [read-only lookup](API.md#south-mumbai-reference-discovery) → pinned landmark pair and one parameterized PostGIS calculation. Only the restricted read pool and its lifecycle are shared with catalogue reads. No catalogue row, access point, release or claim participates. Source links are user-initiated. The editor retains provenance locally and submits only standard guest fields. Deterministic audit, repair and optimization remain independent of geographic lookup and availability.

### Journey estimates · proposed only

If the [routing gates](FEASIBILITY.md#reduce-manual-effort) pass, keep a single Node adapter outside the engine. Accept only approved ordered access IDs and walking mode. Resolve coordinates server-side, use local OSRM with a bounded queue, separate admission limit, short timeout, cancellation and no retries. Request only the directed pair. Reject invalid snaps, null routes and stale replies. Do not log itineraries or send traveller origin data. Carry source, graph date, profile/version, retrieved time, endpoint IDs, applicable date and limitations with estimated seconds. Show rounded-up minutes, allow editing and require confirmation before using the traveller's assumption. Never infer fare, traffic, service times or guaranteed arrival. Recheck after route, mode, date or time changes. Fall back to manual entry on any failure.

### Conditional public preview · topology approved

The [restricted deployment](DEPLOYMENT.md) uses Render and Neon in Singapore. Basic authentication protects the preview except exact liveness. Hosted startup succeeded on an earlier revision per owner report. Current candidate verification, independent edge checks, performance and rollback remain open. Free quotas are operational constraints. No public launch or automatic paid fallback.
