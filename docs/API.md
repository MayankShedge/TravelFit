# TravelFit API

## Implemented routes

Relative to `/api/v1`. [Express registration](../apps/api/src/app.ts) and [shared schemas](../packages/contracts/src/index.ts) define the wire boundary. Limits below are uncompressed JSON bytes, including whitespace. Reject client search budgets. POST operations take no query string.

| Method and path | Purpose | Body and work limits |
|---|---|---|
| GET /health/live, /health/ready | Process liveness, dependency readiness | Only exact GET/HEAD liveness bypasses preview authentication. Readiness can return 503. |
| GET /catalogue, /references | Published choices or limited geographic reference data | Separate 60/min client buckets |
| POST /audits, /guest-audits, /guest-multi-day-audits | Catalogue day, manual day, manual weekend | 16 KiB, 1–10 visits, shared 30/min per client and eight unfinished per app |
| POST /guest-repairs | One permitted day-trip delay | 16 KiB, 1–10 visits, five/min per client, 30/min per app |
| POST /guest-optimizations | Ordered optional selection | 24 KiB, up to eight visits, 255 nodes, 30/min per app |
| POST /guest-sequences | Day-trip fixed slots | 40 KiB, up to eight visits, 2,048 nodes, ten/min per app |
| POST /guest-multi-day-sequences | Within-day weekend slots | 40 KiB, up to eight visits, 512 nodes, ten/min per app |

Selection and both sequencing routes share **five attempts per client per rolling minute**. Each sequencing route has its own ten/min validated admission counter. Together they can admit up to twenty/min across clients but share one busy reservation with no queue. [Implementation](../apps/api/src/audits/optimization-controller.ts). The protected preview uses [same-origin ingress](#shared-origin-preview). Loopback development uses socket identity. Per-process counters reset on restart.

A valid audit returns 200 even for conflicts. A preview is stateless. Guest routes do not save trips. There is no accept, routing or export endpoint. The browser verifies the revision and re-audits before replacing an optimized itinerary. It prints or downloads the current report locally. Extraction is experimental and unavailable for live use in the MVP.

## Local authentication

Tasks 12.3–12.7 are disabled by default. Run `NODE_ENV=test TRAVELFIT_LOCAL_AUTH=1 npm start -w @travelfit/api` after [local database setup](../db/local/README.md). Use only synthetic accounts. Restricted preview requires [explicit activation](DEPLOYMENT.md#phase-12-activation-gate). Local startup discards mail. Only isolated tests capture fictional codes in memory. No live delivery.

For the [account dialog](../apps/web/src/Account.tsx), run from the repository root with the standard relative API build and local test database.

```sh
npm run build -w @travelfit/web
NODE_ENV=test TRAVELFIT_LOCAL_AUTH=1 TRAVELFIT_LOCAL_WEB=1 npm start -w @travelfit/api
```

Open `http://127.0.0.1:3000/account` or select Sign in from the auditor. The API snapshots the built files on startup. Rebuild and restart after edits. Keep the same tab open for unsaved drafts. Local registration does not deliver verification mail. Test codes only through the [offline browser fixtures](../apps/web/test/auth.spec.ts).

Use exact Host and Origin (default `http://127.0.0.1:3000`). Same-origin browser GET may omit Origin with `Sec-Fetch-Site: same-origin`. No cross-origin access or query strings. Strict [contracts](../packages/contracts/src/auth.ts), 2 KiB maximum uncompressed JSON for POST and DELETE. Keep cookies in the browser cookie jar. Use the current response's `csrfToken` in `X-CSRF-Token` for mutations. Refresh via GET after expiration, process restart or session change. Never place secrets in request URLs or browser storage.

| Method under /api/v1/auth | Request | Success |
|---|---|---|
| GET /session | No body | 200 with authenticated flag and CSRF proof. Anonymous callers receive a pre-auth cookie. Signed-in callers also see email and verified flag. |
| POST /register | email, password | 202 with accepted true for both new and duplicate email. No auto-login or verification. |
| POST /login | email, password | 200 with authenticated session view, rotated cookie and fresh proof. Generic 401 for invalid credentials. |
| POST /logout | Empty JSON object | 200 with authenticated false after revocation. Without a session, same-origin logout is a no-op. |
| POST /resend-verification | email | 202 with accepted true. Eligible unverified accounts only. |
| POST /forgot-password | email | Same 202 for all valid emails. Verified accounts only. |
| POST /verify | token, newPassword | 200 after replacing the registration password, verifying the mailbox and revoking all sessions. |
| POST /reset-password | token, newPassword | 200 after replacing the password and revoking all sessions. |
| POST /change-password | currentPassword, newPassword | Current live session and password required. 200 revokes every session. |

**DELETE /api/v1/account** is outside the auth prefix. Require a live session, `currentPassword` and literal `confirmation: "DELETE"`. Successful deletion removes user, sessions, tokens and trips together. All four successful lifecycle mutations return 200 with authenticated false and clear the local session cookie. Reauthenticate to continue. New passwords must differ from the old one.

Verification and recovery emails contain a single 43-character base64url code (32 random bytes) and no URL. Enter the latest code in the account dialog. Legacy fragments are scrubbed and ignored. Explicit CSRF-protected POST sends the code unchanged as `token` with a fresh `newPassword`. No GET consumes it. Verification requires a password different from registration. Verification expires after 24 hours and recovery after 20 minutes. Invalid, expired, replaced or spent codes return generic 403. Registration and code requests acknowledge independently of delivery status.

Normalize email by trimming and lowercasing. Passwords accept 15–128 Unicode code points without trimming or truncation. Malformed input 400, origin or CSRF rejection 403, oversize 413, media error 415, throttling 429 and unavailable storage or hash capacity 503. Quota and hash contention include Retry-After in seconds.

### Authentication limits

Rolling windows. The original **12.1** policies and **additional owner decisions** are separate. Limits for later endpoints are requirements only.

| Policy source | Operation | IP | Normalized email or account | Status |
|---|---|---|---|---|
| 12.1 | Login | 5 attempts/min | 10 failed attempts/15 min per normalized email | Implemented |
| 12.1 | Register | 3 attempts/hour | See addition below | Implemented |
| 12.1 | Password recovery and verification resend | 5 requests/hour | 3 requests/hour per normalized email | Shared across both routes |
| 12.1 | Verification/reset token consumption | 5 attempts/min | — | Shared across both routes |
| 12.1 | Saved-trip reads / writes | — | 60 reads/min and 10 writes/min per account | Implemented locally across sessions |
| Additional | Register | As above | 3 attempts/hour per normalized email | Implemented |
| Additional | Session status | 60 requests/min | — | Implemented |
| Additional | Logout | 10 requests/min | Idempotent, prioritize valid revocation | Implemented |
| Approved 12.4 | Change password | 5 attempts/15 min | 5 attempts/15 min per account | Enforced locally |
| Approved 12.4 | Delete account | 3 attempts/hour | 3 attempts/hour per account | Enforced locally |

IP counters run before parsing. Unknown and existing emails use identical rules. Pending logins reserve capacity. Invalid credentials consume failure allowance. A crash or failed refund can leave a reservation until expiry. No permanent lockout. An exhausted logout IP bucket still admits a fresh session-bound revocation so shared clients can sign out. Replays over quota are throttled. See [session design](LLD.md#authentication-and-session-management).

**Global mail attempts** share rolling limits of 5/minute, 20/hour and 50/day. [Durable reservations](LLD.md#durable-abuse-controls) cover registration, resend and recovery. A denied delivery preserves existing codes and the generic 202 response. Failed deliveries consume capacity. No live mail.

Validated credential, token and code requests have database-backed limits in addition to early process counters. Session status, logout noise, saved-trip throughput and guest limits remain process-local. Session revocation, the five-session cap, trip ownership and the 20-trip storage cap are enforced in PostgreSQL.

## Saved trips

Local or hosted account activation under `/api/v1/trips` with the [same origin and cookie policy](#local-authentication). Require a live verified session on every operation and session-bound CSRF on all writes. Dashboard reads also send the session proof in `X-CSRF-Token`. When present it must match the active cookie. No owner field. No-store responses. See [strict schemas](../packages/contracts/src/trips.ts).

| Method and suffix | Input | Success |
|---|---|---|
| GET collection | Optional `limit` 1–10 (default 10), URL-encoded `cursor` from the last response | 200 with owner-wide `total`, metadata-only `items` and nullable `nextCursor`, newest creation first, UUID descending for ties |
| POST collection | Trimmed title (1–120 characters) and `inputs` | 201 full record at revision 1 |
| GET /:id | UUID only | 200 full record |
| PUT /:id | Full replacement title and inputs of the same kind, plus `expectedRevision` | 200 full record with incremented revision |
| DELETE /:id | JSON with `expectedRevision` only | 204 empty |

Metadata includes id, title, kind, schemaVersion, synthetic, revision, createdAt and updatedAt. List rows additionally expose `date` (blank when unset) and `dayCount` (1–3). Full records add `inputs` and `requiresAudit: true`. Inputs require `schemaVersion: 1` and `kind` of `single_day` or `multi_day`. Use [editor conversion](../apps/web/src/savedDraft.ts) and [fictional fixtures](../packages/contracts/test/trips.fixture.ts). No audit results, previews or permissions.

66 KiB maximum uncompressed JSON body including envelope and whitespace. Compact UTF-8 inputs and rendered PostgreSQL JSONB must each fit 64 KiB. No other query fields. Malformed request 400, missing/expired session 401, unverified or failed browser checks 403, missing or foreign UUID 404. On 409 distinguish `TRIP_CONFLICT` (reload before editing), `TRIP_LIMIT` (20 per owner) and `TRIP_VERSION` (unsupported format). Oversize 413, unsupported media 415, invalid itinerary 422, account throttling 429 with Retry-After and unavailable storage 503.

## Single-day sequencing

`POST /api/v1/guest-sequences` takes a guest `itinerary`, `permissions` as occurrence/slot-occupant pairs, dated `originalDepartures` in leg order and directed `alternatives`. Up to 56 grants and 63 alternatives. Own slots are implicit. A swap needs both grants. Missing estimates can limit the proof. The response includes `optimizationVersion: sequence-1`, revision, mandatory IDs, search counts, evidence gaps and a recommendation or null. See [contract and acceptance](LLD.md#guest-sequencing-integration).

For all three optimization modes inspect `complete` and `evidenceLimited` independently. Only conclusive results establish `proven_optimum` or `proven_infeasible` for the permitted model. Otherwise `best_known` has a checked candidate and `none_found` does not. Node budgets limit synchronous work. Request cancellation can prevent dispatch or discard late results, but cannot interrupt a running search.

## Local setup

Follow [local quick start](../README.md#local-quick-start) for the pinned Node 24 runtime, lockfile installation, isolated PostgreSQL 17/PostGIS databases, checks and builds. Use `npm ci --ignore-scripts` on a fresh checkout. Run `npm run db:check:dev` and `npm run db:check:test` with the local socket available on port 5432. [Migration checks](../db/local/README.md#catalogue-migrations--task-22) compare file names and SHA-256 hashes against each ledger. The migration runner applies pending files too. Use [separate terminal commands](#run-the-web-app) for interactive work.

`NODE_ENV` must be development or test. Both serve real data only. `TRAVELFIT_HOST` supports 127.0.0.1 (default) or ::1, `TRAVELFIT_PORT` defaults to 3000, and optional `TRAVELFIT_CORS_ORIGIN` permits one exact loopback HTTP origin such as http://localhost:5173. Default is same-origin. Never send database credentials to the browser.

## Client flow

For temporary guest visits skip catalogue selection and follow the [guest-only flow](#guest-only-contracts). The steps below apply to the catalogue editor.

Use the [schemas](../packages/contracts/src/index.ts) from `@travelfit/contracts`. The [web client](../apps/web/src/client.ts) declares the workspace dependency. Keep drafts in memory and discard responses superseded by edits.

1. `GET /api/v1/health/live` returns `{"status":"live"}` without SQL. `GET /api/v1/health/ready` checks runtime access and returns `{"status":"ready"}` even with no records.
2. `GET /api/v1/catalogue` returns the latest eligible release. For `{"version":null,"dataset":"real","items":[]}`, show an empty state and disable submission. Otherwise use each attraction ID and selected visitor entrance. Coordinates can be null. Fee, hours and visitDuration availability is recorded, unknown or missing. Recorded values still require resolution.
3. Keep the version with the draft. `GET /api/v1/catalogue?version=ID` requests that exact release. Send the same version to `POST /api/v1/audits`. On 409 refresh and ask for reconfirmation before changing the selection.
4. Render budget and schedule independently, including every finding. A conflict is a successful evaluation. `meets_checked` applies under the supplied assumptions. Edit the original request and resubmit for a fresh evaluation.

```ts
import { apiError, auditRequest, auditResponse, catalogueResponse } from "@travelfit/contracts";

const response = await fetch("/api/v1/catalogue");
const json = await response.json();
if (!response.ok) throw apiError.parse(json);
const catalogue = catalogueResponse.parse(json);
// Validate the draft with auditRequest.safeParse before sending it.
// Parse successful audit JSON with auditResponse and failures with apiError.
```

Handle network failures and non-JSON transport errors separately. Preserve the draft. Correlate failures using X-Request-Id. Never log raw guest input.

## Synthetic example · isolated tests and local demo

[Full reusable four-stop request](../packages/contracts/test/example.ts) and [combined workflow](../apps/api/test/workflow.db.test.ts). Run `npm run db:test:repository`. A minimal one-stop request using the same synthetic release follows.

```json
{
  "version":"tf23_demo","date":"2026-12-20","zone":"Asia/Kolkata",
  "depart":"2026-12-20T09:00+05:30","deadline":"2026-12-20T14:00+05:30",
  "capPaise":120000,"extrasPaise":[0,0],
  "stops":[{"id":"tf23_A","start":"2026-12-20T09:30+05:30","duration":"catalogue","breakAfter":0}],
  "legs":[{"duration":[30,30],"costPaise":[5000,5000]},{"duration":[40,60],"costPaise":null}]
}
```

Send uncompressed application/json up to 16 KiB. Require 1–10 stops and n+1 legs including return. Keep repeated stops. Use integer paise (0–100,000,000 per input), whole minutes (0–1,440 for legs and breaks, 1–1,440 or "catalogue" for visits), ordered inclusive pairs and same-day Kolkata timestamps to minute precision. Return projections can cross midnight. Null leg duration, cost or extras means unknown. [0,0] means explicit zero. Omitted required fields are invalid.

**Four-stop response excerpt** from the isolated fixture, with other fields omitted for brevity.

```json
{
  "version":"tf23_demo","dataset":"synthetic","asOf":"2026-12-14T09:00:00Z",
  "verdict":"conflict","knownCostPaise":[125000,125000],"costComplete":false,
  "returnAt":["2026-12-20T13:55+05:30","2026-12-20T14:15+05:30"],
  "budget":{"verdict":"conflict","capPaise":120000},
  "schedule":{"verdict":"needs_confirmation","deadline":"2026-12-20T14:00+05:30"}
}
```

Use findings by code and path, e.g. COST_UNRESOLVED at legs[4].costPaise, OVER_CAP at capPaise and RETURN_RANGE at deadline. Display reason and action. Link evaluator evidence refs to claim IDs. Verified, estimate and traveller carry usable values. Unknown, reported, expired and conflict remain unresolved. Null projections are gaps. Retain version, dataset, publication time, date, zone, asOf and both rule revisions for tracing. The server controls replay metadata. Guests cannot supply it or fetch withdrawn releases.

## Failures and limits

Errors carry code, message, requestId and optionally path. Example shape follows.

```json
{"code":"INVALID_ITINERARY","message":"Invalid itinerary.","path":"capPaise","requestId":"9da98f20-0ea0-402a-b539-cb024a593411"}
```

| HTTP | Code | Client action |
|---|---|---|
| 400 / 404 | MALFORMED_REQUEST / NOT_FOUND | Check JSON, query and route |
| 409 | RELEASE_UNAVAILABLE | Refresh and reconfirm |
| 413 / 415 | BODY_TOO_LARGE / UNSUPPORTED_MEDIA | Reduce size or fix encoding |
| 422 | INVALID_VERSION, INVALID_ITINERARY | Correct the field or selected stops |
| 429 | RATE_LIMITED | Respect Retry-After in seconds |
| 500 | INTERNAL_ERROR | Keep draft and request ID |
| 503 | NOT_READY, DATABASE_UNAVAILABLE, REQUEST_TIMEOUT, AUDIT_BUSY | Retry later, respecting Retry-After when supplied |

Independent rolling limits per address per process are 60 catalogue reads and 30 combined POST attempts across /audits, /guest-audits and /guest-multi-day-audits per minute, with 1,024 active addresses each. Eight unfinished audits maximum. Three-second HTTP deadline for these routes. Four pooled connections, five-second checkout timeout, one-second SQL timeout. Product reads stop joining the pool queue at eight waiters. After checkout, abandoned reads skip SQL. Running SQL can finish after HTTP close. Audit capacity stays occupied through settlement.

## Debugging the audit

Trace [middleware](../apps/api/src/app.ts) → [validation and admission](../apps/api/src/audits/controller.ts) → [normalization](../apps/api/src/audits/service.ts) → [snapshot coordinator](../apps/api/src/catalogue/snapshot.ts) → [repository](../apps/api/src/catalogue/repository.ts) → [resolver](../apps/api/src/catalogue/evidence.ts) → [engine](../packages/engine/src/audit.ts) → service DTO → controller response validation.


## Local measurement · 15 December 2026

Compiled API, Node 24.24.0, Apple M4 macOS arm64, local PostgreSQL 17.12/PostGIS 3.5.6. Same-process Node fetch over loopback, through JSON decoding, validating results outside timing. Synthetic tf23_demo, fixed asOf above. Two warm-ups per route then sequential samples followed by one burst. All 50 responses validated, zero errors. Nearest-rank percentiles.

| Workload | n | Median ms | p95 ms | Max ms |
|---|---:|---:|---:|---:|
| Catalogue | 20 | 2.35 | 2.99 | 3.28 |
| Four-stop audit | 18 | 3.56 | 4.12 | 4.12 |
| Simultaneous audits | 8 | 11.85 | 21.71 | 21.71 |

The burst took 21.96 ms wall time. Small samples and a tiny warm fixture exclude deployment latency, sustained load and real catalogue variability. No production guarantee.

## Run the web app

Use two terminals from the repository root with Postgres.app running. On a fresh checkout complete the local database setup and run `npm run db:test` to prepare the isolated fixtures. The launcher never seeds data.

**Terminal 1 · synthetic catalogue**

```sh
nvm use
TRAVELFIT_PORT=4318 npm run demo -w @travelfit/api
```

**Terminal 2 · React**

```sh
nvm use
TRAVELFIT_API_ORIGIN=http://127.0.0.1:4318 npm run dev -w @travelfit/web
```

Open http://127.0.0.1:5173 and look for **Synthetic demo**, version `tf23_demo` and four attractions. Stop each with Ctrl+C. If no demo port is set, use the printed ephemeral origin. Only the exact frontend origin receives CORS permission. Override it with `TRAVELFIT_CORS_ORIGIN` for a different local port. CORS governs browser reads, not access by local processes.

[Demo startup](../apps/api/src/demo-main.ts) invokes [test-only composition](../apps/api/src/demo.ts) on IPv4 loopback with the test app role, synthetic reader and evaluation instant `2026-12-14T09:00:00Z`. This clock affects evidence evaluation only. Deadlines, quotas and pool limits remain active. No HTTP switch.

For **ordinary development**, replace terminal 1 with `NODE_ENV=development TRAVELFIT_CORS_ORIGIN=http://127.0.0.1:5173 npm start -w @travelfit/api` and use `http://127.0.0.1:3000` as the origin in terminal 2. Expect an empty real catalogue. Vite injects only the validated local API origin at startup/build. Omit for same-origin requests. Never put secrets in client code or build configuration.

Run `npm run check`, `npm run db:test`, `npm run build -w @travelfit/web` and `npm run browser -w @travelfit/web`. The last command uses installed Chrome and starts its own demo and Vite preview of a temporary production build on ports 14318 and 15173. The interactive demo can stay open. Screenshots are local ignored test output.

### Check a synthetic trip

Choose **Load four-stop demo** and **Check my trip**. This uses the released fixture IDs and requests catalogue durations for all four visits. The server returns a conflict and projects a 1:55–2:15 PM return. Change the budget to ₹1,250, set Return by to 2:15 PM, and enter 0 for the return fare. Check again for **Meets the checked requirements**. The result applies only to the submitted assumptions.

For a custom itinerary select 1–10 places, then enter journeys in order. Unknown sends null. Exact amounts send matching bounds. No routing or fare estimates are inferred. Editing clears the previous result. A 409 keeps the draft pinned. Refresh available versions and explicitly accept a replacement before reselecting unavailable places. Reloading the page clears the draft.

### Reading the report

The original synthetic trip has ₹1,250 in known expenses against ₹1,200. The minimum overrun is ₹50 even before the unknown fare. The 2:00 PM deadline falls inside the projected return window, so lateness by 15 minutes is possible. Use **Review budget**, **Review return fare** or **Review return deadline** to focus the input. The first edit clears the report. Choose **Check my trip** again after changes.

Open **Assumptions & estimates** for advisory findings and **Evidence & sources** for field assessments, claim IDs, source IDs, evaluation time and rules. A claim's recorded status and the resolver's assessment can differ. Two verified claims can disagree. The public contract supplies identifiers, not citation URLs or raw opening windows. Demo records are fictional. A passing report covers checked requirements under the submitted assumptions only.

### Finding values

Task 4.4 adds optional positive safe integers on individual findings. `overrunPaise` is the known minimum excess for OVER_CAP or the possible upper excess among known costs for COST_RANGE. `lateMinutes` is the minimum delay for confirmed limit violations or the upper delay for uncertain ones. The engine emits each difference when it checks the limit. Missing values carry no numeric implication. Display the original reason for older or unknown findings. Use budget evidence by path for unresolved costs. No human message parsing. Restart API and web together because older strict clients reject new keys.

Before publishing any real claim, verify legal reuse, applicable attribution, freshness, scope and human-readable provenance. Source identifiers alone are insufficient. No live transport validation is implied.

### Startup troubleshooting

- Check `/api/v1/health/live` then `/api/v1/health/ready` on the chosen API. For 503 check Postgres.app, the socket and the matching runtime check. Never switch to a privileged account.
- Use exactly http://127.0.0.1:5173 in the browser. A different host or port needs a matching `TRAVELFIT_CORS_ORIGIN` and restart. Set `TRAVELFIT_API_ORIGIN` before starting Vite. No credentials belong there.
- For occupied ports stop only your own prior process or choose a free API port and match the frontend origin. Ctrl+C stops interactive processes. Browser tests use installed Chrome with their own API and production preview. Free 14318 and 15173 before running them.
- An empty ordinary catalogue is correct. For a missing demo, run `npm run db:test` with the configured test database and restart the explicit launcher. Never seed development. For stale compiled schemas rebuild both workspaces and reload the browser. Reload discards the draft.

## Guest-only contracts

POST /api/v1/guest-audits accepts uncompressed application/json up to 16 KiB without query parameters. Use [guestAuditRequest and guestAuditResponse](../packages/contracts/src/index.ts). Skip catalogue loading and readiness checks for this workflow. All three verdicts return HTTP 200. Read X-Request-Id for correlation. The [common error conventions](#failures-and-limits) apply. Existing catalogue requests still require version and existing responses still identify a published dataset.

GuestAuditRequest replaces version with mode "guest". Reuse the trip date, Asia/Kolkata, depart, deadline, capPaise, extrasPaise and n+1 legs. Each of 1–10 stops requires a unique 1–64 character ASCII letter/digit/underscore/hyphen ID, a nonblank display name up to 100 UTF-16 units, start, breakAfter, duration (1–1440 whole minutes or null), feePaise (ordered pair or null) and hours. Render names as untrusted text. IDs should contain no personal data.

Use hours null for wholly unknown, {"closed":true} for assumed closure, otherwise closed false or null plus all four limits. Each is a same-day timestamp, "none" or null. Omission is invalid. Use [n,n] for an exact paise value. Guest evidence kinds are traveller or unknown only.

GuestAuditResponse shares checks, date, zone, rulesVersion and server asOf. It supplies mode "guest" and inputVersion "guest-1" without catalogue metadata or claim rows. Evidence refs are empty. Finding refs can point to input paths. Meets_checked covers supplied assumptions only.

For reports, match returned stop IDs to the submitted names. Use the response for verdicts, projections, overrunPaise and lateMinutes. For example AFTER_CLOSE points at visit duration and references the closing field. Review opens that field without altering it. The UTC assessment time records evaluation only. Rechecking requires the same inputs and applicable rules. No guest history is available.

### Reusable guest example

In ordinary development with an empty catalogue choose **Custom itinerary → Load illustrative example → Check my trip**. This uses the request below without a demo database. All values are hypothetical. Expand **Opening hours & entry** for Cave walk, change closing to 12:30 and resubmit. Expect needs_confirmation until the ticket cutoff is resolved. Enter 10:55 for a five-minute conflict or 11:00 to meet the checked constraints. Switching modes preserves both drafts until reload.

Hypothetical car day trip from Navi Mumbai. Every name, fare, admission, duration and operating limit is invented for testing. With the API on its default port, run in a terminal:

```sh
curl -i http://127.0.0.1:3000/api/v1/guest-audits -H 'Content-Type: application/json' --data-binary @- <<'JSON'
{
  "mode": "guest",
  "date": "2026-12-20",
  "zone": "Asia/Kolkata",
  "depart": "2026-12-20T06:30+05:30",
  "deadline": "2026-12-20T19:00+05:30",
  "capPaise": 200000,
  "extrasPaise": [20000, 30000],
  "stops": [
    {
      "id": "v1", "name": "Hill garden",
      "start": "2026-12-20T09:00+05:30",
      "duration": 60, "breakAfter": 0, "feePaise": [0, 0],
      "hours": {
        "closed": false,
        "open": "2026-12-20T09:00+05:30",
        "close": "2026-12-20T17:00+05:30",
        "ticketCutoff": "none", "lastEntry": "none"
      }
    },
    {
      "id": "v2", "name": "Cave walk",
      "start": "2026-12-20T11:00+05:30",
      "duration": 90, "breakAfter": 30, "feePaise": [2500, 2500],
      "hours": {
        "closed": false,
        "open": "2026-12-20T09:00+05:30",
        "close": "2026-12-20T12:20+05:30",
        "ticketCutoff": null, "lastEntry": "none"
      }
    },
    {
      "id": "v3", "name": "Local museum",
      "start": "2026-12-20T13:30+05:30",
      "duration": 60, "breakAfter": 0, "feePaise": [5000, 5000],
      "hours": {
        "closed": false,
        "open": "2026-12-20T10:00+05:30",
        "close": "2026-12-20T16:30+05:30",
        "ticketCutoff": "none", "lastEntry": "none"
      }
    },
    {
      "id": "v4", "name": "Lake viewpoint",
      "start": "2026-12-20T15:30+05:30",
      "duration": 45, "breakAfter": 0, "feePaise": [0, 0],
      "hours": {
        "closed": false,
        "open": "2026-12-20T08:00+05:30",
        "close": "2026-12-20T17:30+05:30",
        "ticketCutoff": "none", "lastEntry": "none"
      }
    }
  ],
  "legs": [
    { "duration": [120, 150], "costPaise": [40000, 40000] },
    { "duration": [25, 45], "costPaise": [10000, 10000] },
    { "duration": [15, 30], "costPaise": [10000, 10000] },
    { "duration": [20, 40], "costPaise": [10000, 10000] },
    { "duration": [120, 150], "costPaise": [40000, 40000] }
  ]
}
JSON
```

Expected HTTP 200, mode guest, verdict conflict, budget meets_checked, knownCostPaise [137500,147500], return 18:15–18:45 IST. The second visit ends at 12:30. AFTER_CLOSE carries lateMinutes 10 and UNRESOLVED identifies stops[1].hours.ticketCutoff. Setting only that cutoff to "none" keeps the closing conflict. Names are submitted for validation and discarded before evaluation. Use opaque IDs because visit IDs appear in the response.

## Extraction contracts · offline only

POST /api/v1/extractions accepts only uncompressed JSON such as `{"text":"Visit Coral Pavilion.","consent":true}`. No query parameters. Consent is per request for external processing. It cannot enable a provider. Ordinary and synthetic servers always return 503 EXTRACTION_DISABLED for valid requests. The prior controlled model evaluations were experimental. No live processing is enabled for this release.

The [request](../packages/contracts/src/extraction.ts) requires nonblank text without NUL, maximum 6,000 UTF-16 units. The initial provider path additionally caps text at 1,500 UTF-8 bytes. Oversize input is rejected without truncation. Transport limit 16 KiB. Four attempts per address per minute. One global dispatch per minute, 26 per rolling day, one in flight. Extraction deadline 18 seconds, provider timeout 15 seconds. Audit quotas remain independent.

HTTP 200 returns the [candidate](EXTRACTION.md) only. Preserve X-Request-Id, no-store and the shared error envelope. Missing consent, invalid fields or unsupported text size produce 422 INVALID_EXTRACTION. Transport errors follow existing conventions. Capacity returns 503 EXTRACTION_BUSY, timeout 503 REQUEST_TIMEOUT, quota 429 RATE_LIMITED with Retry-After, invalid provider result 502 EXTRACTION_FAILED. Manual auditing stays available. No automatic persistence, editing or submission.

## Guest repair service contract

`POST /api/v1/guest-repairs` returns HTTP 200 for every evaluated outcome, including a completed search without a safe adjustment. Preview only. No acceptance operation or persistence. [Contracts](../packages/contracts/src/index.ts) expose guestRepairRequest and guestRepairResponse separately from ordinary auditing.

```ts
const request = {
  itinerary: guestDraft, // complete GuestAuditRequest
  flexibility: [{ id: "stop-0", maxDelayMinutes: 20 }],
};
const preview = previewGuestRepair(request, asOf);
```

Supply a list even when empty. Each unique ID must already occur in the itinerary. No caller indexes, names as keys, revision, clock or snapshot overrides. Integer 0–30 minutes, omitted occurrences locked. The service receives one explicit UTC asOf.

Every result contains repairVersion, revision, original guest audit, outcome, search and proposal. Search contains hard bounds, eligible visits, generated and audited counts, accepted count, skipped boundaries, rejection breakdown and completion flag. A proposal contains one change (id, from, to, delayMinutes), targets and resolved code/path identities, preference and a full candidate guest audit. Use original.findings for details and candidate.findings for remaining findings. Both audits carry the same date, zone, asOf and rules. No names, engine objects or writable replacement draft.

- meets_checked means all checked requirements pass under supplied assumptions. partial_conflict can also include unknowns. partial_unknown requires confirmation.
- no_target, locked and exhausted return null proposals. Exhaustion covers only permitted single-start positive delays.
- Discard a preview on any draft or permission edit and ignore stale responses. Compare guestRepairRevision(currentRequest) with preview.revision when current inputs are available. Recompute and revalidate independently before any future explicit acceptance. The digest is neither authentication nor authorization. Changes never supplied to this stateless service are unobservable.

Use uncompressed application/json with no query, up to 16,384 bytes inclusive. Maximum-width compact fixture with escaped names measured 11,343 bytes. Padding and alternate escapes still count. A separate same-day payload passed at exactly 16,384 bytes and failed at 16,385. [Common errors](#failures-and-limits) apply. Malformed JSON or query 400, oversized 413, unsupported media 415, invalid contract or unsupported visit day 422, quota 429 with Retry-After seconds, deadline 503, unexpected failure 500. Responses include X-Request-Id and Cache-Control: no-store. Never retry automatically.

Five attempts per client before parsing and 30 validated admissions per app per rolling minute. Separate from audits and extraction. See [measurements](LLD.md#protected-http-measurements).

### Fictional curl walkthrough

With the ordinary development API on port 3000, run in order. Expect 15 minutes late, a 09:25 proposal, then a different revision for a one-paise cap edit, then locked with no proposal.

```sh
url=http://127.0.0.1:3000/api/v1/guest-repairs
body='{"itinerary":{"mode":"guest","zone":"Asia/Kolkata","date":"2026-12-20",
"depart":"2026-12-20T09:00+05:30","deadline":"2026-12-20T19:50+05:30",
"capPaise":10000,"extrasPaise":[0,0],
"stops":[{"id":"stop-0","name":"Synthetic Pavilion","start":"2026-12-20T09:10+05:30",
"duration":10,"breakAfter":0,"feePaise":[0,0],"hours":{"closed":false,
"open":"2026-12-20T09:10+05:30","close":"2026-12-20T19:00+05:30","ticketCutoff":"none","lastEntry":"none"}}],
"legs":[{"duration":[25,25],"costPaise":[0,0]},{"duration":[0,0],"costPaise":[0,0]}]},
"flexibility":[{"id":"stop-0","maxDelayMinutes":20}]}'
curl -si --json "$body" "$url"
curl -si --json "${body/10000/10001}" "$url"
curl -si --json "${body/Minutes\":20/Minutes\":0}" "$url"
```

### Browser acceptance

The [client](../apps/web/src/client.ts) sends the parsed guest itinerary and positive per-ID allowances only. It checks the returned schema, original visit IDs and starts, budget cap, date, deadline and authorized delay. The server revision stays with the preview. The browser compares immutable submitted inputs locally. Accepting sends the updated itinerary to `POST /api/v1/guest-audits`. No acceptance endpoint. Retry-After seconds are displayed for manual retry. No automatic retry.

[Task 7.5 acceptance](LLD.md#repair-acceptance) verified manual quota recovery in one application instance. Browser regression sessions are isolated for repeatability. They do not establish quota recovery by themselves.

## Guest optimization preview

See [HTTP access](#optimization-http). [Contracts](../packages/contracts/src/index.ts) export guestOptimizationRequest, GuestOptimizationRequest, guestOptimizationResponse and GuestOptimizationResponse. Call [previewGuestOptimization](../apps/api/src/audits/optimization.ts) with the request and one server-supplied UTC asOf.

Example with a complete guest itinerary containing IDs A, B and C. Each interval must be explicitly confirmed. This synthetic example assumes the same window for all original legs.

```ts
const day = ["2026-12-20T09:00+05:30", "2026-12-20T18:00+05:30"];
const preview = previewGuestOptimization({
  itinerary,
  optional: [{id:"B", priority:7}],
  originalDepartures: [day, day, day, day],
  alternatives: [{
    from:"A", to:"C", duration:[5,10], costPaise:[0,0],
    departures:["2026-12-20T10:00+05:30","2026-12-20T10:30+05:30"],
  }],
}, asOf);
```

- Supply 1–8 unique occurrences. Omitted preferences lock visits. At most seven optional IDs with integer priority 1–100, at least one locked visit. Use empty arrays for no preferences or no shortcuts. No caller policy, revision, evaluation time or evidence metadata.
- Original legs each require an inclusive travel-day departure interval, in original leg order. A single minute can be represented by equal endpoints. Alternatives can start at `@origin` or end at `@return`. These reserved tokens cannot be occurrence IDs. Only forward shortcuts skipping one or more optional visits are allowed. No replacements, duplicates or reverse inference. Duration in minutes and cost in paise are ordered pairs or null independently. [0,0] is explicit zero.
- Responses include optimizationVersion, revision, mandatory IDs, status, search counts, encounteredMissing, suppliedUnknown and recommendation. Counts refer to subsets except node fields. Missing counts blocked subsets, encounteredMissing lists distinct encountered directed gaps. SuppliedUnknown lists incomplete input legs even if unused. ApplicabilityUncertain counts trials where projected departure coverage could not be established. Pruned and unvisited selections carry no evidence claims.
- proven_optimum and best_known include selected and omitted IDs, retained priority, upperCostPaise, upperReturn, ordered journeys with source and windows, and one guest audit. Inspect missing, uncertain, invalid and unvisited counts for proof limitations. none_found and proven_infeasible have null recommendations. Proof applies only to this ordered shortlist, fixed starts, constraints and supplied assumptions. Traveller claims retain their status.
- Browser acceptance checks the current draft and revision, retains the selected original stop objects in order and uses the returned duration and costPaise for each leg. Preserve all other draft constraints. Keep windows separately and recheck applicability before acceptance. A fresh ordinary guest audit checks schedule and money without enforcing optimization windows. Never reuse an outdated recommendation.

### Optimization HTTP

`POST /api/v1/guest-optimizations` accepts the [guest optimization request](#guest-optimization-preview) as uncompressed application/json without query parameters. Maximum 24,576 bytes including whitespace and escapes. Audit, repair and extraction remain at 16 KiB. One server evaluation time, 255 nodes, at most 128 audits. HTTP 200 for all four evaluated statuses. A null recommendation is a legitimate outcome. No acceptance, storage, automatic retries or external calls.

Five attempts per client shared with sequencing before parsing, 1,024 active addresses maximum. Thirty validated selection admissions per rolling minute per app. See [client identity rules](#shared-origin-preview). Rate limits return 429 RATE_LIMITED with Retry-After seconds. Three-second deadline. Existing no-store, request ID, exact CORS and sanitized error envelope apply. Malformed JSON or query 400, oversized 413, unsupported media/encoding 415, invalid assumptions 422, expired request 503, unexpected failure 500.

#### Reproduce the fictional shortcut

From the root with Node 24, build the fixtures using the [benchmark commands](LLD.md#optimization-http-measurements). Start the normal API in a separate terminal with `NODE_ENV=development npm start -w @travelfit/api`. These calls use five optimization attempts. Allow the rolling window to reset before repeating.

```sh
base=http://127.0.0.1:3000/api/v1
travelfit_optimization_fixture() {
  node --input-type=module - "$1" <<'JS'
import {shortcut,selection} from "./dist/optimization85/apps/api/test/optimization.fixture.js";
import {at} from "./dist/optimization85/apps/api/test/repair.fixture.js";
const mode=process.argv[2];
const data=["eight","impossible"].includes(mode) ? selection(8) : shortcut();
if(mode==="missing") data.alternatives=[];
if(mode==="early") data.alternatives[0].departures=[at(0),at(22)];
if(mode==="impossible") data.itinerary.deadline=at(19);
console.log(JSON.stringify(mode==="original" ? data.itinerary : data));
JS
}
travelfit_optimization_fixture original | curl -si --json @- "$base/guest-audits"
for mode in missing supplied early eight impossible; do
  travelfit_optimization_fixture "$mode" | curl -si --json @- "$base/guest-optimizations"
done
```

On 19 December, development returned HTTP 200 throughout. Original cost 20,130–20,200 paise exceeded 10,000. Missing stop-0 → stop-2 gave none_found (1,414 request / 532 response bytes). Supplying the 09:23 window gave proven_optimum (1,546/6,719), retained stop-0 and stop-2, 130–200 paise and return 10:50. The extra 30–50 paise stayed fixed. Independent guest replay (810/5,607) matched except for the fresh asOf. All selected windows separately covered projected departures. Ending the shortcut window at 09:22 changed the revision and gave none_found (1,546/501). The eight-stop results were proven_optimum and proven_infeasible.

### Browser optimization and acceptance

After a custom guest audit, choose **Optimize my trip**. The [client](../apps/web/src/client.ts) sends the strict preview request. The browser retains the response revision with the submitted assumptions. There is no server-side acceptance operation. **Accept and recheck** submits only the reconstructed guest itinerary to `POST /api/v1/guest-audits`. The browser independently checks the selected source and window for each leg. On an incomplete or out-of-window projection, reconfirm the interval and request a new preview. On 429 wait for Retry-After and retry manually.

Fictional example · Load the illustrative trip, check it, mark Cave walk optional at priority 7 and confirm 06:30–19:00 IST for the example journeys. Preview, add Hill garden → Local museum with 30 minutes, ₹0 and 09:00–10:00, then preview again. The three-stop option retains the ₹200–300 extras. Ending the shortcut window at 09:59 instead leaves the 10:00 departure uncovered.

Local regression · For the example above, set outbound travel to exactly 150 minutes before checking. After acceptance, change departure to 06:35 and allow the first visit to move to 09:05. Its new finish at 10:05 exceeds the shortcut window. The ordinary single-day audit contract does not carry windows. The editor sends null for unsupported fares and durations, including later departures without a bounded projection. Preserve independently proven conflicts. Reconfirm retained quotes in Journeys & expenses. [Development HTTP and quota results](LLD.md#optimization-acceptance).

## South Mumbai reference discovery

GET `/api/v1/references` browses both landmark references. Use at most one optional filter. `?id=gateway-india` or `?id=csmvs` selects an internal ID. `?q=Prince+of+Wales+Museum` matches the full normalized name or alias (NFKC, case and space normalization, up to 80 characters). No autocomplete, device location or arbitrary coordinates. The browser only requests the unfiltered list.

[Strict contract](../packages/contracts/src/references.ts) returns version south-mumbai-v1 and zero to two items in ID order. Each gives ID, name, aliases, category, landmark_reference kind, named longitude and latitude, Wikidata ID, revision, retrieval date, licence and a nearby object. For csmvs the latter is `{"id":"gateway-india","name":"Gateway of India","straightLineMetres":598}`. No matching name returns 200 with an empty list. No admission, travel, opening or entrance fields.

Malformed, repeated, mixed, unknown or excessive parameters and invalid IDs return 400. Raw query including question mark limited to 512 characters. GET has no body. Independent rolling 60 reads per address/minute, 429 with Retry-After. Existing bounded read pool, one-second statement timeout and three-second HTTP deadline. Database failure returns sanitized 503. Only fixed operation metadata logged. No provider, external fetch or automatic retry.

```sh
curl -sS 'http://127.0.0.1:14387/api/v1/references?q=CSMVS'
```

Use the [ordinary preview startup](PREVIEW.md#start-locally). Choose Custom itinerary on a blank draft, then South Mumbai pilot · Browse places. Select Add visit beside either place. The fictional example stays separate.

### Task 9.3 assistance

No wire changes. Missing-input shortcuts and official links are local UI only. Missing admission and journey cost remain null, verified-by-user free assumptions use [0,0], and an explicit no-restriction input stays distinct from unknown. No routing endpoint, external fetch, transport history or inferred leg. Opening a consultation link navigates separately on user action.

### Direct estimate entry

Guest visit duration accepts one positive whole-minute value or blank. Catalogue visit duration retains the choice of catalogue or manual estimate. Journey minutes, fares, admission, other costs and optimization shortcuts accept a single value or **Add range**. Blank single or both bounds empty → null. Explicit 0 → [0,0] where allowed. ₹0.29 → [29,29] paise. One missing bound, reversed endpoints, negatives and fractions of paise block submission. **Use single** takes only the first field. A previous maximum remains in the local draft for **Restore range** and is excluded from the single-value payload. Editing shortcut estimates clears their departure interval. Re-enter it before previewing.

## Shared-origin preview

[Production settings and gates](DEPLOYMENT.md#phase-12-activation-gate). Relative /api/v1 only. Restricted mode adds Basic authentication. Public mode keeps Basic on readiness and same-origin browser credentials on account requests. Invalid forwarding, host or supplied origin returns 400. Only exact GET/HEAD liveness skips forwarding and authentication. No CORS grants. Rate keys use CF-Connecting-IP checked against XFF with canonical IPv6 and mapped IPv4 normalization. Local API uses socket identity. Existing per-route and process limits remain. Preview readiness adds six/client and twelve/process per rolling minute, returning 429 with Retry-After. Live makes no SQL calls. Unavailable dependencies return 503. Guest audit, repair and optimization are memory-only.

GET/HEAD /, /index.html and HTML-compatible /audit serve no-cache HTML. Only the referenced JS and CSS have one-year immutable caching. CSP permits same-origin script, style, images and connections on HTML. API responses retain deny-all CSP and no-store, including unknown routes. All responses deny framing, sniffing, referrer disclosure and unused camera, microphone, location and payment capabilities. Trusted HTTPS responses set one-day HSTS.

## Multi-day guest audit

`POST /api/v1/guest-multi-day-audits` accepts the [multiDayItinerary](../packages/contracts/src/multi-day.ts) object directly. Use uncompressed application/json up to 16 KiB, no query parameters. See [two-day and maximum three-day examples](../apps/api/test/multi-day.fixture.ts). Production requires existing preview authentication and ingress checks. Share 30 attempts per address per rolling minute, eight unfinished audits per process and the three-second deadline with both other audit routes.

- Send version `multi-day-1`, zone `Asia/Kolkata`, 2–3 consecutive days with caps and extras, trip cap, final deadline, 1–10 ordered stops with unique IDs, one more directed leg than stops and one overnight entry per boundary. Use dated +05:30 minute timestamps. A night is a stay, a journey reference or null.
- HTTP 200 returns [multiDayAuditResponse](../packages/contracts/src/multi-day.ts) version `multi-day-audit-1`. Interpret verdict as `meets_checked`, `needs_confirmation` or `conflict`. Findings carry code, status, path, date (nullable) and reason. Overnight entries retain boundary order. Schedule instants use integer UTC epoch minutes, including deadline. Visit starts, completions, departures, arrivals and returnAt are inclusive pairs or null. Convert to the supplied zone for display.
- Budget daily and cumulative scopes expose caps, known subtotal ranges, counts, completeness, unassigned references and verdicts. Amounts are integer paise. Charges distinguish quotedPaise from supportedPaise. Null means unresolved, [0,0] confirms zero. A journey night adds no fare. An uncertain accounting date can leave multiple daily ledgers incomplete without duplicating cumulative spending.
- Standard errors include 400 malformed, 413 oversized, 415 unsupported media, 422 invalid itinerary, 429 quota, 503 busy or timed out and 500 invalid internal output. Use X-Request-Id for correlation. No database lookup or guest persistence.

### Multi-day editor walkthrough

Choose **2–3 days** and **Load synthetic weekend example**. The fictional 2–3 January trip uses an overnight journey, free admission and ranged expenses. **Check multi-day trip** shows ₹600–650 for day one, ₹250–300 for day two and ₹850–950 overall. Change the first cap to ₹400 and check again to see a daily conflict despite a sufficient whole-trip budget.

For a manual trip, set the first date and length, then add visits in chronological order. Enter each journey at its destination or in Return journey. Expand travel details to confirm estimate applicability. For overnight travel set departure to the earlier day, then select that journey on the corresponding night. A stay uses separate start and end times and a single cost. Unknown arrangements are allowed. Blank estimates mean unknown. Enter zero for confirmed free items.

Use Review links to open affected fields. Expand schedule and expense details for projected times and excluded quotes. Edits clear the report. Switching modes preserves drafts in memory until reload. A date change requires explicit reconfirmation. Renaming clears adjacent confirmations. A point window cannot move with a departure edit. Invalidated estimates stay local until reconfirmed. Order changes require a separate preview.

## Weekend sequencing preview

`POST /api/v1/guest-multi-day-sequences` · [Request and response contracts](../packages/contracts/src/index.ts) · [Synthetic request builder](../packages/contracts/test/weekend.fixture.ts)

Send a strict JSON object containing the audited multi-day `itinerary` (1–8 mandatory visits), `permissions` (up to 56 unique [occurrence ID, original slot occupant ID] pairs) and `alternatives` (up to 72 unique directed estimates with from, to, inclusive dated departures, duration and costPaise). Original positions are implicit. A swap needs two grants. Cross-day and committed overnight journey endpoint grants are invalid. Omit unknown connections or use null for unknown amounts or durations. No query parameters or client search settings.

Preview ingress and credentials match other guest routes. Uncompressed 40 KiB including whitespace, five attempts per client per rolling minute shared with selection and single-day sequencing, ten admitted weekend previews per process per minute. Both sequencing modes share one in-flight reservation without queueing. Same three-second deadline and sanitized errors. 413 means reduce request size, 422 indicates invalid input, 429 includes Retry-After. No database calls.

HTTP 200 returns version `weekend-sequence-1`, revision, status, search counters and recommendation (validated multi-day audit or null). Read the proposed order from recommendation.schedule.visits. Only complete, fully evidenced searches can report proven_optimum or proven_infeasible. best_known and none_found are qualified results. Missing counts orders without usable connections, uncertain counts audits with unresolved evidence. Check complete separately from evidenceLimited.

After a multi-day audit, open **Reorder within days**, expand eligible visits, grant moves and fill alternative estimates only for windows you can support. Compare dated slots, arrivals, finishes, daily and trip costs and return estimates. **Accept order and recheck** submits the reconstructed plan to the ordinary multi-day audit. Only a matching successful response replaces the in-memory draft. No server-side acceptance or persistence.
