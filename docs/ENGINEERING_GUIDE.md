# TravelFit engineering guide

**Ownership index · [frozen beta candidate](RELEASE_NOTES.md).** Start with the [demo](PREVIEW.md). Be able to trace one finding from a form field through an HTTP request to the engine and back to the exported report.

## Suggested reading order

| Step | Source | What to trace |
|---|---|---|
| 1. Enter a trip | [Web shell](../apps/web/src/main.tsx), [day editor](../apps/web/src/Editor.tsx), [validation](../apps/web/src/validate.ts), [weekend draft](../apps/web/src/weekendDraft.ts) | An occurrence keeps its identity even if names repeat. Convert rupee strings to paise without floating-point rounding. Preserve blanks, zero and ranges. |
| 2. Cross the boundary | [Fetch client](../apps/web/src/client.ts), [single-day schemas](../packages/contracts/src/index.ts), [multi-day schemas](../packages/contracts/src/multi-day.ts), [Express](../apps/api/src/app.ts) | Strict wire validation, byte limit, quota, deadline and sanitized failure. A business conflict is a successful evaluation. |
| 3. Build inputs | [Audit controller](../apps/api/src/audits/controller.ts), [guest adapter](../apps/api/src/audits/guest.ts), [catalogue service](../apps/api/src/audits/service.ts), [weekend adapter](../apps/api/src/audits/multi-day.ts) | Manual inputs become assumptions. Catalogue requests read a release and resolve claims. Neither path saves the itinerary. |
| 4. Explain the verdict | [Audit](../packages/engine/src/audit.ts), [schedule](../packages/engine/src/schedule.ts), [budget](../packages/engine/src/budget.ts), [calendar](../packages/engine/src/domain/calendar.ts), [multi-day](../packages/engine/src/multi-day.ts) | Follow the earliest possible time and projected range separately. A missing ETA can coexist with proven lateness. |
| 5. Compare choices | [Selection and sequencing services](../apps/api/src/audits/optimization.ts), [weekend service](../apps/api/src/audits/weekend.ts), [preview handler](../apps/api/src/audits/preview-handler.ts) | The server owns search limits. Predictions are scoped to explicit permissions, fixed slots and the submitted evidence. |
| 6. Apply a revision | [Day reconstruction](../apps/web/src/optimizationState.ts), [editor reducer](../apps/web/src/editorState.ts), [weekend replay](../apps/web/src/weekendOrder.ts), [export](../apps/web/src/Export.tsx) | An accepted optimization is reconstructed, checked against a fresh audit and replaced only if current. The browser exports that audit without another calculation. |

## Algorithms and costs

Let n be visits, k optional visits, A the cost of one audit, V visited search nodes, L audited leaves and E directed estimates. Costs below assume bounded fields and exclude network and database time.

- **Audit.** Propagate inclusive bounds through directed legs, planned starts, opening waits, visits and breaks. Compare the lower and upper bounds with caps and deadlines. Conflict takes precedence over unresolved checks. A fixed-order pass is linear in visits and expenses with bounded evidence per stop. [Multi-day accounting](../packages/engine/src/multi-day-budget.ts) scans charges by day. With at most three days this remains linear. See [full collection bounds](LLD.md#deterministic-multi-day-audit).
- **Repair.** [Delay enumeration](../packages/engine/src/repair.ts) targets eligible start conflicts, tries the smallest permitted delays first and rejects newly introduced or worsened conflicts. At most 30n candidates, 300 at the limit. Each requires a full audit and finding comparisons. This cannot fix a late exit by starting later.
- **Selection.** [Bounded DFS](../packages/engine/src/bounded.ts) explores up to 2^k subsets, k ≤ 7, with 255 nodes. Prune only strictly inferior priority bounds. Ties still compete on upper cost, latest return and stable order. Worst-case work after setup is O(2^k × (n + A)). [Greedy and exhaustive strategies](../packages/engine/src/optimize.ts) provide comparisons.
- **Sequencing.** [Permission search](../packages/engine/src/bounded-sequence.ts) memoizes counts by occupied occurrence mask. A mask can establish that slots cannot be filled. It cannot establish the cost of reaching them. Directed legs and times depend on the prefix. Up to n! orders, O(n × 2^n + nV + LA) after indexing. [Weekend sequencing](../packages/engine/src/weekend-sequence.ts) adds O(E) indexing and restricts choices to each day's slots. No movement of overnight journey endpoints. Eight visits maximum.
- **Proof.** Check completion, evidence and invalid candidates independently. A feasible incumbent can be the best known while better choices remain unchecked. No incumbent with missing evidence is inconclusive. Compare [the exhaustive oracle](../packages/engine/src/sequence.ts) with the bounded traversal on small cases.

### Historical local measurements

Synthetic loopback, Apple M4, Node 24.24.0, ten sequential calls per case after warmup. Dense eight-visit [single-day sequencing](LLD.md#local-http-measurements) audited 751 orders within 2,048 nodes, median 23.12 ms, maximum timer gap 25.67 ms. [Weekend sequencing](LLD.md#weekend-sequencing) audited 186 within 512 nodes, median 13.18 ms, maximum gap 13.99 ms. Both truncated a 40,320-order space. Timer gaps illustrate synchronous contention. These separate workloads establish neither comparative speed nor hosted capacity.

## Evidence and storage

- [Evidence resolver](../apps/api/src/catalogue/evidence.ts) and [snapshot](../apps/api/src/catalogue/snapshot.ts) distinguish supported, stale, contradictory and unavailable claims at explicit evaluation times. A reference name or [PostGIS distance](../apps/api/src/references/repository.ts) supplies no operating hours, travel time or fare.
- [Identity tables](../db/migrations/001_catalogue.sql) link destinations, attractions and access points. [Release entries and claims](../db/migrations/002_evidence.sql) bind versions, entrances and sources. [Duration migration](../db/migrations/003_visit_duration.sql) extends evidence. [Migration runner](../db/migrate.mjs) uses a separate ledger. Do not rewrite applied SQL.
- The catalogue runtime role reads seven catalogue tables and cannot read the migration ledger or write data. RLS covers release, entry, claim and source. [Parameterized reads](../apps/api/src/catalogue/queries.ts) also enforce visibility. Keep uncleared records out of hosted storage. A broader identity-table read surface remains a review item.
- Assign admission to visit start, fare to departure, lodging to stay start and extras to the selected day. A referenced overnight journey costs once. If the accounting date is uncertain, flag possible days and avoid double counting in the trip subtotal.

## Accounts and private trips

Read each path left to right. For an interview, trace the successful request, then explain the failure case in the last column.

| Path | Implementation and invariant | Ownership exercise |
|---|---|---|
| 1. Enter the app | [Boot](../apps/api/src/production-main.ts) → [ingress](../apps/api/src/production.ts) → [composition](../apps/api/src/preview.ts) → [Express](../apps/api/src/app.ts). Basic gates the restricted site and remains mandatory for public readiness. Optional accounts identify individuals. Guest audits require no account SQL. | Why can liveness succeed with failed readiness? Which middleware would disappear if ingress were removed? |
| 2. Establish browser identity | [Dialog](../apps/web/src/Account.tsx) → [client](../apps/web/src/authClient.ts) → [contracts](../packages/contracts/src/auth.ts) → [controller](../apps/api/src/accounts/controller.ts) → [CSRF](../apps/api/src/accounts/csrf.ts). GET session supplies a 15-minute proof bound to a pre-auth nonce or session cookie. Mutations carry the proof in a header and require exact origin. | Explain Secure, HttpOnly, SameSite=Lax and the host-only cookie. After restart, why can a valid session need a fresh proof? Why avoid replaying a failed POST? |
| 3. Verify credentials | [Argon2id](../apps/api/src/accounts/password.ts) → [session issuance](../apps/api/src/accounts/sessions.ts) → [expiry](../apps/api/src/accounts/opaque.ts). One asynchronous derivation at a time, 19 MiB, two passes, one lane, 16-byte salt and 32-byte output. Missing users incur dummy work. Recheck the hash under a user lock before rotating the opaque 256-bit session. | Walk a login racing a reset. Contrast database revocation with self-contained tokens. Explain five sessions, seven days idle, 30 days absolute and the five-minute touch interval. |
| 4. Prove mailbox control | [Lifecycle](../apps/api/src/accounts/lifecycle.ts) → [delivery](../apps/api/src/accounts/email.ts) → [race tests](../apps/api/test/lifecycle.db.test.ts). Generic acknowledgement, purpose-specific digest replacement, transaction commit, then plain-text mail. Verification (24 h) and reset (20 min) accept manual 43-character codes only. | If someone registers your address, why must verification choose a different password and revoke prior sessions? Show why two consumers cannot win. Explain why SHA-256 suits random secrets while passwords require Argon2id. |
| 5. Contain abuse | [Attempt ledger](../db/migrations/005_auth_attempts.sql) → [reservations](../apps/api/src/accounts/attempts.ts) → [cleanup](../apps/api/src/accounts/cleanup.ts) → [tests](../apps/api/test/attempts.db.test.ts). A transaction advisory lock serializes short rolling-window checks on keyed buckets. No external I/O under lock. Mail shares 5/min, 20/hour and 50/day across restarts. | Why charge failed delivery? Explain the crash window after commit and the effect of saturation. Distinguish durable limits from per-process trip throughput, session status and guest quotas. |
| 6. Authorize storage | [Migration 004](../db/migrations/004_accounts.sql) → [pool](../apps/api/src/accounts/database.ts) → [writer checks](../apps/api/src/accounts/policy.mjs) → [HTTP](../apps/api/src/accounts/trip-controller.ts) → [SQL](../apps/api/src/accounts/trips.ts). Resolve a live verified owner under lock, bind transaction-local identity and use owner predicates plus forced RLS. | Explain why a shared writer cannot trust a client-supplied UUID. Show how transaction scope prevents identity leakage, how locking caps concurrent creates at 20, and why foreign IDs return 404. |
| 7. Resume safely | [Dashboard](../apps/web/src/Trips.tsx) → [transport](../apps/web/src/tripClient.ts) → [format](../packages/contracts/src/trips.ts) → [restore](../apps/web/src/savedDraft.ts). Store bounded versioned JSONB inputs. A trigger increments the row revision. Pagination uses creation time and UUID. | Distinguish schema version, expected revision and editor revision. Demonstrate a two-device 409 preserving local edits, changed evidence requiring review and logout clearing the private workspace. |

**Practice with evidence.** Read [account isolation](../apps/api/test/accounts.db.test.ts), [trip races](../apps/api/test/trips.db.test.ts) and [compiled dashboard flows](../apps/web/test/dashboard.local.ts). Trace one rejected foreign update through each layer. Then explain why the [hosted mail inspection](DEPLOYMENT.md#phase-12-activation-gate) still matters when no URL contains a secret.

## Verification and operations

[Production ingress](../apps/api/src/production.ts) checks host, supplied origin, HTTPS and client forwarding consistency for non-liveness traffic. Follow the public path allowlist and independent readiness gate. Trace [homepage navigation](../apps/web/src/main.tsx) to the [guide](../apps/web/src/Home.tsx) and [browser tests](../apps/web/test/home.spec.ts). Explain why opening the dashboard HTML cannot reveal another owner’s trips and why changing modes leaves saved revisions intact. Origin-relative browser requests use same-origin credentials and reject redirects. Development cross-origin requests omit credentials. The [Dockerfile](../Dockerfile) packages UI and API together. [Hosted pg](../apps/api/src/catalogue/hosted.ts) verifies the client TLS socket, certificate, hostname, role, schema, grants and RLS. TLS termination at a proxy makes backend SSL status alone insufficient.

Guest [rate limits](../apps/api/src/rate-limit.ts) are process-local. Critical account attempts also use PostgreSQL. Both sequencing endpoints share one busy slot but each has a separate validated admission counter. A deadline cannot preempt synchronous JavaScript. Explain the trade-off between a simple monolith and event-loop latency before proposing workers. See [route limits](API.md#implemented-routes).

**Local release sequence** · from the root with [isolated databases](../db/local/README.md), Chrome, dependencies and loopback available. `db:test` can apply pending test migrations and write test fixtures. Never substitute development or hosted credentials.

```sh
nvm use
npm run check
npm run db:test
npm run build:preview
npm run browser -w @travelfit/web
npm run rehearse
(cd apps/web && ../../node_modules/.bin/playwright test --config dashboard.config.ts --output tmp/dashboard-results)
```

[Workspace scripts](../package.json) cover TypeScript, Vitest, fast-check, Supertest and database tests. [Browser groups](../apps/web/package.json) isolate rolling quotas. [Compiled rehearsals](../apps/web/rehearsal.config.ts) repeat selected tests under local preview authentication. Count repeats separately. Follow [hosted gates](DEPLOYMENT.md#outstanding-hosted-gates) only with authorization.

## Before an interview

Trace an expired outbound quote through the next leg, explain why a closure still wins, then show how [a stale weekend acceptance](../apps/web/test/weekend-sequence.spec.ts) is rejected. Demonstrate why ₹0 differs from unknown, why a reversed edge needs new evidence and why a limited search cannot prove infeasibility. Finish by identifying what the [export tests](../apps/web/test/export.spec.ts) establish and which security claims still require a hosted check.
