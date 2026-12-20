import { maximumTrip } from "./multi-day.fixture.js";
import { expect,it,vi } from "vitest";
import request from "supertest";
import { weekendSequenceResponse,weekendOrder } from "@travelfit/contracts";
import { weekendFixture } from "../../../packages/contracts/test/weekend.fixture.js";
import { createApp } from "../src/app.js";

const path="/api/v1/guest-multi-day-sequences";
const setup=()=>request(createApp({ready:async()=>false,log:vi.fn(),now:()=>0}));
it("replays a deterministic winner via the ordinary audit during database unavailability",async()=>{
  const http=setup(),input=weekendFixture();
  const first=await http.post(path).send(input).expect(200).expect("Cache-Control","no-store");
  const r=weekendSequenceResponse.parse(first.body);
  expect(r.status).toBe("proven_optimum");
  expect(first.text).not.toContain("Synthetic park");
  expect((await http.post(path).send({...input,permissions:input.permissions.reverse()}).expect(200)).text).toBe(first.text);
  const selected=weekendOrder(input,r.recommendation!.schedule.visits.map(v=>v.id));
  expect((await http.post("/api/v1/guest-multi-day-audits").send(selected).expect(200)).body).toEqual(r.recommendation);
});
it("bounds search and refuses false proofs with incomplete search or missing connections",async()=>{
  const http=setup();
  const r=(await http.post(path).send(weekendFixture(8)).expect(200)).body;
  expect(r).toMatchObject({status:"best_known",search:{visited:512,nodeLimit:512,complete:false}});
  expect(weekendSequenceResponse.safeParse({...r,status:"proven_optimum"}).success).toBe(false);
  const sparse=(await http.post(path).send({...weekendFixture(),alternatives:[]}).expect(200)).body;
  expect(sparse.search).toMatchObject({missing:1,complete:true,evidenceLimited:true});
});
it("shares pre-parser quota, rejects client limits, oversized JSON and query overrides",async()=>{
  const http=setup(),input=weekendFixture();
  const body=JSON.stringify(input).padEnd(40960);
  await http.post(path).type("json").send(body).expect(200);
  await http.post(path).type("json").send(body+" ").expect(413);
  await http.post(path).send({...input,nodeLimit:1}).expect(422);
  await http.post(path+"?nodes=1").send(input).expect(400);
  await http.post("/api/v1/guest-sequences").send({}).expect(422);
  await http.post(path).send(input).expect(429).expect("Retry-After","60");
  await http.post("/api/v1/guest-optimizations").send({}).expect(429);
});

it("limits valid weekend searches across distinct clients even with fresh address allowances",async()=>{
  let peer=0;
  const http=request(createApp({ready:async()=>false,log:vi.fn(),now:()=>0,
    ingress:(_req,res,next)=>{res.locals.client="192.0.2."+ ++peer; next();}}));
  const body=weekendFixture();
  for(let i=0;i<10;i++) await http.post(path).send(body).expect(200);
  await http.post(path).send(body).expect(429).expect("Retry-After","60");
});

it("accepts eight visits at 40 KiB streamed and rejects overflow and an audit-only ten-visit plan",async()=>{
  const http=setup(),input=weekendFixture(8);
  const raw=JSON.stringify(input);
  const exact=raw.padEnd(raw.length+40960-Buffer.byteLength(raw));
  for(const extra of [""," "]) {
    const stream=http.post(path).type("json");
    stream.write(exact.slice(0,20000));
    stream.write(exact.slice(20000)+extra);
    await stream.expect(extra?413:200);
  }
  await http.post(path).send({itinerary:maximumTrip(),permissions:[],alternatives:[]}).expect(422);
});

it("distinguishes a proven conflict from a missing alternative at the HTTP boundary",async()=>{
  const http=setup(),input=weekendFixture();
  const itinerary={...input.itinerary,capPaise:0};
  const locked=await http.post(path).send({itinerary,permissions:[],alternatives:[]}).expect(200);
  expect(weekendSequenceResponse.parse(locked.body)).toMatchObject({status:"proven_infeasible",recommendation:null,
    search:{eligible:1,complete:true,evidenceLimited:false}});
  const partial=await http.post(path).send({...input,itinerary,alternatives:[]}).expect(200);
  expect(weekendSequenceResponse.parse(partial.body)).toMatchObject({status:"none_found",recommendation:null,
    search:{eligible:2,complete:true,evidenceLimited:true}});
});
