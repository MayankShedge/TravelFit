// Local smoke check only. Never accept an arbitrary connection URL or default target.
import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { Pool } from "pg";

const target = process.argv[2];
if (process.argv.length !== 3 || (target !== "dev" && target !== "test")) {
  console.error("Choose exactly one local target: dev or test.");
  process.exit(1);
}

const database = `travelfit_${target}`;
const user = `${database}_app`;
const other = target === "test" ? "travelfit_dev" : "travelfit_test";

async function check() {
  const file = join(homedir(), ".config", "travelfit", user + ".env");
  const info = statSync(file);
  if (info.uid !== process.getuid() || (info.mode & 0o077) !== 0) {
    throw new Error("Unsafe credential file permissions");
  }
  const { PGPASSWORD: password } = parseEnv(readFileSync(file, "utf8"));
  if (!password) throw new Error("Missing password");

  const pool = new Pool({
    host: "/tmp", port: 5432, user, database, password, ssl: false,
    max: 1, connectionTimeoutMillis: 5000, statement_timeout: 3000,
  });
  try {
    const { rows: [row] } = await pool.query(`
      SELECT current_database() = $1 AND current_user = $2
               AND inet_server_addr() IS NULL AS local_target,
             NOT has_database_privilege($3, 'CONNECT')
               AND NOT has_database_privilege(current_database(), 'CREATE,TEMP')
               AND NOT has_schema_privilege('travelfit', 'CREATE')
               AND has_schema_privilege('travelfit', 'USAGE')
               AND NOT pg_has_role($4, 'MEMBER')
               AND current_setting('transaction_read_only') = 'on' AS restricted,
             current_setting('server_version') AS postgres,
             public.postgis_lib_version() AS postgis,
             public.ST_Distance(
               public.ST_SetSRID(public.ST_MakePoint(0, 0), 4326)::public.geography,
               public.ST_SetSRID(public.ST_MakePoint($5, 0), 4326)::public.geography
             ) AS metres
    `, [database, user, other, database + "_migrator", 0.01]);
    if (!row.local_target || !row.restricted || !Number.isFinite(row.metres) ||
        Math.abs(row.metres - 1113.19) > 0.01) {
      throw new Error("Database check failed");
    }
    console.log(`${database}: PostgreSQL ${row.postgres}, PostGIS ${row.postgis}, ${row.metres.toFixed(2)} m, runtime restrictions OK`);
  } finally {
    await pool.end();
  }
}

try {
  await check();
} catch (error) {
  // Never print a connection object, credential or raw driver error.
  const code = /^[A-Z0-9_]{3,24}$/.test(error.code) ? error.code : "CHECK_FAILED";
  console.error(`${database}: ${code}. Check Postgres.app, local credentials and role grants.`);
  process.exitCode = 1;
}
