import { expect, it } from "vitest";
import { auditRequest } from "../src/index.js";
import { example } from "./example.js";

const stop = example.stops[0]!;
const leg = example.legs[0]!;
const valid = (change: object) => auditRequest.safeParse({ ...example, ...change }).success;

it("accepts exact limits, unknown legs and explicit catalogue selection", () => {
  expect(valid({})).toBe(true);
  expect(valid({ capPaise: 100_000_000, extrasPaise: null,
    stops: Array(10).fill({ ...stop, duration: "catalogue", breakAfter: 1440 }),
    legs: Array(11).fill({ duration: null, costPaise: null }) })).toBe(true);
  expect(valid({ capPaise: 0, extrasPaise: [0, 0] })).toBe(true);
});

it("rejects invalid money, ranges, cardinality and unsupported fields", () => {
  for (const change of [{ capPaise: -1 }, { capPaise: 1.01 }, { capPaise: 100000001 },
    { extrasPaise: undefined }, { extrasPaise: [2, 1] }, { extrasPaise: [0, 100000001] },
    { stops: [] }, { stops: Array(11).fill(stop), legs: Array(12).fill(leg) }, { legs: [leg] },
    { version: "x".repeat(65) }, { rulesVersion: "fake" }, { snapshot: {} }, { asOf: "now" }]) {
    expect(valid(change)).toBe(false);
  }
  for (const duration of [null, 0, 1441, 1.5, { kind: "verified" }]) {
    expect(valid({ stops: [{ ...stop, duration }, ...example.stops.slice(1)] })).toBe(false);
  }
  for (const duration of [[1, 0], [0, 1441], [-1, 1], [1.2, 3], undefined]) {
    expect(valid({ legs: [{ ...leg, duration }, ...example.legs.slice(1)] })).toBe(false);
  }
});

it("requires real same-day calendar minutes and the Kolkata offset", () => {
  for (const depart of ["2026-02-30T09:00+05:30", "2026-12-20T09:00Z", "2026-12-20T09:00:00+05:30",
    "2026-12-19T09:00+05:30", "2026-12-20T09:00+04:30"]) expect(valid({ depart })).toBe(false);
  expect(valid({ deadline: example.depart })).toBe(false);
  expect(valid({ zone: "UTC" })).toBe(false);
  expect(valid({ date: "2026-02-30" })).toBe(false);
});
