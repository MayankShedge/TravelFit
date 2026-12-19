# TravelFit

TravelFit will help people in Mumbai and Navi Mumbai discover, plan or audit a short Maharashtra trip against their available time, budget, transport and companions’ needs.

The internal engineering MVP starts with deterministic day-trip planning and auditing. The expanded functional MVP adds two-to-three-day trips and, if feasible, reviewed AI extraction from pasted text. The public portfolio-ready flagship requires evidence-grounded, stateful agentic workflows and controlled replanning. A traveller should be able to tell which parts of the trip work, which conflict and which still need confirmation.

**Current stage** — [Single-visit repair acceptance](docs/LLD.md#repair-acceptance) approved and closed. [Ordered shortlist optimization](docs/LLD.md#ordered-shortlist-optimization) approved. [Bounded backtracking](docs/LLD.md#bounded-backtracking) approved. [Eight-visit selection](docs/LLD.md#eight-visit-validation) approved. [Guest optimization preview](docs/API.md#guest-optimization-preview) service approved. [Protected optimization POST](docs/API.md#optimization-http) approved. [Guest optimization and acceptance](docs/LLD.md#guest-optimization-workflow) approved. [Phase 8 engineering acceptance](docs/LLD.md#optimization-acceptance) approved and closed. Choose **Optimize my trip** in a checked custom itinerary with up to eight visits. [Custom guest auditing](docs/LLD.md#guest-auditor-acceptance) approved locally. [Task 6.2](docs/EXTRACTION.md) is closed as an experimental Groq backend, disabled by default and deferred from the deterministic preview. Guest audit and repair support one traveller, one day, 1–10 visits and supplied journeys. Guest drafts clear on reload. No cleared real catalogue, live routing, saved trips or public deployment.

**South Mumbai pilot** · In a blank Custom itinerary choose **South Mumbai pilot · Browse places**. Add a name and inspect its source. [Reference discovery](docs/API.md#south-mumbai-reference-discovery) provides straight-line proximity only. All travel assumptions remain yours. After checking the trip, use **Fill in missing details** to jump to a visit or journey. The external guides are for consultation only.

**Try the deterministic preview** · [Five-minute fictional walkthrough](docs/PREVIEW.md) with the ordinary development API and an empty catalogue. [Participant tasks](docs/USABILITY.md) · [Geographic pilot assessment](docs/FEASIBILITY.md#geographic-readiness).

## Local quick start

From the root, use nvm with the pinned Node 24 version. On a fresh checkout run `nvm install` and `npm ci --ignore-scripts`. Start Postgres.app with PostgreSQL 17, PostGIS and the local Unix socket on 5432. Follow [database setup](db/local/README.md) once for separate development and test databases and runtime roles. Never repeat provisioning on an installed cluster. Keep credentials outside Git and Vite.

```sh
nvm use
npm run db:check:dev
npm run db:check:test
npm run check
npm run db:test
npm run build -w @travelfit/api
npm run build -w @travelfit/web
npm run browser -w @travelfit/web
```

The browser command starts separate local server sessions for the original, geographic, repair and optimization suites. A single shared run can exhaust the rolling audit quota. All four sessions keep normal limits active.

Both builds compile shared contracts. `check` needs loopback sockets. `db:test` checks migration history, applies pending migrations to test and prepares reusable test-only fixtures. For [migration verification](db/local/README.md#catalogue-migrations--task-22) use `npm run db:migrate -- test` and then `npm run db:migrate -- dev` only after reviewing pending SQL and passing test checks. **These commands also apply pending files.** Stop on checksum mismatch and investigate drift. Never rewrite applied migrations.

## Choose a local server

From the root run `nvm use` in both terminals. Start the API first. For the populated synthetic demo use these two commands in separate terminals.

```sh
TRAVELFIT_PORT=4318 npm run demo -w @travelfit/api
```

```sh
TRAVELFIT_API_ORIGIN=http://127.0.0.1:4318 npm run dev -w @travelfit/web
```

Open http://127.0.0.1:5173 and choose **Load four-stop demo**, then **Check my trip**. The test reader uses fictional records and a fixed evaluation clock. See [manual corrections and report](docs/API.md#check-a-synthetic-trip).

For ordinary development replace the API command with `NODE_ENV=development TRAVELFIT_CORS_ORIGIN=http://127.0.0.1:5173 npm start -w @travelfit/api` and use `TRAVELFIT_API_ORIGIN=http://127.0.0.1:3000 npm run dev -w @travelfit/web` for the frontend. The empty real catalogue is expected. Ordinary startup always excludes synthetic records. Choose **Custom itinerary** to enter your own assumptions or [try the illustrative example](docs/API.md#reusable-guest-example). Review the findings, edit and resubmit.

For a [repair preview](docs/LLD.md#guest-repair-interface), load the illustrative example, set departure to 07:15 and choose **Use single** for outbound travel time to keep the 120-minute minimum. Set visit 2 closing time to 12:30 and ticket sales cutoff to No restriction. Check the trip. Under Adjust a visit, allow visit 1 up to 20 minutes and choose Suggest repair. Review 09:00 → 09:15 IST. Accept suggestion updates one local start and runs a new audit. Dismiss keeps the original. All permissions start locked. Guest results cannot independently establish opening hours or actual transport availability.

Stop each terminal with Ctrl+C. Restart both after shared contract changes. Playwright requires installed Chrome and uses separate temporary ports 14318 and 15173. For port conflicts, origin mismatches, unavailable PostgreSQL or missing fixtures see [troubleshooting](docs/API.md#startup-troubleshooting).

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
