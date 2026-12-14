import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { localConfig } from "./local/connection.mjs";
import { Client } from "pg";

export function readMigrations() {
  const folder = new URL("./migrations/", import.meta.url);
  const names = readdirSync(folder).filter(name => name.endsWith(".sql")).sort();
  if (!names.length) throw new Error("No migrations found");
  return names.map(name => ({ name, sql: readFileSync(new URL(name, folder), "utf8") }));
}

export async function connect(target, role) {
  const config = localConfig(target, role);
  const client = new Client(config);
  try {
    await client.connect();
    const { rows: [row] } = await client.query(`
      SELECT current_database() = $1 AND current_user = $2 AND session_user = $2
             AND inet_server_addr() IS NULL AND NOT rolsuper AND NOT rolcreatedb
             AND NOT rolcreaterole AND NOT rolbypassrls
             AND pg_get_userbyid(nspowner) = $3 AS verified
      FROM pg_catalog.pg_roles, pg_catalog.pg_namespace
      WHERE rolname = current_user AND nspname = 'travelfit'
    `, [config.database, config.user, config.database + "_migrator"]);
    if (!row?.verified) throw new Error("Unexpected database identity or schema owner");
    return client;
  } catch (error) {
    await client.end();
    throw error;
  }
}

// One verified session and one transaction for the pending batch, including its ledger.
export async function migrate(target, testFiles) {
  if (testFiles !== undefined && target !== "test") {
    throw new Error("Migration overrides are test-only");
  }
  const files = testFiles ?? readMigrations();
  const client = await connect(target, "migrator");
  try {
    await client.query("BEGIN");
    const { rows: [lock] } = await client.query(
      "SELECT pg_try_advisory_xact_lock(hashtext('travelfit.migrations')) AS acquired");
    if (!lock.acquired) throw new Error("Migration already running");
    await client.query(`
      CREATE TABLE IF NOT EXISTS travelfit.schema_migration (
        name text PRIMARY KEY,
        checksum text NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
        applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
      )
    `);
    const { rows: history } = await client.query(
      'SELECT name, checksum FROM travelfit.schema_migration ORDER BY name COLLATE "C"');
    if (history.length > files.length) throw new Error("Missing historical migration");
    const applied = [];
    for (const [i, { name, sql }] of files.entries()) {
      if (!/^\d{3}_[a-z0-9_]+\.sql$/.test(name) || Number(name.slice(0, 3)) !== i + 1 || !sql.trim()) {
        throw new Error("Expected consecutive, non-empty migrations starting at 001");
      }
      const checksum = createHash("sha256").update(sql).digest("hex");
      const previous = history[i];
      if (previous) {
        if (previous.name !== name || previous.checksum !== checksum) {
          throw new Error("Historical migration name or checksum mismatch: " + name);
        }
        continue;
      }
      await client.query(sql);
      await client.query("INSERT INTO travelfit.schema_migration(name, checksum) VALUES ($1, $2)",
        [name, checksum]);
      applied.push(name);
    }
    await client.query("COMMIT");
    return applied;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}
