# TravelFit roadmap

Plan for 5–7 hours weekly, including learning and tests. Phase 0 hours are estimates. Interviews run in parallel. Each new milestone requires owner approval.

## Phase 0 · Complete

| Milestone | Deliverable and completion check | Hours |
|---|---|---:|
| 0.1 complete | Establish project instructions, context, status, roadmap and working agreement. Verify the session handoff. | 2–3 |
| 0.2 discovery complete | Approved problems, five personas and journeys, feasibility model and targets. Interviews with 5–8 planners pending. | 4–6 |
| 0.3 complete | Compare planning, auditing, accessibility and regional information products using dated sources. Identify testable differences. | 3–5 |
| 0.4 complete | [Private pilot summary](DATA_SOURCES.md) covers three corridors plus a Mumbai control. Findings approved. No production source cleared by this review. | 6–10 |
| 0.5 complete | [Requirements and acceptance tests](PRD.md#requirements-and-traceability) approved and frozen. | 4–6 |
| 0.6 complete | [Technical direction](FEASIBILITY.md) approved with [D40–D54](DECISIONS.md). No provider activated. | 4–6 |

## Portfolio Preview

Increment 5 continues the Phase 1 preview work. Task 5.1 [Lonavala evidence review](LONAVALA.md) approved. Task 5.2 [assessment and Option B](CAVES_REVIEW.md) approved. Ingestion stays blocked. [Task 5.3.1 contracts and snapshot](LLD.md#temporary-guest-audit) approved. [Task 5.3.2 guest REST endpoint](API.md#guest-only-contracts) approved. [Task 5.3.3 custom editor](LLD.md#custom-itinerary-editor) approved. [Task 5.3.4 guest reports and local acceptance](LLD.md#guest-auditor-acceptance) approved, closing the local Guest-Supplied Trip Auditor. Guest stops never count towards cleared coverage. Publication requires a separate gate. This numbering leaves the later release phases unchanged.

Increment 6 retains [Task 6.2 as a disabled experiment](EXTRACTION.md#task-62-experimental-closure). Task 6.3 and extraction are deferred from this preview. D95 sets the next work order without renumbering completed milestones.

1. Deterministic itinerary repair, beginning with Task 7.1 below.
2. Constraint-based optimization, starting with a reproducible baseline.
3. Complete the deterministic Portfolio Preview. Preserve rights, attribution and deployment gates.
4. Expand geographic intelligence and approved catalogue coverage only with usable evidence.
5. Revisit natural-language workflows when justified. Preserve the flagship LangGraph, grounded retrieval and controlled replanning commitments.

Approved checkpoint inside the internal MVP. Count from design review through a reproducible local demo. One solo guest, one supported date per trip, one small local area, four reviewed rights-cleared attractions, supplied durations and expenses. Never ship the pilot worksheet. Show the four-stop audit first, then greedy selection over an ordered shortlist with known legs. No claim of independent route coverage.

| Increment | Hours |
|---|---:|
| Review HLD, slice LLD and initialize tooling after approval | 8–12 |
| Four cleared records, initial SQL migrations, read-only catalogue query | 8–14 |
| Shared rules, fixed-order audit, validation and API tests | 12–18 |
| Guest form, result explanations, correction and browser tests | 10–16 |
| **First usable audit subtotal** | **38–60** |
| Basic discovery and greedy planner with independent replay | 12–18 |
| Security, regression checks, teaching, demo polish and contingency | 10–16 |
| **Local preview total** | **60–94** |

Public demo adds 6–12 h if free quotas, rights, security and applicable public gates clear. Reviewed AI paste adds 10–18 h if consent, provider and accuracy checks pass. Both together yield 76–124 h. Prefer local deterministic preview by 100 h. If rights delay real records, demonstrate synthetic tests separately without claiming catalogue completion.

Defer accounts, saved trips, full group flows, maps and broader search. The original estimate predates repair prioritization. Reforecast after the first audit. Existing cumulative ranges include preview work, not an extra 60–94 h. Internal 150–220 h, expanded 215–320 h, flagship 305–460 h excluding permission delays and ongoing upkeep.

## Future backlog

Basic offline itinerary access and collaboration are post-MVP candidates only. Keep optional improvements here, outside release gates.

## Release sequence

| Phase | Outcome and exit check |
|---|---|
| 1 | HLD, [audit LLD](LLD.md) and Tasks 1.1 through 4.4 approved through [local synthetic acceptance](LLD.md#synthetic-slice-acceptance). Cleared records, readable attribution and greedy selection still precede preview completion. Daily versus trip-wide limits remain future work. Public deployment has separate gates. |
| 2A–2B · Internal engineering MVP | Deliver Discover, Plan and Audit for same-day car and public transport plans with labelled traveller inputs or curated connections. Validate manual entry, deterministic checks and optimization against shared test cases before expansion. |
| 2C · Expanded functional MVP | Add two-to-three-day weekends, overnight transitions and daily budgets. Test midnight boundaries and return dates. Include reviewed pasted-text extraction if accuracy, privacy and zero-cost operation are feasible. Record blockers and retain manual entry. |
| 3 · Public portfolio-ready flagship | Deploy evidence-grounded retrieval, stateful agentic execution and bounded replanning. Trace evidence and changes, require user review and re-audit deterministically. Evaluate against the deterministic baseline, including missing evidence and provider outages. |
| 4–6 | Consider collaboration, moderation and offline use separately. Continue hardening, portfolio review and interview practice. |

Testing, security, usability and ownership reviews accompany every phase. Prior public-release estimates are retired. See the updated [effort range](FEASIBILITY.md#effort-and-next-review). No paid live transport dependency or booking integration.

Return to [progress](PROGRESS.md).

## Task 7.1 · Engine-only repair

Approved. [Semantics and performance](LLD.md#verification-and-measurement). Search only permitted single-start delays. No API or UI integration.

## Task 7.2 · Guest repair service

Approved. [Service contracts](API.md#guest-repair-service-contract) and [local measurements](LLD.md#local-guest-repair-measurements). No automatic application.

## Task 7.3 · Protected guest repair REST endpoint

Approved. [Preview contract](API.md#guest-repair-service-contract) and [HTTP measurements](LLD.md#protected-http-measurements).

## Task 7.4 · Repair recommendations and explicit acceptance UI

Approved. [Local acceptance and stale-state protection](LLD.md#guest-repair-interface). Existing resource limits retained.

## Task 7.5 · Single-visit repair acceptance

[Local verification complete](LLD.md#repair-acceptance). Owner approved closure at 4cf6a61. No further repair development scheduled. Consider worker isolation only if observed contention warrants separate approval.

## Task 8.1 · Ordered shortlist optimization

Engine-only baseline approved at a455464. [Selection rules and benchmark](LLD.md#ordered-shortlist-optimization). Four fixed-order occurrences, explicit directed legs, greedy baseline and complete subset search. [Phase 0 experiments](../research/phase06/bench.cjs) remain educational. No inferred travel facts.

## Task 8.2 · Bounded backtracking

Approved at 8e81ccc. [Accounting, proof limits and measurements](LLD.md#bounded-backtracking). Explicit 1–15 nodes, unseeded traversal, strict priority pruning only. Originally four visits and three optional decisions. See the revised bounds below.

## Task 8.3 · Eight-visit engine validation

Approved at 947024c. [Measurements and limits](LLD.md#eight-visit-validation). Engine scaling closed. Guest previews explicitly supply 255 nodes.

## Task 8.4 · Guest optimization contracts and application service

Approved at 6db4329. [Service contract](API.md#guest-optimization-preview) and [measurements](LLD.md#guest-optimization-service). No transport or frontend changes.

## Task 8.5 · Protected guest optimization REST endpoint

Approved at 91ca201. [HTTP contract](API.md#optimization-http) and [measurements](LLD.md#optimization-http-measurements). Preview only.

## Task 8.6 · Guest optimization workflow

Approved at 7df3df3. [Acceptance and tests](LLD.md#guest-optimization-workflow). Preserve the 8.5 resource policy. No automatic acceptance, storage or provider integration.

## Task 8.7 · Phase 8 closed

[Engineering acceptance](LLD.md#optimization-acceptance) approved at 7b11ab4. Retain current limits and deterministic search.

## Task 9.1 · Deterministic preview and geographic readiness

[Walkthrough and usability review](PREVIEW.md) and [geographic assessment](FEASIBILITY.md#geographic-readiness) approved at 863736c. [Participant feedback](USABILITY.md) still pending and non-blocking.

## Task 9.2 · South Mumbai reference discovery

Owner expanded the prior proposal to include the [API and editor](API.md#south-mumbai-reference-discovery). Approved at d84d817. Initial pair only. No operational eligibility or catalogue publication.

## Task 9.3 · Assistance and routing feasibility

[Implementation and assessment](FEASIBILITY.md#reduce-manual-effort) approved at 01848c1. No assumption reuse. Local OSRM walking remains conditional on usable entrances, graph clearance, local resource checks and explicit approval.

## Task 9.4 · Simplified journey entry

[Direct estimates](API.md#direct-estimate-entry) approved at 53728a6. No automatic reuse, routing, new services or changes to the engine.

## Task 9.5 · Public preview readiness and zero-cost deployment feasibility

[Assessment](DEPLOYMENT.md) approved at 126032f. Public launch blocked. Keep the local preview. Planning range 20–34 hours total for a conditional public release, excluding provider waits. No existing account or project changes.

## Task 9.6 · Production configuration and deployment preparation

[Local implementation and rehearsal](DEPLOYMENT.md) approved at 36a0dd8. Hosted checks remain open. No public launch.

## Task 9.7 · Hosted database provisioning and security verification

[Neon provisioning and migrations](../db/preview/README.md) complete per owner. Hosted role grants reviewed via plugin. Runtime login, TLS, application probes, idle and recovery checks pending.

## Task 9.8 · Restricted deployment complete

[Owner-confirmed deployment and pending acceptance](DEPLOYMENT.md#restricted-deployment--20-december-2026). No public release.

## Phase 10 · local verification complete, owner review pending

9.8A owner functional acceptance recorded. [Independent checks](DEPLOYMENT.md#restricted-deployment--20-december-2026) remain open. [10.1 coverage](LLD.md#directed-journey-coverage) approved at 3c697b0. [10.2 frontend](LLD.md#proactive-shortcut-estimates) approved at afba3f1. 10.3 approved at 8976969, completing the committed local milestone. [10.4 sequencing baseline](LLD.md#fixed-slot-sequencing-baseline) approved at af67d20. [10.5 bounded sequencing](LLD.md#bounded-visit-sequencing) approved at 7efeace. [10.6 integration](LLD.md#guest-sequencing-integration) approved at 4ff673b. Owner reports sequencing deployed. [Hosted acceptance](DEPLOYMENT.md#hosted-sequencing-acceptance--pending) remains pending. 10.7A approved at e9bd082. [10.7B audit](LLD.md#deterministic-multi-day-audit) approved at 2931189. 10.7C approved at 4bf44bc, completing 10.7. [10.8A guest audit API](API.md#multi-day-guest-audit) approved at b8c2578. [10.8B editor](LLD.md#multi-day-editor-and-report) approved at 2e95398. [10.8C sequencing](LLD.md#weekend-sequencing) approved at 0645230. 10.8D passed locally. [Restricted deployment and hosted acceptance](DEPLOYMENT.md#phase-10-restricted-render-checklist) remain pending. No public release.

Historical baseline before Phase 10, 20 December. [Ordered search](../packages/engine/src/optimize.ts) already supports greedy, exhaustive and bounded selection. [Guest service](../apps/api/src/audits/optimization.ts) uses 255 nodes, at most eight visits, mandatory retention, optional points, then lower upper cost, earlier upper return and stable order. Missing or uncertain journeys limit proofs. Budget, visit timing, opening restrictions, breaks and return are audited. Single-visit delay repair is separate. [Contract](../packages/contracts/src/index.ts) permits only same-day forward shortcuts over optional stops. [UI](../apps/web/src/Optimization.tsx) surfaces encountered gaps after preview, compares, requires acceptance and rechecks. No order search, joint retiming, per-person group caps or overnight allocation. PostGIS reference separation is not journey time. No live routing or timetables.

**December 21–24 IST** · four 2–3 h sessions. Use 8 h core, reserve up to 4 h for fixes or stretch. Same stack and ₹0. No synthetic travel defaults, extra services or dependency changes.

| ID · order | Depends on | Hours | Done when |
|---|---|---:|---|
| 9.8A · hosted checks, Dec 21 | 407fa3e | 1 | Record checklist outcomes or specific blockers. Unverified items stay open. |
| 10.1 · directed journey coverage, Dec 21–22 | 8.7, 9.4 | 2 | Enumerate eligible forward pairs by occurrence including anchors before search. Distinguish absent, incomplete and supplied. Test repeated names, zero, reversed pairs and mandatory barriers. |
| 10.2 · optimizer UX, Dec 22–23 | 10.1 | 3 | Show optional gaps before preview, prioritize bypassing one optional stop. Reuse shortcut editor. Allow incomplete search. Invalidate stale inputs. No estimate implied valid before actual departure checks. |
| 10.3 · integration, Dec 24 | 10.2 | 2 | Targeted browser and contract checks cover missing → supplied → preview → explicit acceptance → re-audit, plus stale edits and mobile layout. Release only after 9.8A. |
| 10.4 · advanced search baseline, stretch | 10.1, core green | 3–4 | Engine-only exhaustive oracle for ≤4 mandatory stops with explicit slot-swap permissions. Test asymmetric edges, locked slots and uncertainty. No UI or new optimum claims. |

**After December 24** · estimates include focused tests. Preserve current ordered mode throughout.

| ID | Depends on | Hours | Done when |
|---|---|---:|---|
| 10.5 · bounded sequencing | 10.4 | 6–9 | Fixed slots, opt-in movable visits, explicit directed legs, mandatory retention and fresh audit per candidate. Match oracle on small inputs. Exhaustion or missing evidence never proves infeasibility. |
| 10.6 · sequencing integration | 10.5, 10.3 | 6–9 | Version request and revision policy, enforce measured budgets, preview changed order and connections, reject stale acceptance and re-audit. |
| 10.7A · [temporal foundation](LLD.md#multi-day-temporal-foundation) | 10.3, PRD FR12 | 3–4 | Dated legs, consecutive dates, midnight arithmetic, immutable overnight and budget contracts. Reject fourth day. Approved. |
| 10.7B · multi-day audit (approved) | 10.7A | 7–11 | Check projected journeys, overnight commitments, next-day hours, daily and cumulative spending and final return. No automatic start. |
| 10.7C · correctness and compatibility | 10.7B | — | Verify date boundaries, uncertain evidence, overnight commitments, ledger invariants and single-day compatibility. Approved. |
| 10.8A · multi-day guest audit API | 10.7C | within 10.8 | Versioned, bounded, validated guest audit with daily and cumulative results. Approved. |
| 10.8B · multi-day editor and audit UX | 10.8A | within 10.8 | Day-wise guest input, overnight commitments, uncertain expenses, dated results and correction links. Approved. |
| 10.8C · bounded weekend sequencing | 10.6, 10.8B | within 10.8 | Within-day permissions, proactive evidence, protected preview, acceptance and fresh replay. Approved. |
| 10.8D · consolidated verification | 10.8C | within 10.8 | 853 distinct cases and 11 compiled authenticated repeats passed with isolated browser groups and unchanged controls. Await owner review. |
| 10.8 · weekend planning and final UX | 10.6, 10.8B | 12–18 total | Two/three-day editor, user-assigned days, optimize within days, preserve overnight commitments, recheck whole trip before acceptance. Mobile and regression tests. No global multi-day optimality claim. |

Automatic road or transit estimates remain conditional on cleared access points, directional evidence and an approved zero-cost source. Do not infer missing links from landmark coordinates.
