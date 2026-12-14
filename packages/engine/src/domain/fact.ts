// Only usable evidence carries a value. Unresolved claims retain their references.
export type Fact<T> =
  | { readonly kind: "verified" | "estimate" | "traveller"; readonly value: T; readonly refs: readonly string[] }
  | { readonly kind: "unknown" | "expired" | "conflict" | "reported"; readonly refs: readonly string[] };
