# TravelFit · High-level design

**Approved · 14 December 2026.** [Decisions](DECISIONS.md) fix the stack and [requirements](PRD.md) fix release gates. The [preview](ROADMAP.md#portfolio-preview) demonstrates a subset. The approved boundaries guide the [first audit LLD](LLD.md). Four stops are the first scenario. The engine accepts variable-length trips.

## System boundary

A traveller uses a web client to explore, plan or check a trip. TravelFit evaluates submitted assumptions and reviewed evidence. Operators remain responsible for service availability. TravelFit makes no bookings or guarantees.

```mermaid
flowchart LR
  T[Traveller] --> UI[React web client]
  UI -->|HTTPS REST| API
  subgraph Service[One Node and Express deployment]
    API[Zod and access checks] --> UC[Discover / Plan / Audit]
    UC --> C[Catalogue and evidence]
    UC --> L[Journey legs]
    UC --> E[Pure TypeScript engine]
    UC -.-> P[Private trips later]
    W[Flagship workflow] --> UC
  end
  C --> DB[(PostgreSQL + PostGIS)]
  P --> DB
  L -.-> R[Optional transport adapters]
  API -.-> A[Conditional identity provider]
  W -.-> AI[Optional inference and permitted sources]
  H[Reviewer later] -.-> W
```

- **Client** — React, Vite and Tailwind own accessible forms, ordered stops, pending edits and results. Leaflet later complements the list. No authoritative verdicts or provider secrets in the browser.
- **API and use cases** — Node 24, Express, Zod. Validate input bounds and identity, normalize dated times and money, gather a consistent snapshot, invoke the engine and return findings. Modules call each other in process. No internal network services.
- **Catalogue and transport** — attach scoped, dated claims and review status. Resolve each directed leg with origin, destination, mode and departure context. Return time and cost ranges, provenance and gaps. Start with supplied or curated legs. Optional GTFS, OSRM or hosted adapters return the same information. Never infer a reverse leg or a road time from straight-line distance.
- **Engine** — no database, clock, HTTP or LLM calls. Receive explicit evaluation time, requirements, ordered stops or candidates, legs and evidence. Share interval, cost, opening, transfer and traveller checks across all three flows. Return structured findings with affected item, arithmetic, source or assumption, uncertainty and next action. Same snapshot and tie-breaks give repeatable results.

## Temporary guest path · D76

The React shell offers Catalogue and Custom itinerary independently. Two in-memory instances of the [shared editor](LLD.md#custom-itinerary-editor) isolate drafts and results. Only the active form renders. Catalogue status describes catalogue access only. A guest submission uses the same Fetch client directly, even with an empty or failed catalogue. No automatic fallback, mixed stops or browser persistence. The [shared report](../apps/web/src/Report.tsx) joins a submitted snapshot to its server result. Guest reports describe traveller assumptions. Only catalogue reports display published evidence and source identifiers.

[Guest normalization](../apps/api/src/audits/guest.ts) turns a validated request into a detached trip and per-visit lookup, using the same engine and result projection as the catalogue service. No catalogue read, persistence, source claims or implicit clock. Mode selection is explicit. Never switch to this path on catalogue failure. Task 5.3.2 exposes [POST /api/v1/guest-audits](API.md#guest-only-contracts) alongside catalogue audits. Both share a rolling quota and unfinished-operation limit. A running app can handle guest requests when database readiness fails, subject to available capacity. Standard startup still constructs the configured repository.

## First vertical slice · Audit

One guest, same-day Maharashtra trip, four ordered stops, five directed legs including outbound and return, one INR cap and a return deadline. Include departure, dated planned starts, durations, costs, breaks and known operational limits. Accept explicit unknowns. Limit the first form to one traveller. No login, trip storage, map, optimizer, agents or routing service.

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
  UI->>API: Submit structured guest draft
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

```mermaid
flowchart TD
  D[Discover: guest enters limits and interests] --> Q[API filters reviewed catalogue]
  Q --> J[Resolve relevant legs and claims]
  J --> S[Shared checks on candidate visits]
  S --> U[UI compares eligible and uncertain options with reasons]
  U --> P[Plan: confirm shortlist and constraints]
  P --> B[API builds dated evidence and leg snapshot]
  B --> G[Planner constructs candidates]
  G --> V[Fixed-order auditor checks each proposed result]
  V --> F[UI shows itinerary, gaps and search status]
  F -->|Edit inputs| P
```

Discover returns exclusion reasons even for an empty shortlist. Screening a single stop cannot certify a whole trip. Plan also accepts direct entry. Preview greedy selection respects mandatory stops and uses only available connections. If skipping a stop creates a new leg, ask for it or mark the suggestion conditional. Never reuse the old segment's duration.

**Search progression** — evaluator → fixed audit → greedy → feasibility-pruned backtracking → bounded search → repair. Keep candidate verdict separate from search termination.

| Evidence at termination | Report |
|---|---|
| Valid incumbent and work limit reached | Feasible under checked assumptions, budget exhausted, optimality unknown |
| No incumbent and work limit reached | Budget exhausted, no solution found yet |
| Complete proof under a fully specified model | Proven optimal for stated objective or proven infeasible, as applicable |
| Essential evidence missing | Conditional result with gaps. Never infer infeasibility from missing data alone |

Later repairs preserve hard requirements and fixed commitments, minimize optional removals then time shifts, replay the entire revision and require acceptance. Conflicting fixed requirements go back to the traveller.

## Data and trust boundaries

```mermaid
erDiagram
  DESTINATION ||--o{ ATTRACTION : contains
  ATTRACTION ||--o{ CLAIM : has
  SOURCE ||--o{ CLAIM : supports
  ATTRACTION }o--o{ ACCESS_POINT : uses
  ACCOUNT ||--o{ TRIP : owns
  TRIP ||--|{ PARTICIPANT : includes
  TRIP ||--|{ DAY : spans
  DAY ||--o{ STOP : orders
  STOP }o--o| ATTRACTION : matches
  TRIP ||--o{ LEG : connects
```

- Start with catalogue entities only. Entrances, parking gateways and transit stops are distinct access points. Later legs reference endpoints and dated times. Participants can be organizer-entered without accounts. Store scope, source, review date, expiry, reuse permission and conflicting claims separately. Keep evidence versions for later replay.
- Use versioned migrations, parameterized SQL via pg, foreign keys and transactions for related writes. Teach joins through attraction-to-source reads. Add spatial GiST and query-plan checks when proximity filtering warrants them. One database lowers operating cost but shares a resource budget.
- Guest drafts remain session-scoped and unsaved. For private features validate token signature using trusted keys, expected algorithm, issuer, audience and expiry. Derive identity from the verified subject. Scope each operation to the owner and check reviewer roles separately. Restrict database privileges and use row policies with verified identity context where applicable. Supabase Auth depends on account quotas and access tests.
- [Task 6.2](EXTRACTION.md) isolates extraction in the API workspace. Consent and admission checks precede a single injected provider call. Ordinary and demo launchers inject no provider. The Groq adapter accepts separated instructions, text, schema, fixed model and cancellation signal. No model tools, database access or audit dispatch. The model is untrusted. Adapter code belongs to the trusted server boundary.
- With consent, AI may propose an editable extraction. Validate and confirm before audit. Flagship LangGraph.js retrieves permitted evidence, checkpoints redacted state in PostgreSQL, proposes bounded changes and invokes the same audit. Resume idempotently. Only users accept revisions. Only authorized reviewers promote supported catalogue claims. No provider writes directly.

## Failure, deployment and verification

Invalid input returns field errors. A valid but infeasible draft returns findings. Missing or expired claims propagate to dependent checks. Database failure returns a retryable error and preserves browser edits. Never imply a successful audit on failure. Map, routing or AI failure falls back to list, manual legs or structured input. Bound request sizes, rates and search work.

Local first. A conditional portfolio deployment serves the Vite build and API together with one managed database. Check free account capacity, cold starts, rights, public gates and billing safeguards first. No paid fallback. One process keeps deployment simple but search can block requests. Measure before adding worker threads. Log request IDs, timings, rule counts, cutoffs and provider failures without personal inputs, tokens or itineraries.

Test fixed cases and interval boundaries with Vitest, invariants with fast-check, SQL and API behaviour with Supertest against isolated data, and guest edit/recheck with Playwright. Exercise stale evidence, false zeroes, conflicting fees, late connections and outages. Retain [synthetic benchmarks](FEASIBILITY.md) separately. Repeat AT19 on real workflows before performance claims.

**Implementation** — follow the approved [audit LLD](LLD.md). Leave optimization and future schemas for their increments.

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

The service owns search and the audit owns feasibility under supplied inputs. The browser owns the retained departure windows that ordinary audit and repair requests omit. Both a proposed delay and the resulting report must qualify any uncovered projection. Acceptance of a delay changes only the permitted start and cannot certify a journey. Closing the optimization disclosure invalidates its request on activation because the browser may coalesce toggle events. Revision checks still guard late responses. [Acceptance evidence](LLD.md#optimization-acceptance).

### Geographic discovery boundary

Custom editor → [read-only lookup](API.md#south-mumbai-reference-discovery) → pinned landmark pair and one parameterized PostGIS calculation. Only the restricted read pool and its lifecycle are shared with catalogue reads. No catalogue row, access point, release or claim participates. Source links are user-initiated. The editor retains provenance locally and submits only standard guest fields. Deterministic audit, repair and optimization remain independent of geographic lookup and availability.

### Journey estimates · proposed only

If the [routing gates](FEASIBILITY.md#reduce-manual-effort) pass, keep a single Node adapter outside the engine. Accept only approved ordered access IDs and walking mode. Resolve coordinates server-side, use local OSRM with a bounded queue, separate admission limit, short timeout, cancellation and no retries. Request only the directed pair. Reject invalid snaps, null routes and stale replies. Do not log itineraries or send traveller origin data. Carry source, graph date, profile/version, retrieved time, endpoint IDs, applicable date and limitations with estimated seconds. Show rounded-up minutes, allow editing and require confirmation before using the traveller's assumption. Never infer fare, traffic, service times or guaranteed arrival. Recheck after route, mode, date or time changes. Fall back to manual entry on any failure.

### Conditional public preview · topology approved

[Topology comparison and controls](DEPLOYMENT.md). Target flow from browser over HTTPS through verified provider ingress to a single Express process. Serve only built React assets and route relative /api/v1 requests through existing budgets and validation. Deterministic guest operations run in memory. Catalogue and reference reads use a restricted TLS PostgreSQL/PostGIS role. Migration access stays outside the service. Fallback separates static delivery with exact HTTPS CORS. Production composition rehearsed locally. Hosted ingress and managed SQL acceptance are pending. Ordinary startup remains loopback-only.

[Stage A proposal](DEPLOYMENT.md#task-97-stage-a--19-december-2026) places the future API and direct database endpoint in Singapore. One dedicated preview project isolates managed roles and storage from local databases and other applications. No resources exist from this work.

Owner confirms the dedicated Singapore preview already exists with PostgreSQL 18. Use the existing branch only. Hosted acceptance remains pending.

Neon preview schema provisioned per [owner report](../db/preview/README.md). Direct Render runtime verification remains open.
