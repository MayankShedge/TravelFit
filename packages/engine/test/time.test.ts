import { expect, it } from "vitest";
import { addMinutes, epochMinute, minutes, span } from "../src/index.js";

it("advances an instant across multiple days without clock wrapping", () => {
  expect(addMinutes(epochMinute(1439), minutes(1442))).toBe(2881);
  expect(addMinutes(epochMinute(0), minutes(0))).toBe(0);
});

it("checks the operands and result of timestamp arithmetic", () => {
  const last = epochMinute(Number.MAX_SAFE_INTEGER);
  expect(addMinutes(last, minutes(0))).toBe(last);
  expect(() => addMinutes(last, minutes(1))).toThrow(RangeError);
  for (const value of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() => epochMinute(value)).toThrow(RangeError);
  }
  // @ts-expect-error A forged negative duration could otherwise yield a valid instant.
  expect(() => addMinutes(epochMinute(10), -1)).toThrow(RangeError);
});

function checkUnits() {
  // @ts-expect-error An instant is not an elapsed duration.
  addMinutes(epochMinute(20), epochMinute(5));
  // @ts-expect-error Mixing units must not infer a union.
  span(epochMinute(0), minutes(1));
}
