# TravelFit decision log

## Current release authority

D157–D161 and [Phase 11](ROADMAP.md#release-sequence) govern the 25 December 2026 freeze. Earlier decisions are retained chronologically. D157 supersedes D02 generation at launch, D13 group caps, D20 and D50 flagship AI requirements, D29 catalogue counts, D38 original release staging and D95 expansion order **only as delivery commitments**. Evidence safeguards, mandatory constraints, permission checks and zero-cost boundaries remain. Public coverage and hosted acceptance still require separate evidence.

## Approved · 14 December 2026

These decisions govern planning. Approval does not imply implementation or verified coverage.

| ID | Decision | Reason or consequence |
|---|---|---|
| D01 | Use Codex exclusively within VS Code. Retain GitHub as the versioned source of truth. | Replaces the split workflow. Keep session context in the project. |
| D02 | Release both generation and auditing together with structured entry and shared deterministic checks. Initial AI deferral superseded by D15 and D20. | Establish a testable baseline and consistent results across journeys. |
| D03 | Same-day limit narrowed to internal scope by D19. Start with Maharashtra trips from Mumbai and Navi Mumbai by car and supported public transport. One organizer enters the party’s requirements. | Validate return journeys and transfers before promising coverage. |
| D04 | Distinguish verified facts, estimates, observations and unknowns. Never silently relax mandatory requirements. | Incomplete evidence must remain visible. |
| D05 | Target zero mandatory recurring costs. Verify terms and avoid automatic paid fallback. | Restrict or pause unavailable features. |
| D06 | Plan around 5–7 hours weekly. Teach and review one increment at a time. Seek owner approval for major choices. | Finish Phase 0 review before detailed design or setup. |
| D07 | Maintain the eight documents indexed in the [README](../README.md). | PROGRESS.md replaces PROJECT_STATUS.md. The working agreement is in PROJECT_CONTEXT.md. |

## Phase 0.2 approved · 14 December 2026

| ID | Decision and rationale |
|---|---|
| D08 | Solve personalized trip feasibility. Rejecting an unsuitable trip can be a successful outcome. |
| D09 | Prioritize Mumbai and Navi Mumbai residents organizing constrained Maharashtra trips across solo, friends and family settings. |
| D10 | Offer Discover, Plan and Audit with shared inputs and checks. |
| D11 | Enforce hard constraints before optimizing soft preferences. Never silently relax a requirement. |
| D12 | Explain individual findings without an aggregate feasibility score that could hide a critical conflict. |
| D13 | One organizer enters individual budgets. Split shared expenses equally initially and check each person's total. |
| D14 | Ask about functional needs directly. Age alone cannot establish mobility needs. |
| D15 | Keep manual entry. Target reviewed AI text extraction in the expanded MVP if feasible. Prefer minimal corrections and re-audit edits deterministically. |
| D16 | Preserve unknown, stale and contradictory evidence. Distinguish unresolved checks, search limits and proven infeasibility. |
| D17 | Measure informed decisions and engineering correctness using the [PRD targets](PRD.md#success-criteria). Results await testing. |
| D18 | Seek 5–8 consenting planners in parallel. Pending interviews do not block development or establish demand. |
| D19 | Design for multiple days now. Validate day trips internally before adding two-to-three-day weekends without booking integrations. |
| D20 | Require stateful agentic AI, grounded retrieval, controlled replanning, tracing and evaluation for the public flagship after deterministic testing. |
| D21 | Keep documentation short and actionable. Link to authoritative detail and preserve decisions across sessions. |

## Phase 0.3 approved · 14 December 2026

| ID | Decision and rationale |
|---|---|
| D22 | Focus on personalized regional feasibility. Claim superiority only after implementation and comparative testing. |
| D23 | Check complete chains including return legs only where reliable, legally usable zero-cost data supports them. Otherwise identify gaps or use labelled traveller inputs. |
| D24 | Propagate unresolved evidence through dependent checks, including each person's budget. |
| D25 | Satisfy hard requirements and preserve fixed commitments before minimizing disruption. Never silently relax them. Re-audit the whole revision. |
| D26 | Reveal optional inputs progressively to reduce onboarding effort. |
| D27 | Keep structured planning and auditing operational independently of AI. |
| D28 | Use reproducible benchmarks with fixed inputs, dated evidence, baseline results and explicit unsupported cases. |

## Phase 0.4 approved · 14 December 2026

| ID | Decision and rationale |
|---|---|
| D29 | Target 6–10 reviewed attractions internally, 15–20 expanded and 25–30 or more at flagship. Prioritize useful corridors, maintenance capacity, rights and public usability gates over counts. |
| D30 | Start with Lonavala and Mumbai controls. Matheran and Alibaug remain stress cases pending verification. |
| D31 | Support cars, traveller-supplied leg times and curated transit connections. Require date-specific reliable, permitted evidence before claiming independent coverage. |
| D32 | Prefer CC0 coordinates and licensed data. Check terms, attribution and permission before acquisition and publication. |
| D33 | Track evidence per claim with source, scope, date and competing values. Distinguish verified facts, estimates, traveller assumptions, reports, conflicts and unknowns. Use justified ranges for costs and times. |
| D34 | Separate geographical destinations, attractions, visitor entrances, parking gateways and transit stops. A pin cannot prove access. |
| D35 | Check opening intervals, ticket deadlines, last entry, closures and temporary restrictions separately. |
| D36 | Track freshness and downgrade expired evidence. Keep unresolved mandatory checks visible throughout dependent results. |
| D37 | Compare routing options and inspect actual GTFS feeds in 0.6 before choosing providers. Keep manual fallback. No production approval granted. |

**Approved investigation only.** Assess the flagship catalogue assistant against manual review effort, permission and zero-cost limits. Require human verification of changes. AI output alone never verifies a claim.

## Phase 0.5 approved · 14 December 2026

| ID | Decision and rationale |
|---|---|
| D38 | Freeze FR01–15, NFR01–07, AT01–23, release scopes, public coverage gate and exclusions. Build shared constraint checks and the auditor before optimization. Require an actual blocker and owner review for scope changes. |
| D39 | Keep provisional warm p95 targets of 1 s audit and 5 s generation. Evaluate four sizes, memory, runtime, solution quality and correctness. Experiments cannot establish production performance. |

## Phase 0.6 approved · 14 December 2026

| ID | Decision and rationale |
|---|---|
| D40 | One modular monolith, one primary database and an independent TypeScript engine. Keep external I/O outside deterministic rules. |
| D41 | React, TypeScript, Vite, Tailwind CSS and Leaflet. Maps enhance the list and never block core workflows. |
| D42 | Node.js 24 LTS, Express REST and Zod validation at trust boundaries. |
| D43 | PostgreSQL and PostGIS replace the MongoDB candidate. Use parameterized SQL through pg and versioned migrations. Learn joins, constraints, transactions, spatial indexes and query plans directly. |
| D44 | Build deterministic evaluation and fixed-order Trip Auditor before any optimization. |
| D45 | Greedy baseline, then feasibility-pruned backtracking, then bounded optimization. Report candidate validity separately from proof and budget termination. |
| D46 | Repair last. Protect hard constraints and commitments before minimizing removals and timing shifts. Re-audit the full plan. |
| D47 | GTFS optional behind transport adapters. Require rights, calendar and operator checks. Never depend on it for first use. |
| D48 | Haversine only for filtering. Curated ranges and traveller times first. Hosted routing and local OSRM remain optional. |
| D49 | Provider-independent AI. Evaluate Groq first. No paid fallback or automatic routing of private input to another provider. |
| D50 | LangGraph.js for flagship stateful workflows, bounded replanning and human review. Automated catalogue upkeep remains conditional. |
| D51 | SQL filters and text search first. Only adopt pgvector for demonstrated retrieval gaps. |
| D52 | Evaluate Render Free and Supabase Free against account-specific quotas and billing settings. Supabase Auth conditional on verified JWTs and enforced ownership and roles. |
| D53 | Vitest, fast-check, Supertest and Playwright. Retain synthetic experiments for teaching and replay. Production targets remain unmeasured. |
| D54 | Defer distributed services, queues and caches until a measured need justifies them. |

## High-level design approved · 14 December 2026

| ID | Decision and rationale |
|---|---|
| D55 | Approve [HLD](HLD.md), guest-first boundaries and the four-stop audit as the first vertical slice. Keep stop count outside the engine's architecture. |
| D56 | Approve the [60–94 hour deterministic Portfolio Preview](ROADMAP.md#portfolio-preview) as the first demonstration target. Public hosting and AI paste are conditional additions. |
| D57 | Use explicit dates, time zones, consistent duration units and integer minor currency units. Replay from immutable versioned evidence without external I/O or implicit time. Separate synthetic and rights-cleared data. Bound requests, execution and abuse. |

## First audit LLD approved · 14 December 2026

| ID | Decision and rationale |
|---|---|
| D58 | Approve the [LLD](LLD.md), including workspace boundaries, evidence replay, API safeguards, guest workflows, tests and incremental sequence. Task 1.1 authorizes only the local foundation and engine values. Publishing requires explicit approval. |

## Increment 1 · 15 December 2026

| ID | Decision and rationale |
|---|---|
| D59 | Owner accepted Task 1.1 at private checkpoint `dd84364` and authorized Task 1.2 only. Evaluate one budget with safe range arithmetic, labelled assumptions and explicit gaps. A known minimum over the cap takes precedence over missing costs. Further development, commits and pushes require approval. |
| D60 | Owner approved Task 1.2 at checkpoint `e051bae` and authorized Task 1.3 only. Distinguish absolute epoch minutes from durations, preserve fixed commitments, propagate uncertainty, and check return deadlines and basic normalized admission rules independently of providers. No audit integration, commit or push authorized. |
| D61 | Owner approved Task 1.3 at checkpoint `e844472` and authorized Task 1.4 only. Compose both evaluators, account for all expected charges, retain independent findings and replay metadata, and apply conflict → needs confirmation → meets checked precedence. No infrastructure, commit or push authorized. |
| D62 | Owner approved Task 1.4 at `126a359` and authorized Task 2.1 only. Set up local PostgreSQL/PostGIS, isolated development and test access, and minimal pg connectivity. Pause at manual macOS installation for confirmation. Catalogue migrations and cloud configuration remain out of scope. |
| D63 | Owner approved Task 2.1 at `c5ca02c` and authorized Task 2.2 only. Use direct SQL through pg, checksummed migrations, database-enforced release protection and least-privilege catalogue reads. Verify synthetic cases in test before applying to development. No ingestion, resolver, API, commit or push authorized. |
| D64 | Owner approved Task 2.2 at `0e2d182` and authorized Task 2.3 only. Retrieve versioned records through the runtime identity, validate returned data, preserve competing evidence and test committed synthetic records in test only. Schema additions use a new migration. Resolution, auditor integration, real ingestion and HTTP remain outside scope. |
| D65 | Owner approved Task 2.3 at `96a6a52` and authorized Task 2.4 only. Resolve dated evidence without ranking sources, preserve disagreement and traveller assumptions, and verify immutable single-release snapshots through the existing auditor. [Implementation details](LLD.md#evidence-resolution-and-replay--task-24) await review. No HTTP, ingestion, historical replay of withdrawn releases, commit or push authorized. |

## Increment 3 · 15 December 2026

| ID | Decision and rationale |
|---|---|
| D66 | Owner approved Task 2.4 at `fdd1d0a`, including [evidence-1 and its date boundaries](LLD.md#evidence-resolution-and-replay--task-24). Authorized Task 3.1 only. Establish a local Express factory, runtime-only database access, safe middleware, health routes and bounded shutdown. Catalogue and audit endpoints, shared contracts, commits and pushes require separate approval. |
| D67 | Owner approved Task 3.1 at `ab64eb9` and authorized Task 3.2 only. Share strict Zod catalogue and error contracts, expose the read-only catalogue, retain runtime isolation and enforce 60 reads per client per minute. [Wire details](LLD.md#catalogue-read--task-32) await review. No audit endpoint, UI, real ingestion, commit or push authorized. |
| D68 | Owner approved Task 3.2 at `567901b`, including the expanded catalogue contract, exact versions, empty behaviour and 1,024-client limit. Authorized Task 3.3 only. Reuse the deterministic coordinator, hold permits until underlying work settles and test synthetic HTTP audits. [Implementation details](LLD.md#guest-audit--task-33) await review. No hardening increment, UI, commit or push authorized. |
| D69 | Owner accepted Task 3.3 at `ac3aa1b`, including visit selection, null and zero handling, server evaluation metadata, local projections, eligible evidence ranges, independent verdicts and HTTP 200 for evaluated conflicts. Authorized Task 3.4 review and integration only. Frontend and demo launcher await approval. |
| D70 | Owner approved Task 3.4 at `fb4ba01`, including cancellation, bounded checkout, cleanup, error messages, security review, HTTP acceptance and local measurements. Authorized Task 4.1 only, including an explicit test-only synthetic launcher with a fixed clock, exact local origin and ordinary API protections. No editor or deployment. |
| D71 | Owner approved Task 4.1 at `fc2f7c9`, including the web architecture, visual direction, Playwright and isolated demo. Authorized Task 4.2 guest editing, submission and minimal verdict only. Keep the engine authoritative and require explicit catalogue changes. Task 4.3 requires approval. |
| D72 | Owner approved Task 4.2 at `eea1023`, including draft normalization, directed journey reconciliation, revision-aware submission and release recovery. Authorized Task 4.3 explainable reports only. Preserve the backend verdict, distinguish unresolved evidence from assumptions and require manual changes and explicit resubmission. Task 4.4 awaits approval. |
| D73 | Owner accepted Task 4.3 at `3ff3b54`, including actionable reports, evidence and revision consistency. Authorized Task 4.4 synthetic acceptance and focused fixes only. [Structured differences](API.md#finding-values) and [acceptance record](LLD.md#synthetic-slice-acceptance) await review. Real ingestion, deployment, commit and push require separate approval. |
| D74 | Owner accepted Task 4.4 at `fba73ca`, including structured deltas, responsive and accessibility fixes, recovery and [local synthetic acceptance](LLD.md#synthetic-slice-acceptance). Remaining browser, device and screen-reader gaps accepted for this milestone. Authorized Task 5.1 research and candidate preparation only. No ingestion, publication, commit or push. |
| D75 | Owner approved Task 5.1 at `fc54a3f`, the Lonavala cluster, research manifest and ingestion hold. Authorized Task 5.2 bounded evidence acquisition and fallback assessment only. No contact, ingestion, publication, feature implementation, commit or push. |
| D76 | Owner accepted Task 5.2 at `1bc65c1`, including the eligibility interpretation, verification checklist and Option B. Authorized Task 5.3.1 guest contracts and temporary deterministic snapshot only. Existing test-suite writes allowed in travelfit_test only. Real ingestion and publication remain blocked. Guest HTTP, UI, commit and push require separate approval. |
| D77 | Owner approved Task 5.3.1 at `11874bd`, including partial operating limits, immutable guest snapshots and guest replay metadata. Authorized Task 5.3.2 only. Share 30 POST attempts per address per rolling minute and eight unfinished operations across both audit modes. Keep GET quotas independent. No guest persistence, catalogue changes, UI, commit or push. |
| D78 | Owner approved Task 5.3.2 at `e80990c`, including shared admission controls, elapsed-time safeguards, private database-independent evaluation and integration tests. Authorized Task 5.3.3 custom editor and minimal summary only. Preserve catalogue isolation. Existing test-suite writes in travelfit_test only. No guest persistence, full dashboard, commit or push. |
| D79 | Owner approved Task 5.3.3 at `e2409d6`, including separate drafts, stable identities, conservative route invalidation, validation and submission safeguards. Authorized Task 5.3.4 shared guest reports and final local acceptance only. No development writes, persistence, AI work, commit or push. |
| D80 | Owner approved Task 5.3.4 at `94f7d2c`, closing local guest auditing. Authorized Task 6.1 extraction contracts, offline provider boundary, fictional evaluation and provider research only. Live transmission, provider selection approval, billing, production endpoints, UI integration, commit and push remain out of scope. |
| D81 | Owner approved Task 6.1 at `642ac44` and authorized Task 6.2 offline Groq Free integration for `openai/gpt-oss-20b`. Shared organization quota, no fallback, retries or billing changes. Key configuration and explicit one-call permission must precede a fictional smoke test. No live evaluation, ordinary server activation, commit or push authorized. |
| D82 | Owner approved Task 6.2 offline work and authorized exactly one fictional Coral Pavilion Groq Free request after confirming credential setup and terms. Authorization consumed. No retry, benchmark, model change, startup activation, commit or push. |
| D83 | Owner authorized offline Task 6.2 diagnosis only. Preserve 20B, 7,000-token reservation, 2,048 completion cap, strict schema and runtime checks. No live call, full dataset, account changes, Task 6.3, commit or push. |
| D84 | Owner approved offline diagnostics and the complete offline mock suite. Exactly one additional Coral Pavilion call authorized and consumed using extraction-v2 on 20B. No retry, live benchmark, paid usage, model change, startup activation, frontend, commit or push. |
| D85 | Owner approved deterministic normalization for Task 6.2. Validate raw shape, construct only missing all-null leg slots on supported nonempty trips, retain authoritative relationships and require original quotations. Separate model output from corrections. One conditional fictional v3 call consumed after offline checks. No further calls, live batch, Task 6.3, startup activation, commit or push authorized. |
| D86 | Owner approved D85 implementation and third smoke. Authorize up to four sequential fictional Groq Free 20B evaluations, once per case, unchanged v3/schema v1 and controls. Stop on quota or security concerns. No tuning, other live evaluation, frontend, activation or Git checkpoint. |
| D87 | D86 exhausted, four attempts and no retries. Only overnight passed. Hold further requests for review. Diagnostic and provider representation changes remain proposals. |
| D88 | Owner approved provider-specific required named price and duration bounds, early structural counts, bounded provider categories and independent ambiguity scoring. Up to four development re-evaluations after offline verification, unchanged Free model and limits. No new live fixtures, retries, full live benchmark, activation, frontend or Git checkpoint. |
| D89 | D88 consumed 4/4. Only repeat-fees accepted. Keep authoritative checks and existing limits. Broader evaluation on hold for owner review. |
| D90 | Owner approved retaining D88 changes and a conditional one-shot comparison for each of the four D86 fixtures using openai/gpt-oss-120b. Keep 20B as default and startup disabled. No live baseline calls, tuning, fallback, broader evaluation or Git checkpoint. |
| D91 | Four 120B authorizations consumed. Default remains 20B, startup disabled. No broader run authorized. Option C is a recommendation pending owner review. |
| D92 | Owner approved Option C and confirmed experimental checkpoint e7f23c0. Add an opt-in fact prototype and bounded browser investigation. Four one-shot 20B D86 cases conditional on offline checks. No default, production, contract, frontend feature, billing or Git checkpoint change. |
| D93 | D92 exhausted 4/4. No fully correct fixtures and one accepted result with incorrect names. Keep fact extraction experimental and disabled. No additional calls or frontend authorization. |
| D94 | Owner approved retaining the fact prototype, previous safeguards, both model paths and synchronized browser test. Close Task 6.2 as a disabled backend experiment after final offline checks. Defer extraction and Task 6.3 from the initial preview. No live requests, deployment, commit or push. |
| D95 | Owner prioritizes deterministic repair, constraint-based optimization, deterministic preview, geographic intelligence and rights-cleared catalogue expansion, then justified agentic and language workflows. Supersedes earlier repair-after-preview sequencing. Preserve flagship LangGraph objectives and catalogue release gates. Repair design remains proposed. |
| D96 | Owner approved Task 6.2 experimental closure. Local main and origin/main match 803efb3. AI stays disabled and deferred. No live calls. |
| D97 | Owner approved Task 7.1 engine-only repair. Delay one explicitly flexible occurrence by 1–30 minutes. Up to ten visits and 300 candidate audits against one evidence snapshot. Protect hard constraints before minimizing change. Expose partial results and bounds. No automatic application, API, UI or optimization. |
| D98 | Owner approved Task 7.1. Local main and origin/main match d2a168a. Retain the bounded repair engine unchanged. |
| D99 | Owner approved Task 7.2 guest-only service and shared contracts. One frozen snapshot per preview, explicit visit permissions and stateless revision binding. No HTTP, UI, persistence or automatic application. |
| D100 | Owner approved Task 7.2 and its 550 passing checks at 6ce6064. Revision binds supplied inputs only and grants no authority. |
| D101 | Owner authorized Task 7.3 preview-only guest repair HTTP integration. Retain five attempts per address and 30 admissions per app per rolling minute, 16 KiB, one original plus up to 300 candidate audits. No automatic changes, provider or persistence. Implementation awaits review. |
| D102 | Owner approved Task 7.3 at 9aa24ef with 573 checks. Retain preview admission limits. Worker isolation remains a conditional scaling option. |
| D103 | Owner authorized Task 7.4 guest-only opt-in delay recommendations, explicit local acceptance and fresh audit. Preserve stale-state guards and manual recovery. No persistence, catalogue repair or server mutation. Implementation awaits review. |
| D104 | Owner approved Task 7.4 at 883ec2c, including separate local browser server sessions with production quotas preserved. |
| D105 | Owner authorized Task 7.5 as final bounded single-visit acceptance. Keep existing resource policy and scope. Await closure review and separate approval for optimization. |
| D106 | Owner approved Task 7.5 at 4cf6a61 and closed deterministic single-visit repair. Production capacity, broad browser, physical-device and formal accessibility coverage remain unverified. Worker and distributed admission changes deferred. |
| D107 | Owner authorized Task 8.1 engine-only greedy and exhaustive ordered subset selection. Mandatory by default, explicit optional priorities, fixed starts, directed journeys, one snapshot and authoritative audit. Proofs limited to conclusive exhaustive coverage. Implementation choices and results await review. |
| D108 | Owner approved Task 8.1 at a455464, including greedy and exhaustive selection, 622 tests and the independent arithmetic reference. |
| D109 | Owner authorized Task 8.2 within the same ordered four-visit domain. Use a deterministic node budget, shared audit and ranking, and strict priority upper-bound pruning only. Keep incomplete search separate from incomplete evidence. Implementation awaits review. |
| D110 | Owner approved Task 8.2 at 8e81ccc, including unseeded traversal, strict priority pruning, separate evidence and computation limits, conservative proof semantics and 635 passing tests. Four-visit measurements remain historical. |
| D111 | Owner authorized Task 8.3 engine-only validation. Supersede the four-occurrence and 15-node ceilings with eight occurrences and 255 nodes. Preserve algorithms, ranking, explicit budgets and guest limits. Implementation, working-budget recommendation and subsequent integration await review. |
| D112 | Owner approved Task 8.3 at 947024c, 643 tests and the explicit 255-node operational allowance. Engine scaling closed at eight visits. Retain internal traces. Heap usage and production capacity remain unverified. |
| D113 | Owner authorized Task 8.4 shared contracts and guest optimization service only. Preserve original assumptions, require explicit applicability, accept partial directed alternatives, bind the revision and project a compact preview. Implementation awaits review. No endpoint or acceptance yet. |
| D114 | Owner approved Task 8.4 at 6db4329 including 655 tests, immutable preview, explicit windows, 255-node allowance and replay. Acceptance must separately preserve and recheck departure applicability. |
| D115 | Owner authorized Task 8.5 preview-only POST. Dedicated 24 KiB parser, five attempts per address and 30 admissions per app per rolling minute, three-second deadline. Measurements support keeping initial settings locally. Endpoint awaits review. No acceptance or frontend authorization. |
| D116 | Owner approved Task 8.5 at 91ca201 including protected HTTP admission, compact contracts and measured contention. Retain current limits. Defer workers pending further evidence. |
| D117 | Owner authorized Task 8.6 guest editor integration with deliberate acceptance, fresh guest audit and independent departure coverage. Preserve the original on failure and withhold unqualified results on uncertainty. Implementation awaits review. |
| D118 | Owner approved Task 8.6 at 7df3df3 including mandatory and optional preferences, targeted shortcuts, qualified comparisons, temporary reconstruction, explicit acceptance, independent window checks and revision-guarded atomic editor replacement. |
| D119 | Owner authorized Task 8.7 engineering acceptance and targeted corrections only. Keep limits unchanged. Repair previews qualify uncovered journeys and closing a pending preview cancels immediately. Phase closure and subsequent work await approval. |
| D120 | Owner approved Task 8.7 at 7b11ab4 and closed Phase 8. Retain engine, ordered search, resource policies, applicability safeguards and revision protections. |
| D121 | Owner authorized Task 9.1 only. Demonstration, targeted usability improvements, participant materials and geographic readiness review. South Mumbai and Task 9.2 are proposals pending review. No publication, integration or provider approval. |
| D122 | Owner approved Task 9.1 at 863736c, the preview, usability changes, participant materials and geographic readiness assessment. South Mumbai pilot limited to Gateway of India and CSMVS. No operational reuse or publication authorized. |
| D123 | Owner expanded Task 9.2 beyond the proposed command-line scope to a verified read-only repository, bounded API and minimal custom editor selector. Preserve manual inputs and unknowns. No migrations, provider calls or catalogue writes. Implementation pending review. |
| D124 | Owner approved Task 9.2 at d84d817 including CC0 landmark records, PostGIS discovery, protected GET and custom editor selection. Historical revision retrieval limitation remains. |
| D125 | Owner authorized Task 9.3 assistance and routing assessment only. Preserve unknowns and traveller ownership. Reuse deferred because existing leg context is insufficient. Local OSRM is a conditional proposal. No provider or subsequent implementation approval. |
| D126 | Owner approved Task 9.3 at 01848c1, including assistance, external consultation links, measured navigation and deferral of automatic journey reuse. Local OSRM remains conditional on geographic evidence, resource needs, hosting feasibility and separate approval. |
| D127 | Owner authorized Task 9.4 direct entry and shared controls only. Keep existing uncertainty, range, revision and evidence safeguards. Public preview readiness is the proposed next review. No hosting, deployment or routing authorized. |
| D128 | Owner approved Task 9.4 at 53728a6 including direct estimates, range restoration, normalization, uncertainty, applicability invalidation and measured navigation. |
| D129 | Owner authorized Task 9.5 documentation and feasibility review only. No deployment, provisioning or existing-project access. Proposed topology and Task 9.6 remain unapproved. |
| D130 | Owner approved Task 9.5 at 126032f. Conditional shared-origin Express/React with managed PostgreSQL/PostGIS first, split frontend second, local fallback if financial safety fails. Public release remains NO-GO. |
| D131 | Owner authorized Task 9.6 local preparation and verification only. Hosted database work, actual ingress acceptance, deployment and account changes require separate approval. |
| D132 | Owner approved Task 9.6 at 36a0dd8, covering production configuration, delivery, protections, hosted reader preparation, packaging, degradation and local rehearsal. Hosted acceptance remains open. |
| D133 | Task 9.7 Stage A only. Recommend Neon Free settings and await account confirmation and explicit Stage B approval. Separate SQL, migration, connectivity, privileges, recovery and smoke-test gates. No public deployment. |
| D134 | 20 December 2026. Owner approved existing Neon Free Singapore preview with PG18 instead of proposed PG17. No duplicate resources. Preparation and offline SQLSTATE 53000 correction authorized. Separate hosted inspection, provisioning and migration approvals required. |
| D135 | Preparation approved. Owner authorized read-only inspection of the existing preview only. Await verified results before requesting owner DDL approval. Migrations remain separate. |
| D136 | Owner directed Console SQL only for provisioning and migrations. NOLOGIN migrator via temporary SET ROLE. Defer direct client TLS to Render acceptance. Public release blocked. |
| D137 | Owner approved sequential manual Console provisioning and first-install migrations on the existing preview only. No release approval. |
| D138 | Owner reports both approved transactions completed via Neon plugin. Preserve this database. Prepare Render acceptance only. No local DNS work, new credentials, service creation or release authorized by this record. |
| D139 | Owner confirmed isolated Mayank_Workspace Hobby, no card, no services, all allowances remaining. Prepare one Singapore Free web service only. No creation, deployment, credential changes or release performed. |
| D140 | Restricted Render preparation replaces fixed peer with validated Cloudflare and forwarded IP agreement on Free ingress. Mandatory Basic gate except exact liveness. Docker isolates runtime secrets. No cloud action or release. |
| D141 | Owner confirmed restricted deployment 407fa3e. Keep access gate, ₹0 and existing architecture. Remaining acceptance and Phase 10 proposal are open. |
| D142 | Owner approved Phase 10 roadmap. Commit to 9.8A–10.3 by Dec 24, 10.4 stretch. Only 10.1 implementation authorized this turn. |
| D143 | Owner confirms authenticated hosted functional use. No independent ingress, quota isolation or security acceptance implied. Public access stays gated. |
| D144 | Owner approved 10.1 at 3c697b0 and authorized 10.2 frontend coverage only. No routing, reordering, multi-day work or deployment. |
| D145 | Owner approved 10.2 at afba3f1 and authorized local 10.3 integration verification. No 10.4, deployment or public release approval. |
| D146 | Owner approved 10.3 at 8976969, closing the local Christmas milestone. Authorized 10.4 engine-only exhaustive fixed-slot sequencing for up to four mandatory occurrences. 10.5 and public exposure remain out of scope. |
| D147 | Owner approved 10.4 at af67d20 and reported manually deploying the 10.3 improvements. Authorized 10.5 engine-only bounded sequencing through eight visits. Hosted verification and 10.6 integration remain separate. |
| D148 | Owner approved 10.5 at 7efeace and authorized 10.6 guest sequencing integration. Keep selection separate, preserve hosted security boundaries and defer 10.7. The measured 2048-node local policy awaits review. |
| D149 | Owner approved 10.6 at 4ff673b and authorized a local consolidated 10.4–10.6 checkpoint only. Hosted deployment and 10.7 remain outside this approval. |
| D150 | Owner approved the 10.4–10.6 release checkpoint at c268015 and reports deploying sequencing to Render. Exact hosted revision, functional and security acceptance remain unverified. Authorized 10.7A temporal foundations and contracts only. |
| D151 | Owner approved 10.7A at e9bd082 and authorized engine-only 10.7B. Admission follows visit start, transport follows departure, accommodation follows stay start and extras follow their declared day. Count each cost once cumulatively. Preserve unresolved dates and evidence. No 10.8 or deployment authorization. |
| D152 | Owner approved 10.7B at 2931189 and authorized local 10.7C verification and correctness fixes only. Preserve provable dated conflicts when projections lack an upper bound. Task 10.8 requires separate approval. |
| D153 | Owner approved 10.7C at 4bf44bc, closing 10.7. Authorized 10.8A guest multi-day audit API only. Reuse the immutable input and evaluator, share audit safeguards and keep evaluation independent of database reads. Later checkpoints require separate approval. |
| D154 | Owner approved 10.8A at b8c2578 and authorized 10.8B multi-day guest editing and audit UX. Keep single-day workflows separate. Use explicit dated traveller estimates, identity-based journeys and the existing guest client. No multi-day optimization or deployment authorization. |
| D155 | Owner approved 10.8B at 2e95398 and authorized bounded within-day sequencing with explicit acceptance. 10.8C implementation uses eight mandatory visits maximum, pins overnight journey endpoints and limits server searches to 512 nodes based on [local measurements](LLD.md#weekend-sequencing). Review pending. No cross-day movement, optional selection, flexible times, routing or lodging changes. |
| D156 | Owner approved 10.8C at 0645230 and authorized 10.8D consolidated local verification only. Preserve production limits and isolate rate-sensitive browser groups by process. Phase 10 locally verified, final review and hosted acceptance pending. No deployment, public release or next phase authorized. |
| D157 | Owner approved Phase 10 locally and the 11.1 review of `9f7e65a`. Freeze a compact deterministic portfolio MVP by 25 December 2026. Keep guest single-day audit, repair, selection and sequencing, 2–3 day audit and same-day weekend sequencing, existing destination assistance and a restricted demo. Generation, group budgets, catalogue expansion, automated routing and AI/LangGraph remain future work. This supersedes release obligations in D02, D13, D20, D29, D38, D50 and D95 where inconsistent. Preserve evidence rights, security gates and ₹0 mandatory recurring cost. |
| D158 | Task 11.2 covers F01–F03 only. Filter unsupported accepted quotes before guest submission, including dependent windows with unbounded departures. Preserve draft values and independent conflicts. Clear weekend applicability on endpoint renames and point time changes, require explicit date review and remount sequencing state on successful acceptance. Keep existing API and engine contracts. No hosted authorization. |
| D159 | Owner approved 11.2 and authorized 11.3 as the final MVP feature checkpoint. Reuse the existing synthetic day and weekend examples. Generate plain text and browser print output from the same current audited revision, with human-readable fields only. Retain accepted search qualifications, exclude unaccepted previews and invalidate exports on edits. No server storage, new dependencies or changes to feasibility rules. |
| D160 | Owner approved 11.3 at `93f50f1`, closing MVP feature implementation. Task 11.4 is documentation and demo readiness only. Use the existing synthetic fixtures, preserve experimental status and distinguish prior local evidence from the pending 11.5 release run. No hosted authorization or public release. |
| D161 | Owner approved 11.4 at `ae189ad` and authorized 11.5 local verification and a single read-only npm registry audit. Isolate report tests by process after shared 429s. Preserve all production limits. The application matches `93f50f1`. No hosted authorization, public release or final freeze approval. |
| D162 | Owner approved Phase 12 and 12.1 design. Supersede only the final-feature and no-account commitments in D157–D160. Add optional email/password accounts, opaque PostgreSQL sessions, private itinerary inputs and dashboard. Keep guest workflows, restricted deployment, ₹0 target and 25 December freeze. No Google OAuth, public beta or hosted changes without further approval. |
| D163 | 12.2 local implementation for review. Separate accounts schema, restricted per-environment writer, bounded independent pool, forced verified-owner trip RLS and transactional 004. Preserve the catalogue reader and 001–003. No account startup path. Compare Brevo and Resend without borrowing credentials or quota. Task 12.3 requires approval. |
| D164 | Owner approved 12.2 at `69b992f` and authorized 12.3 backend only. Preserve the [original 12.1 limits](API.md#authentication-limits) plus owner additions of three registrations/hour/email, 60 session reads/min/IP and ten idempotent logouts/min/IP with priority for valid revocation. One concurrent native Argon2id operation, two DB connections and four waiters, five active sessions/account, seven days idle, 30 days absolute, rotate on login and revoke current session on logout. Revoke all after future password changes/resets. No email, UI, hosted activation or 12.4 authorization. |
| D165 | Owner approved 12.3 at `2b6ff6e` and authorized offline 12.4 only. Require fragment links with explicit POST, digest-only storage, single-use replacement, current-password checks for authenticated changes/deletion and atomic revocation. Verification requires a different password to retire pre-registration credentials. [Change/deletion limits](API.md#authentication-limits) are local proposals. [Global email quotas](LLD.md#account-lifecycle) await approval and enforcement. No provider configuration, hosted activation or 12.5 authorization. |
| D166 | Owner approved 12.4 at `308177f`. Password changes allow 5 attempts per 15 minutes per IP and account, deletion 3/hour per IP and account. Global authentication mail quotas approved at 5/minute, 20/hour and 50/day. Enforcement and restart-safe abuse-control assessment are mandatory in 12.8 before hosted activation. No live provider authorization. |
| D167 | Owner authorized 12.5 only. Store private versioned [editor inputs](API.md#saved-trips) under a verified session and forced RLS. Limit 20 per account, 64 KiB per draft, 60 reads and 10 writes per minute per account. Require expected revisions for changes and a fresh audit after restoration. No account UI, hosted activation or 12.6 authorization. |
| D168 | Owner approved 12.5 at `2ee3588` and authorized 12.6 only. Keep guest editors mounted during account actions, use same-origin session cookies and CSRF proofs, scrub link fragments and require explicit POST. Reuse the HTML handler for local opt-in and exact /account navigation. Preserve hosted Basic restrictions and disabled account APIs. No live email, dashboard or hosted activation. |
| D169 | Owner approved 12.6 at `8885820` and authorized 12.7 only. [Private dashboard](LLD.md#private-dashboard) requires explicit verified-owner saving. Reuse the existing draft contracts, show dates and total in list metadata, preserve guest work separately, restore without results, use expected revisions and retain local edits on conflict. No provider, public activation or 12.8 authorization. |
| D170 | Owner approved 12.7 at `e167ff1` and froze feature implementation. 12.8A authorized targeted security fixes and migration 005 applied only to travelfit_test. Persist critical [abuse limits](LLD.md#durable-abuse-controls), clear uncertain private sessions and keep production restricted. No development or hosted migration, live delivery, public access or 12.8B authorization. |
| D171 | Owner approved 12.8A at `63b0a7e` and authorized 12.8B local release verification only. Count the five separate dashboard cases once and report repeated Basic rehearsals separately. Preserve the historical bootstrap and require a reviewed [account upgrade and activation](DEPLOYMENT.md#phase-12-activation-gate) before hosted use. No 12.8C or public authorization. |
| D172 | 12.8B approved at `ae37d06`. Authorize 12.8C.1 local restricted account integration and [SQL preparation](DEPLOYMENT.md#phase-12-activation-gate) only. Require explicit complete opt-in, verified separate writer, Basic protection and durable delivery limits. No hosted execution, live mail or public access approval. |
| D173 | Owner requested narrowly scoped remediation following Brevo tracking confirmation. Supersede D168 fragment intake and the D172 tracking-disabled prerequisite with manual 256-bit verification and reset codes, no emailed URLs, explicit provider risk acknowledgement and [hosted inspection](DEPLOYMENT.md#phase-12-activation-gate). Preserve digest storage, fresh passwords, quotas and Basic protection. This does not authorize activation. |
| D174 | Owner limited final polish to the authentication UI. Isolate modal styles from the saved-trip dialog, keep code entry discoverable and preserve D173, guest drafts and all existing security gates. No hosted approval. |
| D175 | Owner requested feature freeze and documentation-only beta preparation. Preserve restricted ingress. No public configuration exists in the reviewed build. Require an approved public implementation, hosted evidence and owner approval of the exact SHA before tagging [v1.0.0-beta](RELEASE_NOTES.md). |
| D176 | Owner authorized the homepage and explicit public mode as the final implementation exception to D175. Keep restricted defaults. Require complete hosted accounts, shared ingress, a public path allowlist and independent Basic readiness. Use the same editor instances, examples and account dialog. [Activation and rollback](DEPLOYMENT.md#public-beta-decision) change configuration only. No hosted action or release approval implied. |
