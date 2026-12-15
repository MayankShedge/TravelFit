import { describe, expect, it } from "vitest";
import {
  epochMinute as at, evaluateSchedule, minutes, span,
  type Fact, type ScheduleInput, type ScheduleStop, type WindowRule,
} from "../src/index.js";

const missing = { kind: "unknown", refs: [] } as const;
const duration = (min: number, max = min) => ({
  kind: "verified", value: span(minutes(min), minutes(max)), refs: ["duration-1"],
} as const);
const leg = (min: number, max = min) => ({ duration: duration(min, max) });
const open = { closed: false, open: at(0), close: at(5000), lastEntry: null, ticketCutoff: null } as const;
const hours = (value: WindowRule): Fact<WindowRule> => ({ kind: "verified", value, refs: ["hours-1"] });
const visit = (start: number, length = 10): ScheduleStop => ({
  start: at(start), duration: duration(length), breakAfter: minutes(0), hours: hours(open),
});
const base: ScheduleInput = {
  depart: at(10), deadline: at(40), stops: [visit(20)], legs: [leg(10), leg(10)],
};
const run = (changes: Partial<ScheduleInput> = {}) => evaluateSchedule({ ...base, ...changes });

describe("fixed-order projection", () => {
  it.each([
    [0, 0, 20, 20, "meets_checked"],
    [5, 10, 20, 20, "meets_checked"],
    [10, 10, 20, 20, "meets_checked"],
    [5, 15, 20, 25, "needs_confirmation"],
    [11, 15, 21, 25, "conflict"],
  ] as const)("travels %i–%i min and waits only as needed", (min, max, low, high, verdict) => {
    const result = run({ legs: [leg(min, max), leg(0)] });
    expect(result.verdict).toBe(verdict);
    expect(result.stops[0]).toEqual({
      plannedStart: 20, arrival: [10 + min, 10 + max], start: [low, high], completion: [low + 10, high + 10],
    });
    expect(result.findings.some(f => f.code === "LATE_ARRIVAL")).toBe(max > 10);
  });

  it("propagates delays, breaks and ranged visits until slack absorbs the delay", () => {
    const result = run({
      stops: [{ ...visit(20), duration: duration(10, 15), breakAfter: minutes(5) }, visit(40), visit(80)],
      legs: [leg(15), leg(5), leg(10), leg(0)], deadline: at(90),
    });
    expect(result.stops.map(s => s.start)).toEqual([[25, 25], [45, 50], [80, 80]]);
    expect(result.stops.map(s => s.plannedStart)).toEqual([20, 40, 80]);
    expect(result.returnAt).toEqual([90, 90]);
    expect(result.verdict).toBe("conflict");
  });

  it("keeps planned overlaps and closure conflicts after an unknown outbound leg", () => {
    const result = run({
      stops: [visit(20), { ...visit(25), hours: hours({ closed: true }) }],
      legs: [{ duration: missing }, leg(0), leg(0)],
    });
    expect(result.stops[1]).toEqual({ plannedStart: 25, arrival: null, start: null, completion: null });
    expect(result.returnAt).toBeNull();
    expect(result.verdict).toBe("conflict");
    expect(result.findings.map(f => f.code)).toEqual(expect.arrayContaining(["OVERLAP", "CLOSED", "RETURN_UNKNOWN"]));
  });

  it("distinguishes possible overlap from definite overlap", () => {
    const result = run({
      stops: [{ ...visit(20), duration: duration(8, 12) }, visit(30)],
      legs: [leg(10), leg(0), leg(0)], deadline: at(60),
    });
    expect(result.findings).toContainEqual(expect.objectContaining({ code: "OVERLAP", status: "unknown" }));
    expect(result.verdict).toBe("needs_confirmation");
  });

  it("preserves the known start when visit duration is missing", () => {
    const result = run({ stops: [{ ...visit(20), duration: missing }] });
    expect(result.stops[0]).toMatchObject({ start: [20, 20], completion: null });
    expect(result.returnAt).toBeNull();
    expect(result.verdict).toBe("needs_confirmation");
    expect(result.findings.at(-1)?.refs).toEqual(["stops[0].duration"]);
  });

  it("proves simultaneous visits overlap without predicting a missing visit length", () => {
    const result = run({
      stops: [{ ...visit(20), duration: missing }, visit(20)],
      legs: [leg(10), leg(0), leg(0)],
    });
    expect(result.findings).toContainEqual(expect.objectContaining({ code: "OVERLAP", status: "conflict" }));
    expect(result.stops[0]?.completion).toBeNull();
    expect(result.returnAt).toBeNull();
  });

  it("does not infer a zero journey or lose an independently provable overrun", () => {
    const legs = [leg(0), { duration: missing }];
    expect(run({ legs })).toMatchObject({ returnAt: null, verdict: "needs_confirmation" });
    const late = run({ legs, deadline: at(29) });
    expect(late.verdict).toBe("conflict");
    expect(late.findings.map(f => f.code)).toContain("RETURN_LATE");
  });

  it("projects through midnight and a second day without wrapping", () => {
    const result = run({
      depart: at(1435), deadline: at(2900), stops: [visit(1445), visit(2880)],
      legs: [leg(10), leg(15), leg(10)],
    });
    expect(result).toMatchObject({ verdict: "meets_checked", returnAt: [2900, 2900] });
  });
});

describe("return deadline", () => {
  it.each([
    [1, 9, "meets_checked"], [10, 10, "meets_checked"],
    [10, 11, "needs_confirmation"], [11, 12, "conflict"],
  ] as const)("return leg %i–%i min gives %s", (min, max, verdict) => {
    const result = run({ legs: [leg(10), leg(min, max)] });
    expect(result).toMatchObject({ verdict, returnAt: [30 + min, 30 + max] });
  });

  it("replays the synthetic 20 Dec 2026 four-stop case in Asia/Kolkata", () => {
    // Explicit fixture offset. No local timezone or system clock.
    const nine = Date.parse("2026-12-20T09:00:00+05:30") / 60000;
    const window = hours({ ...open, open: at(nine), close: at(nine + 540) });
    const result = run({
      depart: at(nine), deadline: at(nine + 300),
      stops: [30, 90, 150, 210].map(offset => ({ ...visit(nine + offset, 45), hours: window })),
      legs: [leg(30), leg(15), leg(15), leg(15), leg(40, 60)],
    });
    expect(result).toMatchObject({
      verdict: "needs_confirmation", returnAt: [nine + 295, nine + 315],
      findings: [{ code: "RETURN_RANGE", status: "unknown", reason: "Return may be 15 min late" }],
    });
  });
});

describe("normalized hours and evidence", () => {
  it("waits for opening while preserving each submitted and operational conflict", () => {
    const rule = { ...open, open: at(25), close: at(32), lastEntry: at(26), ticketCutoff: at(25) };
    const result = run({ stops: [{ ...visit(20), hours: hours(rule) }], legs: [leg(14, 17), leg(0)] });
    expect(result.stops[0]).toMatchObject({ plannedStart: 20, start: [25, 27], completion: [35, 37] });
    expect(result.findings.map(f => [f.code, f.status])).toEqual([
      ["LATE_ARRIVAL", "conflict"], ["BEFORE_OPEN", "conflict"],
      ["TICKET_CUTOFF", "unknown"], ["LAST_ENTRY", "unknown"], ["AFTER_CLOSE", "conflict"],
    ]);
  });

  it("accepts equality at entry, ticket and closing limits", () => {
    const rule = { ...open, close: at(30), lastEntry: at(20), ticketCutoff: at(20) };
    expect(run({ stops: [{ ...visit(20), hours: hours(rule) }] }).verdict).toBe("meets_checked");
  });

  it("identifies a missed ticket cutoff even with no usable duration", () => {
    const rule = { ...open, ticketCutoff: at(15) };
    const result = run({ stops: [{ ...visit(20), duration: missing, hours: hours(rule) }] });
    expect(result.findings).toContainEqual(expect.objectContaining({
      code: "TICKET_CUTOFF", status: "conflict", refs: ["hours-1"],
    }));
  });

  it.each(["conflict", "reported", "unknown", "expired"] as const)("flags %s hours", kind => {
    const result = run({ stops: [{ ...visit(20), hours: { kind, refs: ["a", "b"] } }] });
    expect(result.verdict).toBe("needs_confirmation");
    expect(result.evidence).toContainEqual({ path: "stops[0].hours", kind, refs: ["a", "b"] });
  });

  it("retains assumptions and freezes projections and detached evidence", () => {
    const refs = ["estimate-1"];
    const result = run({ legs: [
      { duration: { ...duration(10), kind: "traveller" } },
      { duration: { ...duration(5, 10), kind: "estimate", refs } },
    ] });
    refs.push("later-edit");
    expect(result.verdict).toBe("meets_checked");
    expect(result.evidence.at(-1)).toMatchObject({ kind: "estimate", refs: ["estimate-1"] });
    expect(result.findings.map(f => f.status)).toEqual(["advisory", "advisory"]);
    for (const value of [result, result.returnAt, result.stops, result.stops[0], result.stops[0]?.arrival,
      result.evidence, result.evidence.at(-1)?.refs, result.findings, result.findings[0], result.findings[0]?.refs]) {
      expect(Object.isFrozen(value)).toBe(true);
    }
  });
});

describe("invalid schedules", () => {
  it("rejects overflow in the upper arrival bound", () => {
    const deadline = at(Number.MAX_SAFE_INTEGER);
    expect(() => run({ depart: at(deadline - 5), deadline, legs: [leg(1, 6), leg(0)] })).toThrow(RangeError);
  });

  it("rejects missing stops, wrong leg counts and invalid fields even after a gap", () => {
    const bad = [
      { stops: [] }, { legs: [leg(1)] }, { legs: [leg(1), leg(2), leg(3)] },
      { depart: 40 }, { deadline: 1.1 }, { legs: [{ duration: missing }, null] },
      { legs: [{ duration: missing }, { duration: { ...duration(1), value: [5, 2] } }] },
      ...[{ start: NaN }, { breakAfter: -1 }, { duration: duration(0) },
        { duration: { ...duration(1), value: [1] } }, { duration: { ...duration(1), refs: [1] } },
        { duration: { ...missing, value: [1, 1] } }, { duration: { ...missing, kind: "other" } },
        { hours: hours({ ...open, close: at(0) }) }, { hours: { kind: "verified", value: {}, refs: [] } },
      ].map(change => ({ stops: [{ ...visit(20), ...change }] })),
    ];
    for (const change of bad) {
      // @ts-expect-error Simulate malformed runtime data.
      expect(() => run(change)).toThrow();
    }
  });
});

describe("independent operating limits", () => {
  const fields = {
    kind: "fields", closed: missing, open: missing, lastEntry: missing,
    close: { kind: "traveller", value: at(29), refs: [] },
    ticketCutoff: { kind: "traveller", value: "none", refs: [] },
  } as const;

  it("keeps a proven closing violation alongside unknown closure and admission", () => {
    const result = run({ stops: [{ ...visit(20), hours: fields }] });
    expect(result.findings).toContainEqual(expect.objectContaining({
      code: "AFTER_CLOSE", lateMinutes: 1, refs: ["stops[0].hours.close"],
    }));
    expect(result.findings.filter(f => f.code === "UNRESOLVED").map(f => f.path)).toEqual([
      "stops[0].hours.closed", "stops[0].hours.open", "stops[0].hours.lastEntry",
    ]);
  });

  it("validates numeric limits even when supplied outside the API", () => {
    expect(() => run({ stops: [{ ...visit(20), hours: { ...fields, open: fields.close } }] })).toThrow(RangeError);
  });
});
