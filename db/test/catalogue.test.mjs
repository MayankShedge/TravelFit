import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { connect, migrate, readMigrations } from "../migrations.mjs";
import { localConfig } from "../local/connection.mjs";

// No target argument, resets or fixture cleanup queries. Even a failed test rolls back.
async function transaction(role, run) {
  const db = await connect("test", role);
  try {
    await db.query("BEGIN READ WRITE");
    await run(db);
  } finally {
    try { await db.query("ROLLBACK"); } finally { await db.end(); }
  }
}

async function rejected(db, sql, code) {
  await db.query("SAVEPOINT negative_case");
  await assert.rejects(db.query(sql), { code });
  await db.query("ROLLBACK TO negative_case");
}

test("apply on an empty test schema or verify an existing migration ledger", async () => {
  const files = readMigrations();
  const applied = await migrate("test");
  if (applied.length) assert.deepEqual(applied, files.map(f => f.name).slice(-applied.length));
  assert.deepEqual(await migrate("test"), []);
  await transaction("migrator", async db => {
    const { rows } = await db.query("SELECT name FROM travelfit.schema_migration ORDER BY name");
    assert.deepEqual(rows.map(r => r.name), files.map(f => f.name));
  });
});

test("history rejects a changed checksum and missing file without editing disk", async () => {
  const files = readMigrations();
  await assert.rejects(migrate("test", files.slice(0, -1)), /Missing historical/);
  files[0].sql += "\n-- simulated edit";
  await assert.rejects(migrate("test", files), /checksum mismatch/);
  const accounts = readMigrations();
  accounts[3].sql += "\n-- simulated edit";
  await assert.rejects(migrate("test", accounts), /checksum mismatch: 004_accounts/);
  const limits = readMigrations();
  limits[4].sql += "\n-- simulated edit";
  await assert.rejects(migrate("test", limits), /checksum mismatch: 005_auth_attempts/);
});

test("a second session cannot migrate while the advisory lock is held", async () => {
  await transaction("migrator", async db => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('travelfit.migrations'))");
    await assert.rejects(migrate("test"), /already running/);
  });
  assert.deepEqual(await migrate("test"), []);
});

test("failure rolls back both pending DDL and ledger rows", async () => {
  const files = readMigrations();
  const name = 'probe_' + randomUUID().replaceAll("-", "");
  const next = () => String(files.length + 1).padStart(3, "0") + "_probe.sql";
  files.push({ name: next(), sql: `CREATE TABLE travelfit.${name}(id integer);
    CREATE TABLE accounts.${name}(id integer)` });
  files.push({ name: next(), sql: "SELECT 1 / 0" });
  await assert.rejects(migrate("test", files), { code: "22012" });
  await transaction("migrator", async db => {
    const { rows } = await db.query("SELECT to_regclass($1) AS probe", ["travelfit." + name]);
    assert.equal(rows[0].probe, null);
    assert.equal((await db.query("SELECT to_regclass($1) AS probe", ["accounts." + name])).rows[0].probe, null);
  });
  assert.deepEqual(await migrate("test"), []);
});

const seed = `
  INSERT INTO travelfit.destination VALUES ('fx_d','Synthetic district','Asia/Kolkata');
  INSERT INTO travelfit.attraction VALUES ('fx_a','fx_d','Demo A'), ('fx_b','fx_d','Demo B');
  INSERT INTO travelfit.access_point(id, attraction_id, kind, label, longitude, latitude) VALUES
    ('fx_gate','fx_a','entrance','Demo gate',0.01,0),
    ('fx_other','fx_b','entrance','Other gate',NULL,NULL),
    ('fx_park','fx_a','parking','Parking',NULL,NULL);
  INSERT INTO travelfit.source VALUES ('fx_s','Synthetic citation','Internal fixture',true),
                                      ('fx_u','Pending citation','Pending review',false);
  INSERT INTO travelfit.release(version,dataset) VALUES ('fx_v1','synthetic'),('fx_v2','synthetic');
  INSERT INTO travelfit.entry(version,attraction_id,entrance_id,display_name,zone)
    VALUES ('fx_v1','fx_a','fx_gate','A','Asia/Kolkata');
`;
const claim = `
  INSERT INTO travelfit.claim(version,attraction_id,claim_id,source_id,field,status,value,
                              valid_from,valid_to,checked_at,review_by)
  VALUES ('fx_v1','fx_a','fx_c','fx_s','fee','verified','[0,0]',
          '2026-12-01','2026-12-31','2026-12-01T00:00Z','2027-01-01T00:00Z')`;
const publish = "UPDATE travelfit.release SET published_at='2026-12-15T00:00Z' WHERE version='fx_v1'";

function fixture(name, run) {
  test(name, () => transaction("migrator", async db => {
    await db.query(seed);
    await run(db);
  }));
}

fixture("keys enforce identity, entrance ownership and version scope", async db => {
  await rejected(db, "INSERT INTO travelfit.destination VALUES ('fx_d','Copy','Asia/Kolkata')", "23505");
  await rejected(db, "INSERT INTO travelfit.attraction VALUES ('fx_new','absent','Demo')", "23503");
  await rejected(db, "INSERT INTO travelfit.source VALUES ('fx_null',NULL,'Demo',true)", "23502");
  await rejected(db, "UPDATE travelfit.entry SET entrance_id='fx_other' WHERE version='fx_v1'", "23503");
  await rejected(db, "UPDATE travelfit.entry SET entrance_id='fx_park' WHERE version='fx_v1'", "23503");
  await rejected(db, claim.replace("fx_v1","fx_v2"), "23503");
  await rejected(db, claim.replace("fx_s","missing"), "23503");
  await db.query(claim);
  await rejected(db, claim, "23505");
});

fixture("reject invalid coordinates before geography coercion and enforce point SRID", async db => {
  for (const pair of ["181,0", "-181,0", "0,91", "0,-91", "NULL,1", "1,NULL", "'NaN',1"]) {
    await rejected(db, `INSERT INTO travelfit.access_point(id,attraction_id,kind,label,longitude,latitude)
      VALUES ('fx_bad','fx_a','entrance','bad',${pair})`, "23514");
  }
  await rejected(db, `INSERT INTO travelfit.access_point(id,attraction_id,kind,label,location)
    VALUES ('fx_bad','fx_a','entrance','bad',ST_SetSRID(ST_Point(1,2),3857))`, "428C9");
  const { rows } = await db.query(`SELECT ST_SRID(location) AS srid, ST_GeometryType(location::geometry) AS kind,
      ST_X(location::geometry) AS lon, ST_Y(location::geometry) AS lat
      FROM travelfit.access_point WHERE id='fx_gate'`);
  assert.deepEqual(rows, [{ srid: 4326, kind: "ST_Point", lon: 0.01, lat: 0 }]);
});

fixture("validate evidence states, financial ranges and temporal ordering", async db => {
  for (const [from, to] of [
    ["fee","fare"], ["verified","unsourced"], ["verified","unknown"],
    ["'[0,0]'","NULL"], ["[0,0]","null"], ["[0,0]","[4,2]"], ["[0,0]","[-1,2]"],
    ["[0,0]","[0,0.25]"], ["[0,0]","[0,9007199254740992]"],
    ["2026-12-31","2026-11-30"], ["2027-01-01","2026-12-01"],
  ]) await rejected(db, claim.replace(from, to), "23514");
});

fixture("zero, unknown and competing claims survive publication together", async db => {
  await db.query(claim);
  await db.query(claim.replace("fx_c","fx_paid").replace("[0,0]","[500,500]"));
  await db.query(claim.replace("fx_c","fx_gap").replace("verified","unknown").replace("'[0,0]'","NULL"));
  await db.query(publish);
  const { rows } = await db.query(`SELECT value FROM travelfit.claim
    WHERE version='fx_v1' AND field='fee' ORDER BY claim_id`);
  assert.deepEqual(rows.map(r => r.value), [[0,0], null, [500,500]]);
});

fixture("reject premature publication, uncleared evidence and claim overflow", async db => {
  await rejected(db, publish.replace("fx_v1","fx_v2"), "23514");
  await rejected(db, "INSERT INTO travelfit.release(version,dataset,published_at) VALUES ('fx_bad','real',now())", "23514");
  await db.query(claim.replace("fx_s","fx_u"));
  await rejected(db, publish, "23514");
  await db.query("DELETE FROM travelfit.claim WHERE version='fx_v1'");
  for (let i=0; i<17; i++) await db.query(claim.replace("fx_c", "fx_" + i));
  await rejected(db, publish, "23514");
  await db.query("DELETE FROM travelfit.claim WHERE version='fx_v1' AND claim_id='fx_16'");
  await db.query(publish);
});

fixture("freeze publication, referenced identities and provenance, permit a new version", async db => {
  await db.query(claim);
  await db.query(publish);
  for (const sql of [
    "UPDATE travelfit.release SET published_at=NULL WHERE version='fx_v1'",
    "DELETE FROM travelfit.release WHERE version='fx_v1'",
    "UPDATE travelfit.entry SET display_name='changed' WHERE version='fx_v1'",
    "DELETE FROM travelfit.entry WHERE version='fx_v1'",
    "UPDATE travelfit.claim SET version='fx_v2' WHERE version='fx_v1'",
    "DELETE FROM travelfit.claim WHERE version='fx_v1'",
    "UPDATE travelfit.source SET citation='changed' WHERE id='fx_s'",
    "UPDATE travelfit.access_point SET longitude=1 WHERE id='fx_gate'",
    "UPDATE travelfit.attraction SET name='changed' WHERE id='fx_a'",
    "UPDATE travelfit.destination SET zone='UTC' WHERE id='fx_d'",
    claim.replace("fx_c","fx_extra"),
    "INSERT INTO travelfit.entry(version,attraction_id,entrance_id,display_name,zone) VALUES ('fx_v1','fx_b','fx_other','B','Asia/Kolkata')",
  ]) await rejected(db, sql, "23514");
  await db.query("INSERT INTO travelfit.entry(version,attraction_id,entrance_id,display_name,zone) VALUES ('fx_v2','fx_a','fx_gate','A2','Asia/Kolkata')");
  await db.query(claim.replace("fx_v1","fx_v2").replace("[0,0]","[100,100]"));
  await db.query(publish.replace("fx_v1","fx_v2"));
  await db.query("UPDATE travelfit.release SET withdrawn_at='2026-12-16T00:00Z' WHERE version='fx_v1'");
  await rejected(db, "UPDATE travelfit.release SET withdrawn_at=NULL WHERE version='fx_v1'", "23514");
  const { rows } = await db.query("SELECT version,value FROM travelfit.claim WHERE claim_id='fx_c' ORDER BY version");
  assert.deepEqual(rows.map(r => r.value), [[0,0],[100,100]]);
});

test("runtime can read catalogue tables only and cannot elevate or write", async () => {
  await transaction("app", async db => {
    for (const table of ["destination","attraction","access_point","source","release","entry","claim"]) {
      await db.query(`SELECT * FROM travelfit.${table} LIMIT 0`);
      const { rows } = await db.query(
        "SELECT has_table_privilege($1,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS writes",
        ["travelfit." + table]);
      assert.equal(rows[0].writes, false);
    }
    for (const sql of [
      "SELECT * FROM travelfit.schema_migration",
      "UPDATE travelfit.schema_migration SET checksum=checksum WHERE false",
      "DELETE FROM travelfit.claim WHERE false",
      "UPDATE travelfit.entry SET display_name='changed' WHERE false",
      "UPDATE public.spatial_ref_sys SET auth_name='changed' WHERE false",
      "CREATE TABLE travelfit.forbidden(id int)",
      "SET ROLE travelfit_test_migrator",
    ]) await rejected(db, sql, "42501");
  });
});

test("both test roles lack development CONNECT and cannot assume a dev role", async () => {
  for (const role of ["app","migrator"]) {
    await transaction(role, async db => {
      const { rows } = await db.query(`SELECT current_database() AS db, current_user AS role,
        has_database_privilege('travelfit_dev','CONNECT') AS cross_access`);
      assert.deepEqual(rows, [{ db: "travelfit_test", role: "travelfit_test_" + role, cross_access: false }]);
      await rejected(db, "SET ROLE travelfit_dev_migrator", "42501");
    });
  }
});

test("mandatory target and role cannot default to arbitrary environment values", async () => {
  for (const target of [undefined, "", "production", "travelfit_test"]) {
    assert.throws(() => localConfig(target, "migrator"), /Invalid local/);
  }
  assert.throws(() => localConfig("test", "admin"), /Invalid local/);
  await assert.rejects(migrate("dev", []), /test-only/);
});

fixture("row policies expose only published, available snapshots and cleared sources", async db => {
  await db.query(claim);
  // An independent runtime connection cannot see uncommitted fixtures. Temporarily
  // subject the test owner to the same SELECT policies, then undo FORCE via savepoint.
  async function visibility(expected) {
    await db.query("SAVEPOINT policies");
    for (const table of ["release", "entry", "claim", "source"]) {
      await db.query(`ALTER TABLE travelfit.${table} FORCE ROW LEVEL SECURITY`);
    }
    for (const table of ["release", "entry", "claim"]) {
      const rows = await db.query(`SELECT version FROM travelfit.${table} WHERE version='fx_v1'`);
      assert.equal(rows.rowCount, expected);
    }
    const { rows } = await db.query("SELECT id FROM travelfit.source WHERE id IN ('fx_s','fx_u')");
    assert.deepEqual(rows, [{ id: "fx_s" }]);
    await db.query("ROLLBACK TO policies");
  }
  await visibility(0);
  await db.query(publish);
  await visibility(1);
  await db.query("UPDATE travelfit.release SET withdrawn_at='2026-12-16T00:00Z' WHERE version='fx_v1'");
  await visibility(0);
});

test("offline account upgrade defaults to rollback, checks history and embeds only 004–005",async()=>{
  const {execFileSync}=await import("node:child_process");
  const {fileURLToPath}=await import("node:url");
  const script=fileURLToPath(new URL("../preview/prepare-accounts.mjs",import.meta.url));
  const render=(...flags)=>execFileSync(process.execPath,[script,...flags],{encoding:"utf8"});
  const sql=render();
  assert.ok(sql.endsWith("ROLLBACK;\n"));
  assert.equal(sql.replace("Ends with ROLLBACK","Ends with COMMIT").replace(/ROLLBACK;\n$/,"COMMIT;\n"),render("--commit"));
  const files=readMigrations();
  for(const [i,file] of files.entries()) assert.equal(sql.includes(file.sql),i>=3);
  assert.equal((sql.match(/INSERT INTO travelfit.schema_migration/g)??[]).length,2);
  const postflight=sql.match(/DO \$guard\$\nBEGIN\n  IF \(SELECT count\(\*\) FROM travelfit.schema_migration\)[^]*?END \$guard\$;/);
  assert.ok(postflight);
  await transaction("migrator",async db=>{
    await db.query(postflight[0]);
    await rejected(db,postflight[0].replace("83eb80e0","00000000"),"P0001");
  });
});
