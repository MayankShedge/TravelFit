import { explain, operatingValues, target } from "../src/presentation";
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { guestAuditRequest } from "@travelfit/contracts";
import { ApiFailure, createClient } from "../src/client";
import { add, blank, estimate, singleValue, guestExample, move, route, type GuestDetails } from "../src/draft";
import { validate } from "../src/validate";
import { editorReducer, start } from "../src/editorState";

const draft = guestExample();
const one = draft.visits[0]!;
function change(patch: Partial<GuestDetails>) {
  return route(draft, draft.visits.with(0, { ...one, guest: { ...one.guest!, ...patch } }));
}
function payload(data = draft) {
  return guestAuditRequest.parse(validate(data).request);
}

it("submits exactly the documented guest example with no release metadata", () => {
  const guide = readFileSync(new URL("../../../docs/API.md", import.meta.url), "utf8");
  const json = guide.split("<<'JSON'\n")[1]!.split("\nJSON\n")[0]!;
  expect(payload()).toEqual(JSON.parse(json));
  expect(payload().stops[1]!.hours).toMatchObject({ ticketCutoff: null, lastEntry: "none" });
});

it("validates bounded names, money and explicitly unknown durations without losing typed values", () => {
  for (const name of [" ", "x".repeat(101), "a\u202eb"]) expect(validate(change({ name })).errors["v0.name"]).toBeTruthy();
  expect(payload(change({ name: "  गुहा " })).stops[0]!.name).toBe("गुहा");
  expect(payload(change({ admission: estimate("0.29", "1.01") })).stops[0]!.feePaise).toEqual([29, 101]);
  expect(payload().stops[0]!.feePaise).toEqual([0, 0]);
  expect(payload(change({ admission: estimate() })).stops[0]!.feePaise).toBeNull();
  expect(validate(change({ admission: estimate("10", "1") })).errors["v0.fee.high"]).toBeTruthy();
  expect(validate(change({ admission: estimate("1.") })).request).toBeUndefined();
  const unknown = change({ durationKnown: false });
  expect(payload(unknown).stops[0]!.duration).toBeNull();
  expect(unknown.visits[0]!.minutes).toBe("60");
});

it("keeps an unanswered window distinct from closed, unrestricted and incomplete inputs", () => {
  const empty = add(blank(null)).visits[0]!.guest!;
  expect(payload(change({ ...empty, name: "Place" })).stops[0]!.hours).toBeNull();
  expect(payload(change({ closure: "closed" })).stops[0]!.hours).toEqual({ closed: true });
  const limits = { ...one.guest!.limits, lastEntry: { mode: "time" as const, time: "15:30" } };
  expect(payload(change({ limits, closure: "unknown" })).stops[0]!.hours).toMatchObject({
    closed: null, ticketCutoff: "none", lastEntry: "2026-12-20T15:30+05:30",
  });
  for (const time of ["", "18:00"]) {
    expect(validate(change({ limits: { ...limits, lastEntry: { mode: "time", time } } })).errors["v0.lastEntry"]).toBeTruthy();
  }
});

it("reconciles only unchanged guest edges and preserves visit identity across duplicate names", () => {
  const repeated = change({ name: draft.visits[1]!.guest!.name });
  expect(repeated.journeys.map(j => j.fare.low)).toEqual(["", "", "100", "100", "400"]);
  expect(payload(repeated).stops.map(s => s.id)).toEqual(["v1", "v2", "v3", "v4"]);
  const swapped = move(draft, 1, 1);
  expect(payload(swapped).stops.map(s => s.id)).toEqual(["v1", "v3", "v2", "v4"]);
  expect(swapped.journeys.map(j => j.fare.low)).toEqual(["400", "", "", "", "400"]);
  const removed = route(draft, draft.visits.toSpliced(1, 1));
  expect(removed.journeys.map(j => j.fare.low)).toEqual(["400", "", "100", "400"]);
  expect(add(removed).visits.at(-1)!.id).toBe("v5");
  let current = blank(null);
  for (let n = 1; n <= 10; n++) {
    current = add(current);
    expect(current.journeys).toHaveLength(n + 1);
  }
  expect(add(current)).toBe(current);
});

afterEach(() => vi.unstubAllGlobals());

it("uses the configured origin and surfaces a single correlated guest failure without retrying", async () => {
  const requestId = "df556dc0-728b-4871-8351-c0d51c06b9ab";
  const fetch = vi.fn().mockResolvedValue(Response.json({ code: "RATE_LIMITED", message: "wait", requestId },
    { status: 429, headers: { "X-Request-Id": requestId, "Retry-After": "4" } }));
  vi.stubGlobal("fetch", fetch);
  const api = createClient("http://127.0.0.1:3000");
  await expect(api.guest(payload(), new AbortController().signal)).rejects.toMatchObject({ status: 429, retryAfter: "4", requestId });
  expect(fetch).toHaveBeenCalledOnce();
  expect(fetch.mock.calls[0]![0]).toBe("http://127.0.0.1:3000/api/v1/guest-audits");
  expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual(payload());
});

it("rejects a cancelled or obsolete guest response even when a newer check is pending", () => {
  const pending = editorReducer(start(draft), { type: "submit", token: 1 });
  const cancelled = editorReducer(pending, { type: "cancel" });
  const edited = editorReducer(cancelled, { type: "edit", draft: change({ name: "New" }) });
  const next = editorReducer(edited, { type: "submit", token: 2 });
  for (const state of [cancelled, edited, next]) {
    expect(editorReducer(state, { type: "finish", token: 1, revision: 0,
      audit: { phase: "failed", error: new ApiFailure("network") } })).toBe(state);
  }
});

it("maps guest fields independently of catalogue controls and retains restriction meanings", () => {
  const trip = payload();
  const field = (path: string) => target("stops[1]." + path, 4, trip).field;
  expect(field("fee")).toBe("v1.fee");
  expect(field("duration")).toBe("v1.duration");
  expect(field("hours")).toBe("v1.closed");
  expect(field("hours.close")).toBe("v1.close.time");
  expect(field("hours.ticketCutoff")).toBe("v1.ticketCutoff");
  expect(field("hours.lastEntry")).toBe("v1.lastEntry");
  expect(operatingValues(trip.stops[1]!.hours, trip.date)).toMatchObject({
    close: "12:20 PM", ticketCutoff: "Unknown", lastEntry: "Assumed unrestricted",
  });
  expect(operatingValues({ closed: true }, trip.date)).toEqual({ closed: "Assumed closed" });
  expect(operatingValues(null, trip.date).closed).toBe("Unknown");
});

it("uses structured deltas even when the human explanation changes", () => {
  const base = { path: "deadline", refs: [], action: "Review", reason: "Changed" };
  expect(explain({ ...base, code: "COST_RANGE", status: "unknown", overrunPaise: 1 })).toContain("up to ₹0.01");
  expect(explain({ ...base, code: "AFTER_CLOSE", status: "unknown", lateMinutes: 1 })).toContain("may be 1 minute late");
  expect(explain({ ...base, code: "AFTER_CLOSE", status: "conflict", lateMinutes: 2 })).toContain("at least 2 minutes late");
});

it("normalizes direct journey text and ignores an inactive maximum without erasing it",()=>{
  const edge=draft.journeys[0]!;
  const submit=(fare:typeof edge.fare)=>payload({...draft,journeys:draft.journeys.with(0,{...edge,fare})}).legs[0]!;
  const value=singleValue(estimate("2","10"),"3.09");
  expect(submit(value).costPaise).toEqual([309,309]);
  expect(submit({...value,mode:"range"}).costPaise).toEqual([309,1000]);
  expect(submit(singleValue(value,"0")).costPaise).toEqual([0,0]);
  expect(submit(singleValue(value,"")).costPaise).toBeNull();
  expect(submit({...estimate(),mode:"range"}).costPaise).toBeNull();
});

it("blocks negative, excessive, fractional-minute and unfinished journey estimates",()=>{
  const leg=draft.journeys[0]!;
  for(const fare of [estimate("-1"),estimate("1.009"),estimate("1000000.01"),estimate("2","1"),
    estimate("","2"),{...estimate("1"),mode:"range" as const}]) {
    expect(validate({...draft,journeys:draft.journeys.with(0,{...leg,fare})}).request).toBeUndefined();
  }
  for(const minutes of ["-1","1.5","1441","9007199254740993"]) {
    expect(validate({...draft,journeys:draft.journeys.with(0,{...leg,minutes:estimate(minutes)})}).request).toBeUndefined();
  }
});
