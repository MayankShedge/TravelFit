# TravelFit local PostgreSQL

Task 2.1 uses Postgres.app 2.9.7, PostgreSQL 17.12 and PostGIS 3.5.6. Both TravelFit databases use the Unix socket in `/tmp` on port 5432. The port identifies the socket filename. TCP is rejected for TravelFit. Other Postgres.app databases retain their existing settings.

## Routine checks

Start Postgres.app. From the repository root with Node 24 and dependencies installed, run each check separately.

```sh
nvm use
npm run db:check:test
npm run db:check:dev
npm run check
```

The first two commands are read-only and use **only** the selected runtime role. The engine suite requires no database. A database check fails if the role can connect to the other environment, has schema creation or migration access, or loses its read-only default. Use the test command for automated database checks. Never fall back to development credentials.

| Database | Schema owner for migrations | Runtime reader |
|---|---|---|
| travelfit_dev | travelfit_dev_migrator | travelfit_dev_app |
| travelfit_test | travelfit_test_migrator | travelfit_test_app |

Each login has an owner-only file at `~/.config/travelfit/<role>.env` with a single `PGPASSWORD` assignment. Directory mode 0700, files 0600. Keep the files outside Git and never print them. The local check parses only the selected file. It supplies discrete connection fields to pg instead of a URL containing a password. It ignores arbitrary database URLs. Each check closes its one-connection pool even on query failure.

To repeat the spatial demonstration interactively, use the test reader and its password prompt in a private terminal.

```sh
psql -X -h /tmp -p 5432 -U travelfit_test_app -d travelfit_test -f db/local/spatial.sql
```

[spatial.sql](spatial.sql) creates two synthetic WGS 84 points at the equator. X is longitude (east/west), Y latitude (north/south). SRID 4326 identifies the coordinate system. Assigning an SRID labels existing coordinates without converting them. A planar geometry comparison gives 0.01 degrees here. Geography uses the Earth's spheroid and returns roughly 1,113.19 metres. Road distance requires a routable network.

## Reproduce on a fresh local cluster only

**Already provisioned on the original Mac.** These are one-time administrator steps. Never run against a managed service. Stop on conflicting names or partial setup. CREATE DATABASE cannot run inside a transaction.

1. Initialize PostgreSQL 17 with Postgres.app on localhost. Make its version 17 bin directory available in the user shell. Connect with `psql -X -h /tmp -p 5432 -d postgres`. Check `SHOW listen_addresses`, `SHOW hba_file`, `SHOW password_encryption`, available PostGIS, databases and roles. Require localhost, SCRAM-SHA-256 password storage and unused names from the table above.
2. Back up the active authentication file privately. On the original machine the sibling backup is `pg_hba.conf.before-travelfit`. Prepend [the TravelFit rules](pg_hba.travelfit.conf) before general trust entries. Keep Postgres.app client permission checks enabled. Check `SELECT count(*) FROM pg_hba_file_rules WHERE error IS NOT NULL` returns zero before `SELECT pg_reload_conf()`. Verify actual login behaviour after reload.
3. From the project root run `psql -X -h /tmp -p 5432 -d postgres -f db/local/provision.sql`. This creates four disabled roles, two databases with restricted CONNECT, the PostGIS extension and empty travelfit schemas. [permissions.sql](permissions.sql) is included automatically. The administrator retains ownership of the databases and extension.
4. Generate independent random passwords privately. Store them in the protected files above. In administrator psql use `\password role_name` for each new role and then `ALTER ROLE role_name LOGIN;` with the corresponding identifier. Never pass passwords in SQL text or command arguments.
5. Run the routine checks. Verify each role fails against the other database, over TCP and with missing or wrong credentials. For future tables grant the matching reader SELECT explicitly. Read-only defaults are convenience settings. Object privileges enforce the boundary even in a read-write transaction.

These controls protect against configuration mistakes. The local macOS account controls all four files and has administrator access through Postgres.app. Keep production credentials out of this environment.

References: [PostgreSQL authentication](https://www.postgresql.org/docs/17/auth-pg-hba-conf.html), [PostGIS distance](https://postgis.net/docs/ST_Distance.html), [node-postgres queries](https://node-postgres.com/features/queries).

## Account isolation · Task 12.2

**Already provisioned in local test and dev.** Never repeat setup or use this procedure on Neon. Authentication stays disconnected. The guest application does not require the account credential files.

On a fresh local installation, provision the original roles above first. For an existing 001–003 cluster, preserve all existing roles, grants and tables. Do these steps before running the current migration runner.

1. Ensure the four account rules in [pg_hba.travelfit.conf](pg_hba.travelfit.conf) precede any trust rule. Back up the active file privately before editing. Check the rules for errors, reload and confirm the matching socket login requires a password. Each account role must be denied other databases and TCP. Never allow a new role to fall through to trust.
2. Run `psql -X -h /tmp -p 5432 -d travelfit_test -f db/local/accounts.sql` as local administrator. This creates a NOLOGIN role and an empty schema owned by the existing migrator. The migrator never needs database CREATE.
3. Use administrator psql `\password travelfit_test_accounts` with a fresh generated password and SCRAM. Use the same file protections above for `~/.config/travelfit/travelfit_test_accounts.env`. Only then run `ALTER ROLE travelfit_test_accounts LOGIN;`. Never put a password in SQL, command arguments or the repository.
4. Run the test migration and suite below. Only after success, repeat steps 2–3 replacing `test` with `dev`, using an independent password, then migrate dev. Check both catalogue logins. No demo accounts or development test fixtures.

The [account suite](../../apps/api/test/accounts.db.test.ts) runs with the real test role. Older branches reject a ledger with newer migrations. Task 12.8A applied 005 only to travelfit_test. Account operations require the new ledger. Development and hosted migrations remain unapproved. Do not remove ledger rows or edit applied SQL to switch branches. The historical [preview generator](../preview/prepare.mjs) includes only 001–003.

## Catalogue migrations · Task 2.2

The same runner includes account migrations 004 and 005. Complete the account prerequisites above for each target. Never repeat provisioning on an existing cluster. Run from the project root, test first.

```sh
npm run db:migrate -- test
npm run db:test
# Development migration requires separate approval.
```

The [runner](../migrations.mjs) accepts only explicit local targets, checks the session and schema owner, then takes a transaction-scoped advisory lock. A second runner fails fast. The ordered files and SHA-256 checksums must match the prefix recorded in `travelfit.schema_migration`. Pending SQL and ledger inserts commit together or roll back together. Use consecutive three-digit filenames. Preserve applied files byte-for-byte, including line endings. Never put transaction control or nontransactional statements in a migration. Add corrections as new migrations. A checksum detects drift against the database ledger, which remains under control of the trusted schema owner.

The [schema suite](../test/catalogue.test.mjs) applies pending files only to test. Synthetic rows live inside rolled-back test transactions. Savepoints isolate expected errors. A forced row-security check inside a savepoint lets the owner test visibility of its own uncommitted fixtures without persisting them. Runtime permissions are checked separately with the real test reader. No schema resets or development fixtures.

See [storage and replay](../../docs/LLD.md#storage-and-replay) for versioning and access rules.

## Repository checks · Task 2.3

After migration 003, run `npm run db:test:repository` for typed retrieval and [database-to-auditor acceptance tests](../../apps/api/test/audit.db.test.ts). `npm run db:test` also runs the schema suite first. Both use test credentials only. The repository defaults to real data. Synthetic mode is available only with `openCatalogue("test", "synthetic")`. Close the shared pool with `await repository.close()` at shutdown.

The [test loader](../../apps/api/test/fixture.ts) commits the [synthetic fixture](../test/synthetic.sql) once under the test migrator. This lets an independent test reader check real row-level security. Repeated runs reuse the same four releases. A partial set fails closed. Temporary probes roll back. Never delete immutable fixtures, disable protections or run this loader on development. Use a new fixture version for corrections.

- `tf23_demo` has four ₹250 admissions, 45-minute estimates and 09:00–18:00 hours.
- `tf23_edges` covers free, unknown, conflicting, absent and past-review claims, an alternate entrance and admission cutoffs.
- `tf23_draft` and `tf23_withdrawn` are invisible to the runtime reader.

To inspect the join with test runtime credentials, open `psql -X -h /tmp -p 5432 -U travelfit_test_app -d travelfit_test` and run the following. This simplified query shows why matching the version matters.

```sql
SELECT e.version, e.attraction_id, c.claim_id, c.status, c.value, s.citation
FROM travelfit.entry e
LEFT JOIN travelfit.claim c
  ON c.version = e.version AND c.attraction_id = e.attraction_id
LEFT JOIN travelfit.source s ON s.id = c.source_id
WHERE e.version = 'tf23_edges'
ORDER BY e.attraction_id, c.field, c.claim_id;
```

A null claim ID means no claim exists. A non-null claim ID with unknown status and null value represents an explicit gap. A free fee has value [0,0].
