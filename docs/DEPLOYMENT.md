# Public preview readiness · 19 December 2026 IST

**NO-GO for public traffic today.** A ₹0 personal demonstration is plausible, conditional on a safe account configuration, technical corrections and explicit authorization. Keep the [local preview](PREVIEW.md) until all gates pass. No provider accounts inspected, no resources or billing settings changed. This is a deterministic guest tool. No AI, maps, routing service, real catalogue or uptime commitment.

## Decision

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
| Neon Free | [No time limit or card](https://neon.com/pricing). [100 CU-hours and 5 GB egress per project/month, 1 GB database storage/project, 20 GB aggregate](https://neon.com/docs/introduction/plans). Five-minute idle suspension, wake on access. Up to 2 CU/8 GB. [112 direct connections at fixed 0.25 CU/1 GB, 901 at fixed 2 CU](https://neon.com/docs/manage/computes), autoscaling and reserved slots affect usable capacity. [10,000 pooled clients](https://neon.com/docs/connect/connection-pooling). [PostGIS supported](https://neon.com/docs/extensions/postgis). | Side projects. Use standalone Free without card or paid integration. Compute or egress exhaustion suspends project compute until reset or upgrade. Storage caps apply independently. Exact storage failure mode and dormant deletion guarantee unverified. Stop before cap. No paid overflow assumed on Free. Verify the project is actually on Free before use. Restore history up to six hours or 1 GB of changes, one snapshot. Keep independent recovery material. |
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

For **local verification** use the full development install and existing isolated test setup. Run npm run check, npm run db:test, npm run build:preview, npm run browser -w @travelfit/web and npm run rehearse. The last command runs four existing Chrome cases on 127.0.0.1 port 15196 against [compiled server composition](../apps/api/src/preview.ts) and local test-role reads. [Test harness](../apps/web/rehearsal.mjs) simulates an overwriting ingress and injects the Unix-socket reader. It cannot select a hosted target. Ordinary local API and Vite workflows stay separate.

### Future manual service settings

[Production entry](../apps/api/src/production-main.ts) from repository root via `node apps/api/dist/preview/apps/api/src/production-main.js` or `npm run start:preview`. Never use the demo, local npm start or rehearsal command as the service. Runtime performs no install, build or migration. [Render binding](https://render.com/docs/web-services) on 0.0.0.0 is exclusive to the hosted entry. Select the reviewed commit manually, disable automatic deployments and keep secrets out of build jobs. Confirm secret isolation before choosing a provider build path.

| Required runtime setting | Policy |
|---|---|
| NODE_ENV, PORT | production and assigned decimal 1–65535 |
| TRAVELFIT_ORIGIN | Canonical lowercase HTTPS DNS origin, standard port, no trailing slash, path, credentials or query |
| TRAVELFIT_PROXY_IP | One verified immediate peer IP. No guessed IP, wildcard, subnet or hop count |
| TRAVELFIT_DB_HOST | Independently confirm the isolated project's direct ep-… Neon hostname. No pooler, URL or alternate port |
| TRAVELFIT_DB_PASSWORD | Runtime-only secret for travelfit_preview_app. No admin or migration secret |

Remove local host/port/CORS/API overrides, PG variables, DATABASE_URL, debug flags and test runner variables. Keep TLS checks enabled. No extraction provider or routing adapter wired. Groq variables have no activation effect.

### Release gates

1. **Financial safety** requires all account checks above and owner approval. Stay local if the blast radius includes other apps.
2. **Ingress** must isolate the service and overwrite client-provided forwarded headers. [Express guidance](https://expressjs.com/en/guide/behind-proxies/) informs the exact-peer policy. Keep trust proxy false. Require HTTPS at the edge, exact Host, matching Origin if present, one X-Forwarded-For IP and X-Forwarded-Proto https. Reject ambiguous chains and untrusted peers with 400. Ignore alternate identity headers. A proxy passing through a single forged address would defeat attribution. Verify multiple clients, NAT, IPv6 rotation, peer stability, HTTP redirection, direct-path denial and [health probe headers](https://render.com/docs/health-checks) before launch. No evidence yet that Render satisfies this policy. Use /api/v1/health/live only if compatible. Never exempt a path based on a claimed probe header.
3. **Database** requires the isolated procedure below. [Hosted pool](../apps/api/src/catalogue/hosted.ts) uses direct port 5432, TLS 1.2 minimum, CA verification, SNI and hostname checks through [pg](https://node-postgres.com/features/ssl). Startup attempts one lease. Only recognized temporary failures allow guest-only startup. Invalid credentials, TLS, grants, identity or unexpected failures stop boot with fixed diagnostics. Each new session must pass the guard before use. During outages manual guest tools stay available, affected reads return 503 and later user requests can reconnect. No scheduled polling, retries or keep-alives.
4. **Hosting acceptance** requires verified cold wakes, CPU contention, memory, connection limits, proxy log redaction and retention, and controlled rollback. Keep the 5 s browser timeout in mind. Use fictional inputs only. Explain guest input transmission and reload loss before public use.

### Local evidence · 19 December 2026

- Strict TypeScript, 604 workspace tests including eight production regressions, 54 database tests and 48 Chrome tests passed. Four scenarios repeated through compiled Express cover guest audit, delayed repair acceptance, partial uncertainty, optimization acceptance and geographic discovery. Both local databases retained all three checksums. Development stayed empty.
- Offline clean install and build passed with 182 installed packages, then 82 runtime packages (~13 MiB on disk). Preview API output 296 KiB, contracts 84 KiB, web 424 KiB on disk. JS 401.32 kB, CSS 26.75 kB, HTML 0.45 kB before compression. The 0.1 CPU / 512 MB candidate needs hosted measurements. Disk sizes do not establish memory or throughput. Fresh full and runtime npm audits reported zero known vulnerabilities. Repeat at release.
- Minimal install served the compiled app on loopback. Live, ready, catalogue and references returned 200. Private files and unknown API paths returned JSON 404. Extraction returned disabled 503 with dummy Groq values. SIGTERM drained and exited 0. Missing production settings failed before binding. Verified headers, immutable assets, HTML refresh, quotas, simulated dependency loss and wrong certificate hostname. Both SQL guards rejected local sessions as written. In-memory test variants substituting test identities and local non-TLS expectations passed. No live certificate chain, managed roles, provider ingress or public traffic verified.

### Release effort

Planning estimate, excluding approval waits, provider changes and routing. Production configuration and local deployment rehearsal 10–16 hours, isolated managed database setup and recovery rehearsal 4–7, authorized hosting and abuse/cold-start checks 4–7, smoke tests and rollback exercise 2–4. Total 20–34 hours, roughly 3–7 weeks at 5–7 hours per week. Reassess if the free-account gates fail.

### Controls to retain and test

[App middleware](../apps/api/src/app.ts) uses strict schemas, no-store, fixed operation logs, request IDs, sanitized errors, uncompressed JSON and 16 KiB bodies (24 KiB optimization). Three-second normal deadline, three-second header/request timeouts, extraction exception 18 s. [Main](../apps/api/src/main.ts) injects no AI provider. Keep Groq vars absent and extraction disabled even if unrelated environment values exist. No routing calls. Serve only the approved CC0 pilot through its endpoint. No demo entrypoint or private data.

Per process, each rolling limiter tracks up to 1,024 addresses. Reads 60/min each for catalogue and references, combined audit 30/min, repair and optimization five/min each, disabled extraction four/min. [Preview admission](../apps/api/src/audits/preview-handler.ts) additionally allows 30/min per operation globally. Eight unfinished audits, four SQL connections, eight queued signalled reads, one-second statement timeout. Hosted connection wait 1.8 s, client query timeout 1.5 s, idle release 10 s. A cold connection plus query can exceed the HTTP budget. Readiness shares one probe, capped at six/min per client and twelve/min per process. Restarts erase counters, concurrent instances multiply budgets. Synchronous search cannot be preempted. Verify contention and memory on fractional CPU before release. Preserve SIGTERM drain, forced socket close after 3.5 s and ten-second last resort. Test in-flight shutdown. No unlimited unauthenticated traffic assumption.

## Hosted database procedure · future approval required

1. Isolated preview project and database, never dev/test. Check version, provider ownership, extension schema, default privileges and TLS. [Neon admin](https://neon.com/docs/manage/roles) enables PostGIS in public and verifies public.geography, ST_Distance and point constructors. Do not assume true superuser. Use SQL-created restricted logins. Console-created roles can inherit elevated neon_superuser rights including BYPASSRLS.
2. For database travelfit_preview use travelfit_preview_migrator as travelfit schema owner and travelfit_preview_app for runtime. [002](../db/migrations/002_evidence.sql) derives the grantee from current_database(). Match exactly. Reproduce [permission intent](../db/local/permissions.sql) without altering provider-managed schemas or breaking required internal roles. Prevent public CREATE and unintended grants. Runtime gets CONNECT, schema usage and SELECT only on seven intended tables, no ledger, ownership, CREATE, write or bypass rights. Read-only default supplements grants. Verify effective memberships and row visibility.
3. Enforce [TLS verify-full](https://neon.com/docs/connect/connect-securely), trusted CA and exact configured host, database and session identities. Start with direct connections through the existing bounded pg pool to retain per-session assertions. Validate provider transaction pooling separately before adopting it. Direct session required for administration, dumps and migrations. No admin/migrator secret in service or build. Keep runtime secrets out of Vite, repository, CLI history and logs.
4. After explicit target and migration approval, check the direct host independently and run [read-only preflight](../db/preview-preflight.sql) as migrator. Require a single true row, approved versions, expected schema contents and no unexpected privileges. Stop on false, null, errors or drift. Revoke PUBLIC database CREATE and TEMP, restrict CONNECT, deny role memberships, set default privileges and search paths per [local policy](../db/local/permissions.sql). Verify effective grants including column grants, ownership, default ACLs and RLS.
5. Future separate one-shot hosted runner with explicit target allowlist, preflight and approval. Preserve advisory transaction lock, ordered 001–003 SHA-256 ledger and atomic rollback. Halt on drift or unexpected database, never edit history. No startup migrations. Verify PostGIS, denied writes, denied ledger reads, empty real catalogue and no synthetic visibility in a disposable environment before public use.
6. Before changes take an independent encrypted logical backup where applicable, retain role/grant scripts without passwords, rehearse restoration to isolation and test RLS/checksums. Short provider restore history cannot replace backups. For empty pilot data prefer a clean verified rebuild.

## Deployment and rollback checklist · not executed

- [ ] Confirm approvals, quotas, no billing exposure and rollback capacity. Select exact reviewed SHA and Node 24 patch. Build from workspace root with lockfile and build dependencies, e.g. npm ci --include=dev --ignore-scripts --no-audit, then npm run check and npm run build:preview. Use the runtime install above. Review fresh public dependency advisories before release.
- [ ] Confirm the minimal runtime and production entry above on the target platform. Never serve the repository root. Separate web build output and private runtime files. Confirm no demo, fixtures, source maps, logs or secrets exposed.
- [ ] Verify isolated migration and restore rehearsal. Set production environment, runtime-only database configuration and exact origin policy. Test static assets, headers, rate limits, malformed requests, health, cold starts, shutdown, manual guest audit, repair, optimization and reference lookup with fictional data. Verify disabled extraction without model traffic.
- [ ] With separate approval release manually, observe resource consumption, 429/503, redacted logs, memory and other projects. Stop on unexpected billing, privacy leakage, authorization failure or sustained instability.
- [ ] Disable new deployment triggers and suspend only TravelFit if needed. [Roll back](https://render.com/docs/rollbacks) to a compatible known-good artifact, or stay offline on first deploy. For split hosting restore both compatible versions. Recheck current config, rotate compromised secrets and rerun smoke tests. App rollback does not revert SQL. For incompatible data changes use approved isolated restore or forward fix before switching traffic.
