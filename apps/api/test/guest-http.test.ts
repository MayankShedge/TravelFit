import request from "supertest";
import { expect, it, vi } from "vitest";
import { apiError, guestAuditResponse, type GuestAuditRequest } from "@travelfit/contracts";
import { example } from "../../../packages/contracts/test/example.js";
import { createApp, REQUEST_MS } from "../src/app.js";
import { CatalogueError } from "../src/catalogue/repository.js";

const path = "/api/v1/guest-audits";
const asOf = "2026-12-16T02:00:00.000Z";
const at = (time: string) => "2026-12-20T" + time + "+05:30";
const hours = { closed: false, open: at("09:00"), close: at("17:00"), ticketCutoff: "none", lastEntry: "none" } as const;
type Visit = GuestAuditRequest["stops"][number];
const stop: Visit = { id: "v1", name: "<private-name>", start: at("10:00"), duration: 30,
  feePaise: [0, 0], hours, breakAfter: 0 };
function draft(...stops: Visit[]): GuestAuditRequest {
  return { mode: "guest", date: "2026-12-20", zone: "Asia/Kolkata", depart: at("09:00"),
    deadline: at("12:00"), capPaise: 1000, extrasPaise: [0, 0], stops,
    legs: Array.from({ length: stops.length + 1 }, () => ({ duration: [10, 10], costPaise: [0, 0] })) };
}
const valid = draft(stop);
function setup(now = () => 0) {
  const log = vi.fn();
  const ready = vi.fn(async () => false);
  const unavailable = vi.fn(async () => { throw new CatalogueError("DATABASE_UNAVAILABLE"); });
  const guestClock = vi.fn(() => asOf);
  const http = request(createApp({ now, guestClock, log, ready, origin: "http://localhost:5173",
    audit: unavailable, catalogue: unavailable }));
  async function evaluate(body: GuestAuditRequest) {
    const res = await http.post(path).send(body).expect(200).expect("Cache-Control", "no-store");
    expect(res.headers["x-request-id"]).toBeTruthy();
    expect(res.text).not.toMatch(/private-name|publishedAt|sourceId|snapshot|dataset|verified/);
    const result = guestAuditResponse.parse(res.body);
    expect(result).toMatchObject({ mode: "guest", inputVersion: "guest-1", rulesVersion: "audit-1", asOf });
    return result;
  }
  return { http, evaluate, ready, unavailable, guestClock, log };
}

it("returns only a replayable public DTO without database or readiness calls during an outage", async () => {
  const { http, evaluate, ready, unavailable, log } = setup();
  await http.get("/api/v1/health/live").expect(200);
  await http.get("/api/v1/health/ready").expect(503);
  await http.get("/api/v1/catalogue").expect(503);
  ready.mockClear();
  unavailable.mockClear();
  const first = await evaluate(valid);
  expect(first).toMatchObject({ verdict: "meets_checked", costComplete: true, knownCostPaise: [0, 0],
    budget: { verdict: "meets_checked" }, schedule: { verdict: "meets_checked" } });
  expect(first.budget.evidence).toContainEqual({ path: "stops[0].fee", kind: "traveller", refs: [] });
  expect(await evaluate(valid)).toEqual(first);
  expect(ready).not.toHaveBeenCalled();
  expect(unavailable).not.toHaveBeenCalled();
  expect(JSON.stringify(log.mock.calls)).not.toContain("private-name");
});

it.each(["feePaise", "hours", "duration"] as const)("returns 200 with unresolved %s", async field => {
  const result = await setup().evaluate(draft({ ...stop, [field]: null }));
  expect(result.verdict).toBe("needs_confirmation");
  expect(result.costComplete).toBe(field !== "feePaise");
  expect(result.returnAt === null).toBe(field === "duration");
  expect([...result.schedule.evidence, ...result.budget.evidence]).toContainEqual(
    expect.objectContaining({ kind: "unknown", refs: [] }));
});

it("keeps independent conflicts, numeric deltas and a missing cutoff", async () => {
  const { evaluate } = setup();
  const over = await evaluate(draft({ ...stop, feePaise: [1001, 1001], duration: null, hours: null }));
  expect(over).toMatchObject({ verdict: "conflict", schedule: { verdict: "needs_confirmation" } });
  expect(over.findings).toContainEqual(expect.objectContaining({ code: "OVER_CAP", overrunPaise: 1 }));
  const late = await evaluate(draft({ ...stop, hours: { ...hours, close: at("10:20"), ticketCutoff: null } }));
  expect(late.verdict).toBe("conflict");
  expect(late.findings).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: "AFTER_CLOSE", lateMinutes: 10 }),
    expect.objectContaining({ code: "UNRESOLVED", path: "stops[0].hours.ticketCutoff" }),
  ]));
});

it("keeps repeated names and a return range spanning the deadline", async () => {
  const body = draft({ ...stop, feePaise: [100, 120] }, { ...stop, id: "v2", start: at("11:00"), feePaise: [200, 210] });
  body.legs[2]!.duration = [20, 40];
  const result = await setup().evaluate(body);
  expect(result).toMatchObject({ verdict: "needs_confirmation", knownCostPaise: [300, 330],
    returnAt: [at("11:50"), at("12:10")] });
  expect(result.schedule.stops.map(s => s.id)).toEqual(["v1", "v2"]);
});

it("accepts ten stops and exactly 16 KiB of JSON, rejects the next byte", async () => {
  const { http, evaluate } = setup();
  const body = draft(...Array.from({ length: 10 }, (_, i) => ({ ...stop, id: "v" + i,
    start: at(String(i + 9).padStart(2, "0") + ":30"), name: "ग".repeat(100), hours: null })));
  body.deadline = at("20:00");
  expect((await evaluate(body)).schedule.stops).toHaveLength(10);
  const json = JSON.stringify(body);
  const exact = json + " ".repeat(16384 - Buffer.byteLength(json));
  await http.post(path).type("json").send(exact).expect(200);
  await http.post(path).type("json").send(exact + " ").expect(413).expect(r => {
    expect(apiError.parse(r.body).code).toBe("BODY_TOO_LARGE");
  });
});

it("uses exact CORS, safe parser errors and correlated field errors before evaluation", async () => {
  const { http, log, guestClock } = setup();
  await http.options(path).set("Origin", "http://localhost:5173").set("Access-Control-Request-Method", "POST")
    .expect(204).expect("Access-Control-Allow-Methods", "POST");
  const denied = await http.options(path).set("Origin", "https://example.org").set("Access-Control-Request-Method", "POST");
  expect(denied.headers).not.toHaveProperty("access-control-allow-origin");
  await http.post(path).type("text").send("private-name").expect(415);
  await http.post(path).type("json").send('{"private-name":').expect(400);
  await http.post(path + "?dataset=synthetic").send(valid).expect(400);
  for (const change of [{ asOf }, { version: example.version }, { dataset: "synthetic" }, { rulesVersion: "audit-1" },
    { refs: ["private-name"] }, { arbitrary: true }, { date: "2026-02-30" }, { depart: "invalid" },
    { legs: [] }, { legs: [{ duration: [2, 1], costPaise: null }, valid.legs[1]] },
    { stops: [{ ...stop, kind: "verified" }] }, { stops: [{ ...stop, feePaise: [2, 1] }] },
    draft(stop, stop)]) {
    const res = await http.post(path).send({ ...valid, ...change }).expect(422);
    expect(apiError.parse(res.body)).toMatchObject({ code: "INVALID_ITINERARY", requestId: res.headers["x-request-id"] });
    expect(res.text).not.toContain("private-name");
  }
  expect(guestClock).not.toHaveBeenCalled();
  const invalid = await http.post(path).send(draft(stop, stop)).expect(422);
  expect(invalid.body.path).toBe("stops[1].id");
  await http.post(path).send(draft({ ...stop, start: at("23:59") })).expect(422);
  await http.post(path).send(valid).expect(200);
  expect(JSON.stringify(log.mock.calls)).not.toContain("private-name");
});

it("shares the rolling audit quota across both routes and leaves catalogue GET independent", async () => {
  let now = 0;
  const { http, guestClock } = setup(() => now);
  for (let i = 0; i < 15; i++) {
    await http.post(path).send(valid).expect(200);
    await http.post("/api/v1/audits").send(example).expect(503).expect(r => {
      expect(r.body.code).toBe("DATABASE_UNAVAILABLE");
    });
  }
  await http.post(path).set("X-Forwarded-For", "192.0.2.5").send(valid).expect(429).expect("Retry-After", "60");
  await http.post("/api/v1/audits").send(example).expect(429);
  expect(guestClock).toHaveBeenCalledTimes(15);
  await http.get("/api/v1/catalogue").expect(503).expect(r => { expect(r.body.code).toBe("DATABASE_UNAVAILABLE"); });
  now = 60_000;
  await http.post(path).send(valid).expect(200);
  await http.post("/api/v1/audits").send(example).expect(503);
});

it("releases permits on synchronous failures and sanitizes the exception", async () => {
  const { http, log, guestClock } = setup();
  for (let i = 0; i < 9; i++) {
    guestClock.mockImplementationOnce(() => { throw new Error("private-name"); });
    const res = await http.post(path).send(valid).expect(500);
    expect(apiError.parse(res.body).code).toBe("INTERNAL_ERROR");
    expect(res.text).not.toContain("private-name");
  }
  await http.post(path).send(valid).expect(200);
  expect(JSON.stringify(log.mock.calls)).not.toContain("private-name");
});

it("checks elapsed time after synchronous work before returning a late result", async () => {
  const { http, guestClock } = setup();
  const original = performance.now.bind(performance);
  let elapsed = 0;
  const clock = vi.spyOn(performance, "now").mockImplementation(() => original() + elapsed);
  try {
    guestClock.mockImplementationOnce(() => { elapsed = REQUEST_MS + 1; return asOf; });
    const res = await http.post(path).send(valid).expect(503);
    expect(apiError.parse(res.body).code).toBe("REQUEST_TIMEOUT");
    await http.post(path).send(valid).expect(200);
  } finally {
    clock.mockRestore();
  }
});
