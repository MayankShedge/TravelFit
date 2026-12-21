// Offline SQL generator. Only the explicit --commit variant can persist changes.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { accountPolicy } from "../../apps/api/src/accounts/policy.mjs";

const read = path => readFileSync(new URL(path,import.meta.url),"utf8");
const history = read("SHA256SUMS").trim().split("\n");
assert.equal(history.length,3);
const manifest = [...history,
  "6f0aedb744402dc1b1ba9dac6849b8302171fb22385767e1c8901e85b1636250  db/migrations/004_accounts.sql",
  "83eb80e02410c53e6e321d931fb580bb7311bac60d10569d40c82dea28367c69  db/migrations/005_auth_attempts.sql",
].map((line,i) => {
  const [,hash,name] = line.match(/^([a-f0-9]{64})  db\/migrations\/(00[1-5]_[a-z_]+\.sql)$/) ?? [];
  assert.ok(name?.startsWith("00"+(i+1)+"_"));
  const sql = read("../migrations/"+name);
  assert.equal(createHash("sha256").update(sql).digest("hex"),hash);
  assert.ok(!/\$(body|source)\$/.test(sql));
  return {name,hash,sql};
});
const guard = read("../preview-preflight.sql").match(/BEGIN READ ONLY;\s*(SELECT [^;]+);\s*ROLLBACK;\s*$/);
assert.ok(guard);
function verify(n) {
  return `IF (SELECT count(*) FROM travelfit.schema_migration) <> ${n}
     OR EXISTS (VALUES ${manifest.slice(0,n).map(m=>`('${m.name}','${m.hash}')`).join(",\n       ")}
       EXCEPT SELECT name,checksum FROM travelfit.schema_migration) THEN
    RAISE EXCEPTION 'Migration ledger mismatch';
  END IF;`;
}
const upgrades = manifest.slice(3).map(({name,hash,sql}) => `DO $body$
DECLARE src text := $source$${sql}$source$;
BEGIN
  IF encode(sha256(convert_to(src,'UTF8')),'hex') <> '${hash}' THEN
    RAISE EXCEPTION 'Checksum mismatch for ${name}';
  END IF;
  EXECUTE src;
  INSERT INTO travelfit.schema_migration(name,checksum) VALUES ('${name}','${hash}');
END $body$;`).join("\n");
assert.ok(process.argv.length===2 || (process.argv.length===3 && process.argv[2]==="--commit"));
const ending = process.argv[2] ? "COMMIT" : "ROLLBACK";
console.log(`-- Existing preview only. Ends with ${ending}. Execute as one selection.
BEGIN;
SET LOCAL search_path = pg_catalog;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';
DO $guard$
BEGIN
  IF current_database()<>'travelfit_preview' OR current_user<>'neondb_owner'
     OR current_user<>session_user OR to_regnamespace('accounts') IS NOT NULL
     OR to_regrole('travelfit_preview_accounts') IS NOT NULL
     OR NOT pg_try_advisory_xact_lock(hashtext('travelfit.migrations')) THEN
    RAISE EXCEPTION 'Wrong target, pre-existing accounts or migration already running';
  END IF;
END $guard$;
GRANT travelfit_preview_migrator TO neondb_owner WITH SET TRUE;
SET LOCAL ROLE travelfit_preview_migrator;
SET LOCAL search_path = pg_catalog, public;
DO $guard$
BEGIN
  IF (SELECT eligible FROM (${guard[1]}) p) IS NOT TRUE THEN
    RAISE EXCEPTION 'Preview prerequisites failed';
  END IF;
  ${verify(3)}
END $guard$;
RESET ROLE;
SET LOCAL search_path = pg_catalog;
CREATE ROLE travelfit_preview_accounts NOLOGIN NOINHERIT;
GRANT CONNECT ON DATABASE travelfit_preview TO travelfit_preview_accounts;
CREATE SCHEMA accounts AUTHORIZATION travelfit_preview_migrator;
SET LOCAL ROLE travelfit_preview_migrator;
REVOKE ALL ON SCHEMA accounts FROM PUBLIC;
${upgrades}
DO $guard$
BEGIN
  ${verify(5)}
END $guard$;
SELECT name,checksum FROM travelfit.schema_migration ORDER BY name;
RESET ROLE;
REVOKE SET OPTION FOR travelfit_preview_migrator FROM neondb_owner;
GRANT travelfit_preview_accounts TO neondb_owner WITH INHERIT FALSE;
GRANT travelfit_preview_accounts TO neondb_owner WITH SET TRUE;
SET LOCAL ROLE travelfit_preview_accounts;
DO $guard$
BEGIN
  IF (SELECT allowed FROM (${accountPolicy}) p) IS NOT TRUE
     OR NOT has_database_privilege(current_database(),'CONNECT')
     OR EXISTS (SELECT FROM accounts.saved_trips) THEN
    RAISE EXCEPTION 'Account runtime policy failed';
  END IF;
END $guard$;
RESET ROLE;
REVOKE SET OPTION FOR travelfit_preview_accounts FROM neondb_owner;
ALTER ROLE travelfit_preview_accounts SET search_path = pg_catalog, accounts;
ALTER ROLE travelfit_preview_accounts LOGIN;
DO $guard$
BEGIN
  IF EXISTS (SELECT FROM pg_auth_members WHERE member=current_user::regrole
    AND roleid IN ('travelfit_preview_accounts'::regrole,'travelfit_preview_migrator'::regrole)
    AND (set_option OR inherit_option)) THEN
    RAISE EXCEPTION 'Temporary role access remains';
  END IF;
END $guard$;
${ending};`);
