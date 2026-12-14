import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { paise, parseRupees } from "../src/domain/money.js";

describe("INR in paise", () => {
  it.each([
    ["0", 0], ["0.01", 1], ["1.15", 115], ["001.2", 120], ["1200", 120000],
    ["90071992547409.91", Number.MAX_SAFE_INTEGER],
  ] as const)("parses %s exactly", (input, expected) => {
    expect(parseRupees(input)).toBe(expected);
  });

  it("rejects overflow instead of rounding back into range", () => {
    expect(() => parseRupees("90071992547409.92")).toThrow(RangeError);
  });

  it("rejects malformed input without coercion", () => {
    for (const input of ["", " ", " 1", "1.", ".5", "1.001", "-1", "1e2", "1,000", "₹1", "1\n"]) {
      expect(() => parseRupees(input)).toThrow(TypeError);
    }
    // @ts-expect-error Incoming untyped values still need runtime validation.
    expect(() => parseRupees(1.15)).toThrow(TypeError);
  });

  it("rejects invalid integer amounts", () => {
    for (const value of [-1, 0.01, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => paise(value)).toThrow(RangeError);
    }
  });

  it("round-trips safe integer digits through decimal text", () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }), value => {
      const digits = String(value).padStart(3, "0");
      expect(parseRupees(digits.slice(0, -2) + "." + digits.slice(-2))).toBe(value);
    }));
  });
});
