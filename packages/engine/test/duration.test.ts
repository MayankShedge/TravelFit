import { expect, it } from "vitest";
import { minutes, type Minutes } from "../src/domain/duration.js";
import { paise } from "../src/domain/money.js";

it("accepts zero, multi-day durations and the safe integer boundary", () => {
  for (const n of [0, 1, 1440, 1441, Number.MAX_SAFE_INTEGER]) {
    expect(minutes(n)).toBe(n);
  }
  expect(minutes(-0)).toBe(0);
});

it("rejects invalid durations and missing data", () => {
  for (const n of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() => minutes(n)).toThrow(RangeError);
  }
  // @ts-expect-error Unknown duration is not zero minutes.
  expect(() => minutes(null)).toThrow(RangeError);
});

// @ts-expect-error A validated amount cannot stand in for a duration.
const wrongUnit: Minutes = paise(10);
