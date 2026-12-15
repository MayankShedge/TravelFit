import { z } from "zod";

export const catalogueId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
export const catalogueQuery = z.strictObject({ version: catalogueId.optional() });
export type CatalogueQuery = z.infer<typeof catalogueQuery>;

const label = z.string().trim().min(1);
// Presence only. A recorded claim may be stale, disputed or merely reported.
const availability = z.enum(["recorded", "unknown", "missing"]);
export type EvidenceAvailability = z.infer<typeof availability>;
const catalogueItem = z.strictObject({
  id: catalogueId, name: label,
  destination: z.strictObject({ id: catalogueId, name: label }),
  zone: z.literal("Asia/Kolkata"),
  entrance: label, entranceId: catalogueId,
  coordinates: z.strictObject({
    longitude: z.number().min(-180).max(180),
    latitude: z.number().min(-90).max(90),
  }).nullable(),
  evidence: z.strictObject({ fee: availability, hours: availability, visitDuration: availability }),
});

export const catalogueResponse = z.strictObject({
  version: catalogueId.nullable(),
  dataset: z.enum(["real", "synthetic"]),
  items: z.array(catalogueItem),
}).refine(({ version, items }) => version !== null || items.length === 0)
  .refine(({ items }) => items.every((item, i) => i === 0 || items[i - 1]!.id < item.id));
export type CatalogueResponse = z.infer<typeof catalogueResponse>;

export const apiError = z.strictObject({
  code: z.enum([
    "MALFORMED_REQUEST", "NOT_FOUND", "BODY_TOO_LARGE", "UNSUPPORTED_MEDIA",
    "INTERNAL_ERROR", "NOT_READY", "REQUEST_TIMEOUT", "INVALID_VERSION",
    "RELEASE_UNAVAILABLE", "RATE_LIMITED", "DATABASE_UNAVAILABLE",
  ]),
  message: label,
  requestId: z.uuid(),
  path: label.optional(),
});
export type ApiError = z.infer<typeof apiError>;
