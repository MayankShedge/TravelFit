import { createHash, randomBytes, randomUUID } from "node:crypto";
import { afterAll, expect, it, onTestFinished } from "vitest";
import { connect } from "../../../db/migrations.mjs";
import { openAccountDatabase, type AccountDatabase } from "../src/accounts/database.js";
import { accountCleanup } from "../src/accounts/cleanup.js";
import { emailDelivery, mockMail, type MailAdapter } from "../src/accounts/email.js";
import { sessionService } from "../src/accounts/sessions.js";
import { mockLimits, base, credentials, headers, origin, proof, setup } from "./auth.fixture.js";
import { example } from "./repair.fixture.js";

const pool = openAccountDatabase("test");
afterAll(() => pool.close());
const signal = new AbortController().signal;
const ownerPassword = "owner synthetic passphrase";
const replacement = "replacement synthetic passphrase";
const deletion = "/api/v1/account";
const digest = (token: string) => createHash("sha256").update(token).digest();
const invalid = () => randomBytes(32).toString("base64url");

function identity() {
  const email = randomUUID() + "@example.invalid";
  onTestFinished(async () => {
    await pool.transaction(null, async db => {
      await db.query("DELETE FROM accounts.users WHERE email=$1", [email]);
    });
  });
  return email;
}

function fixture(provider?: MailAdapter, database: AccountDatabase = pool) {
  const email = identity();
  const links: string[] = [];
  const mail = emailDelivery(origin, provider ?? mockMail(message => {
    links.push(message.link);
  }));
  const service = sessionService(database, mail,mockLimits);
  const token = () => new URL(links.at(-1)!).hash.split("=")[1]!;
  const register = () => service.register(email, credentials.password,signal);
  const login = (password = ownerPassword) => service.login(email,password,undefined,signal);
  const verify = async () => {
    await register();
    expect(await service.consume("verify_email",token(),ownerPassword,signal)).toBe(true);
  };
  const reset = async () => {
    await service.requestLink(email,"reset_password",signal);
    return token();
  };
  const id = () => pool.transaction(null,async db =>
    (await db.query("SELECT id FROM accounts.users WHERE email=$1",[email])).rows[0]?.id as string);
  return { service, token, links, register, login, verify, reset, email, id, ...setup(service) };
}

// Delay only the second DB transaction, after Argon2 releases its admission slot.
function paused() {
  let release!: () => void, ready!: () => void;
  const gate = new Promise<void>(resolve => { release=resolve; });
  const checked = new Promise<void>(resolve => { ready=resolve; });
  let n=0;
  const database: AccountDatabase = {
    async transaction(userId,run) {
      if (++n===2) { ready(); await gate; }
      return pool.transaction(userId,run);
    },
  };
  return { service:sessionService(database),checked,release };
}

it("verifies only through POST with a fresh password and revokes pre-registration sessions", async () => {
  const f=fixture();
  const h=proof(await f.start());
  const signup={...credentials,email:f.email};
  await f.http.post(base+"register").set(h).send(signup).expect(202);
  const link=new URL(f.links[0]!);
  expect(link.origin===origin && link.pathname==="/" && !link.search && /^#verify=[\w-]{43}$/.test(link.hash)).toBe(true);
  const token=f.token();
  const old=await f.login(credentials.password);
  expect(old?.user.verified).toBe(false);
  await f.http.get(base+"verify").set(headers).expect(404);
  await f.http.post(base+"forgot-password").set(h).send({email:f.email}).expect(202);
  expect(f.links.length).toBe(1);
  const submit=(newPassword:string) => f.http.post(base+"verify").set(h).send({token,newPassword});
  await submit(credentials.password).expect(403);
  const response=await submit(ownerPassword).expect(200);
  expect(response.body).toEqual({authenticated:false});
  expect(await f.service.current(old!.token)).toBeUndefined();
  expect(await f.login(credentials.password)).toBeUndefined();
  expect((await f.login())?.user.verified).toBe(true);
  await submit(replacement).expect(403);
  const logs=JSON.stringify(f.logs);
  for (const secret of [f.email,token,credentials.password,ownerPassword,link.href]) expect(logs.includes(secret)).toBe(false);
});

it("stores only 32-byte digests with exact lifetimes, replaces verification links and rejects wrong purpose",async () => {
  const f=fixture();
  await f.register();
  const old=f.token();
  await f.service.requestLink(f.email,"verify_email",signal);
  const fresh=f.token();
  expect(fresh!==old).toBe(true);
  async function check(seconds:number) {
    const rows=await pool.transaction(null, async db => (await db.query(
      "SELECT token_digest,extract(epoch from t.expires_at-t.created_at)::int AS lifetime "+
      "FROM accounts.account_tokens t JOIN accounts.users u ON u.id=t.user_id WHERE email=$1",[f.email])).rows);
    expect(rows.length).toBe(1);
    expect(rows[0].token_digest.equals(digest(f.token()))).toBe(true);
    expect(rows[0].lifetime).toBe(seconds);
  }
  await check(86400);
  expect(await f.service.consume("verify_email",old,ownerPassword,signal)).toBe(false);
  expect(await f.service.consume("reset_password",fresh,ownerPassword,signal)).toBe(false);
  expect(await f.service.consume("verify_email",fresh,ownerPassword,signal)).toBe(true);
  await f.reset();
  await check(1200);
});

it("recovers without exposing account existence and invalidates all sessions, replaced and spent links",async () => {
  const f=fixture();
  await f.verify();
  const a=await f.login(),b=await f.login();
  const h=proof(await f.start());
  const forgot=(email:string)=>f.http.post(base+"forgot-password").set(h).send({email}).expect(202);
  const missing=await forgot(randomUUID()+"@example.invalid");
  const accepted=await forgot(f.email);
  expect(accepted.body).toEqual(missing.body);
  const stale=f.token();
  await forgot(f.email);
  const token=f.token();
  const submit=(value:string)=>f.http.post(base+"reset-password").set(h).send({token:value,newPassword:replacement});
  await submit(stale).expect(403);
  await submit(invalid()).expect(403);
  await submit(token).expect(200);
  await submit(token).expect(403);
  for (const session of [a,b]) expect(await f.service.current(session!.token)).toBeUndefined();
  expect(await f.login()).toBeUndefined();
  expect((await f.login(replacement))?.user.verified).toBe(true);
});

it("rejects expired verification and recovery links and removes expired records",async () => {
  const f=fixture();
  await f.register();
  const g=fixture();
  await g.verify();
  await g.reset();
  const keys=[digest(f.token()),digest(g.token())];
  const db=await connect("test","migrator");
  try {
    await db.query(`UPDATE accounts.account_tokens SET created_at=statement_timestamp()-interval '10 minutes',
      expires_at=statement_timestamp() WHERE token_digest=ANY($1::bytea[])`,[keys]);
  } finally { await db.end(); }
  expect(await f.service.consume("verify_email",f.token(),ownerPassword,signal)).toBe(false);
  expect(await g.service.consume("reset_password",g.token(),replacement,signal)).toBe(false);
  await accountCleanup(pool)();
  expect(await pool.transaction(null,async db => (await db.query(
    "SELECT 1 FROM accounts.account_tokens WHERE token_digest=ANY($1::bytea[])",[keys])).rowCount)).toBe(0);
});

it("allows exactly one of two consumers that validated the same reset token",async () => {
  const f=fixture();
  await f.verify();
  const token=await f.reset();
  const pause=paused();
  const pending=pause.service.consume("reset_password",token,"losing password value",signal);
  await pause.checked;
  try {
    expect(await f.service.consume("reset_password",token,replacement,signal)).toBe(true);
  } finally { pause.release(); }
  expect(await pending).toBe(false);
  expect((await f.login(replacement))?.user.verified).toBe(true);
});

it("does not replace an existing verification link when delivery is saturated",async () => {
  let release!: () => void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  let calls=0,token="";
  const f=fixture(async message=>{
    calls++;
    token=new URL(message.link).hash.split("=")[1]!;
    await gate;
  });
  try {
    await f.register();
    await f.service.requestLink(f.email,"verify_email",signal);
    expect(calls).toBe(1);
    expect(await f.service.consume("verify_email",token,ownerPassword,signal)).toBe(true);
  } finally { release(); }
});

it("rejects a link replaced while the consumer was hashing and an action racing logout",async () => {
  const f=fixture();
  await f.verify();
  const reset=await f.reset();
  const pause=paused();
  const consume=pause.service.consume("reset_password",reset,replacement,signal);
  await pause.checked;
  try { await f.reset(); } finally { pause.release(); }
  expect(await consume).toBe(false);
  const logged=await f.login();
  const second=paused();
  const deletion=second.service.confirm(logged!.token,ownerPassword,{kind:"delete"},()=>0,signal);
  await second.checked;
  try { await f.service.logout(logged!.token); } finally { second.release(); }
  expect(await deletion).toBe(false);
  expect(await f.id()).toBeTruthy();
});

it.each(["change","reset"])("rejects login with obsolete credentials racing a %s",async kind => {
  const f=fixture();
  await f.verify();
  const active=await f.login();
  const token=await f.reset();
  const pause=paused();
  const pending=pause.service.login(f.email,ownerPassword,undefined,signal);
  await pause.checked;
  try {
    const ok=kind==="change"
      ? await f.service.confirm(active!.token,ownerPassword,{kind:"change",password:replacement},()=>0,signal)
      : await f.service.consume("reset_password",token,replacement,signal);
    expect(ok).toBe(true);
  } finally { pause.release(); }
  expect(await pending).toBeUndefined();
  expect(await f.service.current(active!.token)).toBeUndefined();
  expect(await f.service.consume("reset_password",token,ownerPassword,signal)).toBe(false);
  expect((await f.login(replacement))?.user.verified).toBe(true);
});

it("requires the active session and current password, then signs all devices out after a change",async () => {
  const f=fixture();
  await f.verify();
  const other=await f.login();
  const login=await f.http.post(base+"login").set(proof(await f.start()))
    .send({email:f.email,password:ownerPassword}).expect(200);
  const h=proof(login,"session");
  const change=(currentPassword:string)=>f.http.post(base+"change-password").set(h)
    .send({currentPassword,newPassword:replacement});
  await change(credentials.password).expect(401);
  await change(ownerPassword).expect(200);
  await change(ownerPassword).expect(401);
  expect(await f.service.current(other!.token)).toBeUndefined();
  expect(await f.login()).toBeUndefined();
});

it("preserves password change and deletion limits across IP changes without sharing a bucket",async () => {
  const f=fixture();
  await f.verify();
  let ip=1;
  const {http,start}=setup(f.service,()=>0,()=>"192.0.2."+ip);
  const h=proof(await http.post(base+"login").set(proof(await start()))
    .send({email:f.email,password:ownerPassword}).expect(200),"session");
  const change=()=>http.post(base+"change-password").set(h)
    .send({currentPassword:credentials.password,newPassword:replacement});
  const remove=()=>http.delete(deletion).set(h)
    .send({currentPassword:credentials.password,confirmation:"DELETE"});
  for (let i=0;i<5;i++) await change().expect(401);
  await change().expect(429).expect("Retry-After","900");
  for (let i=0;i<3;i++) await remove().expect(401);
  await remove().expect(429).expect("Retry-After","3600");
  ip++;
  await change().expect(429).expect("Retry-After","900");
  await remove().expect(429).expect("Retry-After","3600");
  expect(await f.id()).toBeTruthy();
});

it("requires DELETE confirmation and current password, then cascades through trips, tokens and sessions",async () => {
  let removed=0;
  const f=fixture(undefined,{
    transaction: (user,run) => pool.transaction(user,async db => {
      const result=await run(db);
      // A simple SELECT could miss orphans under forced RLS. Count actual deletes before commit.
      removed+=(await db.query(`SELECT pg_stat_get_xact_tuples_deleted('accounts.saved_trips'::regclass)::int AS n`)).rows[0].n;
      return result;
    }),
  });
  await f.verify();
  const id=await f.id();
  const login=await f.http.post(base+"login").set(proof(await f.start()))
    .send({email:f.email,password:ownerPassword}).expect(200);
  const h=proof(login,"session");
  await f.reset();
  await pool.transaction(id,async db => {
    await db.query(`INSERT INTO accounts.saved_trips(owner_id,title,kind,schema_version,inputs)
      VALUES ($1,'Synthetic','single_day',1,'{"draft":true}')`,[id]);
  });
  const remove=(currentPassword:string,confirmation:string)=>f.http.delete(deletion).set(h)
    .send({currentPassword,confirmation});
  await remove(ownerPassword,"yes").expect(400);
  await remove(credentials.password,"DELETE").expect(401);
  await remove(ownerPassword,"DELETE").expect(200);
  expect(await f.id()).toBeUndefined();
  expect(removed).toBe(1);
  await pool.transaction(null, async db => {
    const result=await db.query(`SELECT
      (SELECT count(*)::int FROM accounts.sessions WHERE user_id=$1) AS sessions,
      (SELECT count(*)::int FROM accounts.account_tokens WHERE user_id=$1) AS tokens`,[id]);
    expect(result.rows[0]).toEqual({sessions:0,tokens:0});
  });
  expect(await f.login()).toBeUndefined();
});

it("deletes seven-day-old unverified accounts in bounded batches and protects verified owners",async () => {
  const f=fixture();
  await f.verify();
  const emails=Array.from({length:9},()=>identity());
  const db=await connect("test","migrator");
  try {
    await db.query(`INSERT INTO accounts.users(email,password_hash,created_at)
      SELECT email,'$argon2id$synthetic-only-format-not-a-password',statement_timestamp()-interval '168 hours'
      FROM unnest($1::text[]) email`,[emails]);
    await db.query("UPDATE accounts.users SET created_at=statement_timestamp()-interval '180 hours' WHERE email=$1",[f.email]);
  } finally { await db.end(); }
  const count=()=>pool.transaction(null,async client=>(await client.query(
    "SELECT 1 FROM accounts.users WHERE email=ANY($1::text[])",[emails])).rowCount);
  const clean=accountCleanup(pool);
  await clean();
  expect(await count()).toBe(1);
  await clean();
  expect(await count()).toBe(0);
  expect(await f.id()).toBeTruthy();
});

it("keeps email outside the transaction and masks a provider outage from guests and callers",async () => {
  let committed=false;
  const f=fixture(async message=>{
    committed=await pool.transaction(null,async db=>(await db.query(
      "SELECT 1 FROM accounts.users WHERE email=$1",[message.to])).rowCount===1);
    throw Error("synthetic provider fault");
  });
  const h=proof(await f.start());
  const res=await f.http.post(base+"register").set(h).send({email:f.email,password:credentials.password}).expect(202);
  expect(committed).toBe(true);
  const retry=await f.http.post(base+"resend-verification").set(h).send({email:f.email}).expect(202);
  expect(retry.body).toEqual(res.body);
  expect(JSON.stringify(f.logs)).not.toContain("synthetic provider fault");
  await f.http.post("/api/v1/guest-audits").send(example().itinerary).expect(200);
});
