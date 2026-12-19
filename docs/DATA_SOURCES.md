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

## Geographic source review

Task 9.1 · 19 December 2026

**Research only.** Proposed scope is the [South Mumbai pair](FEASIBILITY.md#geographic-readiness). Manual public-page inspection, no account, API registration, bulk downloads or copied operator tables. Access date is not a validity date. Where no reuse grant or request ceiling was verified, use a reader link only. Do not automate, cache or redistribute for either commercial or noncommercial use without clearance. No source below establishes a verified entrance for this pair.

| Source and access | Reuse, attribution and service limits | Field scope, freshness and decision |
|---|---|---|
| Wikidata [Gateway Q864862](https://www.wikidata.org/wiki/Q864862) and [CSMVS Q1071500](https://www.wikidata.org/wiki/Q1071500), manual item review | [Structured data CC0](https://www.wikidata.org/wiki/Wikidata:Licensing). Both uses, local snapshots and redistribution permitted without compulsory attribution. Keep QID, URL, revision and review date for provenance. Exclude linked text, images and third-party material. [API policy](https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits) currently lists 10 requests/min unidentified and 200 for compliant User-Agent-only bots, subject to change. No API needed. | English label, P31 type (arch or museum), P625 site point. Community-edited, variable precision. Compare identity with district pages, verify point scope separately, review on revision and before release. Eligible reference fields only. |
| [Mumbai City Gateway](https://mumbaicity.gov.in/en/tourist-place/gateway-of-india/) and [museum](https://mumbaicity.gov.in/en/tourist-place/chhatrapati-shivaji-maharaj-vastu-sangrahalaya/), district pages | [Policy](https://mumbaicity.gov.in/en/website-policies/) requires prior permission, accurate use, prominent acknowledgement and separate third-party clearance. No automated service allowance established. | Independent identity, local context and proximity leads. General descriptions lack trip-date guarantees. Link only. |
| [Museum visitor page](https://www.csmvs.in/visit-us.html), operator | [Website terms](https://www.csmvs.in/website-policy.html) cover site text/images under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Noncommercial copying and redistribution require credit, licence link and indicated changes, adaptations share alike. Seek separate commercial permission. No API entitlement established. Keep outside the reusable dataset. | Check admission category, ticket counter cutoff, opening hours, exceptions and gallery notices directly. Table lists an effective date in 2025. No assumption that it applies to every future date. A counter cutoff is distinct from last admission. |
| [Maharashtra Tourism](https://maharashtratourism.gov.in/nature/lonavala/) and [prior cave review](CAVES_REVIEW.md), public guides | No affirmative reusable feed, automated quota or blanket grant verified in this review. Preserve private leads separately. | Regional context and discovery leads. Generic descriptions cannot resolve dated restrictions or gate access. |
| [Central Railway](https://cr.indianrailways.gov.in/ministry/our-department/preview/31), network overview | No reusable dated feed, caching permission or API quota established for this use. Link only. | Harbour corridor context for Navi Mumbai. Network description cannot confirm a train, disruption, last return, last mile or fare. Require traveller-supplied outbound and return legs. Recheck operator information for the day. |
| [OpenStreetMap](https://www.openstreetmap.org/copyright), possible future local extract | ODbL allows both uses and local storage. Credit © OpenStreetMap contributors and link licence. Preserve notices and meet applicable share-alike and database access obligations for public derivative databases. Keep separate from CC0. Extract host terms and capacity must be checked before downloading. | Possible features, entrance tags and road geometry. Community coverage varies. Record snapshot date, check access and direction independently. No import approved. |
| [Public Nominatim](https://operations.osmfoundation.org/policies/nominatim/), geocoding | Same ODbL obligations. Identify app, maximum 1 request/s across app, cache repeated lookups, switchable service. No client autocomplete or systematic POI collection. No guaranteed commercial availability. | Candidate matches only, index can lag and names collide. Avoid for the pilot. Local lookup avoids sending traveller queries. |
| Local [PostGIS geography distance](https://postgis.net/docs/ST_Distance.html) and possible [OSRM Table](https://project-osrm.org/docs/v5.24.0/api/#table-service) | Local computation has no provider quota. Both uses possible. Input data rights continue to apply to cached or distributed results. [OSRM BSD terms](https://github.com/Project-OSRM/osrm-backend/blob/master/LICENSE.TXT) require preserving notices, conditions and disclaimer when redistributing software. No hosted service assumed. | PostGIS gives geodesic metres. OSRM could later estimate directed network durations from a dated graph and profile, subject to RAM, updates and endpoint validation. No traffic guarantee or verified timetable. No conversion from straight-line metres to minutes. |

No verified transport schedule or automatic estimate is proposed for release. Missing information stays unknown. Store competing applicable claims separately and invalidate stale estimates rather than filling a gap with zero.

## Task 9.2 · South Mumbai v1

Reviewed 19 December 2026 IST. [Reference file](../apps/api/src/references/south-mumbai-v1.ts) uses [CC0 structured fields](https://www.wikidata.org/wiki/Wikidata:Licensing) only. English labels, selected aliases, P31 type and displayed P625 positions were checked on each Wikidata item. The footer identified the following revisions. Direct oldid pages could not be independently reopened through the research tool. These are observed snapshots, with no claim of latest revisions.

| Internal ID | Item and pinned revision | Scope |
|---|---|---|
| gateway-india | [Gateway of India](https://www.wikidata.org/wiki/Q864862) · [2488080637](https://www.wikidata.org/w/index.php?title=Q864862&oldid=2488080637) | Triumphal arch. Canonical name only |
| csmvs | [Chhatrapati Shivaji Maharaj Vastu Sangrahalaya](https://www.wikidata.org/wiki/Q1071500) · [2494849483](https://www.wikidata.org/w/index.php?title=Q1071500&oldid=2494849483) | Museum. Two English alternate names and a local initialism CSMVS, corroborated by the [district](https://mumbaicity.gov.in/en/tourist-place/chhatrapati-shivaji-maharaj-vastu-sangrahalaya/) |

Conversion from displayed degrees, minutes and seconds preserves the source precision limit. No imagery, prose, gates, timetables, hours, visit lengths or ticket data imported. Maintain by reviewing both items and rights before a new version, comparing point changes and rerunning distance and provenance tests. Never infer an entrance from proximity.

## Task 9.3 · Consultation and route sources · 19 December 2026 IST

[CSMVS visitor guide](https://www.csmvs.in/visit-us.html) reviewed for admission categories, visitor notices, counter hours and closure dates. [Mumbai City Gateway page](https://mumbaicity.gov.in/en/tourist-place/gateway-of-india/) reviewed for identity and general approach information. Link only under the [museum terms](https://www.csmvs.in/website-policy.html) and [district policy](https://mumbaicity.gov.in/en/website-policies/). Neither link establishes a usable entrance, current access, a visit length or guaranteed last admission. Opening a link is voluntary, discloses a normal browser visit to that site and sends no draft parameters or referrer. Only landmark metadata is pinned CC0. Historical revision pages remain independently unconfirmed. User-entered values stay assumptions.

### Routing screen

Documentation only. No registration, download, key creation or route request. All hosted options would disclose requested coordinates and network metadata to a third party. Server mediation can hide the browser IP, but cannot hide endpoints from that provider. All can be called from Node over HTTP. No PostGIS extension for network routing is assumed.

| Candidate | Coverage and service limits | Rights, resources and decision |
|---|---|---|
| **Local OSRM with OSM** | [API](https://project-osrm.org/docs/v5.24.0/api/) supports car, bike and foot graphs, directed route or source-to-destination table seconds. Local process has no vendor quota, account, card or time-limited credit. Set local deadlines and concurrency. [Demo policy](https://github.com/Project-OSRM/osrm-backend/wiki/Api-usage-policy) gives no basis for a production dependency. | [BSD redistribution terms](https://github.com/Project-OSRM/osrm-backend/blob/master/LICENSE.TXT). Retain notices. Local graph and results can stay on existing hardware. Follow OSM obligations below before distributing. [MLD preparation](https://github.com/Project-OSRM/osrm-backend/blob/master/README.md) needs an extract, profile, disk, CPU and RAM for extraction, partition, customization and serving. [Published memory figures](https://github.com/Project-OSRM/osrm-backend/wiki/Disk-and-Memory-Requirements) are historical planet-scale values. No small-area sizing inferred. Only choice for a conditional local walking pilot. |
| Hosted openrouteservice | [Directions](https://giscience.github.io/openrouteservice/api-reference/endpoints/directions/) and [matrix](https://giscience.github.io/openrouteservice/api-reference/endpoints/matrix/) support walking and driving estimates. [Plan](https://account.heigit.org/info/plans) and [terms](https://account.heigit.org/info/tos) did not expose readable current limits here. Do not budget against figures quoted in questions. | [Provider reply](https://ask.openrouteservice.org/t/free-plan-in-an-app-with-a-paid-tier-license-cc-by-sa-4-0-personal-data-and-attribution-questions/8079/) indicates commercial Standard use and CC BY-SA 4.0 results. Attribution details, storage, current card and quota conditions not sufficiently verified. [Self-hosting](https://giscience.github.io/openrouteservice/run-instance/) adds a graph build and service. Defer. |
| Hosted GraphHopper | [Routing](https://docs.graphhopper.com/openapi/routing) supports ordered road journeys. [Pricing](https://www.graphhopper.com/pricing/) advertises 500 credits/day on Free without a card, noncommercial only, limited profiles and per-minute credits. Do not assume walking availability on Free or equate credits to calls. | [Terms](https://www.graphhopper.com/terms/) require account/key, provider and underlying map attribution, allow temporary client caching and require separate terms for API redistribution. No durable server cache assumed. Hosted profile limits and use restrictions rule it out for this pilot. |
| Local Valhalla | [Project guidance](https://github.com/valhalla/valhalla/blob/master/README.md) covers pedestrian, auto and bicycle routing. Local routing has no vendor quota, key or billing requirement. Public demo has identification and usage conditions. | [MIT licence](https://github.com/valhalla/valhalla/blob/master/COPYING) requires notices. Local OSM graph tiles require build storage, memory and updates. No pilot sizing or independent matrix contract verification. Extra multimodal scope provides little benefit here. Defer. |

**Local data rules.** [OSM](https://www.openstreetmap.org/copyright) permits commercial and noncommercial use under ODbL. Credit © OpenStreetMap contributors and link the licence on outputs. Keep graph snapshots separate from CC0 records. Check derivative database share-alike, access and notice requirements before public use or redistribution. Local processing has no hosted cache TTL. Record extract date, profile, engine version and review expiry. Do not publish graph files or reusable route tables without review. [Geofabrik India](https://download.geofabrik.de/asia/india.html) listed a roughly 1.6 GB national input during review, before graph build. Seek a permitted buffered local extract instead. No broad download approved.

## Hosting terms · 19 December 2026

[Dated provider register and limitations](DEPLOYMENT.md#provider-evidence). Public documentation only. No dashboard or account-specific verification. Recheck pricing, shared quotas, inactivity, extension support and hard stops before any authorized provisioning. No change to publication rights. Public content limited to application assets and cleared CC0 metadata. External guides remain links only.

[Neon Stage A sources](DEPLOYMENT.md#task-97-stage-a--19-december-2026) reviewed 19 December 2026. Published compatibility and limits only. No hosted data or catalogue import authorized.

20 December 2026 · [PG18 and PostGIS review](../db/preview/README.md). Target settings supplied by owner. No hosted data accessed.

20 December 2026 · [Hosted results](../db/preview/README.md) supplied by owner via Neon plugin. Schema installation does not authorize catalogue ingestion.
