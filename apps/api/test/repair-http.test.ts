import { rollingLimiter } from "../src/rate-limit.js";
import { createServer, request as send } from "node:http";
import request from "supertest";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { apiError, guestRepairRequest, guestRepairResponse } from "@travelfit/contracts";
import { createApp, REQUEST_MS } from "../src/app.js";
import * as service from "../src/audits/repair.js";
import { listen } from "../src/server.js";
import { asOf, at, example } from "./repair.fixture.js";

const path = "/api/v1/guest-repairs";
const audit = "/api/v1/guest-audits";
const extract = "/api/v1/extractions";
const origin = "http://localhost:5173";
afterEach(() => vi.restoreAllMocks());

function setup() {
  let time = 0;
  const log = vi.fn();
  const ready = vi.fn(async () => false);
  const unavailable = vi.fn(async () => { throw Error("database offline"); });
  const guestClock = vi.fn(() => asOf);
  const app = createApp({ log, ready, origin, now: () => time, guestClock,
    catalogue: unavailable, audit: unavailable });
  const http = request(app);
  async function run(body = example()) {
    const res = await http.post(path).send(body).expect(200).expect("Cache-Control","no-store");
    expect(res.headers["x-request-id"]).toBeTruthy();
    expect(res.text).not.toMatch(/Synthetic Pavilion|visitWindow|entries|snapshot|flexibility/);
    return guestRepairResponse.parse(res.body);
  }
  return { app, http, guestClock, log, ready, unavailable, run, advance: () => { time += 60000; } };
}

it("previews a 15 minute fix during an outage with one clock read and no dependencies", async () => {
  const { http, run, guestClock, ready, unavailable } = setup();
  const network = vi.spyOn(globalThis,"fetch").mockRejectedValue(Error("unexpected fetch"));
  await http.get("/api/v1/health/ready").expect(503);
  const input = example();
  input.flexibility[0]!.maxDelayMinutes = 20;
  const copy = structuredClone(input);
  const result = await run(input);
  expect(input).toEqual(copy);
  expect(result).toEqual(service.previewGuestRepair(copy,asOf));
  expect(result).toMatchObject({ outcome:"meets_checked", original:{asOf,verdict:"conflict"},
    proposal:{ change:{from:at(10),to:at(25),delayMinutes:15},candidate:{asOf,verdict:"meets_checked"} } });
  expect(guestClock).toHaveBeenCalledOnce();
  expect(ready).toHaveBeenCalledOnce();
  expect(unavailable).not.toHaveBeenCalled();
  expect(network).not.toHaveBeenCalled();
});

it("binds revisions to assumptions independently of the evaluation instant", async () => {
  const { run, guestClock } = setup();
  const input = example();
  const { revision } = await run(input);
  guestClock.mockReturnValue("2026-12-18T00:00:00.000Z");
  expect((await run(input)).revision).toBe(revision);
  input.itinerary.capPaise++;
  expect((await run(input)).revision).not.toBe(revision);
});

it("preserves unknown costs and independent budget violations", async () => {
  const { run } = setup();
  const input = example();
  input.itinerary.stops[0]!.feePaise = null;
  expect(await run(input)).toMatchObject({ outcome:"partial_unknown",
    proposal:{candidate:{verdict:"needs_confirmation",costComplete:false}} });
  input.itinerary.extrasPaise = [10001,10001];
  expect(await run(input)).toMatchObject({ outcome:"partial_conflict",
    proposal:{candidate:{verdict:"conflict",findings:expect.arrayContaining([
      expect.objectContaining({code:"OVER_CAP"}),expect.objectContaining({code:"COST_UNRESOLVED"})])}} });
});

it("returns null for locked, insufficient allowance and no target", async () => {
  const { run } = setup();
  const input = example();
  input.flexibility = [];
  expect(await run(input)).toMatchObject({ outcome:"locked",proposal:null });
  input.flexibility.push({id:"stop-0",maxDelayMinutes:14});
  expect(await run(input)).toMatchObject({ outcome:"exhausted",proposal:null,search:{audited:14} });
  input.itinerary.stops[0]!.start = at(25);
  expect(await run(input)).toMatchObject({ outcome:"no_target",proposal:null });
});

it("keeps repeated names independent at the maximum search bound", async () => {
  const { run } = setup();
  const input = example(10,5);
  expect(await run(input)).toMatchObject({ search:{audited:300,complete:true},
    proposal:{change:{id:"stop-0"},preference:"minimum_delay_then_visit_order"} });
  input.flexibility = input.flexibility.slice(-1);
  expect((await run(input)).proposal?.change.id).toBe("stop-9");
});

it("rejects a downstream ticket conflict", async () => {
  const input = example(2);
  input.itinerary.legs[0]!.duration = [20,25];
  input.itinerary.legs[1]!.duration = [5,5];
  Object.assign(input.itinerary.stops[1]!, {start:at(35), hours:{
    closed:false,open:at(0),close:at(100),lastEntry:"none",ticketCutoff:at(37)}});
  input.flexibility = [{id:"stop-0",maxDelayMinutes:15}];
  const result = await setup().run(input);
  expect(result).toMatchObject({outcome:"exhausted",proposal:null});
  expect(result.search.rejected.new_violation).toBeGreaterThan(0);
});

const valid = example();
const permission = valid.flexibility[0]!;
it.each([
  {revision:"fake"}, {asOf}, {provider:"other"}, {unexpected:1}, {itinerary:{...valid.itinerary,legs:[]}},
  {flexibility:[permission,permission]}, {flexibility:[{...permission,index:0}]},
  {flexibility:[{...permission,id:"missing"}]}, {flexibility:[{...permission,maxDelayMinutes:31}]},
])("rejects invalid request %# before evaluation", async patch => {
  const { http, guestClock } = setup();
  const res = await http.post(path).send({...valid,...patch}).expect(422).expect("Cache-Control","no-store");
  expect(apiError.parse(res.body)).toMatchObject({code:"INVALID_ITINERARY",requestId:res.headers["x-request-id"]});
  expect(guestClock).not.toHaveBeenCalled();
});

it("enforces parser, URL and preflight conventions", async () => {
  const { http } = setup();
  await http.post(path).type("json").send("{").expect(400);
  await http.post(path).type("text").send("private").expect(415);
  await http.post(path+"?revision=x").send(valid).expect(400);
  await http.options(path).set("Origin",origin).set("Access-Control-Request-Method","POST")
    .expect(204).expect("Access-Control-Allow-Origin",origin);
});

it("fits maximum compact fields and counts bytes including padding at 16 KiB", async () => {
  const input = example(10);
  const max = 100_000_000;
  input.itinerary.capPaise = max;
  input.itinerary.extrasPaise = [max,max];
  for (const [i,stop] of input.itinerary.stops.entries()) {
    stop.id = input.flexibility[i]!.id = String(i).repeat(64);
    // Lone surrogates require six bytes per UTF-16 unit in JSON.stringify.
    stop.name = "\ud800".repeat(100);
    stop.breakAfter = stop.duration = 1440;
    stop.feePaise = [max,max];
    stop.hours = {closed:false,open:at(0),close:at(600),ticketCutoff:at(500),lastEntry:at(550)};
  }
  for (const leg of input.itinerary.legs) {
    leg.duration = [1440,1440];
    leg.costPaise = [max,max];
  }
  const compact = JSON.stringify(guestRepairRequest.parse(input));
  expect(Buffer.byteLength(compact)).toBeLessThan(16384);
  const { http } = setup();
  // Structurally valid, but those durations cross the supported day.
  await http.post(path).type("json").send(compact).expect(422);
  for (const stop of input.itinerary.stops) {
    stop.duration = 10;
    stop.breakAfter = 0;
  }
  for (const leg of input.itinerary.legs) leg.duration = [0,0];
  input.itinerary.stops[0]!.name = "山".repeat(100);
  const supported = JSON.stringify(input);
  const exact = supported + " ".repeat(16384 - Buffer.byteLength(supported));
  await http.post(path).type("json").send(exact).expect(200);
  await http.post(path).type("json").send(exact+" ").expect(413).expect("Cache-Control","no-store");
});

it("isolates socket attempts from audit and extraction quotas in both directions", async () => {
  const { http, advance } = setup();
  for (let i=0;i<5;i++) await http.post(path).send({}).expect(422);
  await http.post(path).set("X-Forwarded-For","192.0.2.1").send(valid).expect(429).expect("Retry-After","60");
  for (let i=0;i<30;i++) await http.post(audit).send(valid.itinerary).expect(200);
  await http.post(audit).send(valid.itinerary).expect(429);
  const text = {text:"Synthetic",consent:true};
  for (let i=0;i<4;i++) await http.post(extract).send(text).expect(503).expect(r => {
    expect(r.body.code).toBe("EXTRACTION_DISABLED");
  });
  await http.post(extract).send(text).expect(429);
  advance();
  for (let i=0;i<30;i++) await http.post(audit).send(valid.itinerary).expect(200);
  for (let i=0;i<5;i++) await http.post(path).send(valid).expect(200);
});

it("limits validated searches across addresses and fails closed at 1024 active clients", async () => {
  const { app, advance, guestClock } = setup();
  let address = 0;
  const http = request(createServer((req,res) => {
    Object.defineProperty(req.socket,"remoteAddress",{value:String(address++),configurable:true});
    app(req,res);
  }));
  await http.post(path).send({}).expect(422);
  for (let i=0;i<30;i++) await http.post(path).send(valid).expect(200);
  await http.post(path).send(valid).expect(429).expect("Retry-After","60").expect("Cache-Control","no-store");
  expect(guestClock).toHaveBeenCalledTimes(30);
  advance();
  await http.post(path).send(valid).expect(200);
  advance();
  // Exercise the same limiter directly without opening another thousand sockets.
  const limit = rollingLimiter(() => 0,5);
  for (let i=0;i<1024;i++) expect(limit(String(i))).toBe(0);
  expect(limit("new")).toBe(60);
});

it("sanitizes failures, correlation and logs", async () => {
  const { http, guestClock, log } = setup();
  guestClock.mockImplementationOnce(() => { throw Error("Synthetic Pavilion"); });
  const res = await http.post(path).set("Authorization","secret-header").send(valid)
    .expect(500).expect("Cache-Control","no-store");
  expect(apiError.parse(res.body)).toEqual({code:"INTERNAL_ERROR",message:"Internal server error.",
    requestId:res.headers["x-request-id"]});
  expect(log.mock.calls).toEqual([[{operation:"repair",status:500,elapsedMs:expect.any(Number),
    requestId:res.headers["x-request-id"]}]]);
});

it.each(["before","after"])("suppresses late success %s synchronous evaluation", async phase => {
  const { http, guestClock } = setup();
  let elapsed = 0;
  vi.spyOn(performance,"now").mockImplementation(() => elapsed);
  const evaluate = service.previewValidatedGuestRepair;
  const spy = vi.spyOn(service,"previewValidatedGuestRepair").mockImplementation((input,time) => {
    const result = evaluate(input,time);
    elapsed = REQUEST_MS;
    return result;
  });
  if (phase === "before") guestClock.mockImplementation(() => { elapsed = REQUEST_MS; return asOf; });
  const res = await http.post(path).send(valid).expect(503);
  expect(res.body.code).toBe("REQUEST_TIMEOUT");
  expect(spy).toHaveBeenCalledTimes(phase === "before" ? 0 : 1);
});

it("drops an interrupted body before execution", async () => {
  const { app, guestClock, log } = setup();
  const { server, shutdown } = await listen(app,{host:"127.0.0.1",port:0},async () => {});
  onTestFinished(shutdown);
  const address = server.address();
  if (!address || typeof address === "string") throw Error("missing port");
  const closed = new Promise<void>(resolve => log.mockImplementation(() => resolve()));
  const req = send({host:"127.0.0.1",port:address.port,path,method:"POST",
    headers:{"Content-Type":"application/json","Content-Length":100}});
  req.on("error", () => {});
  server.once("request",() => req.destroy());
  req.write("{");
  await closed;
  expect(log).toHaveBeenCalledWith(expect.objectContaining({operation:"repair",status:499}));
  expect(guestClock).not.toHaveBeenCalled();
});
