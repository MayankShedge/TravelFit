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
    "RELEASE_UNAVAILABLE", "RATE_LIMITED", "DATABASE_UNAVAILABLE", "INVALID_ITINERARY", "AUDIT_BUSY",
  ]),
  message: label,
  requestId: z.uuid(),
  path: label.optional(),
});
export type ApiError = z.infer<typeof apiError>;

const money = z.int().min(0).max(100_000_000);
const minutes = z.int().min(0).max(1440);
const range = (unit: z.ZodNumber) => z.tuple([unit, unit]).refine(([a, b]) => a <= b);
const localTime = z.iso.datetime({ offset: true, precision: -1 })
  .refine(value => value.endsWith("+05:30") && Date.parse(value) >= 0);
const stop = z.strictObject({
  id: catalogueId, start: localTime, breakAfter: minutes,
  duration: z.union([minutes.min(1), z.literal("catalogue")]),
});
const leg = z.strictObject({
  duration: range(minutes).nullable(), costPaise: range(money).nullable(),
});

export const auditRequest = z.strictObject({
  version: catalogueId, date: z.iso.date(), zone: z.literal("Asia/Kolkata"),
  depart: localTime, deadline: localTime, capPaise: money, extrasPaise: range(money).nullable(),
  stops: z.array(stop).min(1).max(10), legs: z.array(leg).min(2).max(11),
}).superRefine((input, ctx) => {
  function invalid(path: (string | number)[]) {
    ctx.addIssue({ code: "custom", path, message: "Invalid itinerary field" });
  }
  if (input.legs.length !== input.stops.length + 1) invalid(["legs"]);
  if (input.depart.slice(0, 10) !== input.date) invalid(["depart"]);
  if (input.deadline.slice(0, 10) !== input.date || input.deadline <= input.depart) invalid(["deadline"]);
  input.stops.forEach((visit, i) => {
    if (visit.start.slice(0, 10) !== input.date) invalid(["stops", i, "start"]);
  });
});
export type AuditRequest = z.infer<typeof auditRequest>;

const verdict = z.enum(["conflict", "needs_confirmation", "meets_checked"]);
const times = z.tuple([localTime, localTime]).refine(([a, b]) => a <= b).nullable();
const refs = z.array(label);
const attribution = z.strictObject({
  path: label, refs, kind: z.enum(["verified", "estimate", "traveller", "unknown", "expired", "conflict", "reported"]),
});
const finding = z.strictObject({
  overrunPaise: z.int().positive().optional(), lateMinutes: z.int().positive().optional(),
  code: label, status: z.enum(["conflict", "unknown", "advisory"]), path: label, refs, reason: label, action: label,
});
const evidence = z.strictObject({
  id: catalogueId, sourceId: catalogueId, attractionId: catalogueId,
  field: z.enum(["fee", "visit_duration", "hours"]),
  status: z.enum(["verified", "estimate", "reported", "unknown"]),
  checkedAt: z.iso.datetime(), reviewBy: z.iso.datetime(), reason: label,
  valuePaise: range(z.int().nonnegative()).optional(),
  valueMinutes: range(z.int().positive()).optional(),
});
export const auditResponse = z.strictObject({
  version: catalogueId, dataset: z.enum(["real", "synthetic"]), date: z.iso.date(), zone: z.literal("Asia/Kolkata"),
  asOf: z.iso.datetime(), rulesVersion: label, resolverVersion: label, publishedAt: z.iso.datetime(),
  verdict, knownCostPaise: range(z.int().nonnegative()), costComplete: z.boolean(), returnAt: times,
  budget: z.strictObject({ verdict, capPaise: money, evidence: z.array(attribution) }),
  schedule: z.strictObject({
    verdict, deadline: localTime, evidence: z.array(attribution),
    stops: z.array(z.strictObject({
      id: catalogueId, plannedStart: localTime, arrival: times, start: times, completion: times,
    })).min(1).max(10),
  }),
  findings: z.array(finding), evidence: z.array(evidence),
});
export type AuditResponse = z.infer<typeof auditResponse>;
