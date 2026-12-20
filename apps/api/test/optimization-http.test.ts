import type { Request, Response } from "express";
import { sequenceHandler } from "../src/audits/optimization-controller.js";
import { createServer } from "node:http";
import request from "supertest";
import { afterEach, expect, it, vi } from "vitest";
import { apiError, guestSequenceResponse, guestOptimizationRequest, guestOptimizationResponse } from "@travelfit/contracts";
import { createApp, REQUEST_MS } from "../src/app.js";
import * as service from "../src/audits/optimization.js";
import { rollingLimiter } from "../src/rate-limit.js";
import { sequencing, selection, shortcut, wideSelection } from "./optimization.fixture.js";
import { asOf, at, example } from "./repair.fixture.js";

const path="/api/v1/guest-optimizations";
const audit="/api/v1/guest-audits", repair="/api/v1/guest-repairs", extract="/api/v1/extractions";
const origin="http://localhost:5173";
afterEach(()=>vi.restoreAllMocks());

function setup() {
  let time=0;
  const log=vi.fn(), guestClock=vi.fn(()=>asOf);
  const offline=vi.fn(async ():Promise<never>=>{throw Error("database offline");});
  const app=createApp({origin,log,guestClock,now:()=>time,ready:offline,audit:offline,catalogue:offline});
  const http=request(app);
  async function run(input=selection(1)) {
    const res=await http.post(path).send(input).expect(200).expect("Cache-Control","no-store");
    expect(res.headers["x-request-id"]).toBeTruthy();
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect(res.text).not.toMatch(/Synthetic Pavilion|snapshot|entries|trials|canonical|visitWindow/);
    return guestOptimizationResponse.parse(res.body);
  }
  return {http,run,log,guestClock,offline,app,advance:(ms=60000)=>{time+=ms;}};
}

it("parses once, uses one guest clock and completes without catalogue or readiness access",async()=>{
  const {run,guestClock,offline,log}=setup();
  const parse=vi.spyOn(guestOptimizationRequest,"safeParse");
  const reparse=vi.spyOn(guestOptimizationRequest,"parse");
  expect(await run()).toMatchObject({mandatory:["stop-0"],status:"proven_optimum",
    search:{visited:1,audits:1},recommendation:{audit:{asOf}}});
  expect(parse).toHaveBeenCalledOnce();
  expect(reparse).not.toHaveBeenCalled();
  expect(guestClock).toHaveBeenCalledOnce();
  expect(offline).not.toHaveBeenCalled();
  expect(log.mock.calls).toEqual([[{operation:"optimization",requestId:expect.any(String),
    elapsedMs:expect.any(Number),status:200}]]);
});

it("serializes original and alternative windows covering both departure bounds including breaks",async()=>{
  const {run}=setup();
  const input=shortcut();
  const missing=await run({...input,alternatives:[]});
  expect(missing).toMatchObject({status:"none_found",recommendation:null,
    encounteredMissing:[{from:"stop-0",to:"stop-2"}]});
  const result=await run(input);
  const r=result.recommendation!;
  expect(result).toMatchObject({status:"proven_optimum",mandatory:["stop-0","stop-2"],
    recommendation:{selected:["stop-0","stop-2"],omitted:["stop-1"],upperCostPaise:200,
      audit:{budget:{capPaise:10000},schedule:{deadline:at(650)}}}});
  expect(r.journeys[1]).toEqual({...input.alternatives[0],source:"alternative"});
  const retained=input.itinerary.stops.filter(s=>s.id!=="stop-1");
  expect(r.audit.schedule.stops.map(s=>s.plannedStart)).toEqual(retained.map(s=>s.start));
  for (const [i,j] of r.journeys.entries()) {
    const range=i ? r.audit.schedule.stops[i-1]!.completion! : [input.itinerary.depart];
    const pause=i ? retained[i-1]!.breakAfter : 0;
    for (const t of range) {
      const departure=Date.parse(t)+pause*60000;
      expect(departure).toBeGreaterThanOrEqual(Date.parse(j.departures[0]));
      expect(departure).toBeLessThanOrEqual(Date.parse(j.departures[1]));
    }
    if (i!==1) {
      expect(j.source).toBe("original");
      expect(j.departures).toEqual(input.originalDepartures[i===0 ? 0 : 3]);
    }
  }
  expect((await run(input)).revision).toBe(result.revision);
  input.optional[0]!.priority++;
  const edited=await run(input);
  expect(edited.revision).not.toBe(result.revision);
  input.alternatives[0]!.departures=[at(0),at(22)];
  const late=await run(input);
  expect(late.revision).not.toBe(edited.revision);
  expect(late).toMatchObject({status:"none_found",recommendation:null,search:{applicabilityUncertain:1}});
});

it("qualifies competitive gaps, unknown facts and safely dominated branches independently",async()=>{
  const {run}=setup();
  const tie=selection(3);
  tie.itinerary.stops[1]!.feePaise=tie.itinerary.stops[2]!.feePaise=[6000,6000];
  tie.alternatives.shift();
  expect(await run(tie)).toMatchObject({status:"best_known",search:{evidenceLimited:true},
    encounteredMissing:[{from:"stop-0",to:"stop-2"}],recommendation:{priority:1}});
  const unknown=shortcut();
  unknown.alternatives[0]!.duration=unknown.alternatives[0]!.costPaise=null;
  expect(await run(unknown)).toMatchObject({status:"none_found",encounteredMissing:[],
    suppliedUnknown:[{durationUnknown:true,costUnknown:true}]});
  expect(await run(selection(8,false))).toMatchObject({status:"proven_optimum",encounteredMissing:[],
    search:{nodeLimit:255,visited:15,audits:1,prunedSubsets:127}});
  const impossible=selection(8);
  impossible.itinerary.deadline=at(19);
  expect(await run(impossible)).toMatchObject({status:"proven_infeasible",recommendation:null,
    search:{visited:255,audits:128,complete:true,infeasible:128}});
});

it("rejects policy overrides, invalid preferences, windows and directed graphs before evaluation",async()=>{
  const input=shortcut(), edge=input.alternatives[0]!, p=input.optional[0]!;
  for (const patch of [{algorithm:"greedy"},{nodeLimit:1},{revision:"override"},{asOf},{extra:true},
    {itinerary:selection(9).itinerary},{optional:[p,p]},{optional:[{...p,id:"fake"}]},
    {optional:[{...p,priority:101}]},{optional:input.itinerary.stops.map(({id})=>({id,priority:1}))},
    {originalDepartures:[]},{alternatives:[edge,{...edge,duration:null}]},{alternatives:Array(29).fill(edge)},
    {alternatives:[{...edge,from:"ghost"}]},{optional:[]}]) {
    const {http,guestClock}=setup();
    const res=await http.post(path).send({...input,...patch}).expect(422);
    expect(apiError.parse(res.body)).toMatchObject({code:"INVALID_ITINERARY",requestId:res.headers["x-request-id"]});
    expect(guestClock).not.toHaveBeenCalled();
  }
});

it("applies 24 KiB only to optimization including multibyte, escaped and chunked bodies",async()=>{
  const {http}=setup();
  const wide=wideSelection("ग"), escaped=JSON.stringify(wideSelection("\ud800"));
  expect(wide.alternatives).toHaveLength(28);
  expect(wide.itinerary.legs).toHaveLength(9);
  expect(Buffer.byteLength(JSON.stringify(wide))).toBe(14262);
  expect(Buffer.byteLength(escaped)).toBe(16662);
  await http.post(path).send(wide).expect(200);
  await http.post(path).type("json").send(escaped).expect(200);
  const raw=JSON.stringify(wide);
  const exact=raw+" ".repeat(24576-Buffer.byteLength(raw));
  await http.post(path).type("json").send(exact).expect(200);
  const res=await http.post(path).type("json").send(exact+" ").expect(413);
  expect(res.body.message).toContain("24 KiB");
  const chunked=http.post(path).type("json");
  chunked.write(exact);
  chunked.write(" ");
  await chunked.expect(413);
  for (const route of [audit,repair,extract]) {
    await http.post(route).type("json").send(" ".repeat(16385)).expect(413);
  }
});

it("honors exact CORS, parser errors and query rejection",async()=>{
  const {http}=setup();
  await http.options(path).set("Origin",origin).set("Access-Control-Request-Method","POST")
    .expect(204).expect("Access-Control-Allow-Origin",origin);
  await http.post(path).type("json").send("{").expect(400);
  await http.post(path+"?x=1").send(selection()).expect(400);
  await http.post(path).type("text").send("private").expect(415);
  for (const encoding of ["gzip","unknown"]) {
    await http.post(path).set("Content-Encoding",encoding).send(selection()).expect(415);
  }
});

it("charges parser failures per socket, isolates all other quotas and restores the same app",async()=>{
  const {http,advance,run}=setup();
  for (let i=0;i<5;i++) await http.post(path).type("json").send("{").expect(400);
  await http.post(path).set("X-Forwarded-For","192.0.2.5").send(selection()).expect(429).expect("Retry-After","60");
  for (let i=0;i<5;i++) await http.post(repair).send(example()).expect(200);
  for (let i=0;i<30;i++) await http.post(audit).send(example().itinerary).expect(200);
  for (let i=0;i<4;i++) await http.post(extract).send({text:"Synthetic",consent:true}).expect(503)
    .expect(r=>{expect(r.body.code).toBe("EXTRACTION_DISABLED");});
  for (const route of [audit,repair,extract]) await http.post(route).send({}).expect(429);
  advance(59999);
  await http.post(path).send(selection()).expect(429).expect("Retry-After","1");
  advance(1);
  await run();
});

it("charges only valid searches globally and bounds active address state",async()=>{
  const {app,advance,guestClock}=setup();
  let address=0;
  const http=request(createServer((req,res)=>{
    Object.defineProperty(req.socket,"remoteAddress",{value:String(address++),configurable:true});
    app(req,res);
  }));
  await http.post(path).send({}).expect(422);
  for (let i=0;i<30;i++) await http.post(path).send(selection(1)).expect(200);
  await http.post(path).send(selection(1)).expect(429).expect("Retry-After","60").expect("Cache-Control","no-store");
  expect(guestClock).toHaveBeenCalledTimes(30);
  await http.post(repair).send(example()).expect(200);
  advance();
  await http.post(path).send(selection(1)).expect(200);
  let time=0;
  const delay=rollingLimiter(()=>time,5);
  for (let i=0;i<1024;i++) expect(delay(String(i))).toBe(0);
  expect(delay("overflow")).toBe(60);
  time=60000;
  expect(delay("overflow")).toBe(0);
});

it("sanitizes unexpected failures and operation logs",async()=>{
  const {http,log}=setup();
  vi.spyOn(service,"previewValidatedGuestOptimization").mockImplementationOnce(()=>{throw Error("Synthetic Pavilion");});
  const res=await http.post(path).set("Authorization","fictional").send(selection()).expect(500).expect("Cache-Control","no-store");
  expect(apiError.parse(res.body)).toEqual({code:"INTERNAL_ERROR",message:"Internal server error.",requestId:res.headers["x-request-id"]});
  expect(log.mock.calls).toEqual([[{operation:"optimization",status:500,elapsedMs:expect.any(Number),
    requestId:res.headers["x-request-id"]}]]);
});

it.each(["before","after"])("suppresses overdue responses %s synchronous work",async phase=>{
  const {http,guestClock}=setup();
  let elapsed=0;
  vi.spyOn(performance,"now").mockImplementation(()=>elapsed);
  const evaluate=service.previewValidatedGuestOptimization;
  const spy=vi.spyOn(service,"previewValidatedGuestOptimization").mockImplementation((input,time)=>{
    const result=evaluate(input,time);
    elapsed=REQUEST_MS;
    return result;
  });
  if (phase==="before") guestClock.mockImplementation(()=>{elapsed=REQUEST_MS;return asOf;});
  await http.post(path).send(selection()).expect(503).expect(r=>{expect(r.body.code).toBe("REQUEST_TIMEOUT");});
  expect(spy).toHaveBeenCalledTimes(phase==="before" ? 0 : 1);
});

const sequences="/api/v1/guest-sequences";

it("reorders repeated visits at fixed slots and replays the same directed audit",async()=>{
  const {http}=setup();
  const data=sequencing();
  data.itinerary.legs[1]!.costPaise=[30,50];
  const run=async()=>guestSequenceResponse.parse((await http.post(sequences).send(data).expect(200)
    .expect("Cache-Control","no-store")).body);
  const result=await run();
  const r=result.recommendation!;
  expect(result.status).toBe("proven_optimum");
  expect(r.selected).toEqual(["stop-1","stop-0"]);
  expect(r.journeys[1]).toMatchObject({from:"stop-1",to:"stop-0",costPaise:[0,0]});
  const replay={...data.itinerary,stops:data.itinerary.stops.map((s,i)=>({...data.itinerary.stops[1-i],start:s.start})),
    legs:r.journeys.map(({costPaise,duration})=>({costPaise,duration}))};
  expect((await http.post(audit).send(replay).expect(200)).body).toEqual(r.audit);
  data.permissions.reverse();
  data.alternatives.reverse();
  expect(await run()).toEqual(result);
  data.alternatives[0]!.duration=[1,2];
  expect((await run()).revision).not.toBe(result.revision);
  expect(guestSequenceResponse.safeParse({...result,search:{...result.search,complete:false}}).success).toBe(false);
});

it("distinguishes insufficient evidence, confirmed conflicts and a locked order",async()=>{
  const {http}=setup();
  const data=sequencing();
  data.itinerary.legs[1]!.duration=[50,60];
  data.alternatives=[];
  const run=async()=>guestSequenceResponse.parse((await http.post(sequences).send(data).expect(200)).body);
  expect(await run()).toMatchObject({status:"none_found",search:{missing:1,complete:true,evidenceLimited:true}});
  data.permissions=[];
  expect(await run()).toMatchObject({status:"proven_infeasible",search:{eligible:1}});
  data.itinerary.legs[1]!.duration=[0,0];
  expect(await run()).toMatchObject({status:"proven_optimum",recommendation:{selected:["stop-0","stop-1"]}});
});

it("enforces the server budget and never proves a truncated result",async()=>{
  const {http}=setup();
  const data=sequencing(8);
  const run=async()=>guestSequenceResponse.parse((await http.post(sequences).send(data).expect(200)).body);
  const result=await run();
  expect(result).toMatchObject({status:"best_known",search:{nodeLimit:2048,visited:2048,
    eligible:40320,evaluated:751,complete:false,evidenceLimited:false}});
  expect(guestSequenceResponse.safeParse({...result,status:"proven_optimum"}).success).toBe(false);
  data.itinerary.deadline=at(1);
  expect(await run()).toMatchObject({status:"none_found",search:{complete:false}});
});

it("applies strict input, parser and shared peer limits to sequencing",async()=>{
  const {http}=setup();
  const data=sequencing();
  await http.options(sequences).set("Origin",origin).set("Access-Control-Request-Method","POST").expect(204);
  for (const patch of [{optional:[]},{nodeLimit:100000},{itinerary:example(9).itinerary}]) {
    await http.post(sequences).send({...data,...patch}).expect(422);
  }
  await http.post(sequences).send({body:"a".repeat(40960)}).expect(413);
  await http.post(path).send(selection()).expect(200);
  await http.post(sequences).send(data).expect(429).expect("Retry-After","60");
});

it("suppresses expired sequencing work and releases admission for a subsequent request",async()=>{
  const {http,guestClock}=setup();
  let time=0;
  vi.spyOn(performance,"now").mockImplementation(()=>time);
  guestClock.mockImplementationOnce(()=>{time=REQUEST_MS;return asOf;});
  await http.post(sequences).send(sequencing()).expect(503).expect(r=>{expect(r.body.code).toBe("REQUEST_TIMEOUT");});
  await http.post(sequences).send(sequencing()).expect(200);
});

it.each([true,false])("single-day and weekend sequencing share admission and cancellation (weekend first %s)",async weekend=>{
  const clock=vi.fn(()=>asOf);
  const handle=sequenceHandler(clock);
  const next=vi.fn();
  const pending={locals:{weekend,expired:()=>true}} as unknown as Response;
  const rejected={locals:{weekend:!weekend,requestId:"df556dc0-728b-4871-8351-c0d51c06b9ab"},
    set:vi.fn(),status:vi.fn().mockReturnThis(),json:vi.fn()};
  const first=handle({} as Request,pending,next);
  await handle({} as Request,rejected as unknown as Response,next);
  expect(rejected.status).toHaveBeenCalledWith(429);
  expect(rejected.set).toHaveBeenCalledWith("Retry-After","1");
  await first;
  expect(clock).not.toHaveBeenCalled();
  expect(next).not.toHaveBeenCalled();
});

it("enforces the sequencing-only 40 KiB boundary in bytes for fixed and streamed JSON",async()=>{
  const {http}=setup();
  const data=sequencing(8);
  data.itinerary.stops[0]!.name="परीक्षण";
  const body=JSON.stringify(data);
  const exact=body.padEnd(body.length+40960-Buffer.byteLength(body));
  expect(Buffer.byteLength(exact)).toBe(40960);
  await http.post(sequences).type("json").send(exact).expect(200);
  await http.post(sequences).type("json").send(exact+" ").expect(413);
  for (const extra of [""," "]) {
    const streamed=http.post(sequences).type("json");
    streamed.write(exact.slice(0,20000));
    streamed.write(exact.slice(20000)+extra);
    await streamed.expect(extra ? 413 : 200);
  }
  await http.post(path).type("json").send(exact).expect(413);
});
