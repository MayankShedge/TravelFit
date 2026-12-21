import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, expect, test, vi } from "vitest";
import { connect } from "../../../db/migrations.mjs";
import { openAccountDatabase } from "../src/accounts/database.js";

const pool = openAccountDatabase("test");
afterAll(() => pool.close());
type Client = Awaited<ReturnType<typeof connect>>;

// Real restricted connections. No committed user or itinerary fixtures.
async function probe(run: (client: Client) => Promise<void>, role = "accounts") {
  const db = await connect("test", role);
  try {
    await db.query("BEGIN READ WRITE");
    await run(db);
  } finally {
    try { await db.query("ROLLBACK"); } finally { await db.end(); }
  }
}

async function denied(db: Client, sql: string, code = "42501", args: unknown[] = []) {
  await db.query("SAVEPOINT negative");
  await expect(db.query(sql, args)).rejects.toMatchObject({ code });
  await db.query("ROLLBACK TO negative");
}

const addUser = `INSERT INTO accounts.users(email,password_hash)
  VALUES ($1, '$argon2id$synthetic-format-only-not-a-credential') RETURNING id`;
async function user(db: Client, verified = true) {
  const { rows: [row] } = await db.query(addUser, [randomUUID() + "@example.invalid"]);
  const id = row.id as string;
  if (verified) await db.query("UPDATE accounts.users SET verified_at=statement_timestamp() WHERE id=$1", [id]);
  return id;
}
const principal = (db: Client, id: string) => db.query("SELECT set_config('travelfit.user_id',$1,true)", [id]);
const save = `INSERT INTO accounts.saved_trips(owner_id,title,kind,schema_version,inputs)
  VALUES ($1,'Synthetic','multi_day',1,'{"days":2}') RETURNING id,revision`;
const session = "INSERT INTO accounts.sessions(session_digest,user_id) VALUES ($1,$2)";
const token = `INSERT INTO accounts.account_tokens(token_digest,user_id,purpose,expires_at)
  VALUES ($1,$2,$3,statement_timestamp()+$4::interval)`;

test("catalogue reader cannot access any account table even in a write transaction", () => probe(async db => {
  for (const table of ["users", "saved_trips", "account_tokens", "sessions", "limit_key", "auth_attempts"]) {
    await denied(db, "SELECT 1 FROM accounts." + table);
  }
}, "app"));

test("writer has no catalogue, ledger, DDL, role escalation or cross-database privileges", () => probe(async db => {
  const { rows } = await db.query(`SELECT has_database_privilege('travelfit_dev','CONNECT') AS other,
    has_database_privilege(current_database(),'CREATE,TEMP') AS ddl,
    has_schema_privilege('accounts','CREATE') AS owner,
    has_schema_privilege('travelfit','USAGE,CREATE') AS catalogue`);
  expect(rows).toEqual([{ other: false, ddl: false, owner: false, catalogue: false }]);
  for (const sql of ["SELECT * FROM travelfit.destination", "SELECT * FROM travelfit.schema_migration",
    "SET ROLE travelfit_test_migrator", "SET ROLE travelfit_test_app", "CREATE TABLE accounts.probe(id int)",
    "ALTER TABLE accounts.saved_trips DISABLE ROW LEVEL SECURITY",
    "UPDATE accounts.limit_key SET secret=secret","UPDATE accounts.auth_attempts SET attempted_at=now()",
    "UPDATE accounts.users SET id = id", "UPDATE accounts.users SET email = email",
    "UPDATE accounts.sessions SET expires_at = expires_at", "UPDATE accounts.account_tokens SET user_id=user_id"]) {
    await denied(db, sql);
  }
}));

test("unique normalized email and bounded digest, FK and session expiry constraints", () => probe(async db => {
  const email = randomUUID() + "@example.invalid";
  const { rows: [row] } = await db.query(addUser, [email]);
  await denied(db, addUser, "23505", [email]);
  await denied(db, addUser, "23514", [email.toUpperCase()]);
  await denied(db, session, "23514", [randomBytes(31), row.id]);
  await denied(db, session, "23503", [randomBytes(32), randomUUID()]);
  const digest = randomBytes(32);
  await db.query(session, [digest, row.id]);
  await denied(db, session, "23505", [digest, row.id]);
  await denied(db, "UPDATE accounts.sessions SET last_seen_at=expires_at WHERE user_id=$1", "23514", [row.id]);
  await denied(db, `INSERT INTO accounts.sessions(session_digest,user_id,expires_at)
    VALUES ($1,$2,statement_timestamp()+interval '721 hours')`, "23514", [randomBytes(32),row.id]);
}));

test("token purpose, expiry, digest and pending uniqueness are enforced", () => probe(async db => {
  const id = await user(db);
  const digest = randomBytes(32);
  await db.query(token, [digest,id,"reset_password","20 minutes"]);
  await db.query(token, [randomBytes(32),id,"verify_email","24 hours"]);
  await denied(db, token, "23505", [randomBytes(32),id,"reset_password","1 minute"]);
  await db.query("UPDATE accounts.account_tokens SET consumed_at=statement_timestamp() WHERE token_digest=$1", [digest]);
  await denied(db, token, "23514", [randomBytes(31),id,"reset_password","1 minute"]);
  await denied(db, token, "23514", [randomBytes(32),id,"reset_password","21 minutes"]);
  await denied(db, token, "23514", [randomBytes(32),id,"other","1 minute"]);
  await db.query(token, [randomBytes(32),id,"reset_password","1 minute"]);
}));

test("RLS denies absent, unverified and foreign principals even without an owner predicate", () => probe(async db => {
  const owner = await user(db), other = await user(db), pending = await user(db, false);
  await denied(db, save, "42501", [owner]);
  await principal(db, pending);
  await denied(db, save, "42501", [pending]);
  await principal(db, owner);
  const { rows: [trip] } = await db.query(save, [owner]);
  await denied(db, "UPDATE accounts.saved_trips SET owner_id=$1 WHERE id=$2", "42501", [other,trip.id]);
  await principal(db, other);
  await denied(db, save, "42501", [owner]);
  for (const sql of ["SELECT * FROM", "UPDATE", "DELETE FROM"]) {
    const update = sql === "UPDATE" ? " SET title='Other'" : "";
    expect((await db.query(sql + " accounts.saved_trips" + update + " WHERE id=$1", [trip.id])).rowCount).toBe(0);
  }
  await db.query("SET LOCAL row_security = off");
  await denied(db, "SELECT * FROM accounts.saved_trips");
}));

test("only owned revision matches update, revision advances and payload size is bounded", () => probe(async db => {
  const id = await user(db);
  await principal(db, id);
  const { rows: [trip] } = await db.query(save, [id]);
  expect(trip.revision).toBe(1);
  const change = `UPDATE accounts.saved_trips SET title='New' WHERE id=$1 AND owner_id=$2
    AND revision=$3 RETURNING revision`;
  expect((await db.query(change, [trip.id,id,1])).rows).toEqual([{ revision: 2 }]);
  expect((await db.query(change, [trip.id,id,1])).rowCount).toBe(0);
  await denied(db, "UPDATE accounts.saved_trips SET revision=1");
  for (const value of ["[]", "{}", JSON.stringify({ text: "x".repeat(65536) })]) {
    await denied(db, "UPDATE accounts.saved_trips SET inputs=$1 WHERE id=$2", "23514", [value,trip.id]);
  }
}));

test("user deletion cascades through tokens, sessions and RLS-protected trips", () => probe(async db => {
  const id = await user(db);
  await principal(db, id);
  await db.query(save, [id]);
  await db.query(session, [randomBytes(32),id]);
  await db.query(token, [randomBytes(32),id,"verify_email","1 hour"]);
  await db.query("DELETE FROM accounts.users WHERE id=$1", [id]);
  for (const table of ["sessions","account_tokens"]) {
    expect((await db.query("SELECT 1 FROM accounts." + table + " WHERE user_id=$1", [id])).rowCount).toBe(0);
  }
  // RLS alone would also hide orphan trips. Count the actual transaction-local delete.
  expect((await db.query(`SELECT pg_stat_get_xact_tuples_deleted('accounts.saved_trips'::regclass)::int
    AS deleted`)).rows).toEqual([{ deleted: 1 }]);
}));

test("pool clears context on commit and rollback, masks failures and rolls back user inserts", async () => {
  const id = randomUUID(), email = id + "@example.invalid";
  const context = "SELECT pg_backend_pid() AS pid,current_setting('travelfit.user_id') AS id";
  const first = await pool.transaction(id, async db => (await db.query(context)).rows[0]);
  expect(first.id).toBe(id);
  await expect(pool.transaction(id, async db => {
    await db.query(addUser, [email]);
    await db.query(addUser, [email]);
  })).rejects.toMatchObject({ message: "ACCOUNT_CONSTRAINT", code: "23505" });
  await pool.transaction(null, async db => {
    expect((await db.query(context)).rows).toEqual([{ pid: first.pid, id: "" }]);
    expect((await db.query("SELECT 1 FROM accounts.users WHERE email=$1", [email])).rowCount).toBe(0);
  });
});

test("pool admits two active transactions and at most four waiters", async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let entered = 0;
  const hold = () => pool.transaction(null, async () => {
    entered++;
    await gate;
  });
  const work = [hold(), hold()];
  try {
    await vi.waitFor(() => expect(entered).toBe(2));
    work.push(hold(), hold(), hold(), hold());
    await expect(hold()).rejects.toThrow("ACCOUNT_DATABASE_UNAVAILABLE");
    expect(entered).toBe(2);
  } finally {
    release();
    await Promise.all(work);
  }
});

test("hosted privilege predicate accepts exactly the migrated local account grants",async()=>{
  const {accountPolicy}=await import("../src/accounts/policy.mjs");
  await probe(async db=>{
    expect((await db.query(accountPolicy)).rows).toEqual([{allowed:true}]);
  });
});
