# Bhaja and Karla · Task 5.2 · 16 December 2026 IST

**Approved at 1bc65c1** — ingestion and publication remain blocked. Option B selected. See [guest implementation](LLD.md#temporary-guest-audit). Stop desk research until new evidence arrives. [Technical comparison](#guest-audit-options) below.

## Two bounded passes

Inspected public pages and search-index extracts on the date above. No bookings, automated extraction, direct contact or field verification. No operational checked_at or validity dates assigned. The [original manifest](LONAVALA_CANDIDATES.json) and private worksheet remain unchanged.

| Field | Bhaja Caves · mh_bhaja | Karla Caves · mh_karla |
|---|---|---|
| Identity and site position | CC0 [Q854709](https://www.wikidata.org/wiki/Q854709) | CC0 [Q6372431](https://www.wikidata.org/wiki/Q6372431) |
| Public visitor entrance / coordinates | Unknown / unknown | Unknown / unknown |
| Indian adult admission, counter and online | Competing leads, no eligible rate | Competing leads, no eligible rate |
| Operating window | Conflicting guides | Conflicting guides and seasonal uncertainty |
| Ticket cutoff / last entry / special closure | Unknown / unknown / unknown | Unknown / unknown / unknown |
| Visit duration | Restricted estimate | Restricted, no usable upper bound |
| Valid operating dates / verified claims | None / 0 | None / 0 |

**2/2 identities, 0/2 gates, 0/2 gate pins, 0/6 usable fee, hours or duration fields, 0 eligible stops.** All four original candidates remain blocked. Different channels, visitor categories and dates can explain apparent conflicts. Preserve competing reports privately. No claim pair has been proven applicable to the same requested date and scope. No eligible subset to generate.

**Authority pass.** The [National Monuments Authority list, rows 1858 and 1863](https://www.nma.gov.in/showfile.php?lang=2&level=0&lid=15&ls_id=21&nma_type=0#page=46) identifies the responsible circle for both sites. Use the [ASI Mumbai Circle directory](https://asi.nic.in/pages/Mumbai-Circle). Its external regional domain surfaced unrelated gambling material in indexed results. Avoid it. The [ASI FAQ](https://asi.gov.in/HQ/faq/) and [published rules](https://culture.gov.in/files/inline-documents/TheAncientMonumentsandArchaeologicalSitesandRemainsRules1959_20.03.2018.pdf#page=3) describe exceptions to default access. No verified site-specific schedule follows from a general daylight rule. The [ticket app](https://asi.paygov.org.in/asi-webapp/) returned zero readable lines. The [ASI open-data index](https://data.gov.in/keywords/asi) search surfaced spending information, no matching licensed gate or operating dataset in this pass. No inference of absence.

**Alternative pass.** Rechecked the two Wikidata positions. [Karla entrance photo metadata](https://commons.wikimedia.org/wiki/File%3AKarla_Cave_entrance.jpg) gives a camera position matching the site reference. This cannot locate ticket control. No corroborated entrance found in the indexed geographic search. No [OSM](https://www.openstreetmap.org/copyright) extract used. [State tourism](https://maharashtratourism.gov.in/cave/bhaja/) and [Karla trust guidance](https://shriekviradevsthan.com/karla-caves-visitor-info) supplied no cleared date-specific operating rule. Temple access cannot substitute for cave admission. The trust advises checking with ASI.

## Eligibility interpretation for review

The existing clearance gate is appropriate. Assess the specific fact, collection method and proposed use separately. A website-wide reproduction restriction alone does not decide the eligibility of independently gathered facts. This is project risk guidance, not legal advice.

- The Indian Copyright Office [handbook](https://copyright.gov.in/Documents/handbook.html) distinguishes facts from original expression. Its [manual §2.3](https://copyright.gov.in/Documents/Manuals/LITERARY_MANUAL.pdf#page=5) discusses original compilations. Record isolated facts in our own structure after checking rights. Do not copy prose, photos, layouts or systematically extract tables based on this distinction.
- Respect access controls and contractual restrictions independently. [ASI](https://asi.nic.in/pages/Copyright-Policy/) and [Pune district](https://pune.gov.in/en/website-policies/) require permission for reproduction and acknowledgement. Neither grants reuse of separate ticket or state sites. [Holidify terms](https://www.holidify.com/terms-of-use) were inaccessible on this retry. Retain the earlier restriction. A citation directs readers to a source. It grants no copying rights. Check linking conditions and avoid sensitive URLs.
- [GODL India](https://data.gov.in/Godl) requires covered data and attribution including provider, source, licence and identifier. Do not infer coverage from a government domain. [Wikidata CC0](https://www.wikidata.org/wiki/Wikidata:Data_access) covers structured item fields. OSM has separate ODbL credit and applicable share-alike obligations.
- An authorized written reply can verify a scoped fact. Confirm the sender's remit and permission to publish the normalized values and attribution separately. Keep correspondence private. Independent, lawfully observed board prices or redacted receipts can support a dated observation after checking venue rules, consent and reuse basis. Record the service date, observation time, category, channel and itemized admission separately. A receipt establishes one transaction, not future general pricing. Start as reported pending review. Never publish scans, personal details, QR codes or booking references. No visit required now.

## One inquiry, two separate records

Ask the Superintending Archaeologist, ASI Mumbai Circle, to confirm or route to each site custodian. No inquiry sent.

- **Bhaja Caves** — identify the ticket-controlled pedestrian entry separately from parking, trailhead and waterfall.
- **Karla / Karle Caves** — identify the cave admission point separately from temple access.
- **For each** — obtain a dated authority reply or current notice with a recognizable gate name and approach. Coordinates optional, both null until verified. Ask for a single ordinary operating date or effective interval, any exceptions, admission window, sales cutoff and last entry separately. Distinguish explicitly absent limits from unknowns. Ask for one Indian citizen aged 18+, standard non-concession admission, per person, counter and online separately. Confirm mandatory charges, exceptions and publication basis. A gate plus one usable dated claim is the proposed minimum for local trial review. No need to wait for every field.
- Record actual confirmation time in UTC and applicability dates in Asia/Kolkata. Confirm the intended trip date and recheck before release or a changed notice. Proposed next review within 30 days or earlier on expiry. Never extend the stated dates. No inferred duration. Leave unsupported fields unknown.

**Draft**

> Subject — Visitor access and admission confirmation for Bhaja and Karla Caves
>
> Dear ASI Mumbai Circle team,
>
> I am developing TravelFit, a trip feasibility tool. Could you confirm separately for Bhaja and Karla Caves the public cave entrance and approach, current effective dates, opening and closing times, closure days, ticket sales cutoff and last admission? What is the standard admission for one Indian citizen aged 18 or over without concessions, at the counter and online, excluding optional charges?
>
> May TravelFit store and publicly display these individual facts with attribution? Please suggest the preferred citation, applicable terms or responsible site office. A dated notice or official link would be helpful.
>
> Thank you.

## Minimal catalogue changes for later approval

**Provenance.** [SQL](../db/migrations/002_evidence.sql) already freezes source ID, citation, reuse basis and clearance. [Queries](../apps/api/src/catalogue/queries.ts) load inclusive claim dates. [Resolution](../apps/api/src/catalogue/evidence.ts) checks rights, date, check time and exclusive review deadline. [Presentation service](../apps/api/src/audits/service.ts) omits the date range and public citation. [Report](../apps/web/src/Report.tsx) shows IDs, timestamps, status and resolution reason.

For the first tiny release, pair each immutable source ID with reviewed public metadata in a version-controlled, append-only manifest. Add validFrom, validTo and optional publicSource { publisher, title, url } to [contract](../packages/contracts/src/index.ts) evidence. Use only approved HTTPS links, allow null for private correspondence, never forward raw citation or reuse_basis. Only cleared sources may be projected. Require matching metadata before real publication. Display the eligible attribution and date range beside existing review status. Keep older records readable by updating strict clients before sending new fields. Test against removal or alteration of old manifest entries. Any change gets a new revision ID and release. No migration needed at this scale.

**Category.** The [Ministry reply of 16 March 2026](https://sansad.in/getFile/lsapps/loksabhaquestions/annex/187/AU3876_bEqWGw.pdf?source=lsapps) distinguishes Indian, SAARC and BIMSTEC citizens from other foreign visitors under ASI pricing. It does not establish either cave's price or age rules. A domestic tourist label is ambiguous. A paise range cannot encode eligibility. For one confirmed category only, bind a fixed scope to the immutable release version in the same reviewed manifest. Require explicit matching request acknowledgement, e.g. Indian citizen 18+, standard counter ticket, and echo scope in results. Enforce before resolution on every audit path, including older clients. On missing or mismatched acknowledgement withhold scoped fees and flag unknown. Never infer nationality, collect ID documents or mix online and counter amounts. Preserve scope with replay metadata. No general tariff schema until multiple scopes are needed.

## Guest audit options

The current [editor](../apps/web/src/main.tsx) requires a populated catalogue. [Snapshot assembly](../apps/api/src/catalogue/snapshot.ts) requires a published version and loads unique IDs. The [engine](../packages/engine/src/audit.ts) consumes a versioned lookup of fee and hours plus visit duration, regardless of storage. No SQL or core arithmetic changes needed for either proposal.

| | A · Fill catalogue gaps | B · Guest-only itinerary |
|---|---|---|
| Request | Keep release and IDs. Add optional per-visit fee and hours assumptions, nullable duration alongside existing minutes or catalogue choice. | Separate strict guest request without version, source IDs or catalogue references. Task 5.3.1 accepts bounded names and drops them before evaluation. No coordinates needed. |
| Snapshot | Resolve first. Preserve original diagnostics. Overlay only absent or explicitly unknown fields on a detached per-occurrence lookup. Map back to original IDs for repeats. | Use server-assigned occurrence IDs, frozen request-only lookup, selected-day bounds, server asOf, rules and guest format revision. No release query. |
| Disagreement | Never overwrite a verified fact, estimate, closure, conflict, expired or reported evidence. Flag incompatible inputs and require review. Require explicit gap selection. | No catalogue matching, overrides or inferred identity by name. Label “Traveller assumptions only · catalogue not checked”. Never silently switch after a failed catalogue request. |
| Response and UI | Keep release metadata and diagnostics. Show original gap alongside traveller attribution. | Separate guest response with shared budget, schedule and findings, no fictional dataset, publication timestamp or claim IDs. Allow empty-state access and retain stale-response guards. |
| Rough effort including tests | 10–16 h, requires existing eligible stops. | 14–22 h, usable with zero records. Mixed itineraries deferred. |

**Recommend B first.** Proposed separate POST /api/v1/guest-audits reusing the existing limits and error handling. Inputs use ordered integer paise pairs or null, positive whole visit minutes or null and a single same-day window or null. [WindowRule](../packages/engine/src/schedule-input.ts) uses null cutoffs to mean explicitly absent. Task 5.3.1 supports partial hours through independent facts. Unknown restrictions remain unresolved. Do not silently infer unrestricted entry. No admission duplication in extras.

For either option keep 1–10 visits, n+1 legs, 16 KiB, bounded integers, same-day +05:30 validation, concurrency and rate limits. Reject forged status, refs, source and unexpected keys. Bound and render names as text. No request bodies in logs, database writes, browser persistence or analytics. Replay needs the same normalized input and evaluation metadata. Future AI can populate a reviewable draft only. Require user confirmation and identical validation.

**Feasibility check.** Five throwaway synthetic calls to the existing engine passed. Explicit traveller zero with full assumed hours met checked constraints. Unknown fee left cost incomplete. Unknown hours required confirmation. Unknown duration removed the return estimate. A known minimum one paisa above budget still conflicted despite unknown hours and duration. No guest endpoint implemented. Before shipping test empty catalogue, repeated names, edit races, malicious inputs, missing limits, privacy and continued catalogue isolation.
