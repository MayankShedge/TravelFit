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

[Walkthrough and usability review](PREVIEW.md), [participant card](USABILITY.md) and [geographic recommendation](FEASIBILITY.md#geographic-readiness) ready for review. Feedback from 3–5 people pending, non-blocking. The wider interview goal remains open.

## Two-place South Mumbai reference lookup

**Proposed Task 9.2**

Estimated 8–12 hours after approval. Review and pin just two Wikidata item revisions, labels, types, rights and site coordinates. Implement a local read-only lookup and nearest-other-place query through pg and PostGIS. Test ID and label matches, missing or ambiguous matches, missing coordinates, coordinate order, proximity rounding and absence of entrance or routing claims. Demonstrate both directions with a local command. Stop if provenance fails. No migration, catalogue insert, public endpoint, maps, routing or UI yet.

## Proposed remaining deterministic public preview

| Increment | Hours | Exit condition |
|---|---:|---|
| 9.2 reference lookup | 8–12 | Reproducible two-place proximity result |
| Optional selection in guest editor | 8–14 | Explicit place selection saves typing, unknown fields preserved, full browser replay |
| Highest-impact usability fixes | 5–9 | Address observed input and interpretation problems, repeat on mobile |
| Free hosting and safety checks | 10–18 | Confirm account quotas, no billing exposure, HTTPS, allowed origins, runtime DB permissions, logs, rate limits and cold starts. Current loopback-only frontend configuration needs deployment review |
| Release checks and portfolio material | 5–9 | Public smoke tests, reset instructions, limitations, screenshots and rollback plan |

Total 36–62 focused hours, roughly 6–13 weeks at 5–7 hours/week, excluding external waits. Planning estimate, not a hosting commitment. If no safe ₹0 hosting path exists, retain a local demo and recorded walkthrough and leave public release open. If geographic clearance fails, a guest-only preview remains possible. No verified-route promise. Budget an initial 30–60 minutes per monthly two-place reference review plus release checks, then measure actual maintenance. Defer operational catalogue publication, multi-day trips and grounded agentic workflows to their existing release gates.
