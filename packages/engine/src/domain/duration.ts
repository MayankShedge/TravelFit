import { nonNegativeInteger } from "./integer.js";

declare const minutesBrand: unique symbol;
export type Minutes = number & { readonly [minutesBrand]: true };

export function minutes(value: number): Minutes {
  return nonNegativeInteger(value, "Minutes") as Minutes;
}
