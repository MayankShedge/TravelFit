// Brands disappear at runtime. Validate raw input before applying any unit.
export function nonNegativeInteger(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative safe integer`);
  }
  return value === 0 ? 0 : value; // normalize negative zero
}
