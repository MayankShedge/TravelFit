# TravelFit

**Deterministic travel feasibility and itinerary optimization for short trips.** Enter a day trip or a two-to-three-day itinerary and check whether visits, journeys and breaks fit the available time and money. TravelFit explains what fails, what passes under the supplied assumptions and what still needs confirmation.

Built for travellers planning from Mumbai and Navi Mumbai. **Feature development is frozen. [v1.0.0-beta](docs/RELEASE_NOTES.md) is a candidate, not a public release.** The owner confirmed an earlier restricted deployment. [Hosted acceptance](docs/DEPLOYMENT.md#phase-12-activation-gate) of the current build is pending. Production defaults to restricted access. [Public mode](docs/DEPLOYMENT.md#public-beta-decision) requires complete account settings and separate protected readiness.

## What you can do

| Workflow | Scope |
|---|---|
| Audit | Check 1–10 visits, directed travel, opening and entry limits, INR expenses and a return deadline. Inspect projected intervals and conflicting or missing evidence. |
| Repair | Allow a delay of up to 30 minutes for selected day-trip visits. Review a change to one start time and recheck it. |
| Select | Keep mandatory visits and maximize optional priorities without changing visit order or start times. |
| Sequence | Grant moves between fixed slots for up to eight mandatory visits. Weekends keep each visit on its day and preserve overnight commitments. |
| Accounts | Register, verify with a manual email code, sign in, recover or change a password, sign out and delete an account when accounts are enabled. |
| My trips | Verified users can explicitly save up to 20 private day or weekend drafts, resume across devices, update or delete. A stale write returns a conflict. Re-audit restored inputs. |
| Review and export | Compare a proposal, explicitly accept and re-audit. Print the current report, save as PDF through the browser or download UTF-8 text. |

Selection also supports up to eight visits. Missing shortcuts, uncertain evidence or a search limit can prevent a proof. A known subtotal can already exceed the budget even if a fare is unknown. A confirmed ₹0 is different from a missing price.

## Architecture

```mermaid
flowchart LR
  User["Traveller"] --> Web["React editor and audit report"]
  Web -->|JSON| API["Express and Zod"]
  API --> Guest["Guest audit and preview services"]
  Guest --> Engine["Deterministic TypeScript engine"]
  API --> Catalog["Catalogue and reference services"]
  Catalog --> DB[("PostgreSQL and PostGIS")]
  Catalog -->|Resolved audit snapshot| Engine
  API --> Accounts["Optional account and trip services"]
  Accounts -->|Isolated writer and forced trip RLS| DB
  Accounts -->|Codes after commit| Mail["Brevo or local mock"]
  Web --> Export["Local print or text file"]
```

React, Vite and Tailwind CSS provide the browser interface. Node.js 24 runs one modular Express application. Shared TypeScript and Zod contracts connect the workspaces. Direct SQL through `pg` supports versioned evidence and spatial queries. The engine performs no I/O. Guest calculations need no provider calls or catalogue reads. The Docker build serves the frontend and API on one origin.

## Local quick start

Use the repository root and a POSIX shell. The documented local path uses macOS, nvm and Postgres.app with PostgreSQL 17, PostGIS and socket port 5432.

```sh
nvm install
nvm use
npm ci --ignore-scripts
```

Follow [local database setup](db/local/README.md) once for separate development and test roles, protected credentials and reviewed migrations. Never repeat provisioning on an existing installation. Migration commands apply pending SQL. Keep secrets outside Git and Vite.

```sh
npm run db:check:dev
npm run db:check:test
```

## Choose a local server

Start the ordinary API in terminal A. An empty real catalogue is expected.

```sh
nvm use
NODE_ENV=development TRAVELFIT_CORS_ORIGIN=http://127.0.0.1:5173 npm start -w @travelfit/api
```

Start the browser client in terminal B.

```sh
nvm use
TRAVELFIT_API_ORIGIN=http://127.0.0.1:3000 npm run dev -w @travelfit/web
```

Open [the local app](http://127.0.0.1:5173). At `/`, choose **Explore a demo → Day trip demo → Check my trip**. **Check my trip** in the hero opens the editor at `/audit`. Use the TravelFit logo to return home without reloading. Inspect the late exit and unknown ticket cutoff. For the weekend, select **2–3 days**, load the synthetic example and lower day one's budget to ₹400. Use the [demo script](docs/PREVIEW.md) for optimization, invalidation and export. Stop both processes with Ctrl+C.

For the separate synthetic **catalogue** fixture, prepare the isolated test database with `npm run db:test`, then replace terminal A's command with `TRAVELFIT_PORT=4318 npm run demo -w @travelfit/api` and point terminal B at `http://127.0.0.1:4318`. Choose **Load four-stop demo**. [Troubleshooting](docs/API.md#startup-troubleshooting).

For accounts follow [same-origin local setup](docs/API.md#local-authentication) with the isolated test database and built UI. Local mail is discarded. [Compiled dashboard tests](docs/LLD.md#private-dashboard) use synthetic verified owners. Signing in preserves the current page and draft. Saving is explicit.

## Verification and limits

Vitest, fast-check, Supertest, SQL integration tests and Playwright cover the main boundaries. See [verification commands](docs/ENGINEERING_GUIDE.md#verification-and-operations) and [checkpoint status](docs/PROGRESS.md). Local synthetic measurements describe bounded work, not hosted capacity.

Unsaved edits clear on reload. One traveller supplies journey estimates. South Mumbai references support name lookup and straight-line separation only. Confirm access, schedules and prices independently. There is no automatic routing, booking, joint selection and sequencing or general trip generator. Extraction remains a disabled experiment. LangGraph and verified operational catalogue expansion are deferred.

## Where to start

[Engineering guide](docs/ENGINEERING_GUIDE.md) · [Product scope](docs/PRD.md) · [Architecture](docs/HLD.md) · [Implementation notes](docs/LLD.md) · [API](docs/API.md) · [Deployment gates](docs/DEPLOYMENT.md) · [Roadmap](docs/ROADMAP.md) · [Decisions](docs/DECISIONS.md) · [Project context](docs/PROJECT_CONTEXT.md) · [Data sources](docs/DATA_SOURCES.md) · [Contributor instructions](AGENTS.md)
