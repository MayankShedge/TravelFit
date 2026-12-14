import type { Minutes } from "./duration.js";
import { nonNegativeInteger } from "./integer.js";
import type { Paise } from "./money.js";
import type { EpochMinute } from "./time.js";

type Unit = Minutes | Paise | EpochMinute;
declare const ordered: unique symbol;
export type Span<T extends Unit> = readonly [min: T, max: T] & {
  readonly [ordered]: true;
};

// Infer the unit from min only, so max cannot widen it to Minutes | Paise.
export function span<T extends Unit>(min: T, max: NoInfer<T>): Span<T> {
  nonNegativeInteger(min, "Minimum");
  nonNegativeInteger(max, "Maximum");
  if (min > max) {
    throw new RangeError("Minimum cannot exceed maximum");
  }
  return Object.freeze([min, max] as const) as Span<T>;
}
