# TravelFit session handoff

**22 December 2026 · D176 · Feature freeze · hosted acceptance pending**

The [homepage](../apps/web/src/Home.tsx) at `/` introduces both original examples and routes into `/audit`. History navigation preserves editor state within the tab. Public [ingress](../apps/api/src/production.ts) requires explicit opt-in, complete account settings and independent Basic readiness. Restricted remains the default. No hosted operations, new dependencies, migrations or changes to deterministic evaluation.

Focused local verification on the working tree based on `6ab9ea4` passed 64 distinct API/database cases (56 production, auth, guest and trip cases plus 8 durable controls) and 21 Chrome cases (4 homepage widths, 10 account, 2 guest acceptance, 5 compiled dashboard). Counts exclude reruns. Corrected a missing test service reference, ambiguous browser locator and TypeScript middleware return. Verified workspace types, API and preview builds, internal documentation links and Git whitespace. Vite reports a 503.89 kB minified JS bundle warning. Visually reviewed desktop and mobile. No consolidated rerun.

Next gate is owner review, then separately authorized exact-SHA restricted rehearsal, provider inspection, F04 and [hosted acceptance](DEPLOYMENT.md#hosted-acceptance). Require explicit approval before switching access. No public tag until accepted. Earlier evidence below remains historical.

## D175 · Pre-implementation review

D175 · [v1.0.0-beta notes](RELEASE_NOTES.md) separate implementation, local history, owner reports and pending hosted acceptance. Reviewed main at `6ab9ea48dba20d5f6abddf21f3b436e5eb0f4bd4`. No environment-only public switch. [Production](../apps/api/src/production.ts) accepts restricted only and Basic remains mandatory. Keep the existing restriction. Next decision requires separate authorization for a public access policy and implementation before exact-SHA [hosted acceptance](DEPLOYMENT.md#hosted-acceptance). No tag or public sign-off.

Documentation-only pass. Internal links, source references and Git whitespace checked. No new runtime tests, hosted operations or provider calls. Historical tests below apply to their original revisions.

## Sign-in behaviour

Verified login closes the dialog in place. Account retains recovery, while unverified users keep verification and resend actions. Passed 10 local authentication and 5 compiled saved-trip browser tests, frontend typecheck, production frontend build and whitespace checks. Await owner review before hosted acceptance.

## Navbar authentication button

Forest-green Sign in and Account trigger only. Frontend typecheck, production build and 9 authentication browser tests passed. Checked both states at 320, 375, 390 and 1280 px with mocked sessions. Existing navbar wrapping retained. Hosted acceptance remains pending.

## Authentication modal polish

D174 · `feature/authentication` from `8972966`. [Account dialog](../apps/web/src/Account.tsx) and [scoped styles](../apps/web/src/account.css) only. Grouped code actions, keyboard password toggles, field feedback and responsive account screens. Fixed duplicate form rendering found during inspection. 26 focused passes (12 client and saved draft, 9 authentication Chrome, 5 compiled dashboard Chrome). Workspace TypeScript, production frontend build and Git whitespace checks passed. Inspected local Chrome at 320×640 and 1280×800 with synthetic data, including registration, verification, recovery and account management. No hosted work or security changes. Await owner review before restricted hosted acceptance. Mail inspection and F04 remain open.

## Manual-code remediation baseline

D173 · `feature/authentication` from `d000d71`. Both email flows keep the original 256-bit secret and explicit POST. Legacy URL fragments are discarded. [Provider acknowledgement and inspection](DEPLOYMENT.md#phase-12-activation-gate) supersede the tracking-disabled flag. 94 focused passes (48 API, 34 database, 7 auth Chrome, 5 compiled dashboard). Workspace TypeScript, preview and API builds and Git whitespace checks passed. Mock mail and local test DB only. No migrations, dependencies or hosted changes. Await review before live tests. Hosted inspection, F04 and public approval remain outstanding.

## 12.8C.1 integration baseline

D172 · feature/authentication from `ae37d0623227dcb457cd95132a6056897bc04096`. [Restricted opt-in and incremental upgrade](DEPLOYMENT.md#phase-12-activation-gate) prepared locally. 68 distinct targeted passes (57 account grants, production, lifecycle, auth and guest HTTP, 8 durable quota and mock registration, 3 SQL). Workspace typecheck, API and production preview builds and whitespace checks passed. Unconfigured compiled entry rejected startup. No full rerun.

No hosted access, credentials configured, real email, merge or deployment. The complete PG18 transaction, hosted TLS, sender settings, delivery, restart behaviour, F04 and rollback remain unverified. Await separate approval before hosted work. Restricted only, ₹0 mandatory recurring cost.

## 12.8B · approved

D171 · `feature/authentication` at `63b0a7e88731a54df1e4b97e48aabeacd5a359dd` on Node 24.24.0. **962 distinct passes** across contracts 61, engine 248, API 383, web 80, SQL 14, database integrations 90, Chrome 81 and separate compiled dashboard 5. All 81 listed browser names matched once. Eleven compiled Basic rehearsals repeated existing cases. Workspace type checks, API and production preview builds, Git checks and npm audit passed (zero reported vulnerabilities). PostgreSQL 17.12 travelfit_test ledger matched all five migration files. Isolation, rollback, durable 5/minute, 20/hour and 50/day mail attempts, credential throttling, lifecycle, private saves, cleanup, evidence and guest regressions passed locally with mock delivery.

No code or harness changes. Corrected the release instructions to include dashboard verification. [12.8C gates](DEPLOYMENT.md#phase-12-activation-gate) remain closed. Hosted provisioning stops at 003, production omits accounts and only restricted access is supported. Await approval. No hosted activity or live mail.

## 12.8A baseline · approved

`feature/authentication` from `e167ff1`. D170. Features frozen. High severity gaps closed locally in [durable email and credential quotas](LLD.md#durable-abuse-controls) and [private state clearing](../apps/web/src/Account.tsx). Chrome reproduced both failed session discovery and a lost logout acknowledgement leaving private fields visible. Both regressions pass. Approval covered 005 only on travelfit_test. Replay returned no pending changes. SHA-256 `83eb80e02410c53e6e321d931fb580bb7311bac60d10569d40c82dea28367c69`.

**166 distinct focused passes** across 46 web/contracts, 44 API, 50 account DB, 14 SQL and 12 Chrome cases. Workspace typecheck, API and preview builds passed. The initial expired-attempt query required UPDATE privileges. Removed the unnecessary row lock without granting UPDATE. Verified independent quota reservations and delivery recovery using mocks. Cleanup stayed bounded per login, with no proof of the original 12.3 anomaly's cause.

**At 12.8A close.** No full suite, development migration, hosted work or live provider. [Activation gates](DEPLOYMENT.md#phase-12-activation-gate) remain closed. Preserve ₹0 mandatory cost and 25 December target.

## 12.7 baseline · approved

`feature/authentication` from `8885820`. D169. [Private dashboard and local checks](LLD.md#private-dashboard), [list contract](API.md#saved-trips). Explicit guest saves, day/weekend CRUD, quota and pagination, restored evidence and fresh audit. No new dependencies, migrations, hosted changes or real mail.

**119 distinct focused passes** across 59 contract/web, 36 HTTP, 12 trip database and 12 Chrome cases. Three compiled dashboard workflows exercised independent browser contexts, stale update preservation, cancellation, deletion, account switching, expiry, fresh audits and six trips across two pages. Nine authentication/guest browser regressions passed. Both builds and workspace typecheck passed. Enabled JS resolution in web test types for the existing local test DB helper. No full release run.

At 12.7, Keep Basic restrictions and hosted accounts disabled. Require global email quota enforcement, restart-safe abuse assessment, cleanup review, provider privacy, hosted role/TLS, capacity and F04 verification before activation. Keep ₹0 mandatory cost and the 25 December freeze target.

## 12.6 baseline · approved

`feature/authentication` from `2ee3588`. D168. [Local setup](API.md#local-authentication) and [authentication frontend](LLD.md#authentication-frontend). Registration, sign-in/out, account status, verification/resend, recovery/reset, change and deletion share one dialog. Existing editors remain mounted. No new dependencies or hosted operations.

**88 distinct focused passes** across 36 contract/web, 43 HTTP and 9 Chrome tests (7 account scenarios with mocked auth, 2 guest acceptance). Corrected one reset test that expected verification wording. Workspace typecheck and both builds passed. One separate compiled Chrome rehearsal used a temporary fictional account in travelfit_test for real registration, login, reload, unverified status and deletion. No full suite or live delivery.

At 12.6, dashboard and guest handoff were pending. Keep Basic protection and hosted account APIs disabled. Preserve the 12.8 global quota, restart-safety, cleanup review and hosted acceptance gates below.

## 12.5 baseline · approved

`feature/authentication` from `308177f`. D166–D167. [Verified-owner trip API](API.md#saved-trips) and [draft storage and restoration](LLD.md#saved-itinerary-persistence). Reused migration 004 and isolated account pool. No screens, dependencies, hosted changes or delivery. Authentication remains opt-in locally and disabled on the restricted preview.

**235 distinct focused passes** across 36 contracts, 45 web, 112 API/security/guest and 42 database cases (9 isolation, 7 sessions, 14 lifecycle, 12 trips). Workspace typecheck, Git whitespace and 22 new internal links passed. Fixed test harness errors in streamed body construction and account recreation. Verified both ten-visit shapes, same-owner races, access denial, revision conflicts, expiry, restored evidence and guest outage isolation. Final local test users, sessions and tokens all zero. No release-suite rerun.

At 12.5 there was no live provider configuration. Global email ceilings approved but inactive. Require enforcement and restart-safe abuse-control assessment before 12.8 hosted activation. Carry forward process-local throttling, unresolved 12.3 cleanup root cause, tracking/retention, production TLS/roles, PG18, capacity and F04. Keep Basic restrictions, ₹0 mandatory cost and the 25 December freeze target.

## 12.4 baseline · approved

`feature/authentication` from `2b6ff6e`. D165. [Lifecycle routes and limits](API.md#local-authentication) and [security design](LLD.md#account-lifecycle). Local-only, disabled by default. Discard-only mail in startup, in-memory capture in tests. No real sends, credentials, hosted changes, migrations, dependencies or frontend work.

**160 distinct focused passes** across 4 contract, 126 API/security/guest, 9 account isolation, 7 session DB and 14 lifecycle DB tests. Workspace typecheck and API build passed. Confirmed single-use races, replacement during hashing, obsolete login rejection, logout racing deletion, pre-registration revocation, expiry, cleanup, cascade deletion, mail timeout and outage isolation. Fixed a mock slot-release timing issue and an ambiguous timestamp in the test query. Final test users, sessions and tokens all zero. The full release suite was not rerun.

At 12.4, change/deletion and global mail limits were proposals. D166 records subsequent approval. Provider and hosted gates remained closed.

## 12.3 baseline · approved

`feature/authentication` from `69b992f`. D164. [Opt-in endpoints and thresholds](API.md#local-authentication), [implementation and benchmark](LLD.md#authentication-and-session-management). The compiled local server returned 404 by default and 200 with opt-in for session bootstrap. Liveness passed both times. No account routes in the hosted entry point. No frontend, email delivery, account verification, migrations, dependency or deployment changes.

**143 distinct targeted passes** including 8 contract, 119 API/security/guest, 9 account isolation and 7 authentication database tests. TypeScript workspace and API build passed. A cleanup probe once saw zero remaining where one was expected. Materialized the bounded batch, checked its initial 17-row fixture and verified one remained in the focused rerun and final database run. The original cause was not independently established. The [HTTP database tests](../apps/api/test/auth.db.test.ts) temporarily commit synthetic records on test only, then delete their own random users. Final local test users and sessions both zero. The 866-case Phase 11 baseline was not repeated.

At 12.3 hosted authentication stayed disabled and Basic protection remained intact. Public beta and freeze approval require separate security and hosted verification.

## 12.2 baseline · approved

Branch `feature/authentication` from `631f70b`. D162–D163. [Local setup](../db/local/README.md#account-isolation--task-122) and [database design](LLD.md#account-database-foundation). Local PostgreSQL 17.12 only. New role-specific socket rules precede trust. Original local HBA backed up privately before validation and reload. Both account logins rejected incorrect passwords, the other environment, postgres and TCP. Four new tables per database, zero users. Catalogue readers passed both checks.

Forced failure after 004 on test left zero account relations and three ledger entries. Replay found no pending work. Both ledgers match SHA-256 `6f0aedb744402dc1b1ba9dac6849b8302171fb22385767e1c8901e85b1636250`. Original manifests passed. Historical offline generator still emits only 001–003. Workspace typecheck passed after replacing a test-only ES2024 helper. **142 distinct targeted passes** across 14 SQL, 49 DB integration (9 new) and 79 guest/preview HTTP tests. Loopback was blocked in the sandbox, then allowed for the HTTP run. No repeat of the full Phase 11 suite.

**Email evaluation only.** [Brevo Free](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan) advertises 300/day and [transactional HTTPS](https://developers.brevo.com/docs/send-a-transactional-email). [Resend Free](https://resend.com/pricing) lists 100/day and 3,000/month with [domain verification](https://resend.com/docs/dashboard/domains/introduction). Prefer Brevo only if TravelFit can use a verified sender, separate credentials and an isolated free allowance. Never assume a separate key isolates quota. Otherwise consider an independent Resend setup with an existing domain. No provider selected, account accessed, quota consumed or paid fallback enabled.

At the 12.2 checkpoint account authentication was disconnected. No hosted changes, public release or freeze signoff.

## Phase 11 baseline · 11.5 local verification passed

D161. Tested HEAD `ae189ad05fc1285c205302516ea972b683768a1c` differs from feature SHA `93f50f19223ebb16946c4e2b5fd239ff62afbf0e` in 12 Markdown files only. This checkpoint changes browser grouping and release records only. No application, dependency, migration or infrastructure changes.

| 11.5 local verification | Passed |
|---|---:|
| Shared contracts / engine / API / frontend | 53 / 248 / 363 / 74 |
| SQL compatibility / database integration | 14 / 40 |
| Distinct Chrome cases | 74 |
| **Distinct total** | **866** |
| Compiled authenticated repeats, excluded from total | 11 (4 general, 2 sequencing, 5 weekend) |

Node 24.24.0, npm 11.21.3. Workspace TypeScript and production preview compilation passed. PostgreSQL 17.12/PostGIS 3.5.6 runtime restrictions and three migration SHA-256 checksums matched in both local environments before test-only database probes. npm audit reported zero known vulnerabilities across 247 dependencies at check time. Git connectivity, application comparison and whitespace checks passed.

**Browser isolation.** Four report cases hit the 30/minute audit guard after export tests joined the general group. Each failure snapshot showed throttling. The 26 retained cases matched the revised general test list. All five report cases passed on a separate local server, including one previously passing repeat. Continued the remaining groups and authenticated rehearsals without restarting the suite. No quota, fake clock, assertion or retry changes. The earlier empty priority input did not recur.

**Coverage.** Day and weekend audit, repair, selection and sequencing, explicit acceptance and stale edits, F01–F03, missing evidence and independent conflicts passed. Chrome checked keyboard and narrow layouts, PDF generation, matching print text and download, stale export removal and synthetic labels. Native save dialogs, other browsers and hosted performance remain unverified. Local ingress simulations, credentials, request sizes, cancellation and capacity checks cannot certify the provider edge.

**Outstanding.** Earlier deployment and use are owner-reported. No hosted services were accessed for verification. The sole external operation was the separately authorized npm advisory audit. Follow the [restricted owner checklist](DEPLOYMENT.md#owner-checklist-for-f04-and-functional-acceptance). Actual rollback ID/SHA, deployment, functional acceptance, F04 isolation, logs, resource and cold-start checks remain open. Public release stays blocked. Target 25 December 2026 IST. Await owner approval before recording hosted acceptance or completing the freeze.

| Review | Disposition |
|---|---|
| F05 | Deferred. Liveness still traverses bounded JSON processing. |
| F06 | Documentation addressed in 11.4. Independent ten/minute sequencing counters share one in-flight slot and the five/minute client allowance with selection. Runtime policy unchanged. |
| F07 | Deferred. Synchronous bounded search can delay the event loop. |
| F08 | Deferred. Weekend reconstruction rules span engine, contracts and UI. Retain replay checks. |
| F09 | Deferred. Runtime read access includes identity tables beyond the published catalogue view. Keep uncleared data out of hosted storage. |

### Previous checkpoint

**21 December 2026 · 11.3 approved · 11.4 documentation ready for review**

D160. Feature implementation closed at `93f50f19223ebb16946c4e2b5fd239ff62afbf0e`. The [README](../README.md), [engineering index](ENGINEERING_GUIDE.md), [demo](PREVIEW.md) and [release sequence](ROADMAP.md#release-sequence) now describe the deterministic compact MVP. The master brief and decision history retain superseded flagship objectives. No application changes, builds, test suites, new measurements or hosted operations in 11.4. Counts below are historical. Checked internal links, referenced paths, Git whitespace and five Mermaid diagrams rendered offline with the VS Code Mermaid runtime.

Await 11.4 approval. Only then consider 11.5 consolidated local verification. Separately record authorized restricted deployment, hosted functional checks, F04 security and operational acceptance, rollback readiness and unresolved blockers. Earlier owner-reported deployment does not prove the live SHA or acceptance of this candidate. Development freeze 25 December 2026 IST. No public release.

### Previous checkpoint

**21 December 2026 · 11.2 approved · 11.3 ready for review**

D159. The 11.2 checkpoint is now `8e33bae`. Day and weekend shortcuts focus existing sample loaders without replacing drafts. Reports explain verdicts, partial costs and accepted search limits. Print / Save as PDF and UTF-8 text download share one browser-only report. Draft edits remove exports. The catalogue regression caught and now excludes fixture version suffixes in synthetic names.

Local verification passed 124 distinct cases (74 web, 50 Chrome across 3 export, 15 custom/report, 10 weekend audit, 4 weekend sequencing, 12 selection, 2 coverage and 4 single-day sequencing), workspace TypeScript, production preview build and Git whitespace checks. Chrome generated PDF bytes and the print layout matched the downloaded text. Native save dialogs and other browser engines remain unverified.

Await 11.3 approval. Documentation and demo alignment remain for 11.4. Consolidated verification, hosted acceptance, F04 and freeze remain for 11.5. No hosted work or public release.

### Previous checkpoint

**21 December 2026 · Phase 10 and 11.1 approved · 11.2 ready for review**

[D157–D158](DECISIONS.md) set the compact deterministic MVP and 25 December freeze. Owner reports restricted Render deployment of Phase 10. Hosted functional acceptance and security sign-off remain separate and pending. No public release.

11.1 reviewed clean `9f7e65a`. 11.2 local remediation and regressions:

- F01. Accepted quotes previously survived expired departure windows. At 06:20 with ₹1,100 available, ₹1,150–1,250 and a false conflict became ₹250–350 known and needs confirmation. Removing only the outbound fare gives ₹750–850, but its missing duration also prevents verifying later windows. Preserve the draft, reconfirm in order and keep independently proven conflicts.
- F02. Weekend destination renames clear adjacent confirmations. Moving a point departure clears its window. Unconfirmed estimates stay editable and out of both requests. Date changes require review before submission. Unaffected legs and anchored ranges survive.
- F03. Chrome reproduced one stale preview and two checked permissions after successful weekend acceptance. Keying the panel to the accepted revision resets all three and alternative quotes. Late-response protections remain.

Workspace TypeScript and 110 distinct local cases passed (72 web, 38 Chrome including 12 selection, 2 coverage, 4 single-day sequencing, 6 repair, 10 weekend and 4 weekend sequencing). Corrected an ambiguous date-test locator. One existing priority input was empty on first run, then passed unchanged in the isolated selection rerun. Monitor at 11.5.

Review follow-up only. F04 remains a deployment gate for hosted SHA, anonymous access, ingress and quota isolation, credentials, logs, database readiness, cold starts, performance and rollback. F05 liveness body parsing and F06 sequencing counter documentation remain optional. F07 synchronous search, F08 duplicated weekend replay rules and F09 catalogue visibility remain deferred. Keep uncleared records off the hosted database.

Await 11.2 approval. Remaining checkpoints in the 7–10 h overall review budget are 11.3 polish and lightweight export, 11.4 documentation alignment and demo, then 11.5 consolidated release checks, restricted acceptance and freeze. No hosted operations or subsequent checkpoint started.

### Previous checkpoint

**21 December 2026 · Phase 10 verified locally · 10.8D ready for review**

D156. Owner approved 10.8C. Application SHA `0645230c0935076adadc8b720782b07bc67916e1` matched local main and origin/main at start. No application code changed. Fixed release coverage by registering both multi-day API files and isolating authenticated browser groups. Added three-day keyboard replay, ten-visit UI boundary, streaming, shared admission and proof regressions.

One local release run under Node 24.24.0 passed TypeScript, production preview build and 853 distinct cases (53 contracts, 248 engine, 363 API, 69 web, 14 SQL, 40 database integration, 66 Chrome). Eleven of those Chrome cases also passed with the authenticated compiled preview. Local travelfit_test PostgreSQL 17.12 and PostGIS 3.5.6, all three historical checksums matched before testing. No new migration. No production defect or affected rerun.

Await owner review. [Restricted Render instructions and fictional fixtures](DEPLOYMENT.md#phase-10-restricted-render-checklist). No hosted work performed. Hosted SHA, ingress and rate isolation, credential and log safety, performance, recovery and functional checks remain pending. Public release blocked. No next phase authorized.

### Previous checkpoint

**21 December 2026 · 10.8B approved · 10.8C ready for review**

D155. Started clean at 2e95398. [Weekend sequencing](API.md#weekend-sequencing-preview) supports up to eight mandatory visits, fixed same-day slots, protected preview and explicit re-audit. [Benchmarks and limitations](LLD.md#weekend-sequencing) support the 512-node cap. Dense eight-visit search checked 186 of 40,320 orders.

Workspace TypeScript, production preview build and 288 distinct targeted cases passed (104 engine, 53 contracts, 53 API, 69 web, 9 Chrome). Single-day sequencing ran separately from weekend tests. Keep isolated browser groups in 10.8D because the 10.8B combined selection/sequence run encountered shared 429s. No quota changes. Await 10.8C approval before consolidated release verification. No hosted operations. Hosted sequencing acceptance pending.

### Previous checkpoint

**21 December 2026 · 10.8A approved · 10.8B ready for review**

D154. Started clean at b8c2578. [Multi-day guest editor and audit](API.md#multi-day-editor-walkthrough) supports two or three days, synthetic example, directed estimates, overnight choices, daily and trip totals, correction navigation, edit invalidation and 413 recovery. Drafts remain in memory. Fixed-order checks only.

Workspace typecheck, production preview build, 67 web unit tests and 12 distinct targeted Chrome tests passed (5 new, 7 existing). Combined selection and sequencing initially exhausted the local quota. Both affected sequencing cases passed separately with limits intact. Weekend tests run in their own browser group to protect the shared audit allowance. No full release suite or hosted work. Hosted sequencing acceptance remains pending. Await review before further 10.8 work.

### Previous checkpoint

**21 December 2026 · 10.7 complete · 10.8A ready for review**

D153. Started clean at 4bf44bc. Added the [multi-day guest audit](API.md#multi-day-guest-audit) using the shared audit quota and admission pool. Database-independent evaluation, strict public output and sanitized failures. No changes to single-day schemas or the evaluator.

Workspace TypeScript and 163 distinct tests passed (50 contracts, 37 calendar and multi-day engine, 76 API including local ingress and single-day compatibility). Maximum fixture 10,566 bytes, padded 16,384 accepted and 16,385 rejected. No full release run, hosted operations, UI or optimization changes. Hosted sequencing acceptance remains pending. Await owner approval before any further 10.8 checkpoint.

### Previous checkpoint

**21 December 2026 · 10.7B approved · 10.7C ready for review**

D152. Started at 2931189. Three failing regressions exposed two lost lower-bound checks for overnight departures and dated visit limits. Fixed both in the [multi-day evaluator](LLD.md#deterministic-multi-day-audit). Added 13 cases including correlated admission and fare dates, calendar rollovers, duplicate nights, exact limits and 26 maximum charges. Corrected complexity bounds.

Workspace TypeScript passed. 399 distinct tests passed (243 engine, 49 contracts, 50 single-day service, 57 HTTP). All 37 calendar and multi-day engine cases also passed under America/Los_Angeles. No full release run or hosted operations. Hosted sequencing acceptance remains pending. Await 10.7C review and explicit 10.8 authorization.

### Previous checkpoint

**20 December 2026 · 10.7A approved · 10.7B ready for review**

D151. Clean start at e9bd082. [Deterministic multi-day auditor](LLD.md#deterministic-multi-day-audit) checks dated visits, directed legs, overnight commitments, daily and cumulative costs and final return. Engine-only structural input keeps schema dependencies out of production engine code. Parse through the immutable contract before evaluation. Workspace typecheck and 329 distinct cases passed (231 engine including 20 new, 48 contract, 50 existing guest/repair/optimization service tests). The 20 new tests also passed under America/Los_Angeles. No release suite, database, API exposure, UI or hosted operations. Hosted sequencing acceptance pending. Await owner review before 10.8.

### Previous checkpoint

**20 December 2026 · 10.7A ready for review**

D150. Clean start at c268015. Owner reports sequencing deployed. Hosted functional and security verification pending. [Temporal foundation](LLD.md#multi-day-temporal-foundation) adds a deterministic Kolkata calendar and immutable multi-day-1 contract. No evaluator, routes, UI, DB or deployment changes. Workspace TypeScript and 299 distinct tests passed (211 engine, 48 contracts, 24 guest/optimization service, 16 audit HTTP). Sandbox denied the initial loopback listener. HTTP tests passed with loopback access. Five calendar tests also passed under America/Los_Angeles. No full release run. Await 10.7A review and approval of 10.7B including day-of-charge rules.

### Previous checkpoint

**20 December 2026 · 10.6 approved · 10.4–10.6 local release checkpoint passed**

D149. Application 4ff673b. One consolidated run under Node 24.24.0 passed workspace TypeScript, production preview build and 765 distinct tests (41 contracts, 206 engine, 347 API, 60 web, 14 SQL, 40 DB integration, 57 Chrome). Six of the Chrome cases also passed against compiled Express with Basic authentication, including mobile sequencing and eight-visit exhaustion. Both local databases matched three checksums and runtime restrictions. Development catalogue empty. Added exact 40 KiB and one-byte-over fixed and streamed tests. No application changes or blockers. [Restricted deployment and acceptance](DEPLOYMENT.md#hosted-sequencing-acceptance--pending) remain manual and pending. Public release gated. No 10.7 work.

### Previous checkpoint

**20 December 2026 · 10.5 approved · 10.6 ready for review**

D148. Started clean at 7efeace. [Guest sequencing](LLD.md#guest-sequencing-integration) implemented locally. Reorder visits uses explicit fixed-slot permissions, proactive directed evidence, a bounded server preview and fresh acceptance audit. Workspace typecheck, production build and 397 targeted cases passed (41 contracts, 206 engine, 72 API, 60 web, 18 Chrome). Verified 320/1280 px, eight-visit truncation, stale edits, revoked grants, auth, admission and existing selection. [HTTP benchmark](LLD.md#local-http-measurements) measured 23.12 ms median for 751 dense audits and a 25.67 ms timer gap. No full release, DB or hosted operations. Public release gated. Await review before 10.7.

### Previous checkpoint

**20 December 2026 · 10.4 approved · 10.5 ready for review**

D147. Clean start at af67d20. Owner reports 10.3 manually deployed. No hosted checks this task. [Bounded sequencing and measurements](LLD.md#bounded-visit-sequencing) cover 1–8 mandatory occurrences. All 205 engine tests passed including 11 new cases and differential checks over every three-visit permission graph. Workspace TypeScript passed. Synthetic eight-visit unrestricted median 708.493 ms for all 40320 orders versus 13.979 ms for 751 audits at 2048 nodes (incomplete). Node emitted a module detection warning for benchmark output. No API, browser, database or full release reruns. Public release remains gated. Await review before 10.6.

### Previous checkpoint

**20 December 2026 · 10.3 approved · 10.4 ready for review**

D146. Clean start at 8976969. [Engine-only sequencing](LLD.md#fixed-slot-sequencing-baseline) enumerates authorized assignments to fixed starts and reuses the ordered evaluator and comparator. All 194 engine tests passed including 14 new cases and all 24 fully permitted four-visit orders. Workspace TypeScript passed. No API, browser, DB, full release or hosted reruns. Public release remains gated. Await owner review before 10.5.

### Previous checkpoint

**20 December 2026 · 10.2 approved · 10.3 ready for review**

D145. Started clean at afba3f1. [Chrome integration](../apps/web/test/optimization.spec.ts) at 320 and 1280 px verified missing → incomplete → supplied, separate IDs for identical names, a 20–30 minute shortcut with unknown then ₹0 fare, explicit acceptance and matching fresh audit. The initial test confused row position with visit ID after removal. Corrected the assertion. Reverse responses, mandatory changes, stale edits and departure-window checks passed. No production defect found.

Six repair outcomes share one correct relative same-origin expectation. Added explicit origin omission and redirect/header checks. Removed harness authorization injection. One consolidated run passed TypeScript, production build, 723 cases (38 contracts, 180 engine, 339 API including production security, 59 web, 54 DB, 53 Chrome), plus four repeated compiled Chrome cases with browser authentication. Three checksums matched in each local DB, runtime restrictions passed and dev stayed empty. No hosted operations. [9.8A security gates](DEPLOYMENT.md#restricted-deployment--20-december-2026) remain open. Await 10.3 review before any stretch work.

### Previous checkpoint

**20 December 2026 · 10.1 approved · 10.2 ready for review**

D144. Clean start at 3c697b0. [Proactive shortcut estimates](LLD.md#proactive-shortcut-estimates) implemented locally. Workspace typecheck, 38 contract tests, 57 web tests and 12 local Chrome optimizer cases passed, including 320/1280 px proactive entry. Six repair cases initially expected the old relative credential policy. Corrected the shared test assertion to same-origin without changing the client. Retried browser launcher with workspace Vite on PATH. No deployed changes or security sign-off. Public release gated. Await owner review before Task 10.3.

### Previous checkpoint

D142–D143. Started clean at 2788550. [Coverage helper](LLD.md#directed-journey-coverage) and five new tests. Workspace typecheck and 77 tests passed (38 contracts, 24 engine optimization, 8 API service, 7 web optimization). No HTTP, DB, browser or hosted reruns. Independent [security and case checks](DEPLOYMENT.md#restricted-deployment--20-december-2026) remain open. Public release gated. Await review before 10.2 UI integration.

### Previous checkpoint

D141. Owner reports 407fa3e deployed, Docker build, Neon startup, liveness and frontend access successful. [Pending checks](DEPLOYMENT.md#restricted-deployment--20-december-2026). Phase 10 subsequently approved. Source and documentation review only. No hosted requests, setup or test reruns. Public launch blocked.

### Earlier Render preparation

Hosted a801b60 rejected session/backend_tls. Check the live pg TLS socket before SQL instead of backend pg_stat_ssl. Retain all ten SQL checks. API compilation and typecheck passed, four focused tests passed. Loopback pg TLS with temporary trusted certificate and stubbed session response succeeded, untrusted certificate rejected. Ten predicates passed separately on local read-only test role. Next redeploy and check protected readiness. Hosted outcome pending.

Earlier diagnostic run. Owner reports Render built and uploaded c36c650 but database preflight rejected startup. Cause unknown. Replaced generic error with fixed driver and session categories. API typecheck and preview API compilation passed, three targeted tests passed. Read-only local PG17 test query passed ten predicates and correctly rejected backend TLS on the Unix socket. Next deploy the diagnostic commit manually and review only the sanitized category. No hosted changes. Public release blocked.

D140. [Restricted Render settings](DEPLOYMENT.md#future-manual-service-settings). 9 API and 6 browser-client tests passed. Clean preview build and minimal runtime imports passed. Chrome anonymous 401 and authenticated guest audit 200 under simulated ingress. Docker unavailable locally. Verify image, secret readability, actual proxy sanitization, Neon TLS, permissions and idle behaviour on restricted hosting. No public release or cloud changes.

Earlier D139. [Workspace and settings](DEPLOYMENT.md#render-preparation--20-december-2026). Owner confirmed isolated Hobby allowances. Reviewed scripts, guard, health and ignored paths. No tests repeated, git diff --check passed. Resolve exact ingress peer, probe forwarding, build isolation and restricted acceptance before deployment. No service, credentials, Git checkpoint or public release created.

### Previous checkpoint

D138. [Owner-reported hosted results](../db/preview/README.md). Do not repeat provisioning, migration or local DNS checks. [Next gate](DEPLOYMENT.md#render-acceptance-sequence) is isolated ₹0 Render eligibility and ingress compatibility. No runtime credential generated. Direct TLS, runtime probes, sleep and recovery pending. Public release blocked. Documentation and config review only, git diff --check, no tests repeated or hosted actions.

### Earlier preparation

D136. [Console steps](../db/preview/README.md) supersede local DNS and inspection instructions below. Owner reports PG18.7 and available uninstalled PostGIS 3.6.4. Generated tmp/migrate-preview.sql and verified three exact source files and hashes offline. No hosted writes or full suite rerun. D137 approved manual execution. Targeted review and digest checks passed. Await owner execution results. Render TLS, idle behaviour and public acceptance pending.

### Previous local approach

D134. Clean start at 268adf3. [Existing Neon PG18 target and staged SQL](../db/preview/README.md). No provisioning or SQL executed. Do not create a project or database. Owner confirmation only. D135. Neon plugin installed but unavailable in this session, browser unavailable and no local access configured. Run zsh -f db/preview/inspect.zsh interactively from root. Shell syntax and Git exclusion checked. Review private tmp/neon-inspection.txt after success and check idle suspension in Console. No redundant suite run. Separate approvals for DDL and migrations. Public launch blocked.

SQLSTATE 53000 regression, strict TypeScript and all 605 workspace tests passed (33 contracts, 180 engine, 338 API, 54 web). Preview built. Three immutable digests verified and first-install SQL generated offline. Runtime file ignore rule verified. No live credentials, database tests, browser rerun, service changes, AI, staging or push.

**19 December 2026 · Task 9.6 approved · Task 9.7 Stage A awaiting confirmation**

D132–D133. Clean start at 36a0dd8 matching origin/main. [Neon proposal and controls](DEPLOYMENT.md#task-97-stage-a--19-december-2026). Public terms reviewed. Actual Free eligibility, billing isolation, quota headroom and console choices pending owner confirmation. Await explicit Stage B approval. SQL requires separate authorization. Keep public launch blocked. Track quota suspension startup behaviour before release.

Documentation only. Node 24.24.0, npm run check passed strict TypeScript and 604 tests (33 contracts, 180 engine, 337 API, 54 web). Future local runtime path confirmed ignored. No account access, provisioning, SQL, hosted tests, service changes, credentials, staging, commits or pushes.

**19 December 2026 · Task 9.5 approved · Task 9.6 local preparation complete for owner review**

D130–D131. Clean start at 126032f matching origin/main. [Runbook and evidence](DEPLOYMENT.md) cover explicit production boot, shared-origin assets, ingress admission, hosted reader guards, read-only migration preflight and local packaging. Public deployment remains blocked. Await separate [Task 9.7](ROADMAP.md) approval and account verification. No cloud access, live AI or routing, historical SQL changes, staging, commit or push.

Strict TS and 706 cases passed (33 contracts, 180 engine, 337 API, 54 web, 14 schema, 40 database, 48 browser). Four Chrome repeats on compiled Express passed. Clean offline build and runtime-only install, SIGTERM, local checksums, restricted roles and empty dev verified. Fresh full and production npm audits clean after sandbox DNS retry. Git and output review found a password variable reference in source and compiled code, no embedded secret. Hosted TLS chain, permissions, cold capacity, proxy policy and financial isolation remain unverified.

## Historical checkpoints

**19 December 2026 · Task 9.4 approved · Task 9.5 review complete, owner review pending**

D128–D129. Started clean at 53728a6 matching origin/main. [Public preview assessment](DEPLOYMENT.md) recommends no public deployment today. Conditional single-origin Render Free + Neon Free, split Vercel Hobby frontend fallback. Both require account isolation, no billing exposure, production boot, proxy and DB controls. Actual provider accounts and card status unknown. Keep local deterministic preview. Await [Task 9.6](ROADMAP.md) approval.

Documentation only. npm run check passed with strict TypeScript and 596 tests (33 contracts, 180 engine, 329 API, 54 web). Both builds and production dependency tree check passed. Read-only PG 17.12/PostGIS 3.5.6 checks and three historical checksums per DB passed. Seven dev tables empty. No migration, fixture setup or browser rerun. Previous 698 total remains historical. No fresh dependency advisory clearance. No accounts accessed, infrastructure changes, AI or routing requests, staging, commit or push.


Read [instructions](../AGENTS.md), [context](PROJECT_CONTEXT.md), [decisions](DECISIONS.md), [PRD](PRD.md), [roadmap](ROADMAP.md), [HLD](HLD.md), [LLD](LLD.md#task-62--protected-adapter), [API](API.md#extraction-contracts--offline-only) and [extraction handoff](EXTRACTION.md#task-62--offline-integration).

- D81 records the clean checkpoint `642ac44` matching origin/main. GroqCloud Free 20B adapter, offline smoke rehearsal, consent-gated route and separate admission controls tested through injected responses. Ordinary and demo launchers leave extraction disabled. No account changes. See D82 for the subsequent one-shot result. Git exclusion confirmed for the dedicated local file.
- Baseline 321 passed. Final 338 passed including 20 contracts, 104 engine, 109 API, 26 web, 14 schema, 38 database integration and 27 Chrome cases. Strict TypeScript and all builds passed. Both runtime database checks and three hashes per database passed before and after. Development catalogue stayed empty. Existing suite writes confined to travelfit_test. No dependency changes. Offline npm audits reported zero, no fresh advisory lookup. Git-visible credential and restricted path checks clean. No staging, commit or push.
- D82 · One authorized Coral Pavilion request. Credential available through the server loader, ignored with mode 0600. HTTP 200, openai/gpt-oss-20b, strict format accepted. 1,449 prompt + 197 completion (44 reasoning) = 1,646 tokens. Adapter 765 ms, smoke 769 ms. Reported remaining requests 99/100 and tokens 6,027/8,000. Runtime invalid_output at root. No accepted candidate, source or semantic checks. Explicit free admission and missing fields unverified. No raw payload retained.
- D83 · [Offline diagnostics](EXTRACTION.md#offline-validation-diagnostics--17-december-2026) prepared with prompt extraction-v2 and unchanged provider schema. Synthetic Coral Pavilion accepted, including explicit zero admission and all remaining slots null. Seven synthetic relationship failures diagnosed. No new live request. First failure remains unidentified.
- 349 passed (337 prior plus 12 new), one preserved test deliberately excluded because it runs all 26 fixtures twice. Used individual type, test and build commands instead of the unfiltered root check. Six-case offline mock subset only. Counts: 20 contracts, 104 engine, 120 API, 26 web, 14 schema, 38 database integration and 27 browser. All three migration hashes matched per database. Development tables remained empty. Credential metadata ignored and 0600. Git-visible scan clean.
- D84 · All 350 tests passed, including the full offline mock benchmark (20 contracts, 104 engine, 121 API, 26 web, 14 schema, 38 database integration, 27 browser). Strict types, builds, both database checks and all three hashes per database passed. Seven development tables remained empty.
- [Second smoke](EXTRACTION.md#second-coral-pavilion-attempt--17-december-2026) · HTTP 200, 1,661 tokens, 436 ms end-to-end. One visit and zero journeys. JOURNEY_COUNT_MISMATCH at legs. Independent excerpt check 3/4 exact. No raw content retained. Stop for review. No further model calls, live evaluation, Task 6.3, ordinary activation, commit or push.

- D85 · 378 passed including all 350 prior cases and 28 new API regressions. Updated v3 prompt expectation and exercised partial-leg rejection while retaining raw empty-leg rejection in contract tests. 149 API tests. Full offline 26-case scores unchanged (26 structured, 25 accepted, 28/65 supplied). Strict checks, builds, database restrictions and three hashes each passed. Seven dev tables empty. Credential ignored, 0600. Git-visible scan clean.
- [Third smoke](EXTRACTION.md#deterministic-normalization-and-third-smoke--17-december-2026) · One request, HTTP 200, 1,752 tokens, 879 ms including inspection. Raw one visit and zero legs, two deterministic null legs, four exact excerpts. Runtime, source and semantic checks passed. No raw payload retained. Await owner review before any small live evaluation. No further requests, frontend, commit or push.

- [D86–D87 representative results](EXTRACTION.md#representative-evaluation--17-december-2026) · 4/4 attempted, 3 completions, 1 accepted (overnight). HTTP 400 on complete and two short monetary arrays. Known 5,210 tokens across three. Raw counts unavailable for malformed candidates. Hold broader benchmark pending review of focused diagnostic and range representation proposals.
- All 378 tests passed again, strict checks and builds passed, three migration hashes matched per database and seven development tables empty. No runtime, dataset or configuration edits. No more requests, frontend, commit or push.

- D88–D89 · [Results](EXTRACTION.md#named-bounds-and-development-re-evaluation--17-december-2026). Four attempts, two provider structured generation failures, one unsafe monetary context rejection, one successful repeated visit. 8/29 supplied delivered. Known usage 4,154 tokens. Hold full benchmark. No further requests, activation, frontend or Git checkpoint.
- 405 passed (378 retained and 27 new API tests). All builds, strict types, 26-case offline control and database checks passed. Three migration hashes each matched. Seven development tables empty. Credential ignored, 0600, Git-visible scan clean. No application contract, dataset, guest, engine, frontend or migration changes in D88.

- D90–D91 · [120B comparison](EXTRACTION.md#controlled-120b-comparison--17-december-2026) · 4 attempts, 3 completions, 2 accepted, only overnight fully correct. Both models 1/4 fully correct. Await review of proposed offline simplification. No more live calls, default change, frontend or Git checkpoint.
- 408 passed including three model control regressions. Full offline benchmark unchanged. Mobile guest test timed out twice awaiting submission with an empty zero-price input observed. Full suite then passed with tracing and again under default settings. Root cause unresolved. Strict checks, builds, both database checks and three hashes each passed. Seven dev tables empty. Git scan clean, credential ignored and 0600.

- D92–D93 · [Prototype results](EXTRACTION.md#fact-prototype). Baseline e7f23c0. Four attempts, three valid lists, one accepted candidate with two wrong names and zero complete cases. Hold broader evaluation and frontend. Review an offline semantic rejection gate. No more calls, commit or push.
- 460 passed including 52 new tests. Synthetic fact assembly 28/28, previous 26-case control unchanged. Type checks, builds, both databases and three historical hashes each passed, development catalogue empty. Credential ignored 0600. Git-visible scan clean.
- Bounded mobile investigation. Three instrumented trials preserved zero but recorded scheduled focus moving from start to name. Test now waits for intended focus and checks zero before submit. All 27 browser cases passed. Earlier zero loss not conclusively explained. No editor or timeout change.

**Ownership exercise** — Explain why a preview may go stale after a budget edit even when the proposed start still fixes the same arrival conflict.

20 December · Inspection retry. Exact c-5 hostname accepted. Password-free verify-full probe failed at DNS even outside sandbox (ENOTFOUND). No hosted TLS or SQL result. Local PG17 test role passed 14 read-only statements with local identity substitution. Inspection now reports sanitized failure categories and SQL line/state, 30 s connection allowance. Retry from owner terminal. No full suite rerun.
