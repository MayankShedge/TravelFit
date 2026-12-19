// Offline only. Emit one reviewable, first-install transaction. No client or secrets.
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const files = readdirSync(new URL("../migrations/", import.meta.url)).filter(f => f.endsWith(".sql")).sort();
assert.deepEqual(files, ["001_catalogue.sql", "002_evidence.sql", "003_visit_duration.sql"]);
const manifest = read("SHA256SUMS").trimEnd().split("\n");
assert.equal(manifest.length, files.length);
const migrations = files.map((file, index) => {
  const sql = read("../migrations/" + file);
  const hash = createHash("sha256").update(sql).digest("hex");
  assert.equal(manifest[index], hash + "  db/migrations/" + file);
  assert.ok(!sql.includes("$source$") && !sql.includes("$install$"));
  return `DO $install$
DECLARE
  source_sql text := $source$${sql}$source$;
  digest_hex text := encode(sha256(convert_to(source_sql,'UTF8')),'hex');
BEGIN
  IF digest_hex <> '${hash}' THEN
    RAISE EXCEPTION 'Checksum mismatch for ${file}';
  END IF;
  EXECUTE source_sql;
  INSERT INTO travelfit.schema_migration(name,checksum) VALUES ('${file}',digest_hex);
END $install$;`;
});
const check = read("../preview-preflight.sql").match(/BEGIN READ ONLY;\s*(SELECT [^;]+);\s*ROLLBACK;\s*$/);
assert.ok(check, "Review preflight format");
console.log(`BEGIN;
SET LOCAL search_path = pg_catalog;
DO $target$
BEGIN
  IF current_database() <> 'travelfit_preview' OR session_user <> 'neondb_owner'
     OR current_user <> session_user THEN
    RAISE EXCEPTION 'Wrong preview target';
  END IF;
END $target$;
GRANT travelfit_preview_migrator TO neondb_owner WITH SET TRUE;
SET LOCAL ROLE travelfit_preview_migrator;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';
SET LOCAL search_path = pg_catalog, travelfit, public;
DO $guard$
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('travelfit.migrations')) THEN
    RAISE EXCEPTION 'Migration lock unavailable';
  END IF;
  IF (SELECT eligible FROM (${check[1]}) AS policy) IS NOT TRUE
     OR EXISTS (SELECT FROM pg_class WHERE relnamespace='travelfit'::regnamespace)
     OR EXISTS (SELECT FROM pg_proc WHERE pronamespace='travelfit'::regnamespace) THEN
    RAISE EXCEPTION 'Unexpected preview session or nonempty schema';
  END IF;
END $guard$;
CREATE TABLE travelfit.schema_migration (
  name text PRIMARY KEY,
  checksum text NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
${migrations.join("\n")}
SELECT name, checksum FROM travelfit.schema_migration ORDER BY name;
RESET ROLE;
REVOKE SET OPTION FOR travelfit_preview_migrator FROM neondb_owner;
COMMIT;`);
