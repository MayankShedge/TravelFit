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

1. Deterministic itinerary repair, beginning with the proposal below.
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

## Proposed Task 7.1 · One-start schedule repair

Pending approval. Pure engine function, synthetic tests only. Reuse [audit](../packages/engine/src/audit.ts) on the original Trip and immutable Snapshot. Inspect findings by code, status and occurrence path. Start with confirmed OVERLAP, LATE_ARRIVAL or BEFORE_OPEN at a single visit. Use lateMinutes where available and schedule arrival bounds to explain the edit. Keep repeated IDs distinct by index.

Only an explicitly movable planned start with a traveller-supplied time window can change. Default locked. Preserve departure, deadline, cap, all mandatory stops and order, other starts, breaks, durations, hours, expense and travel evidence. Never infer missing transport, relax constraints or edit in place.

For up to ten visits try delays of 1–30 whole minutes within the permitted window, ordered by delay then index. At most 300 candidate audits plus baseline. Reuse evaluateSchedule and evaluateBudget through audit with the same snapshot and rules version. Require the target conflict to clear, no new conflicts or unresolved findings, no worsened existing conflicts and no lost evidence. Keep all residual unknowns visible. Withhold suggestions if missing evidence prevents comparison. Report original and proposed start, delta, findings and audit result for review. Never auto-apply. No candidate within bounds is not proof of infeasibility.

Test a minimal delay, locked and out-of-window starts, repeated attractions, downstream cutoff or return regression, unresolved travel, unchanged budget, deterministic ties, bounded exhaustion and input immutability. Exclude earlier starts, reordering, deletion, UI and API work.
