# TravelFit deployment · 22 December 2026 IST

## Phase 12 activation gate

**Restricted by default. Public activation needs owner approval.** [Production config and ingress](../apps/api/src/production.ts) and the [hosted entry](../apps/api/src/production-main.ts) always check Host and any Origin. Only exact GET/HEAD liveness bypasses forwarding checks. Both modes require HTTPS and a valid client IP in the forwarding chain for other requests. The provider must overwrite untrusted headers. Application consistency checks alone cannot prove that.

### Public beta decision

1. First complete [restricted settings](#restricted-settings) and [hosted acceptance](#hosted-acceptance) on the exact candidate. Verify 004–005, writer privileges, mail handling, headroom, independent clients and rollback. Preserve the restricted deployment ID, SHA and secret version privately. Do not open access if any gate fails.
2. After separate approval, stage **one coordinated configuration change** on the same Free Docker service. Set Render environment variable `TRAVELFIT_ACCESS_MODE=public`. In runtime file `/etc/secrets/travelfit.env` remove the entire `TRAVELFIT_PREVIEW_PASSWORD` line and add `TRAVELFIT_READINESS_PASSWORD=<fresh-independent-secret>` (32–128 characters A–Z, a–z, 0–9, underscore or hyphen). Generate privately with a password manager. Remove duplicate variables from other sources. Never leave the old key empty. If changes cannot be staged together, suspend traffic until the configuration is complete.
3. Keep `NODE_ENV=production`, Render-managed `RENDER=true`, `PORT`, `RENDER_EXTERNAL_URL`, direct `TRAVELFIT_DB_HOST`, reader `TRAVELFIT_DB_PASSWORD`, all five account settings below, Docker commands, HTTPS origin and health path unchanged. No local flags or obsolete tracking setting. Restart the same reviewed SHA. Unknown modes, absent gate credentials, opposite-mode secrets or incomplete public account settings fail startup. Configuration validity cannot prove delivery or live DB permissions.
4. Public access opens the listed HTML shells, hashed assets and reviewed API paths. Other paths are denied. Readiness requires its own Basic user `readiness`. Guest calculations remain available without a session. Private data still requires verified ownership. Keep signed-in browser CSRF, quotas, request bounds and CSP. No database operation accompanies the switch.

### Hosted acceptance

Pending separate authorization. Record the restricted rollback ID, exact SHA, configuration version and database recovery point before any change. Use synthetic trips, controlled mailboxes and two private browser profiles. Record only sanitized results and timings.

1. Verify the deployed SHA, startup, two role identities, TLS, five ledger digests, forced RLS and no writer warnings. Confirm the service remains free. Under restricted access run the following in a private terminal. Curl prompts for the preview password. Do not paste it into commands or capture headers.

```sh
base=https://travelfit-preview.onrender.com
for endpoint in /api/v1/health/live / /api/v1/health/ready /api/v1/auth/session /api/v1/trips; do
  curl -q -sS -o /dev/null -w "$endpoint %{http_code}\n" "$base$endpoint"
done
curl -q -sS -u preview -o /dev/null -w 'ready %{http_code}\n' "$base/api/v1/health/ready"
curl -q -sS -H 'Origin: https://invalid.example' -o /dev/null -w 'foreign %{http_code}\n' "$base/api/v1/health/ready"
```

2. Expect 200, then four 401s. Authenticated readiness must return 200 and foreign origin must be rejected (application 400). Verify HTTPS, HSTS, CSP, no credentialed cross-origin access, edge overwrite evidence and protected assets. After a quiet minute, client A makes six authenticated ready calls, then receives 429 and Retry-After. Client B on another network still gets 200. Stay within 12 global ready calls per minute. Check recovery after expiry.
3. Behind Basic without a TravelFit session, run [guest fixtures](#fictional-hosted-fixtures), repair, selection, sequencing, explicit acceptance, evidence invalidation and export. With approved mail inspection below, register A, verify unverified saves fail, verify with a different password and reject replay. Check login, protected cookie flags, missing CSRF rejection, reset, password change, prior session revocation and logout.
4. Save day and weekend drafts as A. Resume in a second profile, re-audit and race two edits (409, preserve local work). Switch to verified B and confirm A’s private state clears, list excludes A and foreign read/update/delete return 404 using controlled fixtures. Verify explicit deletion and cascade using disposable accounts only.
5. Verify restart-safe abuse controls using controlled mock delivery, no real quota flooding. Check cold and warm latency, CPU, memory, pool contention, sanitized logs, sender retention and rollback. Leave unobserved checks pending. After an approved switch repeat the browser and client-isolation checks on the public SHA using the readiness credential for probes. Require public guest UI and sign-in without Basic, private trips denied without a session, protected readiness and no change to F04 ingress isolation.

#### Public probes after approval

Use a fresh client with no cookies. Expect 200 for liveness, both pages and anonymous session bootstrap, 401 for private trips and anonymous readiness, 200 with the readiness credential and 400 for foreign Origin. Check status only. Curl prompts privately.

```sh
base=https://travelfit-preview.onrender.com
for endpoint in /api/v1/health/live / /audit /api/v1/auth/session /api/v1/trips /api/v1/health/ready; do
  curl -q -sS -H "Origin: $base" -o /dev/null -w "$endpoint %{http_code}\n" "$base$endpoint"
done
curl -q -sS -u readiness -o /dev/null -w 'ready %{http_code}\n' "$base/api/v1/health/ready"
curl -q -sS -H 'Origin: https://invalid.example' -o /dev/null -w 'foreign %{http_code}\n' "$base/audit"
```

Open both fictional demos from the homepage, check sign-in and verified My trips, confirm cross-account denial and recheck public assets, CSP and F04. [Restore restriction](#restore-restricted-access) immediately on failure. Record owner sign-off separately.

### Restricted settings

**12.8C.1 · Execution pending approval.**

**Existing preview only.** Do not run [provision.sql](../db/preview/provision.sql), [prepare.mjs](../db/preview/prepare.mjs), local migration commands or a new database setup against Neon. The local generator below only emits SQL. Both variants check the first three ledger entries and embed only [004](../db/migrations/004_accounts.sql) and [005](../db/migrations/005_auth_attempts.sql).

1. Record the actual live restricted image, SHA, configuration and recoverable database point. Confirm rollback availability and free capacity. Keep automatic deployments off. Review the exact candidate. From the repository root run offline

```sh
mkdir -p tmp
node db/preview/prepare-accounts.mjs > tmp/accounts-check.sql
node db/preview/prepare-accounts.mjs --commit > tmp/accounts-apply.sql
diff -u tmp/accounts-check.sql tmp/accounts-apply.sql
```

2. Expect only the first comment and final ROLLBACK versus COMMIT to differ (diff exits 1). After separate hosted approval, select the existing Neon project travelfit-preview (polished-hat-21377102), branch br-divine-sound-bif46mok, PG18 travelfit_preview, neondb_owner. Execute the **entire check file** in SQL Editor as one selection. It creates the role and schema transactionally, takes the migration lock, verifies SHA-256 and the five-row ledger, exercises [writer permissions](../apps/api/src/accounts/policy.mjs) including forced RLS, removes temporary SET rights and rolls back. Confirm rollback in a new selection with the query below. Both values must be true. On any failure stop, issue ROLLBACK in the same session if needed and investigate. Never skip guards or run fragments.

```sql
SELECT to_regnamespace('accounts') IS NULL AS no_schema,
       to_regrole('travelfit_preview_accounts') IS NULL AS no_writer;
```

3. Only after a clean rehearsal and authorization, run the entire apply file once on that same target. Require COMMIT and the five matching digests. If the outcome is uncertain, inspect it before any retry. Do not grant ledger access to either runtime. Set a unique random password for travelfit_preview_accounts through the private role password reset UI only. No plaintext in SQL, Git, logs or chat. Leave the catalogue reader unchanged.

4. Before enabling mail, require approval for a dedicated free Brevo sender and key, no automatic billing, independent quota protection, acceptable log/preview retention and explicit acceptance of the provider risks below. Do not change another application's settings. If isolation cannot be established keep accounts off. Local mocks cannot certify provider configuration.

5. Deploy the approved image behind Basic with the existing guest settings first. Keep Docker defaults and liveness at /api/v1/health/live. Render supplies RENDER=true, PORT and RENDER_EXTERNAL_URL (verify the exact HTTPS origin). Set NODE_ENV=production, TRAVELFIT_ACCESS_MODE=restricted and TRAVELFIT_DB_HOST to the existing direct Neon hostname without scheme, port or pooler. Keep the existing TRAVELFIT_DB_PASSWORD for travelfit_preview_app and independent TRAVELFIT_PREVIEW_PASSWORD in the runtime-only secret file /etc/secrets/travelfit.env. No PG*, DATABASE_URL, local flags, build arguments or Vite secrets.

6. Only when authorized for real mail, add **all five** lines together to that secret file and restart the restricted candidate. Replace placeholders privately. Use independent high-entropy values, dotenv-safe quoting for special characters and no duplicate environment overrides. The account password must be 16–1024 visible ASCII characters and the key 20–1024. Remove TRAVELFIT_BREVO_TRACKING_DISABLED from all settings, even if false. Its presence rejects startup. The new acknowledgement records acceptance of the manual-code delivery policy. No provider check or test message runs at boot.

```dotenv
TRAVELFIT_HOSTED_AUTH=enabled
TRAVELFIT_ACCOUNTS_PASSWORD=<separate-writer-password>
TRAVELFIT_BREVO_API_KEY=<dedicated-key>
TRAVELFIT_BREVO_SENDER=<verified-sender-address>
TRAVELFIT_BREVO_POLICY_ACK=manual-codes-tracking-and-content-access
```

7. Verify no startup warning, liveness 200, anonymous readiness and account endpoints 401 and Basic-authenticated /api/v1/health/ready 200. Check both pools, secure cookies, CSRF, registration through deletion, manual codes, replay, cross-account denial, stale saves, private clearing, durable limits across restart with controlled fixtures, guest audits and degraded availability. Complete F04 including independent client IP quotas, sanitized logs, cold starts and rollback. Readiness never proves delivery.

**Mail privacy gate.** The owner reports Brevo support confirmed open and click tracking cannot be disabled and anonymous tracking still rewrites links. TravelFit supplies plain text with no URLs. Brevo and mailbox operators still see addresses, content and usable bearer codes. Provider previews, retention, privileged access and open metadata remain risks. Limit access and retention, review sender isolation and inform users. Never share a code, raw email, screenshot or clipboard history. If the risks are unacceptable, leave all five account settings absent.

**Required inspection before broader use.** Only after separate live-test approval, use a controlled mailbox behind Basic for verification, resend and reset. Inspect decoded raw MIME and rendered mail privately, including any generated HTML, pixels and redirect targets. Verify the complete code appears as selectable text only, never in a subject, URL, clickable target, image request, tracking parameter or provider event URL. Inspect provider logs and previews for access and retention. Confirm opening alone changes nothing, replacement invalidates the prior code, manual POST succeeds once and replay fails. Record only pass/fail. Stop and disable accounts if the provider leaks codes into links or the privacy review fails. Readiness and mocks cannot establish this.

### Restore restricted access

1. If exposure is unsafe, suspend the service until restriction can be guaranteed. Keep auto-deploy off. In the existing Render service restore the recorded known-good restricted configuration and runtime secret version, including the independent preview password. Set `TRAVELFIT_ACCESS_MODE=restricted`. Delete TRAVELFIT_READINESS_PASSWORD entirely and restore TRAVELFIT_PREVIEW_PASSWORD in the same change. Keep the same Neon endpoint and reader.
2. Keep the same image for a mode-only rollback. If the image itself is suspect restore the recorded restricted deployment or its exact known-good commit. Restore the matching configuration separately. For an account incident or guest-only fallback, omit all five account settings together. Otherwise use the previously verified restricted account configuration. Restart and check the running SHA.
3. Repeat the restricted probes with username preview. Anonymous root and readiness must return 401. Behind Basic, expect account session 404 when disabled or 200 when enabled. Recheck guest audit and a controlled saved draft when enabled. If a check fails keep the service suspended. Disabling routes does not revoke existing database sessions.
4. Preserve the database, account role, sessions, saved trips, attempt ledger and migration history. Do not roll back schemas, replay migrations or restore a database snapshot as part of application rollback. Record the rollback result before reopening restricted access.

## Compact MVP handoff · historical guest configuration

**Restricted deployment target** · `ae189ad05fc1285c205302516ea972b683768a1c` (11.4). Its parent `93f50f19223ebb16946c4e2b5fd239ff62afbf0e` is the approved feature implementation. Only documentation differs between them. The local 11.5 change isolates a browser test group and does not change the deployed application. Historical record only. Use the current acceptance procedure above for beta decisions.

**Owner-reported history** · Docker startup, Neon connection, liveness and authenticated use succeeded on earlier builds. The owner later deployed Phase 10. No live SHA, F04 acceptance or rollback target was independently checked in 11.5. No public release. No hosted deployment was executed by Codex.

### Owner checklist for F04 and functional acceptance

Pending separate authorization. Keep the existing Singapore Render Free Docker service, manual deploys, direct Neon Free endpoint and server-only secret file. No migrations, new services, paid fallback, keepalive or live extraction. Use fictional inputs and private sessions. Stop if the service is unrestricted, billing safety changes or evidence is unavailable.

- [ ] **Rollback checkpoint first.** In the existing Render service's deployment history, record the working deploy ID, full SHA, time and non-secret configuration version. Verify it can be restored. The local Phase 10 checkpoint `9f7e65a22e2853a477fe160109222741e7c83bb6` is a reference only. Do not deploy until the actual working rollback target is known.
- [ ] **Deploy and start.** Choose Manual Deploy → Deploy a specific commit and select the separately approved SHA. Confirm the displayed SHA, Docker build and listening state. Check for startup, TLS, role or permission failures. Require successful readiness even if transient database failure allowed guest-only startup.
- [ ] **Anonymous session.** GET /api/v1/health/live returns 200 live. Exact HEAD also succeeds without SQL. Before signing in, check /, a built asset, /api/v1/health/ready and /api/v1/catalogue challenge with 401. Only exact GET/HEAD liveness is exempt. Stop on unexpected access.
- [ ] **Authenticated session.** Use the browser password prompt over HTTPS. Require 200 ready from /api/v1/health/ready, working assets, catalogue and references. Verify the expected restricted read identity, schema guards and TLS connection using startup status and authorized provider records. No SQL or secrets in browser tooling.
- [ ] **Functional evidence.** Run the [day and weekend demo](PREVIEW.md) plus [sequencing](#hosted-sequencing-acceptance--pending) and [weekend fixtures](#fictional-hosted-fixtures). Check conflict precedence, delayed repair, accepted selection, slot permissions, dated windows, daily caps and overnight fare deduplication. Verify F01–F03 and the three-day return. Respect Retry-After between groups.
- [ ] **Exports.** Compare download and print preview before and after acceptance. Confirm reviewed order, dates, uncertainty, synthetic label and accepted search caveats. Check that editing hides both actions until re-audit. Check a narrow viewport and keyboard focus. Do not share report contents or authentication details.
- [ ] **Ingress.** Confirm HTTPS-only access, correct host and origin handling, absent cross-origin grants and the provider's client-header overwrite policy. Use approved edge evidence for forwarded-header provenance and foreign-origin rejection. A successful page load cannot establish these properties. Leave unobservable cases pending.
- [ ] **Independent quotas.** With quiet traffic, a fresh minute and two authorized clients on distinct public networks, use authenticated readiness only. A gets six successful checks and then 429 with Retry-After. B should still receive 200 within that minute. Stop at the first unexpected response. Respect the shared 12/minute cap, wait for expiry and check recovery once. Tabs on one network cannot demonstrate isolation. Record no IPs.
- [ ] **Privacy and resources.** Verify same-origin credential use, redirect rejection and no secrets in assets, URLs, downloads or logs. Confirm provider retention and redaction separately. Application request logs should contain only request ID, operation, status and elapsed time. Record cold wake after natural idle, warm audit and sequencing latency, a concurrent audit, memory, CPU, pool pressure, timeouts and quota headroom. No scheduled probes or load campaign.
- [ ] **Recovery and sign-off.** On access or privacy failure immediately restrict or suspend the service. On regression restore the recorded working deploy and configuration, then recheck anonymous protection, authenticated readiness and the previous audit. No schema rollback. Record rollback availability separately from an actual rehearsal. Close private sessions. Report SHA, pass/fail/pending, sanitized IDs and timings only. Await owner approval before recording hosted acceptance or completing the freeze.

## Phase 10 restricted Render checklist

**Historical Phase 10 application** `0645230c0935076adadc8b720782b07bc67916e1`. Reuse the checklist with the approved 11.5 SHA only. The 10.8D checkpoint changes tests, scripts and documentation only. Local production compilation and simulated edge tests cannot establish Render or Neon acceptance. All hosted checks below remain pending.

1. Record the currently working restricted Render deployment ID, exact SHA and configuration version for rollback. Verify it is available to restore. Do not infer the live version from Git. Retain the existing Singapore Free Docker service, manual deploys, restricted preview password, runtime-only secret file, direct Neon TLS role and disabled extraction. Stop if cost, quota or isolation conditions have changed.
2. Once authorized, manually deploy the exact reviewed and tested SHA to the existing service. Confirm the SHA in Render, startup checks and public liveness. No schema changes, additional services, retries, synthetic database seed or keepalive. Stop on identity, TLS or permission failure.
3. In a clean private session check anonymous root, assets, readiness and protected APIs challenge with 401. Only GET/HEAD liveness should be public. Authenticate and verify readiness, same-origin assets and API, catalogue and references. Never put credentials in URLs, screenshots, shell history or logs.
4. Exercise the fictional fixtures below. Record build SHA, device, request IDs, status and timings only. Separate the single-day and weekend sequencing groups by a full rolling minute and respect Retry-After. Close private windows after use.
5. **Rollback** on regression, repeatedly failed readiness or unsafe latency. If access control fails, restrict or suspend access immediately. Restore the recorded working deployment through Render rollback, or manually redeploy its exact SHA if needed. Verify configuration separately, then repeat anonymous challenge, authenticated readiness and the previous working audit. Leave restricted until independently accepted. No database rollback is required for this checkpoint.

### Fictional hosted fixtures

- **Single-day** — follow [sequencing steps 2–4](#hosted-sequencing-acceptance--pending) with the custom illustrative example. Check repair and selection separately using the cases below.
- **Weekend audit** — load the synthetic weekend example. Expect ₹600–650 and ₹250–300, trip ₹850–950, return 3 Jan 2027 at 16:00 IST. Set day one to ₹400 to force a daily conflict. Mark the night unknown and verify incomplete costs, then reload. For day three use a second-night 20:00–08:00 stay at ₹0, ₹100 daily budget and zero extras. Move return departure to day three and reconfirm the point window. Expect 4 Jan at 16:00.
- **Weekend optimization** — start with a fresh weekend example. Add Moon lake on day one at 20:30, duration 30 min, admission ₹0, open with all four limits unrestricted. Change night one to a 22:00–07:00 stay at ₹0. Set the two new journeys into Moon lake and Cloud Garden to 20:00 day one and 08:00 day two respectively, each 15 min, ₹50 and point applicability. Audit. Under Reorder within days grant only the reciprocal day-one swap. Preview with missing connections, expect a qualified original order. Dismiss and enter zero minutes and ₹0 for all three synthetic directed alternatives. Preview again. Expect Moon lake first at 19:00, Lantern Pavilion at 20:30, Cloud Garden unchanged. Confirm the draft changes only after acceptance and a successful fresh audit. Repeat with the third day above to verify both stays and final deadline. [Browser fixtures](../apps/web/test/weekend-sequence.spec.ts).

### Outstanding hosted gates

Verify edge header overwrite and independent client/IP quota isolation, foreign origins, credential scoping, sanitization and provider log retention. With separate authorization, measure cold wake, warm latency, dense sequencing contention alongside ordinary audits, memory, database leases, timeout and 429 recovery on the actual Free instance. Verify rollback and quota headroom. Keep public release blocked until these gates pass.

## Restricted deployment · 20 December 2026

**Earlier owner-confirmed checkpoint** [TravelFit](https://travelfit-preview.onrender.com) at 407fa3e2498f40533417bdf28a6e79273934dc0f. Docker build, Neon startup, liveness and browser opening succeeded. No independent hosted rerun. Public release remains blocked.

**20 December update** · Owner reports deploying the 10.3 improvements and subsequently the sequencing release. Exact live revision, sequencing functionality and hosted security gates remain independently unverified.

**9.8A functional acceptance** · Owner manually signed in with preview credentials and reports the hosted application works correctly. No independent rerun. Specific cases below remain unverified unless separately observed. Public release stays gated.

**Pending acceptance** · use a fresh private window, fictional data and no shared secrets. Stop on unexpected access or errors.

- [ ] Anonymous root and readiness challenge with 401. Only /api/v1/health/live returns public 200. Sign in and verify /api/v1/health/ready returns 200 ready, empty catalogue and reference lookup works.
- [ ] Load the illustrative custom trip. Check budget and timing findings. Confirm unknown inputs stay unknown and explicit zero stays zero.
- [ ] Repair case from apps/web/test/repair.spec.ts. Depart 07:15, single outbound duration, second closing 12:30 and no ticket cutoff. Allow 20 min delay on visit one. Preview 09:15, dismiss unchanged, then accept and verify fresh audit.
- [ ] Fresh example, mark Cave walk optional. Confirm original windows 06:30–19:00. Preview missing shortcut. Supply Hill garden → Local museum, 30 min, ₹0, 09:00–10:00. Preview, accept, verify three visits and fresh audit.
- [ ] Verify same-origin API works, foreign Origin blocked, malformed forwarding rejected or sanitized by edge. Confirm spoofed headers cannot change client quota and distinct clients do not share one proxy bucket. Use bounded authorized checks only.

Before public release also verify idle suspension, quota behaviour, log privacy and rollback. Previous setup instructions below are historical.

### Hosted sequencing acceptance · pending

1. Record the current working Render deploy for rollback. Confirm Free capacity, keep the existing restricted service, Docker settings, direct TLS runtime configuration and disabled extraction. Use the [restricted access checks](#phase-10-restricted-render-checklist) above for this release.
2. Use fictional data. Load the custom illustrative example. Set Cave walk ticket cutoff to none, check the trip, then choose Optimize my trip → Reorder visits. Confirm all visits start locked. Grant only Hill garden → Cave walk’s slot and Cave walk → Hill garden’s slot. Confirm 06:30–19:00 for original journeys. Expect three missing estimates and no confirmed order on preview.
3. Edit preferences. Enter Origin → Cave walk 120 min, Hill garden → Local museum 15–25 min and Cave walk → Hill garden 0 min. Set each fare to ₹0 and confirm each window 06:30–19:00 after editing. Expect ₹600 less maximum expense and unchanged draft until Accept and recheck. Verify a successful fresh audit and Cave walk, Hill garden, Local museum, Lake viewpoint at 09:00, 11:00, 13:30, 15:30.
4. Reload the example. Add four visits named Repeated stop at 16:00, 17:00, 18:00 and 19:00. Audit, permit every other slot and confirm original windows as above. Leave alternatives missing. Expect 63 gaps, 751 of 40,320 orders examined, separate evidence and search warnings, and no acceptance. This sparse check does not measure dense CPU load.
5. Confirm same-origin operation, existing selection and repair, fresh audit and log privacy. Respect Retry-After. Keep access restricted pending independent ingress, quota isolation, CPU contention, cold start and recovery checks. Stop and restore the prior restricted deployment on regression. Restrict access immediately if authentication fails.

## Decision

Historical feasibility and account notes follow. Configuration alternatives, usage snapshots and setup steps are retained for context. The current handoff above takes precedence. Do not recreate resources.

| | B · Primary | A · Fallback |
|---|---|---|
| Components | One Render Free Node web service serving only built React assets and Express API over the same HTTPS origin, plus Neon Free PostgreSQL | Vercel Hobby static React plus separate Render Free API and Neon Free |
| Cost and reliability | Two providers. First page can wait about a minute on wake. All app bytes count at Render. One release and rollback | Three providers. UI loads while API sleeps. Existing five-second client timeout can fire before API wakes. Requires explicit warming feedback and manual retry. Shifts asset traffic to Vercel |
| Security and change | Relative /api/v1 already works with empty build origin. Avoid cross-origin permissions. Separate API headers and static asset policy. Shared process and failure domain | Exact HTTPS production origins on both sides. No wildcard preview domains. Coordinate contract versions and rollbacks. CDN assets scale separately |
| Use | Prefer simplicity for occasional demos. No guaranteed warm start | Only if fast static loading matters and both account scopes are safe. Same Render gates apply |

Neither design fixes unsafe Render billing or protects other apps in a shared workspace. If either persists, remain local. No scheduled keep-alives. No external routing infrastructure.

## Provider evidence

Public provider documentation checked on the date above. Limits are ceilings, not reservations. App compute/build limits apply to app hosts, SQL connections and extension rights to databases. No trial credits assumed. Recheck terms and actual account gates before creation.

| Service | Free resources and lifecycle | Financial and use boundary |
|---|---|---|
| Render Hobby + Free web | [0.1 CPU, 512 MB](https://render.com/docs/compute-plans), ephemeral disk. [750 running hours/workspace/calendar month](https://render.com/docs/free), idle shutdown after 15 min, roughly one-minute wake. May restart anytime. Two prior rollbacks. [5 GB outbound/month](https://render.com/docs/outbound-bandwidth), [500 Starter pipeline minutes/month (2 CPU, 8 GB build RAM)](https://render.com/docs/build-pipeline), [120 min build timeout](https://render.com/docs/deploys). Static sites share transfer/build budgets. | Hobby preview only. Render advises against production on Free. No-card operation documented, signup eligibility unverified. All Free web services suspend on hour exhaustion. Without payment method bandwidth exhaustion suspends all Free services, build exhaustion blocks new workspace builds until reset. With payment method, public egress overage $0.15/GB and [build overage $5/1,000 minutes](https://render.com/articles/what-is-render-s-build-timeout) unless build cap stops builds. Build cap does not cap bandwidth. Unusual initiated traffic can trigger suspension requiring paid recovery. Reject paid recovery. No guaranteed indefinite retention. |
| Vercel Hobby static | [100 GB fast transfer, 10 GB origin, 100 deployments/day, 2 build vCPUs, 8 GB memory, 64 GB build disk](https://vercel.com/docs/plans/hobby). [45 min/build, 100 builds/hour](https://vercel.com/docs/limits). No runtime CPU or database needed for static assets. [30-day deployment retention default with protections](https://vercel.com/changelog/updated-defaults-for-deployment-retention), separate from project expiry. No static sleep assumed. | [Personal noncommercial use only for this preview](https://vercel.com/legal/terms). Hobby has no billing cycle. [Restrictions or team pause](https://vercel.com/docs/limits/fair-use-guidelines) may last 30 days. Do not assume isolation or accept Pro trial, metered team or upgrade. No universal signup/card exemption, monthly build allowance or permanent project retention established. Confirm actual team and private Git eligibility. |
| Neon Free | [No time limit or card](https://neon.com/pricing). [100 CU-hours and 5 GB egress per project/month, 1 GB database storage/project, 20 GB aggregate](https://neon.com/docs/introduction/plans). Five-minute idle suspension, wake on access. Up to 2 CU/8 GB. [112 direct connections at fixed 0.25 CU/1 GB, 901 at fixed 2 CU](https://neon.com/docs/manage/computes), autoscaling and reserved slots affect usable capacity. [10,000 pooled clients](https://neon.com/docs/connect/connection-pooling). [PostGIS supported](https://neon.com/docs/extensions/postgis). | Side projects. Use standalone Free without card or paid integration. Compute or egress exhaustion suspends project compute until reset or upgrade. Storage caps apply independently. Storage exhaustion blocks writes but permits reads and export. Dormant deletion guarantee unverified. Stop before cap. No paid overflow assumed on Free. Verify the project is actually on Free before use. Restore history up to six hours or 1 GB of changes, one snapshot. Keep independent recovery material. |
| Supabase Free · screened | [Two active projects, shared CPU, 500 MB RAM, 500 MB DB, 5 GB egress plus 5 GB cached](https://supabase.com/pricing). [60 direct / 200 pooler](https://supabase.com/kb/troubleshooting/how-to-change-max-database-connections-_BQ8P5). [PostGIS](https://supabase.com/docs/guides/database/extensions/postgis) normally enabled in extensions schema, incompatible with existing public-qualified SQL without validation. | [No charges on Free](https://supabase.com/docs/guides/platform/cost-control). [Low activity for seven days can pause, one-year in-platform restoration window](https://supabase.com/docs/guides/platform/free-project-pausing). [No downloadable managed Free backup](https://supabase.com/docs/guides/deployment/going-into-prod). Exact card verification, hard enforcement per quota and role grants unresolved. Avoid a paid organization. Less suitable for sporadic visits. |
| Others screened out | [Render Free Postgres](https://render.com/docs/free) expires at 30 days, deletion after another 14 days without upgrade. [Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/) supports static builds, 500/month, one concurrent, 20 min, 25 MiB per asset. | Expiring storage is unsuitable. Pages alone does not host the current long-running Express and pg process. No additional hosting integration justified. |

## Cost and account isolation

Illustrations for B, excluding other projects. Assume a rounded 0.5 MB outbound per session (current raw client about 0.43 MB plus illustrative API traffic), one database burst per visit, no overlap, minimum 0.25 CU. Render also counts public outbound SQL traffic to Neon. Neon meters response egress separately. Real API payloads, probes and redeploys can increase usage. Hours include Render's idle tail. DB work can last longer than a single burst.

| Scenario per month | Approximate demand | Decision |
|---|---|---|
| No visits after setup | No session transfer, idle spin-down after setup. Builds and initial checks still count | ₹0 conditional. Free readiness probes must not continuously wake SQL |
| 30 separate five-minute portfolio sessions | 10 web hours, 15 MB, 0.625 CU-hours for 30 five-minute DB bursts | ₹0 within unused allowances |
| 100 separate 15-minute friend sessions | 50 web hours, 50 MB, 2.1 CU-hours for 100 five-minute DB bursts | ₹0 under assumptions. Shared NAT may throttle. Measure real workload |
| Sustained activity or abuse | 744 web hours over 31 days leaves only six for other services. Continuous 0.25 CU SQL uses 186 CU-hours. Roughly 10,000 × 0.5 MB reaches 5 GB before other traffic | Fail closed or suspend. Reject chargeable overages. No process limiter can guarantee an egress ceiling |
| Repeated releases | Ten illustrative five-minute builds consume 50 workspace minutes | Disable unnecessary previews and automatic builds. Preserve rollback capacity |

**Owner checks before any cloud work.** No secrets, card numbers, connection URLs or screenshots containing them needed.

1. Render dashboard → workspace switcher → inspect each existing project's workspace and instance type. Open **Billing** and usage for plan/legacy terms, linked payment method yes/no, invoice or metering status, billing period, free hours, outbound GB, pipeline minutes, spend limit and other services' peaks. Check pending builds, auto-deploys and previews. [Workspace guidance](https://render.com/docs/team-members) mentions payment method in workspace creation. Do not assume another card-free workspace is available. Require an eligible isolated, non-billable scope without moving existing projects. Never create accounts to evade quotas. Stop at a payment prompt.
2. Only for A, Vercel team switcher → **Settings / Billing**, **Usage** for team totals and project breakdown. Confirm Hobby, no paid trial, no metered add-ons, remaining transfer, deployment/build limits, current pauses, retention and Git owner permissions. [Team pricing](https://vercel.com/docs/pricing) applies across projects. Do not put WasteWise or finance availability at risk by sharing exhausted allowances.
3. Only with later approval, sign in or register directly with Neon → select Free organization → inspect Billing/Usage and existing project/storage counts. Review new project region, PG17 availability, compute floor/ceiling, idle setting, history and card prompt before creation. No marketplace billing. Stop on payment details, trial-only offer or forced upgrade. Verify reported limits again after authorized setup.
4. Separately approve resource creation, private repository access limited to TravelFit, database bootstrap, secret injection, migration, and public launch. Use provider subdomain and managed HTTPS. No existing account/project change implied. No Git publication.

## Task 9.6 · Local preparation

Task 9.5 approved at 126032f. Topology B is conditional. A remains secondary. Use the local preview if either account could incur charges or disrupt another project. No hosted migration, provider access, auto-deploy or launch authorized.

### Reproduce

Use Node 24.24.0 at repository root. In a disposable clean checkout with no credentials, run the following build. The first install includes build tools. The last install replaces node_modules with the API workspace dependency tree, so keep it out of the working development copy.

```sh
nvm use
npm ci --include=dev --ignore-scripts --no-audit
npm run build:preview
npm ci --workspace @travelfit/api --omit=dev --ignore-scripts --no-audit
```

The root build compiles contracts, the production entry's TypeScript graph including the engine, then React with empty API origin. The ordinary web prebuild also refreshes contracts. Preserve workspace links, package manifests, node_modules, packages/contracts/dist, apps/api/dist/preview and apps/web/dist in their original layout. No demo entry, database credentials, migration runner or source maps needed. The frontend serves from memory. Never mount the checkout as a public directory.

For **local verification** use the full development install and existing isolated test setup. Run npm run check, npm run db:test, npm run build:preview, npm run browser -w @travelfit/web and npm run rehearse. Also run `(cd apps/web && ../../node_modules/.bin/playwright test --config dashboard.config.ts --output tmp/dashboard-results)` once after the builds for the five additional compiled local account cases using travelfit_test and mock mail. Dashboard cases consume durable local login quotas. Let the window expire before any retry. The separate `npm run rehearse` command repeats eleven Chrome cases in three isolated processes (four existing workflows, two single-day sequencing and five weekend cases) including mobile sequencing and eight-visit exhaustion on 127.0.0.1 port 15196 against [compiled server composition](../apps/api/src/preview.ts) and local test-role reads. [Test harness](../apps/web/rehearsal.mjs) simulates an overwriting ingress and injects the Unix-socket reader. Chrome answers the Basic challenge using a loopback-only test identity. The harness waits for public liveness and leaves Authorization to the browser. It cannot select a hosted target. Ordinary local API and Vite workflows stay separate.

### Future manual service settings

Reference configuration for the existing restricted service only. Do not provision additional resources.

Use the [Dockerfile](../Dockerfile) and allowlisted build context. One Free Singapore Web Service in Mayank_Workspace, private main, root blank, Dockerfile ./Dockerfile, context ., no command overrides, Auto-Deploy Off. Docker isolates [secret files](https://render.com/docs/docker-secrets) from the build. No secret mounts or build arguments. Node 24 bookworm slim, floating patch. Do not add services.

Set NODE_ENV=production and TRAVELFIT_DB_HOST to the direct hostname. Render provides RENDER, RENDER_EXTERNAL_URL and PORT. Remove old proxy IP and origin overrides. Add [secret file](https://render.com/docs/configure-environment-variables) travelfit.env containing only TRAVELFIT_DB_PASSWORD for travelfit_preview_app and TRAVELFIT_PREVIEW_PASSWORD (independent random 32–128 URL-safe characters). No quotes needed for alphanumeric values. The compiled process reads it with --env-file at startup. Use username preview over HTTPS in a private browser. Close all private windows afterward.

### Release gates

1. **Financial safety** requires all account checks above and owner approval. Stay local if the blast radius includes other apps.
2. **Ingress** assumes only [Render edge traffic](https://render.com/articles/how-render-handles-ddos-attacks) and [Free private inbound restrictions](https://render.com/docs/private-network). No extra proxy. Express proxy trust remains disabled. Exact Host and any Origin must match the assigned URL. Only GET/HEAD /api/v1/health/live bypass authentication and forwarding checks. All other requests require HTTPS forwarding, one valid CF-Connecting-IP present in a valid XFF chain of up to eight IPs, and preview Basic authentication. Verify actual header presence and overwrite against spoofed values before relying on attribution. Render's general documentation does not guarantee this pair. Stop on 400 or identity mismatch. Never weaken the guard to get a green deploy.
3. **Database** requires the isolated procedure below. [Hosted pool](../apps/api/src/catalogue/hosted.ts) uses direct port 5432, TLS 1.2 minimum, CA verification, SNI and hostname checks through [pg](https://node-postgres.com/features/ssl). Startup attempts one lease. Only recognized temporary failures allow guest-only startup. Invalid credentials, TLS, grants, identity or unexpected failures stop boot with fixed diagnostics. Each new session must pass the guard before use. During outages manual guest tools stay available, affected reads return 503 and later user requests can reconnect. No scheduled polling, retries or keep-alives.
4. **Hosting acceptance** requires verified cold wakes, CPU contention, memory, connection limits, proxy log redaction and retention, and controlled rollback. Keep the 5 s browser timeout in mind. Use fictional inputs only. Explain guest input transmission and reload loss before public use.

### Local evidence · 19 December 2026

- Strict TypeScript, 604 workspace tests including eight production regressions, 54 database tests and 48 Chrome tests passed. Four scenarios repeated through compiled Express cover guest audit, delayed repair acceptance, partial uncertainty, optimization acceptance and geographic discovery. Both local databases retained all three checksums. Development stayed empty.
- Offline clean install and build passed with 182 installed packages, then 82 runtime packages (~13 MiB on disk). Preview API output 296 KiB, contracts 84 KiB, web 424 KiB on disk. JS 401.32 kB, CSS 26.75 kB, HTML 0.45 kB before compression. The 0.1 CPU / 512 MB candidate needs hosted measurements. Disk sizes do not establish memory or throughput. Fresh full and runtime npm audits reported zero known vulnerabilities. Repeat at release.
- Minimal install served the compiled app on loopback. Live, ready, catalogue and references returned 200. Private files and unknown API paths returned JSON 404. Extraction returned disabled 503 with dummy Groq values. SIGTERM drained and exited 0. Missing production settings failed before binding. Verified headers, immutable assets, HTML refresh, quotas, simulated dependency loss and wrong certificate hostname. Both SQL guards rejected local sessions as written. In-memory test variants substituting test identities and local non-TLS expectations passed. No live certificate chain, managed roles, provider ingress or public traffic verified.

### Release effort

Planning estimate, excluding approval waits, provider changes and routing. Production configuration and local deployment rehearsal 10–16 hours, isolated managed database setup and recovery rehearsal 4–7, authorized hosting and abuse/cold-start checks 4–7, smoke tests and rollback exercise 2–4. Total 20–34 hours, roughly 3–7 weeks at 5–7 hours per week. Reassess if the free-account gates fail.

### Controls to retain and test

[App middleware](../apps/api/src/app.ts) uses strict schemas, no-store, fixed operation logs, request IDs, sanitized errors, uncompressed JSON and 16 KiB bodies (24 KiB selection, 40 KiB sequencing). Three-second normal deadline, three-second header/request timeouts, extraction exception 18 s. [Main](../apps/api/src/main.ts) injects no AI provider. Keep Groq vars absent and extraction disabled even if unrelated environment values exist. No routing calls. Serve only the approved CC0 pilot through its endpoint. No demo entrypoint or private data.

Per process, each rolling limiter tracks up to 1,024 addresses. Reads 60/min each for catalogue and references, combined audit 30/min, repair five/min, selection and sequencing share five/min, disabled extraction four/min. [Preview admission](../apps/api/src/audits/preview-handler.ts) additionally allows 30/min each for selection and repair, ten/min independently for each sequencing endpoint (up to twenty combined across clients). Sequencing reserves one slot per app without a work queue, yields before dispatch and checks expiry before and after synchronous work. The single-day cap is 2,048 nodes and the weekend cap is 512. Cancellation cannot interrupt a running audit. [Local measurements](LLD.md#local-http-measurements) await hosted verification. Eight unfinished audits, four SQL connections, eight queued signalled reads, one-second statement timeout. Hosted connection wait 1.8 s, client query timeout 1.5 s, idle release 10 s. A cold connection plus query can exceed the HTTP budget. Readiness shares one probe, capped at six/min per client and twelve/min per process. Restarts erase counters, concurrent instances multiply budgets. Synchronous search cannot be preempted. Verify contention and memory on fractional CPU before release. Preserve SIGTERM drain, forced socket close after 3.5 s and ten-second last resort. Test in-flight shutdown. No unlimited unauthenticated traffic assumption.

## Task 9.7 · Existing project · 20 December 2026

[Current target, exact SQL, TLS and credential instructions](../db/preview/README.md). Owner confirmed existing Free project and database. Use PG18. Earlier creation and PG17 advice superseded. Owner reports successful hosted provisioning and migrations through the Neon plugin. Earlier startup was reported successful. Independent checks of the current candidate are pending. Quota suspension now permits guest startup with session checks retained on every database connection. No automatic retries or upgrades.

### Render preparation · 20 December 2026

Owner dashboard report for Mayank_Workspace, Hobby, no card or services, separate from WasteWise and Finora. Available 750 instance hours, 5 GB transfer, 500 build minutes. Verify Free at creation and stop on billing prompts.

Use [current Docker settings](#future-manual-service-settings). Health check /api/v1/health/live. Anonymous root must return 401. Authenticate then verify ready 200, catalogue and references. No public release.

### Render acceptance sequence

1. Before creating anything verify isolated Free eligibility, no billing exposure, remaining compute, transfer and build capacity and no risk to other services. Stop on a payment prompt or shared exhaustion risk. Keep the local preview if no safe workspace exists.
2. Before approving deployment, establish a restricted acceptance path, runtime-only secret delivery and ingress compatibility. Target Singapore, Node 24.24.0, manual deployment from a reviewed private SHA, auto-deploy off. Use Docker defaults. Never invent TRAVELFIT_PROXY_IP. The configured guard also covers health probes.
3. Only when the approved runtime is ready, use [Neon Roles](https://neon.com/docs/manage/roles) to reset only travelfit_preview_app. Use the settings above. No password in Git, chat, SQL, builds or logs. No owner or migrator secret. On exposure rotate the app password and drain old sessions.
4. Require a successful fresh connection through the production pg pool from Render. Verify CA chain, hostname, TLS, restricted identity, read-only session, grants and active RLS. A listening process alone can indicate guest-only degradation. Require ready 200, empty catalogue and reference distance checks. Confirm guest operations on dependency failure, trusted proxy limits, redacted logs, cold wake and idle suspension without polling SQL. Review recovery and rollback before any separately approved release.

## Task 9.7 Stage A · 19 December 2026

**Historical proposal, superseded by the existing project above.** Public [pricing](https://neon.com/pricing) confirms an ongoing Free plan without card or trial dependency. No console, project, credentials, SQL session or account quota inspected. The owner must verify the actual organization and explicitly approve Stage B.

### Console checklist

1. In the existing direct Neon Console, inspect the intended organization's Billing and Usage. Require Free at $0, no payment method, paid integration, expiring credits or automatic upgrade. Confirm a free project slot (100 projects maximum) and enough storage within the 20 GB aggregate for a 1 GB project. Avoid shared financial exposure. Stop if the account is ineligible, creation is automatic or a payment prompt appears. Never create another account to escape limits.
2. Review [New Project](https://neon.com/docs/manage/projects) without submitting. Proposed name **travelfit-preview**, [AWS Singapore](https://neon.com/docs/introduction/regions) (aws-ap-southeast-1), matching the proposed [Render Singapore](https://render.com/docs/regions) backend to reduce database round trips. No India performance claim. Expand Postgres database and explicitly select **17** for local parity. [Compatibility](https://neon.com/docs/reference/compatibility) lists 14–19, with 18 default and 14 end of life. Leave Auth, AI gateway, Functions, object storage, integrations and sample imports off.
3. One default root branch (Console label production), one direct read-write compute, no replicas. Prefer [fixed 0.25 CU](https://neon.com/docs/manage/computes) (~1 GB RAM) with five-minute automatic idle suspension. Verify available controls. If sizing is only available after creation, confirm that constraint first and check settings at Stage B before workload. Reassess any forced autoscaling. **Stop before Create project.** Return only non-secret settings and quota headroom.
4. Only after Stage B approval, create the dedicated project. Request database travelfit_preview at creation if supported. Otherwise leave neondb unused and prepare the separate database for explicit authorization. Record the actual owner privately. Reserve that administrative identity for bootstrap. Prepare SQL-created travelfit_preview_migrator and travelfit_preview_app as below. [Console roles can inherit elevated rights](https://neon.com/docs/manage/roles). No SQL, including inspection queries, before explicit authorization. Confirm endpoint, database, role and versions from console metadata first. If necessary request a separate read-only inspection before the DDL and migration decision. [PostGIS is supported](https://neon.com/docs/extensions/postgis), actual version and public schema placement pending. Keep all seven tables empty.
5. No credentials needed at Stage A. Future proposed local runtime file `apps/api/.env.travelfit-preview.local` matches the Git ignore rule. Prepare and verify owner-only mode 0600 before manual entry in VS Code. The server reads process variables, this file is not auto-loaded. Never include admin or migrator credentials in it or share secrets in chat.

### Limits and recovery

[Free limits and exhaustion FAQ](https://neon.com/docs/introduction/plans). One 0.25 CU compute gets at most 400 active hours from 100 CU-hours per project per month. Free permits up to 2 CU, which would use the same allowance in 50 active hours. Idle tails count. Check Usage before each exercise and pause at 80% as a project precaution. Use process liveness only for routine probes. SQL readiness traffic can keep compute awake. Confirm actual sleep later.

- Compute or 5 GB monthly public transfer exhaustion suspends project compute, including dump access, until reset under our no-upgrade rule. Neon documents SQLSTATE 53000. Original Task 9.6 [preflight](../apps/api/src/catalogue/hosted.ts) would fail startup on that code. Verify with a double before public release. Never deliberately exhaust quota.
- At storage capacity, reads and export remain possible but writes fail. Stop ingestion, preserve an encrypted backup and seek approval before any cleanup. No paid recovery. Keep local preview available.
- History up to six hours or 1 GB of changes, whichever binds first. One manual snapshot, ten branches including at most three roots. Snapshot restoration consumes a root slot. Preserve an independent backup and migration checksums before changes. Require isolated restore approval, verify data and grants before any switch. No recovery, rotation or suspension test performed.

## Historical database procedure · completed, do not repeat

1. Isolated preview project and database, never dev/test. Check version, provider ownership, extension schema, default privileges and TLS. [Neon admin](https://neon.com/docs/manage/roles) enables PostGIS in public and verifies public.geography, ST_Distance and point constructors. Do not assume true superuser. Use the SQL-created NOLOGIN migrator and restricted runtime login. Console-created roles can inherit elevated neon_superuser rights including BYPASSRLS.
2. For database travelfit_preview use travelfit_preview_migrator as travelfit schema owner and travelfit_preview_app for runtime. [002](../db/migrations/002_evidence.sql) derives the grantee from current_database(). Match exactly. Reproduce [permission intent](../db/local/permissions.sql) without altering provider-managed schemas or breaking required internal roles. Prevent public CREATE and unintended grants. Runtime gets CONNECT, schema usage and SELECT only on seven intended tables, no ledger, ownership, CREATE, write or bypass rights. Read-only default supplements grants. Verify effective memberships and row visibility.
3. Enforce [TLS verify-full](https://neon.com/docs/connect/connect-securely), trusted CA and exact configured host, database and session identities. Start with direct connections through the existing bounded pg pool to retain per-session assertions. Validate provider transaction pooling separately before adopting it. Use the Console for reviewed SQL and verify direct application TLS from Render. No admin/migrator secret in service or build. Keep runtime secrets out of Vite, repository, CLI history and logs.
4. See [reported execution](../db/preview/README.md). The generated transaction embeds the role preflight. Keep hosted release blocked until direct TLS and permissions pass.
5. Never replay the first-install batch. Preserve advisory transaction lock, ordered 001–003 SHA-256 ledger and atomic rollback. Halt on drift or unexpected database, never edit history. No startup migrations. Verify PostGIS, denied writes, denied ledger reads, empty real catalogue and no synthetic visibility in a disposable environment before public use.
6. Before changes take an independent encrypted logical backup where applicable, retain role/grant scripts without passwords, rehearse restoration to isolation and test RLS/checksums. Short provider restore history cannot replace backups. For empty pilot data prefer a clean verified rebuild.

## Deployment and rollback checklist · not executed

- [ ] Confirm approvals, quotas, no billing exposure and rollback capacity. Select exact reviewed SHA and Node 24 patch. Build from workspace root with lockfile and build dependencies, e.g. npm ci --include=dev --ignore-scripts --no-audit, then npm run check and npm run build:preview. Use the runtime install above. Review fresh public dependency advisories before release.
- [ ] Confirm the minimal runtime and production entry above on the target platform. Never serve the repository root. Separate web build output and private runtime files. Confirm no demo, fixtures, source maps, logs or secrets exposed.
- [ ] Verify isolated migration and restore rehearsal. Set production environment, runtime-only database configuration and exact origin policy. Test static assets, headers, rate limits, malformed requests, health, cold starts, shutdown, manual guest audit, repair, optimization and reference lookup with fictional data. Verify disabled extraction without model traffic.
- [ ] With separate approval release manually, observe resource consumption, 429/503, redacted logs, memory and other projects. Stop on unexpected billing, privacy leakage, authorization failure or sustained instability.
- [ ] Disable new deployment triggers and suspend only TravelFit if needed. [Roll back](https://render.com/docs/rollbacks) to a compatible known-good artifact, or stay offline on first deploy. For split hosting restore both compatible versions. Recheck current config, rotate compromised secrets and rerun smoke tests. App rollback does not revert SQL. For incompatible data changes use approved isolated restore or forward fix before switching traffic.
