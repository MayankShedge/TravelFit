import { describe, expect, it } from "vitest";
import { evaluateBudget, paise, parseRupees, span, type Expense } from "../src/index.js";

function fee(min: string, max = min): Expense {
  return {
    path: "stops[0].fee",
    cost: { kind: "verified", value: span(parseRupees(min), parseRupees(max)), refs: ["A-fee"] },
  };
}

const missing: Expense = { path: "legs[4].costPaise", cost: { kind: "unknown", refs: [] } };
const capPaise = parseRupees("1000");

describe("budget in integer paise", () => {
  it.each([
    ["900", "900", false, "meets_checked"],
    ["1000", "1000", false, "meets_checked"],
    ["1000.01", "1000.01", false, "conflict"],
    ["900", "1100", false, "needs_confirmation"],
    ["900", "900", true, "needs_confirmation"],
    ["1100", "1100", true, "conflict"],
    ["0", "0", false, "meets_checked"],
    ["900", "1000", false, "meets_checked"],
    ["1000", "1000.01", false, "needs_confirmation"],
    ["1000", "1000", true, "needs_confirmation"],
  ] as const)("₹%s–%s, missing fare %s → %s", (min, max, gap, verdict) => {
    const expenses = gap ? [fee(min, max), missing] : [fee(min, max)];
    const result = evaluateBudget({ capPaise, expenses, collectionComplete: true });
    expect(result.verdict).toBe(verdict);
    expect(result.knownCostPaise).toEqual([parseRupees(min), parseRupees(max)]);
    expect(result.costComplete).toBe(!gap);
  });

  it("requires explicit evidence even for a free trip", () => {
    const check = (expenses: Expense[]) =>
      evaluateBudget({ capPaise: paise(0), expenses, collectionComplete: true });
    for (const expenses of [[], [missing]]) {
      expect(check(expenses)).toMatchObject({
        verdict: "needs_confirmation", costComplete: false, knownExpenseCount: 0,
      });
    }
    expect(check([fee("0")])).toMatchObject({
      verdict: "meets_checked", costComplete: true, knownExpenseCount: 1, knownCostPaise: [0, 0],
    });
  });

  it("keeps an omitted item visible even when the supplied items all have values", () => {
    const result = evaluateBudget({ capPaise, expenses: [fee("900")], collectionComplete: false });
    expect(result).toMatchObject({
      costComplete: false, verdict: "needs_confirmation",
      findings: [{ code: "INCOMPLETE_EXPENSES", status: "unknown" }],
    });
  });
});

describe("budget evidence and explanations", () => {
  it("retains citations on a verified pass with no issues", () => {
    const result = evaluateBudget({ capPaise, collectionComplete: true, expenses: [fee("250")] });
    expect(result).toMatchObject({ verdict: "meets_checked", findings: [], knownCostRefs: ["A-fee"] });
    expect(Object.isFrozen(result.knownCostRefs)).toBe(true);
  });

  it("replays the synthetic four-stop subtotal and retains the missing return fare", () => {
    const admissions = ["A", "B", "C", "D"].map((id, i): Expense => ({
      path: `stops[${i}].fee`,
      cost: { kind: "verified", value: span(paise(25000), paise(25000)), refs: [id + "-fee"] },
    }));
    const paths = ["legs[0].costPaise", "legs[1].costPaise", "legs[2].costPaise", "legs[3].costPaise", "extrasPaise"];
    const supplied = paths.map((path): Expense => ({
      path,
      cost: { kind: "traveller", value: span(paise(5000), paise(5000)), refs: [] },
    }));
    const result = evaluateBudget({
      capPaise: parseRupees("1200"), collectionComplete: true,
      expenses: [...admissions, ...supplied, missing],
    });
    expect(result).toMatchObject({
      verdict: "conflict", knownCostPaise: [125000, 125000], costComplete: false, knownExpenseCount: 9,
    });
    expect(result.findings.slice(-2)).toMatchObject([
      { code: "COST_UNRESOLVED", path: missing.path, evidenceKind: "unknown" },
      { code: "OVER_CAP", status: "conflict", path: "capPaise",
        reason: "Known minimum exceeds cap by 5000 paise",
        refs: ["A-fee", "B-fee", "C-fee", "D-fee", ...paths] },
    ]);
  });

  it("adds both endpoints and labels assumptions even on a conditional pass", () => {
    const expenses: Expense[] = [
      { path: "fare", cost: { kind: "estimate", value: span(paise(100), paise(150)), refs: ["fare-1"] } },
      { path: "extras", cost: { kind: "traveller", value: span(paise(50), paise(70)), refs: [] } },
    ];
    const input = { capPaise: paise(220), expenses, collectionComplete: true };
    expect(evaluateBudget(input)).toMatchObject({
      verdict: "meets_checked", costComplete: true, knownCostPaise: [150, 220],
      findings: [
        { status: "advisory", evidenceKind: "estimate", path: "fare", refs: ["fare-1"] },
        { status: "advisory", evidenceKind: "traveller", path: "extras" },
      ],
    });
    const tighter = evaluateBudget({ ...input, capPaise: paise(219) });
    expect(tighter.findings.at(-1)).toMatchObject({
      code: "COST_RANGE", status: "unknown", reason: "Known maximum exceeds cap by 1 paise",
      refs: ["fare-1", "extras"],
    });
  });

  it.each(["expired", "conflict", "reported", "unknown"] as const)(
    "does not price %s evidence or share mutable references", kind => {
      const refs = ["claim-a", "claim-b"];
      const expenses: Expense[] = [{ path: "entry", cost: { kind, refs } }, fee("900")];
      const result = evaluateBudget({ capPaise, expenses, collectionComplete: true });
      refs.push("later-edit");
      expect(result).toMatchObject({
        verdict: "needs_confirmation", knownCostPaise: [90000, 90000], costComplete: false,
        findings: [{ status: "unknown", evidenceKind: kind, path: "entry", refs: ["claim-a", "claim-b"] }],
      });
      for (const part of [result, result.knownCostPaise, result.findings, result.findings[0], result.findings[0]?.refs]) {
        expect(Object.isFrozen(part)).toBe(true);
      }
    },
  );

  it("counts repeated charges separately even when they share a citation", () => {
    const result = evaluateBudget({
      capPaise, collectionComplete: false, expenses: [fee("600"), { ...fee("600"), path: "stops[1].fee" }],
    });
    expect(result).toMatchObject({ verdict: "conflict", knownCostPaise: [120000, 120000], costComplete: false });
    expect(result.findings.at(-1)).toMatchObject({ code: "OVER_CAP", refs: ["A-fee"] });
  });
});

describe("runtime budget safeguards", () => {
  it("accepts the largest safe subtotal and rejects either bound overflowing", () => {
    const capPaise = paise(Number.MAX_SAFE_INTEGER);
    const check = (...expenses: Expense[]) => evaluateBudget({ capPaise, expenses, collectionComplete: true });
    const full = fee("90071992547409.91");
    expect(check(full, fee("0")).verdict).toBe("meets_checked");
    expect(() => check(full, fee("0.01"))).toThrow(RangeError);
    expect(() => check(full, fee("0", "0.01"))).toThrow(RangeError);
  });

  it("rejects malformed untyped inputs before they can create a verdict", () => {
    const valid = { capPaise, expenses: [fee("1")], collectionComplete: true };
    const cost = { kind: "verified", value: [1, 2], refs: [] };
    const invalid = [
      null, { ...valid, capPaise: -1 }, { ...valid, capPaise: "0" },
      { ...valid, expenses: null }, { ...valid, collectionComplete: "false" },
      { capPaise, expenses: [] }, { ...valid, expenses: [null] },
      { ...valid, expenses: [{ path: "", cost }] },
      ...[null, {}, { ...cost, kind: "unknown" }, { ...cost, kind: "invalid" },
        { ...cost, refs: "id" }, { ...cost, refs: [null] }, { ...cost, refs: [" "] },
        ...[null, [0], [0, 1, 2], [2, 1], [-1, 1], ["0", 1], [0, 0.5], [0, Infinity]]
          .map(value => ({ ...cost, value })),
      ].map(cost => ({ ...valid, expenses: [{ path: "fee", cost }] })),
    ];
    for (const input of invalid) {
      // @ts-expect-error Simulate a caller without TypeScript's guarantees.
      expect(() => evaluateBudget(input)).toThrow();
    }
  });
});
