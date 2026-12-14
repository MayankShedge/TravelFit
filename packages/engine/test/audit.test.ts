import { describe, expect, it } from "vitest";
import { audit, paise } from "../src/index.js";
import { at, duration, fixture, supplied, unknown } from "./audit.fixture.js";

describe("synthetic four-stop audit", () => {
  it("preserves the missing return fare, proven overrun and uncertain return", () => {
    const { trip, snapshot } = fixture();
    const result = audit(trip, snapshot);
    expect(result).toMatchObject({
      version: "demo-1", rulesVersion: "audit-1", asOf: "2026-12-14T09:00:00Z",
      verdict: "conflict", knownCostPaise: [125000, 125000], costComplete: false,
      budget: { verdict: "conflict", capPaise: 120000, knownExpenseCount: 9 },
      schedule: { verdict: "needs_confirmation" }, returnAt: [at(295), at(315)],
    });
    expect(result.findings.filter(f => f.status !== "advisory")).toMatchObject([
      { code: "COST_UNRESOLVED", status: "unknown", path: "legs[4].costPaise" },
      { code: "OVER_CAP", status: "conflict", reason: "Known minimum exceeds cap by 5000 paise" },
      { code: "RETURN_RANGE", status: "unknown", path: "deadline" },
    ]);
    expect(result.findings).toHaveLength(result.budget.findings.length + result.schedule.findings.length);
  });

  it("passes at both exact bounds under the traveller's assumptions", () => {
    const { corrected, snapshot } = fixture();
    const result = audit(corrected, snapshot);
    expect(result.verdict).toBe("meets_checked");
    expect(result.budget.knownExpenseCount).toBe(10);
    expect(result.costComplete).toBe(true);
    expect(result.findings.every(f => f.status === "advisory")).toBe(true);
    expect(result.findings).toContainEqual(expect.objectContaining({ evidenceKind: "traveller" }));
    expect(result.schedule.evidence).toContainEqual({ path: "legs[4].duration", kind: "traveller", refs: [] });
  });
});

describe("independent checks and accounting", () => {
  it.each([
    [124999, 315, "conflict", "meets_checked"],
    [125000, 294, "meets_checked", "conflict"],
    [124999, 294, "conflict", "conflict"],
  ] as const)("checks cap %i and deadline +%i", (cap, deadline, budget, schedule) => {
    const { corrected, snapshot } = fixture();
    const result = audit({ ...corrected, cap: paise(cap), deadline: at(deadline) }, snapshot);
    expect(result).toMatchObject({ verdict: "conflict", budget: { verdict: budget }, schedule: { verdict: schedule } });
    const conflicts = result.findings.filter(f => f.status === "conflict");
    expect(conflicts.map(f => f.code)).toEqual([
      ...(budget === "conflict" ? ["OVER_CAP"] : []),
      ...(schedule === "conflict" ? ["RETURN_LATE"] : []),
    ]);
  });

  it.each([0, 2, 4])("keeps an omitted price for leg %i unresolved", index => {
    const { corrected, snapshot } = fixture();
    const legs = corrected.legs.map((leg, i) => i === index ? { duration: leg.duration } : leg);
    const result = audit({ ...corrected, legs }, snapshot);
    expect(result).toMatchObject({
      verdict: "needs_confirmation", costComplete: false, schedule: { verdict: "meets_checked" },
      budget: { knownExpenseCount: 9 },
    });
    expect(result.findings).toContainEqual(expect.objectContaining({
      code: "COST_UNRESOLVED", path: `legs[${index}].costPaise`,
    }));
  });

  it("distinguishes omitted fees and extras from explicitly free travel", () => {
    const { corrected, snapshot, entries } = fixture();
    const { extras, ...withoutExtras } = corrected;
    for (const [id, entry] of entries) entries.set(id, { hours: entry.hours });
    const legs = corrected.legs.map(leg => ({ ...leg, cost: supplied(0) }));
    const draft = { ...withoutExtras, legs, cap: paise(0) };
    const incomplete = audit(draft, snapshot);
    expect(incomplete).toMatchObject({
      verdict: "needs_confirmation", knownCostPaise: [0, 0], costComplete: false,
      budget: { knownExpenseCount: 5 },
    });
    expect(incomplete.findings.filter(f => f.code === "COST_UNRESOLVED").map(f => f.path))
      .toEqual(["stops[0].fee", "stops[1].fee", "stops[2].fee", "stops[3].fee", "extrasPaise"]);
    for (const [id, entry] of entries) entries.set(id, { ...entry, fee: supplied(0) });
    expect(audit({ ...draft, extras: supplied(0) }, snapshot)).toMatchObject({
      verdict: "meets_checked", costComplete: true, budget: { knownExpenseCount: 10 },
    });
  });

  it("counts a repeated visit per occurrence and extras once", () => {
    const { corrected, snapshot } = fixture();
    const stops = corrected.stops.map(stop => ({ ...stop, id: "A" }));
    const result = audit({ ...corrected, stops }, snapshot);
    expect(result.knownCostPaise).toEqual([125000, 125000]);
    expect(result.budget.knownCostRefs.filter(ref => ref === "A-fee")).toHaveLength(1);
    expect(result.costEvidence.filter(e => e.refs.includes("A-fee")).map(e => e.path))
      .toEqual(stops.map((_, i) => `stops[${i}].fee`));
  });

  it("retains estimated cost and duration assumptions for a single visit", () => {
    const { corrected, snapshot } = fixture();
    const refs = ["estimate-1"];
    const result = audit({
      ...corrected, stops: corrected.stops.slice(0, 1),
      legs: [
        { duration: duration(30), cost: { ...supplied(0), kind: "estimate", refs } },
        { duration: { ...duration(10, 20), kind: "estimate", refs }, cost: supplied(0) },
      ],
    }, snapshot);
    refs.length = 0;
    expect(result.verdict).toBe("meets_checked");
    expect(result.costEvidence).toContainEqual({
      path: "legs[0].costPaise", kind: "estimate", refs: ["estimate-1"],
    });
    expect(result.schedule.evidence.at(-1)).toMatchObject({ kind: "estimate", refs: ["estimate-1"] });
    expect(Object.isFrozen(result.costEvidence)).toBe(true);
    expect(Object.isFrozen(result.costEvidence[1]?.refs)).toBe(true);
  });

  it("retains conflicting admission evidence and a confirmed closure in itinerary order", () => {
    const { corrected, entries, snapshot } = fixture();
    const refs = ["price-1", "price-2"];
    entries.set("A", {
      fee: { kind: "conflict", refs },
      hours: { kind: "verified", value: { closed: true }, refs: ["closed"] },
    });
    const result = audit(corrected, snapshot);
    expect(result).toMatchObject({ verdict: "conflict", budget: { verdict: "needs_confirmation" } });
    expect(result.findings.filter(f => f.status !== "advisory")).toMatchObject([
      { code: "CLOSED", refs: ["closed"] },
      { code: "COST_UNRESOLVED", evidenceKind: "conflict", refs: ["price-1", "price-2"] },
    ]);
    refs.push("later");
    entries.clear();
    expect(result.findings.find(f => f.code === "COST_UNRESOLVED")?.refs).toEqual(["price-1", "price-2"]);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.findings)).toBe(true);
  });

  it("retains temporal gaps without changing the budget", () => {
    const { corrected, snapshot } = fixture();
    const legs = corrected.legs.map((leg, i) => i === 0 ? { ...leg, duration: unknown } : leg);
    const result = audit({ ...corrected, legs }, snapshot);
    expect(result).toMatchObject({
      verdict: "needs_confirmation", returnAt: null, budget: { verdict: "meets_checked" },
    });
    expect(result.findings.at(-1)?.code).toBe("RETURN_UNKNOWN");
  });

  it("orders leg and visit findings numerically across more than ten occurrences", () => {
    const { corrected, snapshot } = fixture();
    const stops = [...corrected.stops, ...corrected.stops, ...corrected.stops];
    const legs = Array.from({ length: stops.length + 1 }, () => ({ duration: duration(0) }));
    const result = audit({ ...corrected, stops, legs }, snapshot);
    expect(result.findings.filter(f => f.code === "COST_UNRESOLVED").map(f => f.path))
      .toEqual(legs.map((_, i) => `legs[${i}].costPaise`));
  });
});

describe("normalized boundary", () => {
  it("rejects ambiguous expenses, invalid data and mismatched legs", () => {
    const { corrected, snapshot } = fixture();
    const invalid: unknown[] = [
      null, { stops: [] }, { stops: null }, { legs: corrected.legs.slice(1) },
      { legs: [...corrected.legs, { duration: duration(0) }] }, { cap: -1 }, { extras: null },
      { expenses: [] }, { extras: [supplied(1), supplied(1)] },
      { stops: corrected.stops.map(stop => ({ ...stop, fee: supplied(0) })) },
      { legs: corrected.legs.map(leg => ({ ...leg, costPaise: [0, 0] })) },
      { stops: corrected.stops.map(stop => ({ ...stop, id: "absent" })) },
      { extras: { ...supplied(1), value: [10, 2] } },
    ];
    for (const fields of invalid) {
      const input: unknown = fields === null ? null : Object.assign({}, corrected, fields);
      // @ts-expect-error Untrusted runtime caller.
      expect(() => audit(input, snapshot)).toThrow();
    }
    expect(() => audit({ ...corrected, extras: supplied(Number.MAX_SAFE_INTEGER) }, snapshot))
      .toThrow(RangeError);
  });

  it("requires a real UTC evaluation instant, catalogue and matching rules", () => {
    const { corrected, snapshot } = fixture();
    for (const fields of [
      { version: " " }, { rulesVersion: "future" }, { entries: new Map() }, { entries: {} },
      { asOf: "2026-02-30T09:00:00Z" }, { asOf: "2026-01-01T12:00:00" }, { asOf: "" },
    ]) {
      // @ts-expect-error Includes a malformed catalogue map.
      expect(() => audit(corrected, { ...snapshot, ...fields })).toThrow();
    }
    const asOf = "2026-12-14T09:00:00.150Z";
    expect(audit(corrected, { ...snapshot, asOf }).asOf).toBe(asOf);
  });
});
