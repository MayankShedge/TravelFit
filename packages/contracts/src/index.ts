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
    "INVALID_EXTRACTION", "EXTRACTION_DISABLED", "EXTRACTION_BUSY", "EXTRACTION_FAILED",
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

const itinerary = {
  date: z.iso.date(), zone: z.literal("Asia/Kolkata"),
  depart: localTime, deadline: localTime, capPaise: money, extrasPaise: range(money).nullable(),
  legs: z.array(leg).min(2).max(11),
};

function validateDay(input: { date: string; depart: string; deadline: string;
  legs: unknown[]; stops: { start: string }[] }, ctx: z.RefinementCtx) {
  function invalid(path: (string | number)[]) {
    ctx.addIssue({ code: "custom", path, message: "Invalid itinerary field" });
  }
  if (input.legs.length !== input.stops.length + 1) invalid(["legs"]);
  if (input.depart.slice(0, 10) !== input.date) invalid(["depart"]);
  if (input.deadline.slice(0, 10) !== input.date || input.deadline <= input.depart) invalid(["deadline"]);
  input.stops.forEach((visit, i) => {
    if (visit.start.slice(0, 10) !== input.date) invalid(["stops", i, "start"]);
  });
}

export const auditRequest = z.strictObject({
  version: catalogueId, ...itinerary, stops: z.array(stop).min(1).max(10),
}).superRefine(validateDay);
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

// Guest fields are explicit. "none" asserts no limit, null leaves that check unresolved.
const limit = z.union([localTime, z.literal("none")]).nullable();
const guestHours = z.union([
  z.strictObject({ closed: z.literal(true) }),
  z.strictObject({
    closed: z.literal(false).nullable(), open: limit, close: limit, ticketCutoff: limit, lastEntry: limit,
  }),
]).nullable();
const guestStop = stop.extend({
  name: z.string().max(100).regex(/^[^\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]+$/u).trim().min(1),
  duration: minutes.min(1).nullable(),
  feePaise: range(money).nullable(),
  hours: guestHours,
});

export const guestAuditRequest = z.strictObject({
  mode: z.literal("guest"), ...itinerary, stops: z.array(guestStop).min(1).max(10),
}).superRefine(validateDay).superRefine(({ date, stops }, ctx) => {
  const ids = new Set<string>();
  stops.forEach(({ id, hours }, i) => {
    function invalid(...path: string[]) {
      ctx.addIssue({ code: "custom", path: ["stops", i, ...path], message: "Invalid guest visit" });
    }
    if (ids.has(id)) invalid("id");
    ids.add(id);
    if (!hours || hours.closed) return;
    for (const key of ["open", "close", "lastEntry", "ticketCutoff"] as const) {
      const time = hours[key];
      if (!time || time === "none") continue;
      if (time.slice(0, 10) !== date) invalid("hours", key);
      if (hours.close && hours.close !== "none" &&
          (time > hours.close || (key === "open" && time === hours.close))) invalid("hours", key);
    }
  });
});
export type GuestAuditRequest = z.infer<typeof guestAuditRequest>;

const guestEvidence = z.array(attribution.extend({
  kind: z.enum(["traveller", "unknown"]), refs: z.array(label).max(0),
}));
export const guestAuditResponse = auditResponse.omit({
  version: true, dataset: true, publishedAt: true, resolverVersion: true, evidence: true,
}).extend({
  mode: z.literal("guest"), inputVersion: z.literal("guest-1"),
  budget: auditResponse.shape.budget.extend({ evidence: guestEvidence }),
  schedule: auditResponse.shape.schedule.extend({ evidence: guestEvidence }),
});
export type GuestAuditResponse = z.infer<typeof guestAuditResponse>;
export * from "./extraction.js";

// Guest repair previews are separate from ordinary audit requests.
const permission = z.strictObject({ id: catalogueId, maxDelayMinutes: z.int().min(0).max(30) });
export const guestRepairRequest = z.strictObject({
  itinerary: guestAuditRequest,
  flexibility: z.array(permission).max(10),
}).superRefine(({ itinerary, flexibility }, ctx) => {
  const remaining = new Set(itinerary.stops.map(s => s.id));
  flexibility.forEach(({ id }, i) => {
    if (!remaining.delete(id)) ctx.addIssue({
      code: "custom", path: ["flexibility", i, "id"], message: "Unknown or repeated visit permission",
    });
  });
});
export type GuestRepairRequest = z.infer<typeof guestRepairRequest>;

const count = z.int().min(0).max(300);
const repairSearch = z.strictObject({
  bounds: z.strictObject({ visits: z.literal(10), delayMinutes: z.literal(30), candidateAudits: z.literal(300) }),
  eligibleVisits: z.int().min(0).max(10), complete: z.literal(true), skippedBoundary: count,
  generated: count, audited: count, accepted: count,
  rejected: z.strictObject({
    target_remains: count, new_violation: count, worsened: count, insufficient_information: count, date_boundary: count,
  }),
}).refine(s => s.generated === s.audited && s.generated + s.skippedBoundary <= s.eligibleVisits * 30 &&
  s.accepted + Object.values(s.rejected).reduce((a,b) => a+b, 0) === s.audited);

const identity = finding.pick({ code: true, path: true });
const repairProposal = z.strictObject({
  change: z.strictObject({
    id: catalogueId, from: localTime, to: localTime, delayMinutes: z.int().min(1).max(30),
  }),
  targets: z.array(identity.extend({ code: z.enum(["OVERLAP","LATE_ARRIVAL","BEFORE_OPEN"]) })).min(1).max(3),
  resolved: z.array(identity).min(1),
  preference: z.literal("minimum_delay_then_visit_order"),
  candidate: guestAuditResponse,
});
const preview = {
  repairVersion: z.literal("repair-1"), revision: z.string().regex(/^guest-v1:[a-f0-9]{64}$/),
  original: guestAuditResponse, search: repairSearch,
};
export const guestRepairResponse = z.discriminatedUnion("outcome", [
  z.strictObject({ ...preview, outcome: z.enum(["no_target","locked","exhausted"]), proposal: z.null() }),
  z.strictObject({ ...preview, outcome: z.enum(["meets_checked","partial_conflict","partial_unknown"]), proposal: repairProposal }),
]).refine(({original, outcome, proposal, search}) => {
  if (!proposal) return search.accepted === 0 && (outcome === "exhausted" ? search.eligibleVisits > 0 : search.eligibleVisits === 0);
  const {change, candidate, targets, resolved} = proposal;
  const stops = original.schedule.stops;
  const index = stops.findIndex(s => s.id === change.id);
  const expected = { meets_checked: "meets_checked", partial_conflict: "conflict", partial_unknown: "needs_confirmation" };
  return search.accepted > 0 && expected[outcome] === candidate.verdict &&
    original.asOf === candidate.asOf && original.rulesVersion === candidate.rulesVersion &&
    original.date === candidate.date && change.to.slice(0,10) === original.date &&
    original.budget.capPaise === candidate.budget.capPaise && original.schedule.deadline === candidate.schedule.deadline &&
    stops[index]?.plannedStart === change.from && Date.parse(change.to)-Date.parse(change.from) === change.delayMinutes*60000 &&
    stops.length === candidate.schedule.stops.length && stops.every((s,i) =>
      candidate.schedule.stops[i]?.id === s.id && candidate.schedule.stops[i]?.plannedStart === (i===index ? change.to : s.plannedStart)) &&
    targets.every(t => t.path === "stops["+index+"].start" && resolved.some(r => r.code===t.code && r.path===t.path)) &&
    resolved.every(r => original.findings.some(f => f.status==="conflict" && f.code===r.code && f.path===r.path)
      && !candidate.findings.some(f => f.code===r.code && f.path===r.path));
}, "Inconsistent guest repair preview");
export type GuestRepairResponse = z.infer<typeof guestRepairResponse>;
