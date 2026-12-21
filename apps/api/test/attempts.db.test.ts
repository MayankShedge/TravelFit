import { createHmac,randomUUID } from "node:crypto";
import { afterAll, expect, it, onTestFinished } from "vitest";
import { connect } from "../../../db/migrations.mjs";
import { attemptLimits } from "../src/accounts/attempts.js";
import { openAccountDatabase } from "../src/accounts/database.js";
import { emailDelivery } from "../src/accounts/email.js";
import { sessionService } from "../src/accounts/sessions.js";
import { base, credentials, origin, proof, setup } from "./auth.fixture.js";

const pool=openAccountDatabase("test");
afterAll(()=>pool.close());
const signal=new AbortController().signal;

// Exclusively synthetic identities. Refuse to disturb an already active test mail budget.
async function isolated(mail=false){
  const db=await connect("test","migrator");
  const email=randomUUID()+"@example.invalid";
  const keys:Buffer[]=[];
  onTestFinished(async()=>{
    try {
      await db.query("DELETE FROM accounts.users WHERE email=$1",[email]);
      await db.query("DELETE FROM accounts.auth_attempts WHERE bucket=ANY($1::bytea[])",[keys]);
    } finally {await db.end();}
  });
  const {rows:[key]}=await db.query("SELECT secret FROM accounts.limit_key");
  function bucket(rule:string,subject:string){
    const value=createHmac("sha256",key.secret).update(rule+"\0"+subject).digest();
    keys.push(value);
    return value;
  }
  const global=bucket("mail","");
  keys.pop();
  if(mail){
    const used=await db.query("SELECT 1 FROM accounts.auth_attempts WHERE bucket=$1 AND expires_at>now()",[global]);
    if(used.rowCount) throw Error("Run mail tests against an idle test database");
    keys.push(global);
  }
  return {db,email,bucket,global};
}

it("shares the fifth slot between independent connections, rejects the sixth and survives pool replacement",async()=>{
  await isolated(true);
  const attempt=async()=>{
    const connection=openAccountDatabase("test");
    try{return await connection.transaction(null,attemptLimits(connection).mail);}
    finally{await connection.close();}
  };
  for(let i=0;i<4;i++) expect(await attempt()).toBe(true);
  expect((await Promise.all([attempt(),attempt()])).sort()).toEqual([false,true]);
  expect(await attempt()).toBe(false);
});

it.each([[20,10],[50,120]])("blocks attempt %i + 1 with older attempts outside shorter windows",async(count,age)=>{
  const {db,global}=await isolated(true);
  await db.query(`INSERT INTO accounts.auth_attempts(bucket,attempted_at,expires_at)
    SELECT $1,statement_timestamp()-make_interval(mins=>$2),
      statement_timestamp()-make_interval(mins=>$2)+interval '24 hours' FROM generate_series(1,$3::int)`,
    [global,age,count]);
  const reserve=()=>pool.transaction(null,attemptLimits(pool).mail);
  expect(await reserve()).toBe(false);
  await db.query(`UPDATE accounts.auth_attempts SET attempted_at=now()-interval '24 hours',
    expires_at=now() WHERE bucket=$1`,[global]);
  expect(await reserve()).toBe(true);
});

it("failed registration delivery spends quota, resend recovers, exhausted quota preserves the live code",async()=>{
  const {email,db,global,bucket}=await isolated(true);
  const ip=randomUUID();
  for(const name of ["registerIP","requestIP","consumeIP"]) bucket(name,ip);
  for(const name of ["registerEmail","requestEmail"]) bucket(name,email);
  const sent:string[]=[];
  function restart(){
    return setup(sessionService(pool,emailDelivery(origin,async message=>{
      sent.push(message.code);
      if(sent.length===1) throw Error("synthetic delivery failure");
    })),()=>0,()=>ip);
  }
  const f=restart();
  await f.http.post(base+"register").set(proof(await f.start())).send({...credentials,email}).expect(202);
  const g=restart(),h=proof(await g.start());
  const resend=()=>g.http.post(base+"resend-verification").set(h).send({email}).expect(202);
  await resend();
  expect(sent.length).toBe(2);
  expect((await db.query("SELECT 1 FROM accounts.auth_attempts WHERE bucket=$1",[global])).rowCount).toBe(2);
  for(let i=0;i<3;i++) expect(await pool.transaction(null,attemptLimits(pool).mail)).toBe(true);
  await resend();
  expect(sent.length).toBe(2);
  const consume=(token:string)=>g.http.post(base+"verify").set(h).send({token,newPassword:"new owner test secret"});
  await consume(sent[0]!).expect(403);
  await consume(sent[1]!).expect(200);
  await consume(sent[1]!).expect(403);
  expect(JSON.stringify([f.logs,g.logs])).not.toContain(email);
});

it("normalizes failed login keys across independent routers and addresses without requiring an account",async()=>{
  const {bucket,email}=await isolated();
  bucket("failure",email);
  for(let i=0;i<3;i++){
    const ip=randomUUID();
    bucket("loginIP",ip);
    const f=setup(sessionService(pool),()=>0,()=>ip);
    const h=proof(await f.start());
    const attempt=()=>f.http.post(base+"login").set(h).send({...credentials,email:i?email.toUpperCase():email});
    if(i<2) for(let j=0;j<5;j++) await attempt().expect(401);
    else await attempt().expect(429).expect("Retry-After",/^\d+$/);
  }
});

it("refunds successful login reservations and enforces all critical endpoint buckets across restarts",async()=>{
  const {bucket,email}=await isolated();
  bucket("failure",email);
  for(let i=0;i<11;i++){
    const release=await attemptLimits(pool).login(email);
    if(typeof release==="number") throw Error("Unexpected throttle");
    await release();
  }
  const rules={loginIP:5,registerIP:3,registerEmail:3,requestIP:5,requestEmail:3,
    consumeIP:5,changeIP:5,changeOwner:5,deleteIP:3,deleteOwner:3};
  for(const key of Object.keys(rules) as (keyof typeof rules)[]){
    bucket(key,email);
    for(let i=0;i<rules[key];i++) expect(await attemptLimits(pool).reserve(key,email)).toBe(0);
    expect(await attemptLimits(pool).reserve(key,email)).toBeGreaterThan(0);
  }
});

it("denies a fresh identity at capacity without evicting live rules and purges only a bounded batch",async()=>{
  const {db,email,bucket}=await isolated();
  const fixture=bucket("fixture",email);
  // No other connection can see these test-only bulk rows.
  await db.query("BEGIN");
  try {
    const limits=attemptLimits({transaction:(_id,run)=>run(db)});
    await db.query(`INSERT INTO accounts.auth_attempts(bucket,expires_at)
      SELECT $1,statement_timestamp()+interval '1 hour' FROM generate_series(1,8192)`,[fixture]);
    expect(await limits.reserve("requestEmail",email)).toBeGreaterThan(0);
    const count=async()=> (await db.query("SELECT 1 FROM accounts.auth_attempts WHERE bucket=$1",[fixture])).rowCount;
    expect(await count()).toBe(8192);
    await db.query(`UPDATE accounts.auth_attempts SET attempted_at=now()-interval '1 hour',
      expires_at=now() WHERE bucket=$1`,[fixture]);
    await limits.reserve("requestEmail",email);
    expect(await count()).toBe(8192-64);
  } finally {await db.query("ROLLBACK");}
});

it("restricted hosted registration spends durable quota before mock Brevo dispatch",async()=>{
  const {hostedAccounts}=await import("../src/accounts/hosted.js");
  const {createApp}=await import("../src/app.js");
  const {ingressGuard}=await import("../src/production.js");
  const {default:request}=await import("supertest");
  const {db,email,bucket,global}=await isolated(true);
  const ip="192.0.2.193";
  bucket("registerIP",ip);
  bucket("registerEmail",email);
  const password=randomUUID();
  const headers={Host:"accounts.example",Origin:origin,"X-Forwarded-Proto":"https",
    "CF-Connecting-IP":ip,"X-Forwarded-For":ip,
    Authorization:"Basic "+Buffer.from("preview:"+password).toString("base64")};
  let sent=0, correct=false;
  const accounts=hostedAccounts(origin,{host:"unused.invalid",password:randomUUID(),
    sender:"sender@example.invalid",policyAcknowledged:true,apiKey:randomUUID()},async(url,opts)=>{
      sent++;
      correct=url==="https://api.brevo.com/v3/smtp/email" && opts?.redirect==="error" &&
        /\n\n[A-Za-z0-9_-]{43}\n\n/.test(JSON.parse(String(opts?.body)).textContent) && !String(opts?.body).includes("://");
      return new Response(null,{status:201});
    },openAccountDatabase("test"));
  try {
    const http=request(createApp({auth:accounts.handler,ready:accounts.ready,
      ingress:ingressGuard({origin,password}),log:()=>{}}));
    await http.get("/api/v1/health/ready").set(headers).expect(200);
    const csrf=proof(await http.get(base+"session").set(headers).expect(200));
    await http.post(base+"register").set({...headers,...csrf}).send({...credentials,email}).expect(202);
    expect(sent).toBe(1);
    expect(correct).toBe(true);
    expect((await db.query("SELECT 1 FROM accounts.auth_attempts WHERE bucket=$1",[global])).rowCount).toBe(1);
  } finally {await accounts.close();}
});
