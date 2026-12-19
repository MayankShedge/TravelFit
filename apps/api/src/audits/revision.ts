import { createHash } from "node:crypto";

// Parsed JSON only. Callers normalize unordered collections before hashing.
export function fingerprint(material: object) {
  const canonical = JSON.stringify(material,
    (_, value) => value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value);
  return createHash("sha256").update(canonical).digest("hex");
}
