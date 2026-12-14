import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { evaluateBudget, paise, span, type BudgetInput, type Expense } from "../src/index.js";

// Bounded generators keep these properties about valid totals. Unit tests cover overflow.
const amount = fc.integer({ min: 0, max: 100_000 }).map(paise);
const priced = fc.record({
  kind: fc.constantFrom("verified", "estimate", "traveller"),
  value: fc.tuple(amount, amount).map(([a, b]) => a <= b ? span(a, b) : span(b, a)),
  refs: fc.constant(["source"]),
});
const unresolved = fc.record({
  kind: fc.constantFrom("unknown", "conflict", "expired", "reported"),
  refs: fc.constant(["pending"]),
});
const budget: fc.Arbitrary<BudgetInput> = fc.record({
  capPaise: fc.integer({ min: 0, max: 500_000 }).map(paise),
  expenses: fc.array(fc.oneof(priced, unresolved), { maxLength: 20 })
    .map(costs => costs.map((cost, i): Expense => ({ path: `items[${i}]`, cost }))),
  collectionComplete: fc.boolean(),
});

describe("budget invariants", () => {
  it("raising the cap cannot create a conflict", () => {
    fc.assert(fc.property(budget, amount, (input, increase) => {
      const before = evaluateBudget(input);
      const after = evaluateBudget({ ...input, capPaise: paise(input.capPaise + increase) });
      if (before.verdict !== "conflict") expect(after.verdict).not.toBe("conflict");
    }));
  });

  it("adding a known expense increases each bound by exactly its contribution", () => {
    fc.assert(fc.property(budget, priced, (input, cost) => {
      const [min, max] = evaluateBudget(input).knownCostPaise;
      const expenses = [...input.expenses, { path: "extra", cost }];
      expect(evaluateBudget({ ...input, expenses }).knownCostPaise)
        .toEqual([min + cost.value[0], max + cost.value[1]]);
    }));
  });

  it("replays identical values independently of object identity", () => {
    fc.assert(fc.property(budget, input => {
      const copy = structuredClone(input);
      expect(evaluateBudget(input)).toEqual(evaluateBudget(copy));
    }));
  });

  it("preserves the original inputs", () => {
    fc.assert(fc.property(budget, input => {
      const before = structuredClone(input);
      evaluateBudget(input);
      expect(input).toEqual(before);
    }));
  });

  it("a missing price blocks a pass and preserves any existing conflict", () => {
    fc.assert(fc.property(budget, unresolved, (input, cost) => {
      const before = evaluateBudget(input);
      const expenses = [{ path: "missing", cost }, ...input.expenses];
      const after = evaluateBudget({ ...input, expenses });
      expect(after.costComplete).toBe(false);
      expect(after.knownCostPaise).toEqual(before.knownCostPaise);
      expect(after.verdict).toBe(before.verdict === "conflict" ? "conflict" : "needs_confirmation");
    }));
  });

  it("keeps the subtotal ordered", () => {
    fc.assert(fc.property(budget, input => {
      const [min, max] = evaluateBudget(input).knownCostPaise;
      expect(min).toBeLessThanOrEqual(max);
    }));
  });
});
