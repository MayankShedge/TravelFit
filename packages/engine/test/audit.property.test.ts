import fc from "fast-check";
import { expect, it } from "vitest";
import { audit, paise, type Trip } from "../src/index.js";
import { at, fixture, unknown } from "./audit.fixture.js";

// Vary the two independent limits, gaps and resolved catalogue evidence.
const scenario = fc.record({
  cap: fc.constantFrom(0, 100000, 125000, 150000),
  deadline: fc.constantFrom(250, 295, 300, 315, 330),
  fareGap: fc.boolean(),
  missingHours: fc.boolean(),
  release: fc.integer({ min: 1, max: 100 }),
}).map(({ cap, deadline, fareGap, missingHours, release }) => {
  const { trip, corrected, snapshot, entries } = fixture();
  if (missingHours) {
    entries.set("B", { fee: { kind: "expired", refs: ["old-fee"] }, hours: unknown });
  }
  return {
    trip: { ...(fareGap ? trip : corrected), cap: paise(cap), deadline: at(deadline) },
    snapshot: { ...snapshot, version: "fixture-" + release },
  };
});

it("replays the same audit including metadata and ordered findings", () => {
  fc.assert(fc.property(scenario, ({ trip, snapshot }) => {
    const copy = structuredClone({ trip, snapshot });
    expect(audit(trip, snapshot)).toEqual(audit(copy.trip, copy.snapshot));
  }));
});

it("never mutates the itinerary or snapshot entries", () => {
  fc.assert(fc.property(scenario, input => {
    const before = structuredClone(input);
    audit(input.trip, input.snapshot);
    expect(input).toEqual(before);
  }));
});

it("retains a mandatory conflict when the other evaluator lacks information", () => {
  fc.assert(fc.property(scenario, fc.boolean(), ({ trip, snapshot }, overBudget) => {
    const draft: Trip = overBudget
      ? { ...trip, cap: paise(0), legs: trip.legs.map(leg => ({ ...leg, duration: unknown })) }
      : { ...trip, deadline: at(1), cap: paise(150000), extras: unknown };
    const result = audit(draft, snapshot);
    expect(result.verdict).toBe("conflict");
    expect(result.findings.some(f => f.status === "unknown")).toBe(true);
    expect(result.findings.some(f => f.status === "conflict")).toBe(true);
  }));
});

it("adding a fare or time gap cannot create a pass", () => {
  fc.assert(fc.property(scenario, fc.boolean(), fc.nat(), ({ trip, snapshot }, fare, index) => {
    const legs = trip.legs.map((leg, i) => {
      if (i !== index % trip.legs.length) return leg;
      return fare ? { ...leg, cost: unknown } : { ...leg, duration: unknown };
    });
    const result = audit({ ...trip, legs }, snapshot);
    expect(result.verdict).not.toBe("meets_checked");
    expect(result.findings.some(f => f.status === "unknown")).toBe(true);
  }));
});

it("classifies the complete set of findings by the highest mandatory severity", () => {
  fc.assert(fc.property(scenario, ({ trip, snapshot }) => {
    const result = audit(trip, snapshot);
    const all = [...result.budget.findings, ...result.schedule.findings];
    const statuses = new Set(all.map(f => f.status));
    expect(result.verdict).toBe(statuses.has("conflict") ? "conflict"
      : statuses.has("unknown") ? "needs_confirmation" : "meets_checked");
    expect(result.findings).toHaveLength(all.length);
    expect(new Set(result.findings)).toEqual(new Set(all));
  }));
});
