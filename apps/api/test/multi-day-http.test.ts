import request from "supertest";
import { expect, it, vi } from "vitest";
import { apiError, multiDayAuditResponse } from "@travelfit/contracts";
import { createApp, REQUEST_MS } from "../src/app.js";
import { maximumTrip, path, trip } from "./multi-day.fixture.js";

function setup() {
  const unavailable = vi.fn(async ():Promise<never> => { throw new Error("private-db"); });
  const log = vi.fn();
  const http = request(createApp({ now:()=>0, ready:unavailable, audit:unavailable, catalogue:unavailable,
    log, origin:"http://localhost:5173" }));
  return { http, log, unavailable };
}

it("replays a zero-cost overnight return exactly at the deadline without database, clock or name disclosure", async ()=>{
  const {http,log,unavailable}=setup();
  const first=await http.post(path).send(trip).expect(200).expect("Cache-Control","no-store");
  const result=multiDayAuditResponse.parse(first.body);
  expect(result).toMatchObject({verdict:"meets_checked",findings:[],overnights:trip.overnights,
    budget:{cumulative:{knownCostPaise:[0,0],costComplete:true,knownExpenseCount:5}}});
  expect(result.budget.charges.filter(c=>c.path==="visit>@return")).toHaveLength(1);
  const deadline=Date.parse(trip.deadline)/60000;
  expect(result.schedule).toMatchObject({deadline,returnAt:[deadline,deadline],visits:[{id:"visit"}]});
  expect((await http.post(path).send(trip).expect(200)).text).toBe(first.text);
  expect(unavailable).not.toHaveBeenCalled();
  expect(first.text+JSON.stringify(log.mock.calls)).not.toMatch(/private-name|private-db|snapshot/);
});

it("retains an unsupported quote, unknown night and unknown ETA without inventing zero",async ()=>{
  const {http}=setup();
  const draft={...trip,overnights:[null],legs:[trip.legs[0],{...trip.legs[1],departures:null,costPaise:[40,50]}]};
  const r=multiDayAuditResponse.parse((await http.post(path).send(draft).expect(200)).body);
  expect(r).toMatchObject({verdict:"needs_confirmation",overnights:[null],schedule:{returnAt:null},
    budget:{cumulative:{costComplete:false}}});
  expect(r.budget.charges.find(c=>c.path==="visit>@return")).toMatchObject({quotedPaise:[40,50],supportedPaise:null});
  expect(r.findings).toContainEqual(expect.objectContaining({code:"NIGHT_UNKNOWN",date:"2028-02-28"}));
});

it("reports a dated daily conflict independently of the trip cap and a possible late return",async ()=>{
  const {http}=setup();
  const draft={...trip,capPaise:50,legs:[trip.legs[0],{...trip.legs[1],duration:[20,21],costPaise:[40,50]}]};
  const r=multiDayAuditResponse.parse((await http.post(path).send(draft).expect(200)).body);
  expect(r.budget.cumulative.verdict).toBe("meets_checked");
  expect(r.budget.daily[0]?.verdict).toBe("conflict");
  expect(r.findings).toContainEqual(expect.objectContaining({code:"RETURN_RANGE",date:"2028-02-29",status:"unknown"}));
});

it("supports maximum collections and UTF-8 fields at exactly 16 KiB and rejects another byte",async ()=>{
  const {http}=setup();
  const raw=JSON.stringify(maximumTrip());
  const body=raw+" ".repeat(16384-Buffer.byteLength(raw));
  const result=multiDayAuditResponse.parse((await http.post(path).type("json").send(body).expect(200)).body);
  expect(result.budget.charges).toHaveLength(26);
  expect(result.schedule.journeys).toHaveLength(11);
  expect(result.schedule.visits).toHaveLength(10);
  expect(result.overnights).toHaveLength(2);
  await http.post(path).type("json").send(body+" ").expect(413);
});

it("rejects unsupported and forged inputs, preserves route isolation and sanitizes errors",async ()=>{
  const {http,log}=setup();
  for(const patch of [{version:"multi-day-2"},{days:[...trip.days,...trip.days]},{legs:[]},
    {deadline:"2028-02-29T00:00Z"},{stops:Array(11).fill(trip.stops[0])},{verdict:"meets_checked"}]) {
    const res=await http.post(path).send({...trip,...patch}).expect(422);
    expect(apiError.parse(res.body).code).toBe("INVALID_ITINERARY");
    expect(res.text).not.toContain("private-name");
  }
  await http.post("/api/v1/guest-audits").send(trip).expect(422);
  await http.post(path+"?x=1").send(trip).expect(400);
  await http.post(path).type("json").send('{"private-name"').expect(400);
  await http.post(path).type("text").send("private-name").expect(415);
  expect(JSON.stringify(log.mock.calls)).not.toContain("private-name");
});

it("shares pre-parser quota with both single-day audits and allows configured preflight",async ()=>{
  const {http}=setup();
  await http.options(path).set("Origin","http://localhost:5173").set("Access-Control-Request-Method","POST").expect(204);
  for(let i=0;i<30;i++) await http.post(path).type("json").send("{").expect(400);
  for(const route of [path,"/api/v1/guest-audits","/api/v1/audits"])
    await http.post(route).send(trip).expect(429).expect("Retry-After","60");
});

it("sanitizes response validation failures and drops expired synchronous results",async ()=>{
  const {http,log}=setup();
  const original=performance.now.bind(performance);
  let delta=0;
  const timer=vi.spyOn(performance,"now").mockImplementation(()=>original()+delta);
  const parse=multiDayAuditResponse.parse.bind(multiDayAuditResponse);
  const spy=vi.spyOn(multiDayAuditResponse,"parse");
  try {
    spy.mockImplementationOnce(()=>parse({private:"private-name"}));
    const failure=await http.post(path).send(trip).expect(500);
    expect(apiError.parse(failure.body).code).toBe("INTERNAL_ERROR");
    spy.mockImplementationOnce(value=>{delta=REQUEST_MS+1; return parse(value);});
    const late=await http.post(path).send(trip).expect(503);
    expect(apiError.parse(late.body).code).toBe("REQUEST_TIMEOUT");
    expect(failure.text+late.text+JSON.stringify(log.mock.calls)).not.toContain("private-name");
    await http.post(path).send(trip).expect(200);
  } finally { spy.mockRestore(); timer.mockRestore(); }
});
