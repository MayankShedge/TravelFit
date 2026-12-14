import { minutes, type Minutes } from "./duration.js";
import { nonNegativeInteger } from "./integer.js";
import { span, type Span } from "./span.js";

declare const epochBrand: unique symbol;
/** Whole minutes since 1970-01-01T00:00Z for trips on or after that instant. */
export type EpochMinute = number & { readonly [epochBrand]: true };

export function epochMinute(value: number): EpochMinute {
  return nonNegativeInteger(value, "Epoch minute") as EpochMinute;
}

export function addMinutes(at: EpochMinute, duration: Minutes): EpochMinute {
  return epochMinute(epochMinute(at) + minutes(duration));
}

export function advance(at: Span<EpochMinute>, by: Span<Minutes>): Span<EpochMinute> {
  return span(addMinutes(at[0], by[0]), addMinutes(at[1], by[1]));
}
