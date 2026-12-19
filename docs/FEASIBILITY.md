# Phase 0.6 · Technical review · 14 December 2026

**Technical direction approved under [D40–D54](DECISIONS.md).** Specific provider activation remains conditional. Synthetic results are not production metrics. Proceed to design with conditional transport coverage. No production providers, accounts, subscriptions or dependencies configured. Scope stays frozen.

## Local experiments

Apple M4 arm64, 16 GiB, about 130 GiB disk available. Node 22.20.0. From the workspace run `node research/phase06/bench.cjs 10` separately with 6, 10, 16 and 24. [Search experiment](../research/phase06/bench.cjs) uses 10 warmups then seeds 1–100 per size, minute windows, synthetic metric travel times, one required stop, a 420-minute day, a 500-unit cap and positive rewards. One run, warm p95 milliseconds. RSS is whole-process peak per size, including other methods and runtime.

| Candidates | Greedy / bounded p95 | Pruned exact / subset DP p95 | Greedy / bounded total reward | Bounded cuts / 100 | Peak MiB |
|---|---|---|---|---|---|
| 6 | 0.003 / 0.090 | 0.016 / 0.074 | 2478 / 2876 | 0 | 51.5 |
| 10 | 0.012 / 0.613 | 0.406 / 0.328 | 3226 / 3787 | 0 | 50.5 |
| 16 | 0.022 / 1.913 | — | 3857 / 4588 | 81 | 50.1 |
| 24 | 0.029 / 2.690 | — | 4380 / 5076 | 100 | 50.9 |

All returned solutions passed ordered replay. Bounded results equalled exact scores on all 200 smaller instances. Six-stop exhaustive ordered subsets also checked. No optimality claim at 16/24. Replay p95 under 0.002 ms measures only a tiny arithmetic loop. No network, persistence, uncertainty or group scheduling. AT19 and production targets remain untested.

Run [repair checks](../research/phase06/cases.cjs) with Node. Six assertions passed on a fixed four-stop grid and five caps, including a ₹50 overrun, unknown shared cost, protected endpoints, shift before deletion and no valid repair. No general repair optimality claim.

**Algorithm proposal.** Audit fixed sequences first in linear time in the number of checks. Use deterministic ties and a greedy incumbent, then feasibility-pruned depth-first search with a work cap and explicit incomplete status. Exact search is factorial worst case with shallow recursion. The experiment sorts feasible choices and caps at 12,000 expansions, not a release limit. Greedy alone lost reward. DP takes up to O(n² 2ⁿ) time and O(n 2ⁿ) storage here. Earliest finish dominates only for identical cost/reward state with waiting allowed. Multiple day budgets and fixed events complicate dominance. Keep DP as a reference. Defer a constraint solver until evidence shows quality gaps. Repair lexicographically after hard and fixed checks by removals then time displacement. Re-audit globally.

## Transport findings

[India_GTFS Maharashtra metadata](https://github.com/reclaimchennai/India_GTFS/blob/main/maharashtra/README.md) lists MIT for suburban rail. SHA-256 matched. [Inspector](../research/phase06/inspect.py) takes a local suburban-rail.zip path, checks the pinned digest and reads without extracting. Feed kept in temporary storage. No upstream production clearance assumed. Skip MSRTC OCR feed with unstated rights.

- Version 20261204 through 20271204, 9 routes, 123 stops, 3,721 trips, 53,554 stop times, 863 departures at or beyond 24:00. Five weekly calendars, no date exceptions file. Zero detected sequence/time inversions or unresolved trip/stop/service references. Python scan about 0.1 s and 30 MiB process peak. Routing graph memory unmeasured.
- Sunday 20 Dec 2026, same service day only. CSMT–Panvel 96 outward and 88 reverse runs, 68/60 wholly within 06:00–21:00. Train 98027 matches [RailTribe](https://railtribe.in/map/train/98027-mumbai-mumbai-csm-terminus-panvel-local) at 06:00–07:20. No single trip ID joins CSMT and Neral. Train 96107 splits into two IDs at Kalyan at 06:16. Combined 04:47–06:51 matches [Mumbai Rail Guide](https://mumbairailguide.in/en/route/csmt-to-neral). Do not infer a change of vehicle or stitch solely by number.
- No destination stops identified for Lonavala, Matheran or Alibaug in this sample. [Central Railway](https://cr.indianrailways.gov.in/offerings/schemes-and-services/preview/1122) publishes holiday exceptions. Secondary spot checks cannot verify current operations. Upstream timetable vintages vary. No guaranteed refresh cadence established. Require licence chain, notices, change checks, operator comparisons, exceptions, previous-service-day handling and transfer tests before supporting any leg. Keep curated ranges and supplied journeys primary.

**Roads.** Use Haversine only to shortlist, curated ranges for reviewed legs and explicit traveller durations elsewhere. [openrouteservice plans](https://account.heigit.org/info/plans) and [terms](https://account.heigit.org/info/tos) remained unreadable. [Support](https://ask.openrouteservice.org/t/free-plan-in-an-app-with-a-paid-tier-license-cc-by-sa-4-0-personal-data-and-attribution-questions/8079) identifies CC BY-SA 4.0. Exact attribution, result storage, card requirements and live quota remain gates. Do not depend on staging figures.

[OSRM](https://github.com/Project-OSRM/osrm-backend) needs extract, partition, customize, then serving. [Western Zone](https://download.geofabrik.de/asia/india/western-zone.html) was listed at ~208 MB compressed. Clip to a buffered corridor, retain BSD notices and [OSM attribution and applicable share-alike](https://www.openstreetmap.org/copyright). A local trial is plausible with a proposed 4 GiB RAM and 10 GiB scratch budget. Neither Docker nor OSRM found on PATH. Build, ARM compatibility, peak memory and route accuracy untested. Keep off the free web instance.

## Approved stack and conditional services

React, TypeScript, Vite and Leaflet. One Express API on [Node 24 LTS](https://nodejs.org/en/about/previous-releases), pure TypeScript rules shared across entry points, validated inputs with Zod. PostgreSQL with SQL migrations, pg and [PostGIS](https://supabase.com/docs/guides/database/extensions/postgis) geography/GiST for proximity. Relational claims, participants, entitlements and revision transactions favour SQL over [Atlas Free](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) (0.5 GB, 100 ops/s). MongoDB remains viable. Use indexed facts and full-text search first. Add [pgvector](https://supabase.com/docs/guides/database/extensions/pgvector) only if measured retrieval misses justify it.

Use Supabase Auth [OAuth](https://supabase.com/docs/guides/auth/social-sign-in/auth-github) for saved data. Verify tokens, scope ownership and reviewer actions server-side, apply row policies and least privilege. [Built-in email](https://supabase.com/docs/guides/auth/auth-smtp) is team-only and rate limited. Guests need no login. Vitest for rules, fast-check for invariants, Supertest for API and Playwright for journeys. Request-bound work first. Use a worker thread if search blocks requests. Resume persisted jobs on demand before adding queues. No Redis, separate vector store or microservices.

## AI and cost gates

- Use a provider adapter for extraction and tool calls. [Groq GPT-OSS 20B](https://console.groq.com/docs/rate-limits) Free shows 30 RPM, 1,000 RPD, 8,000 TPM and 200,000 TPD shared by organization. At 4,000 counted tokens per call, at most 50/day before other usage or retries. [Strict structured output](https://console.groq.com/docs/structured-outputs) must be separate from [tools](https://console.groq.com/docs/tool-use/overview). Review [data controls](https://console.groq.com/docs/your-data) and [billing](https://console.groq.com/docs/billing-faqs). No paid upgrades.
- [Gemini 3.1 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite) advertises free standard input/output, tools and structured outputs. [Limits](https://ai.google.dev/gemini-api/docs/rate-limits) require account confirmation. [Free data terms](https://ai.google.dev/gemini-api/docs/pricing) warrant synthetic-only evaluation. No live inference or automated provider switching.
- Start with reviewed extraction. Flag unsupported values against original text. At flagship use [LangGraph.js](https://docs.langchain.com/oss/javascript/langgraph/thinking-in-langgraph) for stateful branching and interrupts. Retrieve allowed records, attach claim IDs, audit, propose edits, recheck, request approval. Persist redacted checkpoints in Postgres. Idempotent writes on resume. Proposed caps of one transient retry respecting provider delay and two replans. Stop on quota exhaustion. Separate reviewer gate for catalogue diffs. Compare citation correctness, omissions, retained stops, token use and reviewer minutes against manual work. Benefits unmeasured.
- Development ₹0 incremental on existing hardware. Internal demo ₹0 conditional on free capacity. One [Render Free](https://render.com/docs/free) service serves the built UI and API. [512 MB, 0.1 CPU](https://render.com/articles/from-side-project-to-production-scaling-your-first-app), 750 workspace hours/month, 15-minute idle sleep, ephemeral disk, [5 GB outbound](https://render.com/docs/outbound-bandwidth) and [500 build minutes](https://render.com/docs/build-pipeline) on Hobby. One 31-day month can consume 744 hours. No separate always-on worker.
- [Supabase Free](https://supabase.com/pricing) includes 500 MB database, 5 GB egress, 50,000 monthly active users and possible pause after one inactive week. [Two active projects shared across owner/admin organizations](https://supabase.com/docs/guides/platform/billing-on-supabase). Keep archives out. Use provider subdomains. Flagship ₹0 only as a quota-limited portfolio demo. Render advises against production use. No uptime commitment. Verify shared account headroom and payment settings before deployment. No billing attachment or paid failover. Suspend optional services when exhausted. Hosting exhaustion can take demo offline.

## Effort and next review

At 5–7 hours/week, estimate 12–18 h design, 35–50 foundation and data, 40–60 audit and constraints, 45–65 planning and repairs, 18–27 internal integration. Internal total 150–220 h. Add 65–100 h expanded and 90–140 h flagship including evaluation and deployment. Total 305–460 h excluding external permissions and ongoing upkeep. Reforecast after first real vertical slice.

After approval, HLD should trace one manual audit through evidence, dated legs, per-person costs, findings and revision boundaries. LLD should start with the pure evaluator, range outcomes and tests for AT02, AT04–07 and AT10. Review before application setup.

## Geographic readiness

Task 9.1 · 19 December 2026 · Recommendation only. [Source and rights matrix](DATA_SOURCES.md#geographic-source-review). Demand indicators are leads, not measured intent among Mumbai or Navi Mumbai residents.

| Decision factor | South Mumbai · Gateway of India and CSMVS | Lonavala–Khandala area · existing Malavli sample |
|---|---|---|
| Traveller value and same-day fit | [District](https://mumbaicity.gov.in/en/tourist-place/gateway-of-india/) highlights a major attraction and [nearby museum](https://mumbaicity.gov.in/en/tourist-place/chhatrapati-shivaji-maharaj-vastu-sangrahalaya/). A compact pair to compare after arriving in town. | [Solo trip question](https://www.reddit.com/r/mumbai/comments/1qh6xdr/lonavala_daytrip_from_mumbai_solo_female_traveller/) illustrates transport uncertainty. The researched cave and fort approaches span about 11 km north to south. A single-day combination is unverified. |
| Identity, reuse and maintenance | Two CC0 identities, types and site points. District corroboration and one direct museum visitor page to monitor. Two sites to recheck. No verified entrances or cleared operating set. | [Four CC0 attraction identities and site points](LONAVALA.md). [Second pass](CAVES_REVIEW.md) still yielded zero eligible entrances. Multiple authorities, fees, seasonal restrictions and approach checks. |
| Transport and cost | Harbour corridor is relevant to Navi Mumbai. Station access, local transfers, outbound and return times remain manual. | Rail plus last-mile and trail access need separate evidence. Manual estimates only. |
| PostGIS and ₹0 | Two local reference points can support proximity without a hosted dependency. | Same technology and no required fee for reference lookup. More field verification before meaningful routing. |

**Recommend only South Mumbai, Gateway of India ↔ Chhatrapati Shivaji Maharaj Vastu Sangrahalaya (CSMVS).** This tests finding a second place without retyping names. Coverage is limited to reference discovery. A read-only PostGIS ST_Distance check on the two Wikidata P625 points as WGS84 geography returned 597.79 m (display about 600 m straight-line). No rows stored. Pin precision and possible site-centre offsets limit interpretation. Walking access, route length, gates, durations, fares and day-specific access remain unverified. Do not issue a trip assurance.

### Proposed integration path

1. **Reference lookup.** Pin reviewed CC0 label, type, QID, point, revision, retrieval date and reuse basis in a two-item versioned file. Resolve by ID or label locally. Use a parameterized read-only VALUES query with longitude first and geography distance for nearby suggestions. No traveller GPS or network request. Omit distance on missing coordinates.
2. **Separate access from discovery.** [Access points](../db/migrations/001_catalogue.sql) model entrance, parking or transit. [Release entries](../db/migrations/002_evidence.sql) require an entrance. A landmark pin cannot satisfy either requirement. Keep suggestions outside catalogue publication. Later, explicit selection could copy a label into a guest stop with a distinct occurrence ID. Set all unsupported fields to unknown and preserve journey invalidation. No silent conversion to verified evidence.
3. **Future evidence.** Only after gate and rights review, use immutable sources, claims and releases. Resolve dates, conflicting evidence and fee categories before exposing facts. Category-dependent prices cannot be treated as a universal range. A future estimate needs directed gate IDs, mode, profile, snapshot, applicable departure interval, confidence and cost scope. Offer only applicable legs for confirmation, including shortcuts. Keep original manual inputs available. A route estimate cannot validate scheduled departures or returns. No change to the engine.

### Task 9.2 outcome

The first two proposed steps now work for two landmark names in custom mode. [Implementation](LLD.md#two-place-reference-selection) uses existing PostGIS and no hosted service. The API returns 598 m in either direction and the editor can add either name repeatedly without typing it. That removes name entry only. No independent entrance, route, cost, opening, visit length or schedule has been established. Operational catalogue publication stays blocked.

## Reduce manual effort

Task 9.3 · 19 December 2026

**Do not reuse previous journeys.** A draft leg has occurrence and name-based keys, duration, cost and sometimes a confirmed window. A reference ID identifies a landmark, not a visitor gate. Mode, exact endpoints including home and complete applicability are missing. Existing estimates on unchanged legs stay editable. Do not infer new legs from repeated names or an inverse route. Any future reuse would need matching ordered endpoints, mode, travel date, coverage of the whole possible departure range, current revision and explicit traveller confirmation. No persistent history.

**Conditional routing choice.** [Local OSRM with a walking profile](DATA_SOURCES.md#routing-screen) on existing hardware has no mandatory provider fee. Suitability for a public host, RAM, build time, extract rights and access geometry remain unproven. Before any estimate, independently verify both public access points, direction and connecting paths. Check snapping and graph boundaries manually. A missing gate, uncertain access or missing path must leave duration unknown. No time inference from the 598 m landmark separation. No live routing attempted.

**Navigation measurement.** Same Chrome development preview, blank custom draft, Gateway selected, no operating assumptions. In d84d817 the guided path used Jump to findings → Review visit 1 opening hours → three Tab presses from the date selector to the ticket sales cutoff. The new single-visit overview shortcut reached the same control in one click. Return fare was also reached directly. This compares a specific guided path with a direct shortcut, excluding scrolling and data entry. Direct review buttons already existed for individual findings. Multi-visit groups require expansion. No claim about overall completion time or participant preference.

## Public preview decision · 19 December 2026

[Deployment assessment](DEPLOYMENT.md) supersedes earlier free-hosting estimates. No-go for launch today. A personal demonstration may fit ₹0 with verified non-billable isolated limits. Simultaneous app and database availability is not guaranteed. Keep local operation if workspace risk or mandatory payment details cannot be avoided.
