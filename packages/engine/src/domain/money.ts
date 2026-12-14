import { nonNegativeInteger } from "./integer.js";

declare const paiseBrand: unique symbol;
export type Paise = number & { readonly [paiseBrand]: true };

export function paise(value: number): Paise {
  return nonNegativeInteger(value, "Paise") as Paise;
}

export function parseRupees(text: string): Paise {
  // Construct integer digits directly. Never multiply a decimal Number by 100.
  if (typeof text !== "string" || !/^[0-9]+(?:\.[0-9]{1,2})?$/.test(text)) {
    throw new TypeError("Expected rupee digits with up to two decimal places");
  }
  const [whole, fraction = ""] = text.split(".");
  return paise(Number(whole + fraction.padEnd(2, "0")));
}
