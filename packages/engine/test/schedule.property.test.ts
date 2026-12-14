import fc from "fast-check";
import { expect, it } from "vitest";
import {
  epochMinute as at, evaluateSchedule, minutes, span, type ScheduleInput,
} from "../src/index.js";

// Fixed order and windows, non-negative elapsed time, no rerouting or skipped visits.
// Small synthetic bounds keep every sum safe. Increasing both endpoints preserves order.
const small = fc.integer({ min: 0, max: 60 });
const elapsed = (min: number, max: number) => ({
  kind: "verified", refs: ["fixture"], value: span(minutes(min), minutes(max)),
} as const);
const leg = fc.tuple(small, small).map(([min, width]) => ({ duration: elapsed(min, min + width) }));
const stop = fc.record({
  start: fc.integer({ min: 1, max: 500 }).map(at),
  duration: fc.tuple(small, small).map(([min, width]) => elapsed(min + 1, min + 1 + width)),
  breakAfter: small.map(minutes),
  hours: small.map(open => ({
    kind: "verified", refs: ["hours"],
    value: { closed: false, open: at(open), close: at(1000), ticketCutoff: null, lastEntry: null },
  } as const)),
});
const schedule = fc.array(fc.record({ stop, leg }), { minLength: 1, maxLength: 6 }).chain(items =>
  fc.record({
    depart: fc.constant(at(0)),
    deadline: fc.integer({ min: 1, max: 1200 }).map(at),
    stops: fc.constant(items.map(item => item.stop)),
    legs: leg.map(home => [...items.map(item => item.leg), home]),
  }),
);

it("replays identical schedules", () => {
  fc.assert(fc.property(schedule, input => {
    const copy = structuredClone(input);
    expect(evaluateSchedule(input)).toEqual(evaluateSchedule(copy));
  }));
});

it("leaves the draft untouched", () => {
  fc.assert(fc.property(schedule, input => {
    const before = structuredClone(input);
    evaluateSchedule(input);
    expect(input).toEqual(before);
  }));
});

function knownReturn(input: ScheduleInput) {
  const result = evaluateSchedule(input);
  if (!result.returnAt) throw new Error("All durations supplied, expected a return range");
  return result.returnAt;
}

for (const field of ["legs", "stops"] as const) {
  it(`longer durations in ${field} cannot advance either return bound`, () => {
    fc.assert(fc.property(schedule, fc.nat(), small, (input, seed, increase) => {
      const index = seed % input[field].length;
      const changed = input[field].map((item, i) => {
        const [min, max] = item.duration.value;
        return i === index ? { ...item, duration: elapsed(min + increase, max + increase) } : item;
      });
      const before = knownReturn(input);
      const after = knownReturn({ ...input, [field]: changed });
      expect(after[0]).toBeGreaterThanOrEqual(before[0]);
      expect(after[1]).toBeGreaterThanOrEqual(before[1]);
    }));
  });
}

it("orders every arrival, start, completion and return range", () => {
  fc.assert(fc.property(schedule, input => {
    const result = evaluateSchedule(input);
    const ranges = result.stops.flatMap(s => [s.arrival, s.start, s.completion]);
    for (const range of [...ranges, result.returnAt]) {
      if (!range) throw new Error("Unexpected missing range");
      expect(range[0]).toBeLessThanOrEqual(range[1]);
    }
  }));
});

it("a missing visit or journey duration blocks a confirmed return", () => {
  fc.assert(fc.property(schedule, fc.constantFrom("legs", "stops"), fc.nat(), (input, field, seed) => {
    const index = seed % input[field].length;
    const changed = input[field].map((item, i) =>
      i === index ? { ...item, duration: { kind: "unknown", refs: [] } } : item);
    const result = evaluateSchedule({ ...input, [field]: changed });
    expect(result.returnAt).toBeNull();
    expect(result.verdict).not.toBe("meets_checked");
    expect(result.findings.some(f => f.code === "RETURN_UNKNOWN")).toBe(true);
  }));
});

it("relaxing the deadline cannot worsen its finding or change the projection", () => {
  fc.assert(fc.property(schedule, small, (input, extra) => {
    const before = evaluateSchedule(input);
    const after = evaluateSchedule({ ...input, deadline: at(input.deadline + extra) });
    expect(after.returnAt).toEqual(before.returnAt);
    const severity = (result: typeof before) => {
      const status = result.findings.find(f => f.path === "deadline")?.status;
      return status === "conflict" ? 2 : status === "unknown" ? 1 : 0;
    };
    expect(severity(after)).toBeLessThanOrEqual(severity(before));
  }));
});
