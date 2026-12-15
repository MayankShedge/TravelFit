# TravelFit data sources and evidence

## Task 5.2 · 16 December 2026 · Approved, ingestion blocked

[Two-pass cave review, source policies and inquiry](CAVES_REVIEW.md). No newly eligible gates or dated operating claims. Retain the original manifest and private conflicting leads. Await direct evidence before reopening research.

## Task 5.1 · 16 December 2026 · Approved research only

[Lonavala evidence and coverage](LONAVALA.md) · [Research manifest](LONAVALA_CANDIDATES.json). Five CC0 item identities and reference positions only. Four candidate attractions, zero verified entrances or eligible operational claims. No ingestion or publication. Keep the private worksheet under ignored research/pilot51. Research reminders are not verification dates.

**Phase 0 research register.** No production dataset, operator feed, routing provider or reuse license has been approved. These leads come from preliminary planning. No attraction facts have been verified for release.

## Phase 0.2 secondary research · Recorded 14 December 2026

| Evidence | Observation and limit |
|---|---|
| Operator guidance · [M2M Ferries](https://www.m2mferries.com/travel-guide) | Describes a bus and limited-availability auto connection to Mandwa. Recheck for the travel date before relying on a connection. |
| Tourism descriptions · [Bhaja](https://maharashtratourism.gov.in/cave/bhaja/), [regional activities](https://maharashtratourism.gov.in/adventure-tourism/) and Lonavala below | Useful for discovery. Complete operational and accessibility coverage remains unverified. |
| Community · [Bhayandar family](https://www.reddit.com/r/mumbai/comments/14bpgf2) | A planner considered walking demands when choosing a trip with parents. No accessibility fact verified. |
| Community · [Solo Lonavala trip](https://www.reddit.com/r/mumbai/comments/1qh6xdr/lonavala_daytrip_from_mumbai_solo_female_traveller/) | A visitor researched rail plus local cab and sought advice. Local resident demand remains open. |
| Community · [Navi Mumbai friends](https://www.reddit.com/r/navimumbai/comments/1k6oqu5) | Outing suggestions involved budgets and transport. Individual budget conflicts remain hypothetical. |
| Community · [Konkan ride](https://www.reddit.com/r/indianbikes/comments/1xu8dw2/mumbai_to_konkan_planning_a_23_day_ride/) | A multi-day AI itinerary was shared for discussion. This does not establish day-trip audit demand. |

Community posts illustrate behaviour only. Do not infer prevalence or reuse reported fares as verified data.

## Primary validation pending

Seek 5–8 consenting local planners across solo, family and friends trips, both transport modes and experience with external itineraries. Include abandoned plans. Interviews take 15–20 minutes and can run alongside other milestones.

1. Before showing TravelFit, reconstruct the last trip. Who organized it, what came first and which sources or people helped?
2. What changed, what was hard to confirm and what consequences followed? Compare actual costs, waits and skipped stops with expectations.
3. How did individual budgets and functional needs affect choices? How was an external itinerary checked or corrected?
4. Show a fictional missed transfer, missing fare and unclear access. Ask what they would check, change or reject and why.

Test whether planning friction justifies another tool, users tolerate structured entry, reviewed extraction helps, minimal edits preserve intent and evidence labels are understood. Check demand for group limits, reusable profiles, optimization and a small catalogue. Record contrary evidence too. Three independent similar failures warrant investigation, not a prevalence claim.

## Phase 0.4 · Findings approved, production reuse pending

Local-only files `DATA_PILOT.md` and `DESTINATION_SAMPLE.csv` cover ten attractions. Both are excluded from Git. Research evidence only. Do not publish as a catalogue or seed production data. Review permissions before any public repository push.

## Research leads

| Lead | Use to investigate | Outstanding checks |
|---|---|---|
| [Maharashtra Tourism — Lonavala](https://maharashtratourism.gov.in/nature/lonavala/) | Regional discovery and attraction names | Confirm individual hours, costs, access and reuse rights separately |
| Attraction operators and official ticket offices | Admission, closures, last entry and facilities | Identify authoritative pages and effective dates for each site |
| Transport operators and published timetables | Departures, service days, fares, transfers and return journeys | Find dated route-specific sources, exceptions and permitted reuse |
| Mapping and routing providers | Coordinates, road estimates and last-mile links | Evaluate accuracy, attribution, caching rights, quotas and fallback |
| Consented visitor observations | Dated walking, food and amenity reports | Preserve observation status, remove identifiers and check contradictions |

## Phase 0.3 desk research · 14 December 2026 · Approved

Public pages document offers and stated limitations. Accuracy, paid workflows, Maharashtra coverage and conflicting-source behaviour were not independently tested. No reliable recurring complaint pattern established for direct auditors.

| Source | Documented comparison |
|---|---|
| [Explore The City](https://www.explorethecity.in/) | One-day rule explanations and fixes in five destinations including Mumbai. Non-live estimates, current access and hours require checking. |
| [TripRai](https://triprai.app/checker) | Free guest text checker. AI parsing, coded checks, explicit coverage gaps. Deepest data in Japan. Train connections excluded from independent validation. |
| [Stopover](https://stopover.travel/tools/ai-itinerary-checker/) | Free guest trial, route and connection fixes. Six overnight stops per import. Excludes opening hours and restaurant existence. |
| [TripSapien](https://www.tripsapien.com/validate-trip-hours) | Free date-aware hours review retains ambiguous and unmatched places. |
| [Embarka](https://www.embarka.ai/guides/travel-article-itinerary) and [FAQ](https://www.embarka.ai/faq) | Family pacing and transfers. Account for auditing, free tier lists three new trips per month. |
| [RouteGene](https://play.google.com/store/apps/details?id=com.universl.routegene) and [Wanderlog](https://help.wanderlog.com/hc/en-us/articles/13545624787867-Optimize-route) | RouteGene advertises sightseeing optimization with visit durations and hours. Wanderlog reserves single-day route optimization for Pro. |
| [Wheel the World](https://accessibilityverified.wheeltheworld.com/destinations) | On-site measurement illustrates the cost of verifying functional suitability. |

Anecdotal [Wanderlog complexity](https://www.reddit.com/r/TravelPlanners/comments/1poq3cn/does_anyone_actually_enjoy_using_wanderlog_i_feel/) and [performance](https://www.reddit.com/r/JapanTravelTips/comments/1iqm77h) reports coexist with positive experiences. No prevalence estimate.

Hypothesis for review — compare return-chain checks, individual caps, conflicting evidence and preservation of fixed stops on identical regional cases. No claim of exclusive capabilities.

## Proposed verification procedure

1. Record the attraction or route, field, value and units, geographic scope, applicable dates and exceptions. Retain the source URL or reference, publisher, verification date and revision history.
2. Label evidence as verified, estimated, user-reported or unknown. Document estimate assumptions and flag stale or contradictory reports. Leave unresolved mandatory checks visible.
3. Check permission to collect, store, display and cache each source. Record attribution requirements, quota limits, cost exposure and fallback. Avoid unauthorized scraping and prohibited offline map storage.
4. During the pilot, count supported facts against required facts and record gaps, maintenance effort and viable return journeys. Recommend review intervals before release.

Keep raw interviews, contact information and personal itineraries outside versioned records. Record only consented, de-identified findings.
