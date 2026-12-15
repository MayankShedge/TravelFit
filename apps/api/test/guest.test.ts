import { expect, it } from "vitest";
import fc from "fast-check";
import { auditResponse, guestAuditRequest, guestAuditResponse, type GuestAuditRequest } from "@travelfit/contracts";
import { auditGuest } from "../src/audits/guest.js";

const asOf = "2026-12-16T01:00:00.000Z";
const at = (time: string) => "2026-12-20T" + time + "+05:30";
const hours = { closed: false, open: at("09:00"), close: at("17:00"), ticketCutoff: "none", lastEntry: "none" } as const;
type Stop = GuestAuditRequest["stops"][number];
const visit: Stop = { id: "first", name: "Synthetic garden", start: at("10:00"), duration: 30,
  feePaise: [0, 0], hours, breakAfter: 0 };
function input(...stops: Stop[]): GuestAuditRequest {
  return { mode: "guest", date: "2026-12-20", zone: "Asia/Kolkata", depart: at("09:00"), deadline: at("12:00"),
    capPaise: 1000, extrasPaise: [0, 0], stops,
    legs: Array.from({ length: stops.length + 1 }, () => ({ duration: [10, 10], costPaise: [0, 0] })) };
}
const run = (change: Partial<Stop> = {}) => auditGuest(input({ ...visit, ...change }), asOf).response;

it("counts explicit zero under traveller assumptions without inventing release metadata", () => {
  const result = run();
  expect(result).toMatchObject({ mode: "guest", inputVersion: "guest-1", asOf, rulesVersion: "audit-1",
    verdict: "meets_checked", costComplete: true, knownCostPaise: [0, 0], returnAt: [at("10:40"), at("10:40")] });
  expect(result.budget.evidence).toContainEqual({ path: "stops[0].fee", kind: "traveller", refs: [] });
  expect(result.schedule.evidence).toContainEqual({ path: "stops[0].hours.ticketCutoff", kind: "traveller", refs: [] });
  expect(auditResponse.safeParse(result).success).toBe(false);
  for (const key of ["version", "publishedAt", "resolverVersion", "dataset", "evidence"]) expect(result).not.toHaveProperty(key);
  expect(guestAuditResponse.safeParse({ ...result, budget: { ...result.budget,
    evidence: [{ path: "fee", kind: "verified", refs: [] }] } }).success).toBe(false);
});

it("leaves unknown admission unresolved", () => {
  expect(run({ feePaise: null })).toMatchObject({ verdict: "needs_confirmation", costComplete: false,
    budget: { evidence: expect.arrayContaining([{ path: "stops[0].fee", kind: "unknown", refs: [] }]) } });
});

it("preserves unknown hours", () => {
  expect(run({ hours: null })).toMatchObject({ verdict: "needs_confirmation", schedule: { verdict: "needs_confirmation" } });
});

it("cannot project a return after an unknown visit duration", () => {
  expect(run({ duration: null })).toMatchObject({ verdict: "needs_confirmation", returnAt: null });
});

it("retains a one-paisa proven excess alongside unresolved schedule checks", () => {
  const result = run({ feePaise: [1001, 1005], hours: null, duration: null });
  expect(result).toMatchObject({ verdict: "conflict", schedule: { verdict: "needs_confirmation" }, returnAt: null });
  expect(result.findings).toContainEqual(expect.objectContaining({ code: "OVER_CAP", overrunPaise: 1 }));
});

it.each(["open", "close", "ticketCutoff", "lastEntry", "closed"] as const)("keeps unknown %s distinct", key => {
  const result = run({ hours: { ...hours, [key]: null } });
  expect(result.verdict).toBe("needs_confirmation");
  expect(result.schedule.evidence).toContainEqual({ path: "stops[0].hours." + key, kind: "unknown", refs: [] });
});

it("checks known closing, opening and last admission despite a missing cutoff", () => {
  const result = run({ hours: { ...hours, open: at("10:05"), close: at("10:25"), lastEntry: at("10:02"), ticketCutoff: null } });
  expect(result.verdict).toBe("conflict");
  expect(result.findings.map(f => f.code)).toEqual(expect.arrayContaining(["BEFORE_OPEN", "AFTER_CLOSE", "LAST_ENTRY", "UNRESOLVED"]));
  expect(result.findings.some(f => f.code === "TICKET_CUTOFF")).toBe(false);
  expect(run({ hours: { ...hours, close: null, ticketCutoff: at("09:59") } }).findings.map(f => f.code)).toContain("TICKET_CUTOFF");
});

it("preserves repeated names, distinct costs, closure and schedule collisions", () => {
  const result = auditGuest(input({ ...visit, feePaise: [1, 2] },
    { ...visit, id: "second", feePaise: [20, 21], hours: { closed: true } },
    { ...visit, id: "third", name: "Other", start: at("11:30") }), asOf).response;
  expect(result.knownCostPaise).toEqual([21, 23]);
  expect(result.schedule.stops.map(s => s.id)).toEqual(["first", "second", "third"]);
  expect(result.findings.map(f => f.code)).toEqual(expect.arrayContaining(["OVERLAP", "LATE_ARRIVAL", "CLOSED"]));
});

it("retains a return interval crossing the deadline and unknown transport cost", () => {
  const draft = input(visit);
  draft.legs[1] = { costPaise: null, duration: [80, 100] };
  const { response } = auditGuest(draft, asOf);
  expect(response).toMatchObject({ verdict: "needs_confirmation", costComplete: false, returnAt: [at("11:50"), at("12:10")] });
  expect(response.findings.map(f => f.code)).toContain("RETURN_RANGE");
});

it("detaches guest data, omits names and freezes both trip and lookup results", () => {
  const draft = input({ ...visit, feePaise: [11, 12], name: "<private>" });
  const { trip, snapshot, response } = auditGuest(draft, asOf);
  draft.stops[0]!.feePaise![0] = 99;
  expect(JSON.stringify({ trip, snapshot, response })).not.toContain("<private>");
  const entry = snapshot.entries.get("first")!;
  expect(entry.fee).toMatchObject({ value: [11, 12] });
  for (const item of [trip, trip.stops, trip.stops[0], snapshot, snapshot.entries, entry, entry.hours,
    entry.fee, entry.fee && "value" in entry.fee && entry.fee.value]) expect(Object.isFrozen(item)).toBe(true);
  expect(snapshot.entries).not.toHaveProperty("set");
  expect(() => Object.assign(entry.hours, { kind: "verified" })).toThrow();
});

it("validates raw input, evaluation metadata and visit-day bounds before returning a result", () => {
  expect(() => auditGuest({ ...input(visit), version: "tf23_demo" }, asOf)).toThrow();
  expect(() => auditGuest(input(visit), "2026-02-30T00:00:00Z")).toThrow();
  expect(() => run({ start: at("23:59") })).toThrow("UNSUPPORTED_VISIT_DATE");
});

it("enforces leg count, size, exact sums and deterministic evidence across repeated visits", () => {
  fc.assert(fc.property(fc.array(fc.integer({ min: 0, max: 100_000_000 }), { maxLength: 11 }), fees => {
    const draft = input(...fees.map((n, i): Stop => ({ ...visit, id: "v" + i, feePaise: [n, n] })));
    expect(guestAuditRequest.safeParse({ ...draft, legs: draft.legs.slice(1) }).success).toBe(false);
    if (!fees.length || fees.length > 10) {
      expect(guestAuditRequest.safeParse(draft).success).toBe(false);
      return;
    }
    const result = auditGuest(draft, asOf).response;
    const total = fees.reduce((a, b) => a + b, 0);
    expect(result.knownCostPaise).toEqual([total, total]);
    expect([...result.budget.evidence, ...result.schedule.evidence].every(e => e.kind === "traveller" && !e.refs.length)).toBe(true);
    expect(auditGuest(structuredClone(draft), asOf).response).toEqual(result);
  }), { numRuns: 40 });
});
