# TravelFit

TravelFit will help people in Mumbai and Navi Mumbai discover, plan or audit a short Maharashtra trip against their available time, budget, transport and companions’ needs.

The internal engineering MVP starts with deterministic day-trip planning and auditing. The expanded functional MVP adds two-to-three-day trips and, if feasible, reviewed AI extraction from pasted text. The public portfolio-ready flagship requires evidence-grounded, stateful agentic workflows and controlled replanning. A traveller should be able to tell which parts of the trip work, which conflict and which still need confirmation.

**Current stage — Phase 0 complete. [High-level design](docs/HLD.md) approved. [First audit LLD](docs/LLD.md) approved. Task 4.1 [React foundation and local demo](docs/API.md#run-the-web-app) verified locally, awaiting review. Primary validation pending.** The [deterministic Trip Auditor](packages/engine/src/audit.ts) combines the [budget](packages/engine/src/budget.ts) and [fixed-order schedule](packages/engine/src/schedule.ts) evaluators. The [four-stop example](packages/engine/test/audit.fixture.ts) uses synthetic data. See the [technical review](docs/FEASIBILITY.md) for the separate research experiments.

## Check the engine, contracts and API

From the root with nvm loaded, use `nvm install` on a fresh machine or `nvm use` for the pinned runtime. Install from the lockfile with `npm ci --ignore-scripts` on a fresh checkout. Run `npm run check` for strict type checks and Vitest, or `npm test` for tests alone. Use `npm test -w @travelfit/api` for the [resolver](apps/api/src/catalogue/evidence.ts), snapshot and HTTP tests. Use `npm test -w @travelfit/contracts` for the shared schemas. API scripts build the contracts dependency automatically. HTTP tests need temporary loopback ports. They run without database credentials or API keys.

## Local database checks

See [PostgreSQL and PostGIS setup](db/local/README.md) for isolated development and test checks. Run `npm run db:test` for the separate test-database suite. It applies pending migrations to test, rolls back temporary probes and reuses a committed synthetic catalogue only in the test database.

## Run the local API

With the [local runtime role](db/local/README.md) configured, start from the repository root.

```sh
nvm use
NODE_ENV=development npm start -w @travelfit/api
```

The workspace builds into ignored `apps/api/dist` before starting. In another terminal run the checks below. Stop with Ctrl+C.

```sh
curl -i http://127.0.0.1:3000/api/v1/health/live
curl -i http://127.0.0.1:3000/api/v1/health/ready
curl -i http://127.0.0.1:3000/api/v1/catalogue
```

| Setting | Local policy |
|---|---|
| `NODE_ENV` | Required. `development` or `test` selects the corresponding application role. |
| `TRAVELFIT_HOST` | Defaults to `127.0.0.1`. Also permits `::1`. |
| `TRAVELFIT_PORT` | Defaults to 3000. Integer from 1 to 65535. |
| `TRAVELFIT_CORS_ORIGIN` | Omit for same-origin. Optionally allow one exact HTTP loopback origin such as `http://localhost:5173`, without a trailing slash. |

The [catalogue read](docs/LLD.md#catalogue-read--task-32) accepts an optional exact `?version=...`. With no eligible release, the default read returns `{"version":null,"dataset":"real","items":[]}`. Normal startup always selects real data, including in test mode. Only [isolated integration tests](apps/api/test/catalogue-http.db.test.ts) inject the synthetic repository. `POST /api/v1/audits` accepts the [structured request](docs/LLD.md#guest-audit--task-33). Run `npm run db:test:repository` to exercise the [four-stop HTTP example](apps/api/test/audits.db.test.ts) under isolated synthetic injection. Normal startup rejects that fixture with 409.

[HTTP lifecycle and limits](docs/LLD.md#local-http-foundation--task-31) describe failure handling. Keep credentials in the protected local files.

## Where to start

| Document | Use it to |
|---|---|
| [Progress](docs/PROGRESS.md) | Resume at the next task and see what was verified |
| [Project context](docs/PROJECT_CONTEXT.md) | Understand the complete brief, learning goals and working agreement |
| [Decisions](docs/DECISIONS.md) | Separate approvals from proposals and open questions |
| [Product requirements](docs/PRD.md) | Review MVP boundaries, journeys and draft acceptance examples |
| [Roadmap](docs/ROADMAP.md) | Check milestones, effort estimates and approval gates |
| [Data sources](docs/DATA_SOURCES.md) | Trace research leads and evidence requirements |
| [Codex instructions](AGENTS.md) | Follow the session and documentation workflow |

Development takes place in Codex within VS Code. The GitHub repository is private. Commits and pushes require explicit approval.
