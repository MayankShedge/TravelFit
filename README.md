# TravelFit

TravelFit will help people in Mumbai and Navi Mumbai discover, plan or audit a short Maharashtra trip against their available time, budget, transport and companions’ needs.

The internal engineering MVP starts with deterministic day-trip planning and auditing. The expanded functional MVP adds two-to-three-day trips and, if feasible, reviewed AI extraction from pasted text. The public portfolio-ready flagship requires evidence-grounded, stateful agentic workflows and controlled replanning. A traveller should be able to tell which parts of the trip work, which conflict and which still need confirmation.

**Current stage — Phase 0 complete. [High-level design](docs/HLD.md) approved. [First audit LLD](docs/LLD.md) approved. Task 2.4 [database-to-audit integration](apps/api/src/catalogue/snapshot.ts) verified locally, awaiting review. Primary validation pending.** The [deterministic Trip Auditor](packages/engine/src/audit.ts) combines the [budget](packages/engine/src/budget.ts) and [fixed-order schedule](packages/engine/src/schedule.ts) evaluators. The [four-stop example](packages/engine/test/audit.fixture.ts) uses synthetic data. See the [technical review](docs/FEASIBILITY.md) for the separate research experiments.

## Check the engine and evidence resolver

From the root with nvm loaded, use `nvm install` on a fresh machine or `nvm use` for the pinned runtime. Install from the lockfile with `npm ci --ignore-scripts` on a fresh checkout. Run `npm run check` for strict type checks and Vitest, or `npm test` for tests alone. Use `npm test -w @travelfit/api` for the [resolver](apps/api/src/catalogue/evidence.ts) and snapshot tests alone. No database or API keys required.

## Local database checks

See [PostgreSQL and PostGIS setup](db/local/README.md) for isolated development and test checks. Run `npm run db:test` for the separate test-database suite. It applies pending migrations to test, rolls back temporary probes and reuses a committed synthetic catalogue only in the test database.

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
