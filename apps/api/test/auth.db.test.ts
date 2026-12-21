import { createHash, randomBytes, randomUUID } from "node:crypto";
import { afterAll, expect, it, onTestFinished } from "vitest";
import { connect } from "../../../db/migrations.mjs";
import { openAccountDatabase } from "../src/accounts/database.js";
import { sessionService } from "../src/accounts/sessions.js";
import { mockLimits, base, cookie, credentials, headers, proof, setup } from "./auth.fixture.js";

const pool = openAccountDatabase("test");
const service = sessionService(pool,undefined,mockLimits);
const signal = new AbortController().signal;
afterAll(() => pool.close());
const digest = (token: string) => createHash("sha256").update(token).digest();
const login = (email:string) => service.login(email,credentials.password,undefined,signal);

function identity() {
  const email = randomUUID()+"@example.invalid";
  // HTTP requests need independently committed data. Delete only this test's random identity.
  onTestFinished(async () => {
    await pool.transaction(null, async db => {
      await db.query("DELETE FROM accounts.users WHERE email=$1", [email]);
    });
  });
  return { ...credentials, email };
}

async function registered() {
  const { email,password } = identity();
  await service.register(email,password,signal);
  const id = await pool.transaction(null, async db =>
    (await db.query<{id:string}>("SELECT id FROM accounts.users WHERE email=$1",[email])).rows[0]!.id);
  return { email,id };
}

// Clock boundary fixtures only. The runtime cannot backdate session creation.
async function seed(id:string, created:string, seen:string, count=1) {
  const db = await connect("test","migrator");
  const token = randomBytes(32).toString("base64url");
  try {
    await db.query(
      "INSERT INTO accounts.sessions(session_digest,user_id,created_at,last_seen_at,expires_at) "+
      "SELECT key,$1,statement_timestamp()-$2::interval,statement_timestamp()-$3::interval,"+
      "statement_timestamp()-$2::interval+interval '720 hours' FROM unnest($4::bytea[]) AS key",
      [id,created,seen,Array.from({length:count},(_,i) => i ? randomBytes(32) : digest(token))]);
  } finally { await db.end(); }
  return token;
}

it("returns identical registration responses, never replaces a password and hides missing accounts", async () => {
  const input = identity();
  const { start,http } = setup(service);
  const h = proof(await start());
  const other = { email:input.email.toUpperCase(), password:input.password+" changed" };
  const first = await http.post(base+"register").set(h).send(input).expect(202);
  const again = await http.post(base+"register").set(h).send(other).expect(202);
  expect(first.body).toEqual({ accepted:true });
  expect(again.body).toEqual(first.body);
  expect(again.headers["set-cookie"]).toBeUndefined();
  const bad = await http.post(base+"login").set(h).send(other).expect(401);
  const missing = await http.post(base+"login").set(h).send(credentials).expect(401);
  expect(bad.body.code).toBe("INVALID_CREDENTIALS");
  expect(missing.body).toEqual({ ...bad.body,requestId:missing.body.requestId });
  await http.post(base+"login").set(h).send(input).expect(200);
});

it("rotates pre-auth and existing identifiers, binds logout CSRF and immediately revokes on logout", async () => {
  const { email } = await registered();
  const { http,start,logs } = setup(service);
  const anon = await start();
  const pre = proof(anon);
  const first = await http.post(base+"login").set(pre).send({ ...credentials,email }).expect(200);
  const h = proof(first,"session");
  const token = h.Cookie.split("=")[1]!;
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(token).not.toBe(pre.Cookie.split("=")[1]);
  for (const header of [cookie(anon,"pre"),cookie(first,"session")]) {
    for (const flag of ["Path=/","HttpOnly","Secure","SameSite=Lax"]) expect(header).toContain(flag);
    expect(header).not.toContain("Domain=");
  }
  expect(cookie(first,"session")).toContain("Max-Age=2592000");
  expect(cookie(first,"pre")).toContain("Expires=Thu, 01 Jan 1970");
  expect(first.body).toEqual({ authenticated:true,email,verified:false,csrfToken:expect.any(String) });
  const session = await http.get(base+"session").set(h).expect(200);
  expect(session.body.authenticated).toBe(true);
  const second = await http.post(base+"login").set(h).send({ ...credentials,email }).expect(200);
  const rotated = proof(second,"session");
  expect(rotated.Cookie).not.toBe(h.Cookie);
  expect((await http.get(base+"session").set(h).expect(200)).body.authenticated).toBe(false);
  for (const stale of [h,pre]) {
    await http.post(base+"logout").set(rotated).set("X-CSRF-Token",stale["X-CSRF-Token"]).send({}).expect(403);
  }
  expect((await http.get(base+"session").set(rotated)).body.authenticated).toBe(true);
  const out = await http.post(base+"logout").set(rotated).send({}).expect(200);
  expect(cookie(out,"session")).toContain("Expires=Thu, 01 Jan 1970");
  await http.post(base+"logout").set(rotated).send({}).expect(200);
  await http.post(base+"logout").set(headers).send({}).expect(200);
  expect((await http.get(base+"session").set(rotated)).body.authenticated).toBe(false);
  expect(JSON.stringify([first.body,session.body,logs])).not.toContain(token);
  expect(JSON.stringify(logs)).not.toContain(email);
});

it("limits logout noise but still revokes a real session on the same shared IP", async () => {
  const {email}=await registered();
  const {http,start}=setup(service);
  const h=proof(await start());
  const signed=proof(await http.post(base+"login").set(h).send({...credentials,email}).expect(200),"session");
  for (let i=0;i<10;i++) await http.post(base+"logout").set(headers).send({}).expect(200);
  await http.post(base+"logout").set(headers).send({}).expect(429).expect("Retry-After","60");
  await http.post(base+"logout").set(signed).send({}).expect(200);
  expect((await http.get(base+"session").set(signed)).body.authenticated).toBe(false);
  await http.post(base+"logout").set(signed).send({}).expect(429);
});

it("stores only digests and leaves unverified sessions unable to save trips", async () => {
  const { email,id } = await registered();
  const result = await login(email);
  const token = result!.token;
  const rows = await pool.transaction(null, async db =>
    (await db.query("SELECT session_digest,expires_at-created_at=interval '720 hours' AS lifetime "+
      "FROM accounts.sessions WHERE user_id=$1",[id])).rows);
  expect(rows).toEqual([{session_digest:digest(token),lifetime:true}]);
  await expect(pool.transaction(id, async db => {
    await db.query("INSERT INTO accounts.saved_trips(owner_id,title,kind,schema_version,inputs) "+
      "VALUES ($1,'Synthetic','single_day',1,'{\"input\":true}')",[id]);
  })).rejects.toThrow("ACCOUNT_DATABASE_UNAVAILABLE");
});

it("enforces seven-day idle and 30-day absolute expiry, touches activity only periodically", async () => {
  const { id } = await registered();
  const idle = await seed(id,"200 hours","168 hours");
  const expired = await seed(id,"720 hours","1 minute");
  expect(await service.current(idle)).toBeUndefined();
  expect(await service.current(expired)).toBeUndefined();
  const token = await seed(id,"10 hours","6 minutes");
  async function seen() {
    return pool.transaction(null, async db => (await db.query(
      "SELECT last_seen_at::text AS seen FROM accounts.sessions WHERE session_digest=$1",[digest(token)])).rows[0]!.seen);
  }
  const before = await seen();
  expect(await service.current(token)).toMatchObject({ verified:false });
  const touched = await seen();
  expect(touched).not.toBe(before);
  await service.current(token);
  expect(await seen()).toBe(touched);
});

it("limits cross-account expired cleanup to a batch of sixteen", async () => {
  const { id } = await registered();
  const { email } = await registered();
  await seed(id,"721 hours","2 hours",17);
  const count = () => pool.transaction(null,async db =>
    (await db.query("SELECT 1 FROM accounts.sessions WHERE user_id=$1",[id])).rowCount);
  expect(await count()).toBe(17);
  expect(await login(email)).toBeDefined();
  expect(await count()).toBe(1);
  // Two independent successful logins may legitimately remove all 17.
  expect(await login(email)).toBeDefined();
  expect(await count()).toBe(0);
});

it("serializes two verified logins racing to take the fifth slot", async () => {
  const { id,email } = await registered();
  const oldest = await seed(id,"1 hour","1 hour");
  await seed(id,"10 minutes","10 minutes",3);
  // Start both issuance transactions together after the single-slot hash work.
  let release!: () => void;
  let ready!: () => void;
  const gate = new Promise<void>(resolve => { release=resolve; });
  const checked = new Promise<void>(resolve => { ready=resolve; });
  function contender(first:boolean) {
    let lookup=true;
    return sessionService({
      async transaction(userId,run) {
        if (lookup) lookup=false;
        else if (first) { ready(); await gate; }
        else release();
        return pool.transaction(userId,run);
      },
    }).login(email, credentials.password, undefined, signal);
  }
  const first = contender(true);
  await checked;
  const results = await Promise.all([first,contender(false)]);
  const rows = await pool.transaction(null,async db =>
    (await db.query("SELECT session_digest FROM accounts.sessions WHERE user_id=$1",[id])).rows);
  expect(rows).toHaveLength(5);
  for (const result of results) expect(rows).toContainEqual({session_digest:digest(result!.token)});
  expect(await service.current(oldest)).toBeUndefined();
});

it("measures the login batch separately from a second cleanup pass and skips locked sessions",async()=>{
  const {id}=await registered(), {email}=await registered();
  const held=await seed(id,"730 hours","24 hours");
  await seed(id,"722 hours","12 hours",17);
  const live=await seed(id,"2 hours","1 hour");
  const lock=await connect("test","accounts");
  const count=()=>pool.transaction(null,async db=>(await db.query(
    "SELECT 1 FROM accounts.sessions WHERE user_id=$1 AND expires_at<=now()",[id])).rowCount);
  try {
    await lock.query("BEGIN");
    await lock.query("SELECT 1 FROM accounts.sessions WHERE session_digest=$1 FOR UPDATE",[digest(held)]);
    expect(await count()).toBe(18);
    expect(await login(email)).toBeDefined();
    expect(await count()).toBe(2);
    expect(await login(email)).toBeDefined();
    expect(await count()).toBe(1);
  } finally {await lock.query("ROLLBACK");await lock.end();}
  expect(await login(email)).toBeDefined();
  expect(await count()).toBe(0);
  expect(await service.current(live)).toBeDefined();
});
