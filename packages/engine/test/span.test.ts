import { expect, it } from "vitest";
import fc from "fast-check";
import { minutes, paise, span, type Fact, type Paise, type Span } from "../src/index.js";

it("keeps exact zero distinct from an unknown fare", () => {
  type Fare = Fact<Span<Paise>>;
  const free: Fare = { kind: "verified", value: span(paise(0), paise(0)), refs: ["fixture"] };
  const missing: Fare = { kind: "unknown", refs: [] };
  expect(free.value).toEqual([0, 0]);
  expect(missing).not.toHaveProperty("value");
});

it("freezes ordered endpoints and allows the safe upper boundary", () => {
  const range = span(minutes(0), minutes(Number.MAX_SAFE_INTEGER));
  expect(Object.isFrozen(range)).toBe(true);
  expect(range[1]).toBe(Number.MAX_SAFE_INTEGER);
});

it("rejects reversed ranges instead of silently sorting", () => {
  expect(() => span(paise(2), paise(1))).toThrow(RangeError);
});

it("validates both endpoints even if untyped callers bypass constructors", () => {
  for (const n of [-1, NaN, Infinity, 1.01, Number.MAX_SAFE_INTEGER + 1, null, "0"]) {
    // @ts-expect-error Simulate invalid JavaScript inputs.
    expect(() => span(n, minutes(5))).toThrow(RangeError);
    // @ts-expect-error Simulate invalid JavaScript inputs.
    expect(() => span(minutes(0), n)).toThrow(RangeError);
  }
});

it("accepts exactly the ordered pairs of valid minutes", () => {
  const natural = fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER });
  fc.assert(fc.property(natural, natural, (a, b) => {
    const create = () => span(minutes(a), minutes(b));
    if (a > b) expect(create).toThrow(RangeError);
    else expect(create()).toEqual([a, b]);
  }));
});

// Compile-time checks only. A missing error fails the typecheck.
function checkUnits() {
  // @ts-expect-error Cannot combine currency and time.
  span(paise(1), minutes(2));
  // @ts-expect-error An unchecked tuple could be reversed.
  const unchecked: Span<Paise> = [paise(2), paise(1)];
}
