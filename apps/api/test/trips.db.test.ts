import { randomUUID } from "node:crypto";
import { connect } from "../../../db/migrations.mjs";
import { afterAll, expect, it, onTestFinished } from "vitest";
import { savedTrip, tripList, TRIP_BODY_BYTES, TRIP_BYTES } from "@travelfit/contracts";
import { dayInputs, weekendInputs } from "../../../packages/contracts/test/trips.fixture.js";
import { openAccountDatabase } from "../src/accounts/database.js";
import { emailDelivery, mockMail } from "../src/accounts/email.js";
import { sessionService } from "../src/accounts/sessions.js";
import { mockLimits, base, credentials, headers, origin, proof, setup } from "./auth.fixture.js";
import { example } from "./repair.fixture.js";
import { createApp } from "../src/app.js";
import request from "supertest";

const pool=openAccountDatabase("test");
afterAll(()=>pool.close());
const signal=new AbortController().signal;
const path="/api/v1/trips";
const day={title:"Synthetic day",inputs:dayInputs(10)};
const weekend={title:"Synthetic weekend",inputs:weekendInputs()};
const next={...day,title:"Revised",expectedRevision:1};

function fixture() {
  let now=0,code="";
  const service=sessionService(pool,emailDelivery(origin,mockMail(message=>{code=message.code;})),mockLimits);
  const f=setup(service,()=>now);
  async function account(verified=true,email=randomUUID()+"@example.invalid") {
    onTestFinished(async()=>{
      await pool.transaction(null,async db=>{await db.query("DELETE FROM accounts.users WHERE email=$1",[email]);});
    });
    await service.register(email,credentials.password,signal);
    const password=verified?"synthetic owner phrase":credentials.password;
    if (verified) expect(await service.consume("verify_email",code,password,signal)).toBe(true);
    const login=async()=>proof(await f.http.post(base+"login").set(proof(await f.start()))
      .send({email,password}).expect(200),"session");
    return {h:await login(),login,email,password};
  }
  return {...f,service,account,advance:()=>{now+=60001;}};
}

it("round-trips maximum single and multi-day JSONB, lists metadata only and deletes by revision",async()=>{
  const f=fixture(),{h}=await f.account();
  for(const body of [day,weekend]){
    const res=await f.http.post(path).set(h).send(body).expect(201).expect("Cache-Control","no-store");
    const created=savedTrip.parse(res.body);
    expect(created).toMatchObject({...body,revision:1,requiresAudit:true,synthetic:true});
    const url=path+"/"+created.id;
    const list=tripList.parse((await f.http.get(path).set(h).expect(200)).body);
    expect(list.items).toHaveLength(1);
    expect(list.total).toBe(1);
    expect(list.items[0]).toMatchObject({date:body.inputs.date,dayCount:body===day?1:3});
    expect(list.items[0]).not.toHaveProperty("inputs");
    expect((await f.http.get(url).set(h).expect(200)).body).toEqual(created);
    const updated=await f.http.put(url).set(h).send({...body,title:"Edited",expectedRevision:1}).expect(200);
    expect(savedTrip.parse(updated.body)).toMatchObject({title:"Edited",revision:2,inputs:body.inputs});
    await f.http.put(url).set(h).send({...body,expectedRevision:1}).expect(409);
    await f.http.delete(url).set(h).send({expectedRevision:1}).expect(409);
    await f.http.delete(url).set(h).send({expectedRevision:2}).expect(204);
    await f.http.get(url).set(h).expect(404);
    f.advance();
  }
  expect(JSON.stringify(f.logs)).not.toContain(day.title);
});

it("never trusts an owner identifier and hides foreign data including revision conflicts",async()=>{
  const f=fixture(),a=await f.account(),b=await f.account();
  const first=await f.http.post(path).set(a.h).send(day).expect(201);
  const url=path+"/"+first.body.id;
  await f.http.post(path).set(b.h).send({...day,ownerId:randomUUID()}).expect(422);
  await f.http.post(path).set(b.h).send(weekend).expect(201);
  const list=await f.http.get(path).set(b.h).expect(200);
  expect(list.body.items.map((row:{title:string})=>row.title)).toEqual([weekend.title]);
  await f.http.get(url).set(b.h).expect(404);
  await f.http.put(url).set(b.h).send({...next,expectedRevision:99}).expect(404);
  await f.http.delete(url).set(b.h).send({expectedRevision:1}).expect(404);
  expect((await f.http.get(url).set(a.h).expect(200)).body).toEqual(first.body);
});

it("rejects anonymous, unverified, expired and revoked callers and keeps default startup closed",async()=>{
  const f=fixture(),guest=await f.account(false);
  await request(createApp({ready:async()=>true,log:()=>{}})).get(path).set(headers).expect(404);
  await f.http.get(path).set(headers).expect(401);
  await f.http.post(path).set(headers).send(day).expect(401);
  await f.http.get(path).set(guest.h).expect(403);
  await f.http.post(path).set(guest.h).send(day).expect(403);
  const a=await f.account();
  await f.http.post(base+"logout").set(a.h).send({}).expect(200);
  await f.http.get(path).set(a.h).expect(401);
  const stale=await a.login();
  const db=await connect("test","migrator");
  try {
    await db.query(`UPDATE accounts.sessions SET created_at=statement_timestamp()-interval '721 hours',
      last_seen_at=statement_timestamp()-interval '2 hours',expires_at=statement_timestamp()-interval '1 hour'
      WHERE user_id=(SELECT id FROM accounts.users WHERE email=$1)`,[a.email]);
  } finally { await db.end(); }
  await f.http.post(path).set(stale).send(day).expect(401);
});

it("rejects origin, CSRF and cross-session proof violations for all writes",async()=>{
  const f=fixture(),a=await f.account(),other=await a.login();
  const url=path+"/"+randomUUID();
  await f.http.get(path).set(a.h).set("Origin","https://other.example").expect(403);
  await f.http.post(path).set(a.h).unset("Origin").send(day).expect(403);
  await f.http.post(path).set(a.h).unset("X-CSRF-Token").send(day).expect(403);
  await f.http.get(path).set(a.h).set("X-CSRF-Token",other["X-CSRF-Token"]).expect(403);
  await f.http.put(url).set(a.h).set("X-CSRF-Token",other["X-CSRF-Token"]).send(next).expect(403);
  await f.http.delete(url).set(a.h).unset("X-CSRF-Token").send({expectedRevision:1}).expect(403);
});

it("rejects version upgrades, changed kinds, malformed payloads, unsafe updates and out-of-band state",async()=>{
  const f=fixture(),{h}=await f.account();
  const url=path+"/"+(await f.http.post(path).set(h).send(day).expect(201)).body.id;
  await f.http.put(url).set(h).send(day).expect(422);
  await f.http.delete(url).set(h).send({revision:1}).expect(400);
  await f.http.put(url).set(h).send({...weekend,expectedRevision:1}).expect(422);
  await f.http.post(path).set(h).send({...day,inputs:{...day.inputs,schemaVersion:2}}).expect(409);
  await f.http.post(path).set(h).send({...day,inputs:{...day.inputs,verdict:"approved"}}).expect(422);
  await f.http.post(path).set(h).type("text").send("no").expect(415);
  await f.http.post(path).set(h).type("json").send("{").expect(400);
  await f.http.get(path+"?limit=11").set(h).expect(400);
  await f.http.get(path+"?limit=1&limit=2").set(h).expect(400);
  await f.http.get(path+"?owner=x").set(h).expect(400);
  await f.http.get(url+"?version=2").set(h).expect(400);
  await f.http.get(path+"/bad").set(h).expect(404);
});

it("fails closed on stored future versions and mismatched version metadata",async()=>{
  const f=fixture(),a=await f.account();
  const id=(await f.http.post(path).set(a.h).send(day).expect(201)).body.id;
  const owner=await pool.transaction(null,async db=>(await db.query(
    "SELECT id FROM accounts.users WHERE email=$1",[a.email])).rows[0].id);
  for(const version of [2,1]){
    await pool.transaction(owner,async db=>{
      await db.query("UPDATE accounts.saved_trips SET schema_version=$1,inputs=$2 WHERE id=$3 AND owner_id=$4",
        [version,{...day.inputs,schemaVersion:2},id,owner]);
    });
    const url=path+"/"+id;
    for(const res of [await f.http.get(url).set(a.h),await f.http.get(path).set(a.h),
      await f.http.put(url).set(a.h).send(next),await f.http.delete(url).set(a.h).send({expectedRevision:1})]){
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("TRIP_VERSION");
    }
  }
});

it("separates the 64 KiB input ceiling from the 66 KiB complete wire request",async()=>{
  const f=fixture(),{h}=await f.account();
  const body=JSON.stringify(day);
  const atLimit=body+" ".repeat(TRIP_BODY_BYTES-Buffer.byteLength(body));
  const post=(json:string)=>f.http.post(path).set(h).type("json").send(json);
  await post(atLimit).expect(201);
  const extra=await post(atLimit+" ").expect(413);
  expect(extra.body.code).toBe("BODY_TOO_LARGE");
  // An exact-size but malformed document reaches validation. One extra byte stops at the size gate.
  const pad="a".repeat(TRIP_BYTES-Buffer.byteLength(JSON.stringify({pad:""})));
  await post(JSON.stringify({title:"x",inputs:{pad}})).expect(422);
  const payload=await post(JSON.stringify({title:"x",inputs:{pad:pad+"a"}})).expect(413);
  expect(payload.body.code).toBe("TRIP_TOO_LARGE");
  const stream=f.http.post(path).set(h).type("json");
  stream.write(atLimit);
  stream.write(" ");
  await stream.expect(413);
});

it("serializes concurrent edits and deletes without losing a revision",async()=>{
  const f=fixture(),a=await f.account(),b=await a.login();
  const url=path+"/"+(await f.http.post(path).set(a.h).send(day).expect(201)).body.id;
  const edits=await Promise.all([a.h,b].map((h,i)=>f.http.put(url).set(h).send({...next,title:"Edit "+i})));
  expect(edits.map(r=>r.status).sort()).toEqual([200,409]);
  const winner=edits.find(r=>r.status===200)!;
  expect((await f.http.get(url).set(b).expect(200)).body).toEqual(winner.body);
  const removals=await Promise.all([a.h,b].map(h=>f.http.delete(url).set(h).send({expectedRevision:2})));
  expect(removals.map(r=>r.status).sort()).toEqual([204,404]);
});

it("shares account quotas across devices, recovers and enforces the twentieth slot atomically",async()=>{
  const f=fixture(),a=await f.account(),b=await a.login();
  const create=(h:typeof b)=>f.http.post(path).set(h).send(day);
  for(let i=0;i<10;i++) await create(a.h).expect(201);
  await create(b).expect(429).expect("Retry-After","60");
  f.advance();
  for(let i=0;i<9;i++) await create(b).expect(201);
  f.advance();
  const race=await Promise.all([create(a.h),create(b)]);
  expect(race.map(r=>r.status).sort()).toEqual([201,409]);
  expect(race.find(r=>r.status===409)?.body.code).toBe("TRIP_LIMIT");
  for(let i=0;i<60;i++) await f.http.get(path+"?limit=1").set(a.h).expect(200);
  await f.http.get(path).set(b).expect(429).expect("Retry-After","60");
  f.advance();
  await f.http.get(path).set(b).expect(200);
});

it("paginates stable creation keys across an edit and insertion without overlap",async()=>{
  const f=fixture(),{h}=await f.account();
  const create=async (i:number)=>(await f.http.post(path).set(h).send({...day,title:"Item "+i}).expect(201)).body;
  const created=[];
  for (let i=0;i<4;i++) created.push(await create(i));
  const page=async (cursor="")=>tripList.parse((await f.http.get(path+"?limit=2"+cursor).set(h).expect(200)).body);
  const first=await page();
  expect(first.items.map(i=>i.id)).toEqual([created[3].id,created[2].id]);
  await create(4);
  await f.http.put(path+"/"+created[0].id).set(h).send(next).expect(200);
  const second=await page("&cursor="+encodeURIComponent(first.nextCursor!));
  expect(second.items.map(i=>i.id)).toEqual([created[1].id,created[0].id]);
  expect(second.nextCursor).toBeNull();
});

it("account deletion cascades and a new account with the same email cannot inherit trips",async()=>{
  const f=fixture(),a=await f.account();
  await f.http.post(path).set(a.h).send(day).expect(201);
  await f.http.delete("/api/v1/account").set(a.h).send({currentPassword:a.password,confirmation:"DELETE"}).expect(200);
  await f.http.get(path).set(a.h).expect(401);
  const fresh=await f.account(true,a.email);
  expect((await f.http.get(path).set(fresh.h).expect(200)).body.items).toEqual([]);
});

it("sanitizes storage failures while guest evaluation works",async()=>{
  const f=setup(sessionService({transaction:async()=>{throw Error("private database detail");}}));
  const res=await f.http.get(path).set(headers).set("Cookie","__Host-travelfit_session="+"x".repeat(43)).expect(503);
  expect(JSON.stringify([f.logs,res.body])).not.toContain("private database detail");
  await f.http.post("/api/v1/guest-audits").send(example().itinerary).expect(200);
});

it("retains private ownership, CSRF and saved data across public to restricted rollback",async()=>{
  const {ingressGuard}=await import("../src/production.js");
  const {authHandler}=await import("../src/accounts/controller.js");
  const f=fixture(), a=await f.account(), b=await f.account();
  const ip="192.0.2.55";
  const edge={...headers,"CF-Connecting-IP":ip,"X-Forwarded-For":ip,"X-Forwarded-Proto":"https"};
  const app=(mode:"restricted"|"public")=>request(createApp({
    ingress:ingressGuard({origin,mode,password:"synthetic"}),auth:authHandler(origin,f.service),
    ready:async()=>true,log:()=>{},
  }));
  const http=app("public");
  await http.get(path).set(edge).expect(401);
  await http.post(base+"login").set(edge).send(credentials).expect(403);
  const enter=async(client:typeof http,owner:typeof a,basic={})=>{
    const pre=await client.get(base+"session").set({...edge,...basic}).expect(200);
    const logged=await client.post(base+"login").set({...edge,...proof(pre),...basic})
      .send({email:owner.email,password:owner.password}).expect(200);
    return {...edge,...proof(logged,"session"),...basic};
  };
  const h=await enter(http,a);
  await http.post(path).set(h).unset("X-CSRF-Token").send(day).expect(403);
  const created=await http.post(path).set(h).send(day).expect(201);
  const url=path+"/"+created.body.id;
  await http.get(url).set(await enter(http,b)).expect(404);
  const rolled=app("restricted");
  await rolled.get(url).set(h).expect(401);
  const basic={Authorization:"Basic "+Buffer.from("preview:synthetic").toString("base64")};
  const restored=await rolled.get(url).set(await enter(rolled,a,basic)).expect(200);
  expect(restored.body).toEqual(created.body);
});
