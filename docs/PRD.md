# TravelFit product requirements

**Compact portfolio MVP · D157–D160 and D162.** Phase 11 is the guest baseline. [Phase 12](ROADMAP.md#phase-12) adds optional accounts and private day/weekend saves. Local and hosted account configurations cover authentication, lifecycle and [private trip APIs](API.md#saved-trips) with offline email tests. Saved drafts preserve unknown and invalidated estimates and require re-auditing. The homepage explains verdicts and opens the original day and weekend examples without requiring an account. The account dialog supports registration, sign-in, recovery and account management. Verified users can explicitly save guest inputs and resume through My trips. Reopening requires a fresh audit. Live delivery and hosted security acceptance remain pending. Earlier personas and journeys describe needs beyond this build. Primary validation remains pending.

## Problem and audience

Mumbai and Navi Mumbai residents organizing short Maharashtra trips need to decide whether everyone can complete the trip within their time, transport, budget and functional limits. A useful result explains what fits, what conflicts and what needs confirmation.

Primary users are solo planners and organizers for friends and families. Couples, students and people with dietary or mobility requirements can use the same flows. Combining maps, timetables, reviews, chat and cost estimates may leave gaps in last-mile connections, expenses, opening hours and suitability. The frequency and consequences of these problems remain [research questions](DATA_SOURCES.md).

## Personas and journeys

Approved fictional composites. Amounts are illustrative. Each flow starts with guest access and ends with an actionable decision. Offer reusable profiles and saved trips without requiring sign-in to evaluate a plan.

| Persona and need | Journey and recovery |
|---|---|
| Rohan, Vashi professional, Sunday solo trip by public transport, ₹1,500, back by 9 pm | **Plan** from origin, date, budget and photography preference. Review travel legs, visits and breaks. Drop a stop if it jeopardizes the return, recheck and save or identify an unconfirmed connection. |
| Aditi, Nerul organizer for five friends with ₹1,200–₹2,500 limits | **Plan** with individual caps and competing interests. Split shared costs equally, add individual charges and check each cap. Remove an optional activity or revise transport, recalculate if someone leaves and review each person's total. |
| Sameer, Mulund family driver with elderly parents | **Plan** with step-free access, dietary needs and rest breaks. Inspect evidence for the entire visit. Replace stops with unavoidable stairs, flag unknown paths and confirm outstanding needs before accepting. |
| Neha, Andheri consultant checking an external itinerary | **Audit** entered or extracted stops. Resolve ambiguous locations and missing times. Inspect calculations, accept or reject minimal edits, recheck all later connections and compare the revision with the original. |
| Kunal, Kharghar student with ₹1,000 and no destination | **Discover** by date, public transport, budget and interests. Compare total cost, usable time and return evidence. Open a mapped candidate and carry constraints into Plan. If none qualify, explain the limiting checks. |

## Release scope

One traveller, one in-memory draft per editor, Asia/Kolkata, INR. Use the [fictional walkthrough](PREVIEW.md) to review these implemented requirements. Final release verification remains pending.

| Workflow | Acceptance boundary |
|---|---|
| Save and resume | Verified owners explicitly save up to 20 versioned private inputs. Require a fresh audit after restoration and reject stale updates and deletes. |
| Enter and audit | One day or 2–3 consecutive days, 1–10 ordered visits. Show known spending, timing, dated restrictions, uncertainty and return. Include one overnight arrangement per boundary and daily caps on weekends. |
| Correct | For one day, permit a bounded delay to one visit. Preserve locked commitments and request a fresh audit. |
| Compare | Up to eight visits. Select an ordered subset on one day or move explicitly permitted mandatory occurrences among fixed slots. Preserve days and overnight commitments. Report incomplete search and missing evidence separately. |
| Recheck | Preserve occurrence identities and direction. Invalidate stale previews and unsupported journey inputs. Require acceptance before replacement. |
| Share | Print or download only the current successful audit, including conflicts, gaps, assumptions and accepted search limitations. Label synthetic examples. Clear controls on edits. |
| Reference | Show limited South Mumbai names, sources and straight-line separation. No inferred route, journey time, verified access or opening guarantee. |

FR06–07 and FR12 inform implemented checks. FR01–04 and FR08–10 have narrower implementations than originally proposed. FR11 includes private saved trips and accounts only. Reusable preference profiles, group accounting (FR05) and FR13–15 remain deferred.

## Requirements and traceability

**Historical flagship design.** I, E and F denote earlier internal, expanded and flagship targets. D157 retires their delivery schedule and attraction counts. The matrix preserves design intent and test IDs, not an implementation checklist. Each row connects a user problem to one functional requirement and a future acceptance scenario. Dependencies are logical inputs, not implementation choices. Numbers in the Needs column refer to FR IDs. Tests use synthetic fixtures or cleared, versioned evidence.

| ID · stage | User problem → required behaviour | Needs | Acceptance test |
|---|---|---|---|
| FR01 · I | Misleading pins → distinguish destination, attraction, entrance, parking gateway and transit stop. | — | AT01 A car route stops at Dasturi. Require a separate onward leg to a Matheran attraction. |
| FR02 · I | Conflicting facts → retain value, source, applicable scope, verification date, review deadline and rights per claim. Label estimates, reports, assumptions, conflicts and unknowns. | 01 | AT02 Show both conflicting tariffs without averaging. Expiring a verified price reopens dependent checks. |
| FR03 · I | Input friction → guest entry for dates, origin, return, mode and party. Reveal individual caps, functional needs, fixed stops and preferences progressively. | — | AT03 Reject reversed dates and negative budgets without losing valid fields. A preference cannot override a required step-free path. |
| FR04 · I | Hidden legs → include outbound, waits, transfers, walking, parking access, return and buffers. Keep traveller times distinct from verified service. | 01–03 | AT04 Flag a missed transfer. With missing return data request input, retain unresolved status for independent coverage and show a conditional result if supplied. Never convert straight-line distance to driving time. |
| FR05 · I | Group total hides overruns → split shared costs equally, add individual expenses and check each cap. | 02–04 | AT05 ₹3,000 shared by five plus ₹650 personal exceeds a ₹1,200 cap by ₹50. Recompute when a person leaves. A missing fare cannot erase a known overrun. |
| FR06 · I | Unrealistic visits → evaluate opening, ticket cutoff, last admission, exceptions, duration, meals, rest, walking and return. | 02–04 | AT06 Reject a ticket purchase at 17:50 after a 17:45 cutoff. Catch overlaps and closure dates. A lift alone cannot confirm a step-free visit. |
| FR07 · I | Unclear verdict → audit ordered manual stops, explain each check with calculation, evidence and next action. Propagate uncertainty. | 04–06 | AT07 Missing return fare affects each payer. A conflicting transfer stays visible alongside unknown costs. Ambiguous names require selection. |
| FR08 · I | No destination chosen → filter and compare a searchable catalogue by time, cost and needs. Offer map, evidence and list views. | 01–07 | AT08 Explain why a candidate is over budget or unresolved. Carry constraints into Plan. Map failure leaves list usable. |
| FR09 · I | Too many possible schedules → select and sequence visits under hard limits, then optimize optional preferences. Audit every proposed plan. | 03–07 | AT09 Choose a lower-preference eligible plan over one exceeding a cap. Repeat with identical inputs. Search timeout cannot prove infeasibility. |
| FR10 · I | Wholesale replanning loses intent → preserve hard limits and fixed commitments, then minimize optional removals and time shifts. Preview changes and re-audit before acceptance. | 07, 09 | AT10 Prefer one feasible time shift to deleting a stop. Reject a shift breaking the return. If fixed stops conflict, request a decision. Declining keeps the original. |
| FR11 · I | Repeated entry → optional authenticated private profiles and trips with edit, delete and recheck on reopening. | 03, 07 | AT11 Reopen after evidence changes and show stale findings. Deleting a saved trip removes it from retrieval. Guests can complete all three core flows. |
| FR12 · E | Overnight boundaries → support dated legs, overnight gaps, daily and trip limits and final return. | 04–10 | AT12 A 23:40–00:20 next-day leg lasts 40 minutes. Recheck next-day closures and cumulative spend. Flag a fourth day as unsupported. |
| FR13 · E conditional | Retyping plans → extract pasted text into an editable draft, validate structure and resolve ambiguity before user-confirmed audit. | 03, 07, 12 | AT13 A changed time or unmatched stop is visible against the original. Invalid output or outage preserves manual editing. No automatic audit or invented facts. |
| FR14 · F | Changing evidence → retrieve permitted sources, trace a resumable research workflow and propose bounded revisions subject to deterministic checks and consent. | 02, 07, 10, 12 | AT14 Resume after interruption without duplicate edits. Cite competing claims. On retry limit stop with unresolved findings. Rejected changes never replace the plan. |
| FR15 · F conditional | Manual upkeep → extract candidate facts from allowed sources, match entities, flag duplicates, gaps, contradictions and expiry, and propose incremental diffs for administrator review. | 01, 02, 14 | AT15 Block forbidden sources before retrieval. A duplicate or contradictory claim stays pending. Only a reviewer may promote a supported field. Preserve history and untouched fields. |

### Decision rules and fallbacks

Approved Option B (D76) extends FR03. A traveller can check a temporary itinerary without catalogue membership. Each occurrence has its own costs, duration and operating assumptions. Preserve unanswered checks alongside proven violations. A positive result is conditional on supplied inputs. Never publish or retain guest values as catalogue evidence.

- Report **Conflict found** for any established hard violation, otherwise **Needs confirmation** for unresolved mandatory checks, otherwise **Meets the checked requirements** under displayed assumptions. Keep secondary gaps visible. No aggregate score or unconditional feasibility guarantee.
- Use supported cost and duration ranges. If the lower bound exceeds a maximum, flag a conflict. If the range crosses it, mark uncertain. A complete upper bound within the limit passes only under those assumptions. Unknown values never become zero.
- Distinguish a proven contradiction from an incomplete search. Retain partial findings and request missing inputs. Recheck the entire revision, including downstream costs and return legs. Never relax a requirement silently.

## Non-functional requirements

Historical quality targets retain their original stage labels. Security, evidence and rights safeguards still apply. The following test IDs extend the traceability matrix.

| ID | Risk and requirement | Acceptance test |
|---|---|---|
| NFR01 | Unauthorized access → enforce ownership and reviewer permissions for every saved operation. | AT16 Another account cannot read, modify or delete a trip. A traveller cannot approve a catalogue change. |
| NFR02 | Privacy → collect functional needs only. Guest inputs stay session-scoped. Require consent before external AI processing. Exclude raw inputs, personal identifiers and secrets from logs and traces. | AT17 Decline AI and finish manually. Inspect retained data after session end and trace a synthetic sensitive input. No raw text remains in logs. |
| NFR03 | Unsafe input → validate submitted and extracted data, treat source text as untrusted, restrict agent tools and bound retries. | AT18 A pasted instruction to publish a claim cannot trigger writes. Malformed input yields a recoverable field error. |
| NFR04 | Slow feedback → provisional warm p95 targets of 1 s for audit and 5 s for planning, excluding optional network calls. | AT19 Run 100 trials per task on documented hardware with five travellers, ten candidates and a four-stop audit. Record timeouts and failures. Also test small, medium, large and stress inputs. Record time, memory, correctness and quality. Targets remain provisional. |
| NFR05 | Outages and cost → zero mandatory recurring spend. No paid failover. Preserve deterministic operation with available evidence and supplied legs. | AT20 Disable AI, maps and route providers. Complete manual audit and planning, show missing evidence, avoid automatic charges and preserve edits. |
| NFR06 | Regressions → version inputs, evidence, settings, expected outcomes and execution limits. Record unsupported comparisons. | AT21 Replay AT01–AT15 as applicable, compare against baselines below and verify generated plans pass the same auditor. For F record research citations, retries and accepted changes. |
| NFR07 | Unusable results → mobile and keyboard access, explicit text labels and actionable findings. | AT22 Complete all five journeys on a narrow screen and by keyboard without relying on colour or maps. Measure the usability targets below. |

## Approved public coverage gate

- For each advertised destination require at least two reviewed attractions and one reproducible round-trip scenario per advertised origin and mode. A local control may remain a standalone audit example. Coverage counts never override these checks.
- Every published attraction needs cleared rights, identity, reviewed location and access point, visit-duration basis, hours or applicable access conditions, fee basis, evidence dates and explicit states for walking, parking, washrooms and functional access. Hide uncleared records. Downgrade expired or disputed claims immediately.
- **AT23** — replay FR01–FR10 for each supported corridor with sourced outbound and return legs, transfers, costs and date exceptions. Require one positive case without unresolved mandatory checks and one missing-evidence case that correctly downgrades. Traveller-supplied-only routes must be labelled conditional. Do not advertise independent support. Apply AT22 and the usability targets before release.

## Exclusions

No bookings, paid live transport dependency, universal timetable coverage, medical suitability guarantees, automatic publication, PDF ingestion, OCR, screenshot ingestion, itinerary URL imports, expense settlement, live collaboration, social feeds or offline sync in these release gates. No production feed approved. See [HLD](HLD.md) for the implemented architecture and [Portfolio Preview](ROADMAP.md#portfolio-preview) for the early demonstration subset. Public coverage gates remain in force before any operational claims. Browser PDF output is supported.

## Success criteria

Historical product targets. Local synthetic tests do not establish participant outcomes, operational coverage or hosted performance. Report denominators and raw counts for future studies.

| Measure | Target |
|---|---|
| Observed sessions with a correct feasibility decision, unresolved issues identified and next action understood | ≥80%, including justified rejection |
| Unassisted basic planning, explanation of exclusions and recovery after an unsuccessful plan | ≥80% each |
| Critical finding recognized / unknown distinguished from confirmed | ≥90% / ≥85% |
| Basic plan / structured four-stop audit | Within 5 minutes each |
| Known hard violations in claimed compatible plans / mandatory unknowns treated as satisfied | Zero each in acceptance suite |
| Critical conflict detection, explained findings, repeatability and compatible plans passing shared audit | 100% each on fixed cases with identical inputs and evidence |
| Verified facts with provenance, estimates labelled and mandatory unknowns visible | 100% each. Zero silent resolution of contradictory evidence |

Compare against nearest-first, preference-first and greedy baselines on violations, preference satisfaction, travel time, return margin, spend and runtime. Compare with known optima on small cases.
