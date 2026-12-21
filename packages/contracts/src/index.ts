import { multiDayItinerary, multiDayAuditResponse, type MultiDayItinerary } from "./multi-day.js";
import { z } from "zod";
import { catalogueId, connection, guestStop, leg, localTime, money, range, stop, times } from "./itinerary-fields.js";
export { catalogueId } from "./itinerary-fields.js";
export * from "./auth.js";
export * from "./trips.js";
export { multiDayItinerary, multiDayAuditResponse, type MultiDayItinerary, type MultiDayAuditResponse } from "./multi-day.js";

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
    "INVALID_CREDENTIALS", "AUTH_FORBIDDEN", "AUTH_BUSY",
    "SESSION_REQUIRED", "TRIP_LIMIT", "TRIP_CONFLICT", "TRIP_VERSION", "TRIP_TOO_LARGE",
  ]),
  message: label,
  requestId: z.uuid(),
  path: label.optional(),
});
export type ApiError = z.infer<typeof apiError>;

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

// Optimization adds applicability to the original ordered legs. Anchors cannot be guest IDs.
const departures = times.unwrap();
const directed = connection.extend({ departures, ...leg.shape });
const preference = z.strictObject({ id: catalogueId, priority: z.int().min(1).max(100) });

export const guestOptimizationRequest = z.strictObject({
  itinerary: guestAuditRequest.refine(t => t.stops.length <= 8),
  optional: z.array(preference).max(7),
  originalDepartures: z.array(departures).min(2).max(9),
  alternatives: z.array(directed).max(28),
}).superRefine(({itinerary, optional, originalDepartures, alternatives}, ctx) => {
  const ids = itinerary.stops.map(s => s.id);
  const mandatory = new Set(ids);
  function invalid(path: (string|number)[], message: string) {
    ctx.addIssue({ code: "custom", path, message });
  }
  optional.forEach(({id}, i) => {
    if (!mandatory.delete(id)) invalid(["optional",i,"id"], "Unknown or repeated occurrence");
  });
  if (!mandatory.size) invalid(["optional"], "Keep at least one mandatory visit");
  const sameDay = (window: string[]) => window.every(t => t.slice(0,10) === itinerary.date);
  if (originalDepartures.length !== itinerary.legs.length || !originalDepartures.every(sameDay)) {
    invalid(["originalDepartures"], "Supply one dated departure interval per original journey");
  }
  const path = ["@origin", ...ids, "@return"];
  const seen = new Set<string>();
  alternatives.forEach(({from,to,departures}, i) => {
    const a = path.indexOf(from), b = path.indexOf(to);
    const key = from + ">" + to;
    // A shortcut must skip at least one visit and may skip only optional visits.
    if (a < 0 || b <= a+1 || path.slice(a+1,b).some(id => mandatory.has(id)) || seen.has(key)) {
      invalid(["alternatives",i], "Expected a unique forward shortcut across optional visits");
    }
    seen.add(key);
    if (!sameDay(departures)) invalid(["alternatives",i,"departures"], "Expected travel-day interval");
  });
});
export type GuestOptimizationRequest = z.infer<typeof guestOptimizationRequest>;

type Shortcut = GuestOptimizationRequest["alternatives"][number];
export type JourneyCoverage = Readonly<z.infer<typeof connection> & { skippedCount: number } & (
  | { status: "missing" }
  | (Pick<Shortcut, "departures"> & (
    | { status: "incomplete"; duration: Shortcut["duration"]; costPaise: Shortcut["costPaise"] }
    | { status: "supplied"; duration: NonNullable<Shortcut["duration"]>; costPaise: NonNullable<Shortcut["costPaise"]> }
  ))
)>;

// Structural coverage only. The optimizer checks actual departure intervals after audit.
// Each shortcut has a witness: omit exactly the intervening optional occurrences.
export function journeyCoverage(raw: unknown): readonly JourneyCoverage[] {
  const { itinerary, optional, alternatives } = guestOptimizationRequest.parse(raw);
  const path = ["@origin", ...itinerary.stops.map(stop => stop.id), "@return"];
  const removable = new Set(optional.map(item => item.id));
  // The occurrence ID grammar excludes ">" and the two reserved anchors.
  const evidence = new Map(alternatives.map(item => [item.from + ">" + item.to, item]));
  const result: JourneyCoverage[] = [];
  for (let i = 0; i + 2 < path.length; i++) {
    const from = path[i]!;
    for (let j = i + 2; j < path.length; j++) {
      // A mandatory destination is allowed, but nothing may jump over it.
      if (!removable.has(path[j - 1]!)) break;
      const to = path[j]!;
      const pair = { from, to, skippedCount: j - i - 1 };
      const item = evidence.get(from + ">" + to);
      if (!item) {
        result.push({ ...pair, status: "missing" });
        continue;
      }
      const { departures, duration, costPaise } = item;
      if (duration === null || costPaise === null) {
        result.push({ ...pair, status: "incomplete", departures, duration, costPaise });
      } else {
        result.push({ ...pair, status: "supplied", departures, duration, costPaise });
      }
    }
  }
  return result;
}

const subsetCount = z.int().min(0).max(128);
const optimizationSearch = z.strictObject({
  nodeLimit: z.literal(255), visited: z.int().min(1).max(255),
  theoretical: subsetCount, generated: subsetCount, audits: subsetCount,
  prunedSubsets: subsetCount, unvisitedSubsets: subsetCount,
  feasible: subsetCount, infeasible: subsetCount, missing: subsetCount, invalid: subsetCount,
  uncertain: subsetCount, applicabilityUncertain: subsetCount,
  complete: z.boolean(), evidenceLimited: z.boolean(),
}).refine(s => s.theoretical === s.generated+s.prunedSubsets+s.unvisitedSubsets &&
  s.generated === s.audits+s.missing && s.audits === s.feasible+s.infeasible+s.invalid+s.uncertain &&
  s.applicabilityUncertain <= s.uncertain && s.complete === (s.unvisitedSubsets===0) &&
  s.evidenceLimited === (s.missing+s.uncertain>0) && s.visited <= 2*s.theoretical-1 && s.generated <= s.visited);

const occurrenceList = z.array(catalogueId).min(1).max(8);
const journeySource = z.enum(["original","alternative"]);
const recommendation = z.strictObject({
  selected: occurrenceList, omitted: z.array(catalogueId).max(7),
  journeys: z.array(directed.extend({
    source: journeySource,
    duration: leg.shape.duration.unwrap(), costPaise: leg.shape.costPaise.unwrap(),
  })).min(2).max(9),
  priority: z.int().min(0).max(700), upperCostPaise: money, upperReturn: localTime,
  audit: guestAuditResponse,
});
const optimizationPreview = {
  optimizationVersion: z.literal("ordered-1"), revision: z.string().regex(/^optimization-v1:[a-f0-9]{64}$/),
  suppliedUnknown: z.array(connection.extend({
    source: journeySource, durationUnknown:z.boolean(), costUnknown:z.boolean(),
  }).refine(j=>j.durationUnknown || j.costUnknown)).max(37),
  mandatory: occurrenceList, search: optimizationSearch, encounteredMissing: z.array(connection).max(28),
};
export const guestOptimizationResponse = z.discriminatedUnion("status", [
  z.strictObject({...optimizationPreview, status:z.enum(["proven_optimum","best_known"]), recommendation}),
  z.strictObject({...optimizationPreview, status:z.enum(["none_found","proven_infeasible"]), recommendation:z.null()}),
]).refine(({mandatory,encounteredMissing,search:s,recommendation:r,status}) => {
  if (new Set(mandatory).size !== mandatory.length || s.theoretical > 2**(8-mandatory.length) ||
      !Number.isInteger(Math.log2(s.theoretical)) ||
      (s.missing>0) !== (encounteredMissing.length>0) ||
      new Set(encounteredMissing.map(e=>e.from+">"+e.to)).size !== encounteredMissing.length ||
      (!!r !== (s.feasible>0)) ||
      (status.startsWith("proven_") !== (s.complete && !s.evidenceLimited && !s.invalid))) return false;
  if (!r) return true;
  const {selected,omitted,journeys,audit} = r;
  const path = ["@origin",...selected,"@return"];
  const retained = selected.length-mandatory.length;
  return new Set([...selected,...omitted]).size === selected.length+omitted.length &&
    mandatory.every((id,i) => selected.includes(id) && (!i || selected.indexOf(mandatory[i-1]!) < selected.indexOf(id))) &&
    s.theoretical === 2**(retained+omitted.length) && r.priority >= retained && r.priority <= retained*100 &&
    journeys.length === selected.length+1 && journeys.every((j,i) =>
      j.from === path[i] && j.to === path[i+1] && j.departures.every(t=>t.slice(0,10)===audit.date)) &&
    audit.schedule.stops.length === selected.length && audit.schedule.stops.every((v,i)=>v.id===selected[i]) &&
    audit.verdict === "meets_checked" && audit.costComplete && audit.knownCostPaise[1] === r.upperCostPaise &&
    audit.returnAt?.[1] === r.upperReturn;
}, "Inconsistent optimization preview");
export type GuestOptimizationResponse = z.infer<typeof guestOptimizationResponse>;
export * from "./references.js";

// Fixed slots are identified by their original occurrence. A grant is directional.
const grant = z.tuple([catalogueId,catalogueId]);
export type Movement = z.infer<typeof grant>;

// A prefix needs only its used set and last occurrence to enumerate possible next edges.
// Record a connection only when its suffix can also be completed.
export function sequenceConnections(ids:string[], permissions:Movement[]) {
  if (!ids.length || ids.length>8 || permissions.length>56) throw new RangeError("Unsupported sequence size");
  const grants=new Set(permissions.map(([id,slot])=>id+">"+slot));
  const path=["@origin",...ids,"@return"];
  const original=new Set(path.slice(1).map((to,i)=>path[i]+">"+to));
  const edges=new Map<string,{from:string;to:string}>();
  function record(from:string,to:string) {
    const key=from+">"+to;
    if (!original.has(key)) edges.set(key,{from,to});
  }
  visitConnections(ids,grants,record);
  return [...edges.values()].sort((a,b)=>path.indexOf(a.from)-path.indexOf(b.from) || path.indexOf(a.to)-path.indexOf(b.to));
}

function visitConnections(ids:string[],grants:Set<string>,record:(from:string,to:string,slot:number)=>void) {
  const path=["@origin",...ids,"@return"];
  const memo=new Map<number,boolean>();
  function walk(mask:number,last:number,slot:number):boolean {
    const key=mask*9+last+1;
    const cached=memo.get(key);
    if (cached!==undefined) return cached;
    const from=path[last+1]!;
    let possible=slot===ids.length;
    if (possible) record(from,"@return",slot);
    else for (const [i,id] of ids.entries()) {
      if ((mask & (1<<i)) || (i!==slot && !grants.has(id+">"+ids[slot]))) continue;
      if (walk(mask | (1<<i),i,slot+1)) {
        possible=true;
        record(from,id,slot);
      }
    }
    memo.set(key,possible);
    return possible;
  }
  walk(0,-1,0);
}

export const guestSequenceRequest=z.strictObject({
  itinerary:guestOptimizationRequest.shape.itinerary,
  permissions:z.array(grant).max(56),
  originalDepartures:guestOptimizationRequest.shape.originalDepartures,
  alternatives:z.array(directed).max(63),
}).superRefine(({itinerary,permissions,originalDepartures,alternatives},ctx)=>{
  const ids=itinerary.stops.map(s=>s.id);
  if (ids.length>8 || !ids.length || permissions.length>56 || alternatives.length>63) return;
  const seen=new Set<string>();
  permissions.forEach(([id,slot],i)=>{
    const key=id+">"+slot;
    if (!ids.includes(id) || !ids.includes(slot) || id===slot || seen.has(key)) {
      ctx.addIssue({code:"custom",path:["permissions",i],message:"Invalid or repeated movement"});
    }
    seen.add(key);
  });
  const sameDay=(w:string[])=>w.every(t=>t.slice(0,10)===itinerary.date);
  if (originalDepartures.length!==itinerary.legs.length || !originalDepartures.every(sameDay)) {
    ctx.addIssue({code:"custom",path:["originalDepartures"],message:"Confirm each original departure"});
  }
  const possible=new Set(sequenceConnections(ids,permissions).map(e=>e.from+">"+e.to));
  alternatives.forEach(({from,to,departures},i)=>{
    if (!possible.delete(from+">"+to) || !sameDay(departures)) {
      ctx.addIssue({code:"custom",path:["alternatives",i],message:"Invalid or repeated alternative journey"});
    }
  });
});
export type GuestSequenceRequest=z.infer<typeof guestSequenceRequest>;

const orderCount=z.int().min(0).max(40320);
const sequenceSearch=z.strictObject({
  nodeLimit:z.literal(2048),visited:z.int().min(1).max(2048),prunedBranches:orderCount,
  eligible:z.int().min(1).max(40320),evaluated:orderCount,unvisited:orderCount,audits:orderCount,
  missing:orderCount,uncertain:orderCount,invalid:orderCount,feasible:orderCount,infeasible:orderCount,
  applicabilityUncertain:orderCount,complete:z.boolean(),evidenceLimited:z.boolean(),
}).refine(s=>s.evaluated+s.unvisited===s.eligible && s.evaluated+s.prunedBranches<=s.visited &&
  s.evaluated===s.missing+s.audits && s.audits===s.uncertain+s.invalid+s.feasible+s.infeasible &&
  s.complete===(s.unvisited===0) && (s.complete || s.visited===s.nodeLimit) &&
  s.applicabilityUncertain<=s.uncertain && s.evidenceLimited===(s.missing+s.uncertain>0));
const sequencePreview={
  optimizationVersion:z.literal("sequence-1"),revision:z.string().regex(/^sequence-v1:[a-f0-9]{64}$/),
  mandatory:occurrenceList,search:sequenceSearch,encounteredMissing:z.array(connection).max(63),
  suppliedUnknown:optimizationPreview.suppliedUnknown.max(72),
};
export const guestSequenceResponse=z.discriminatedUnion("status",[
  z.strictObject({...sequencePreview,status:z.enum(["proven_optimum","best_known"]),recommendation}),
  z.strictObject({...sequencePreview,status:z.enum(["none_found","proven_infeasible"]),recommendation:z.null()}),
]).refine(({mandatory,search:s,encounteredMissing, recommendation:r,status})=>{
  const n=mandatory.length;
  if (new Set(mandatory).size!==n || s.eligible>mandatory.reduce((a,_,i)=>a*(i+1),1) ||
    (s.missing>0)!==(encounteredMissing.length>0) ||
    new Set(encounteredMissing.map(j=>j.from+">"+j.to)).size!==encounteredMissing.length ||
    (!!r)!==(s.feasible>0) || status.startsWith("proven_")!==(s.complete && !s.evidenceLimited && !s.invalid)) return false;
  if (!r) return true;
  const {selected,journeys,audit}=r;
  const path=["@origin",...selected,"@return"];
  return !r.omitted.length && r.priority===0 && selected.length===n && mandatory.every(id=>selected.includes(id)) &&
    journeys.length===n+1 && journeys.every((j,i)=>j.from===path[i] && j.to===path[i+1] &&
      j.departures.every(t=>t.slice(0,10)===audit.date)) &&
    audit.schedule.stops.length===n && audit.schedule.stops.every((v,i)=>v.id===selected[i]) &&
    audit.verdict==="meets_checked" && audit.costComplete && audit.knownCostPaise[1]===r.upperCostPaise &&
    audit.returnAt?.[1]===r.upperReturn;
},"Inconsistent sequence preview");
export type GuestSequenceResponse=z.infer<typeof guestSequenceResponse>;

// A committed overnight journey pins both endpoints to their original slots.
export function weekendMoves(t:MultiDayItinerary):Movement[] {
  if(t.stops.length>8) throw new RangeError("Weekend sequencing supports at most eight visits");
  const pinned=new Set(t.overnights.flatMap(n=>n?.kind==="journey"?[n.from,n.to]:[]));
  const free=t.stops.filter(s=>!pinned.has(s.id));
  return free.flatMap(s=>free.filter(v=>s.id!==v.id && s.start.slice(0,10)===v.start.slice(0,10))
    .map((v):Movement=>[s.id,v.id]));
}

export function weekendConnections(t:MultiDayItinerary,permissions:Movement[]) {
  const allowed=new Set(weekendMoves(t).map(p=>p.join(">")));
  const grants=new Set(permissions.map(p=>p.join(">")));
  if(grants.size!==permissions.length || [...grants].some(k=>!allowed.has(k))) throw new RangeError("Invalid movement");
  const required=new Map<string,{from:string;to:string;times:string[]}>();
  visitConnections(t.stops.map(s=>s.id),grants,(from,to,i)=>{
    const slot=t.legs[i]!;
    const original=t.legs.find(l=>l.from===from && l.to===to);
    const window=original?.departures;
    if(slot===original || (window && window[0]<=slot.depart && slot.depart<=window[1])) return;
    const key=from+">"+to;
    const row=required.get(key) ?? {from,to,times:[] as string[]};
    if(!row.times.includes(slot.depart)) row.times.push(slot.depart);
    required.set(key,row);
  });
  return [...required.values()].map(row=>({...row,times:row.times.sort()}));
}

export const weekendSequenceRequest=z.strictObject({
  itinerary:multiDayItinerary.refine(t=>t.stops.length<=8),permissions:z.array(grant).max(56),
  alternatives:z.array(directed).max(72),
}).refine(({itinerary:t,permissions,alternatives})=>{
  if(t.stops.length>8 || permissions.length>56 || alternatives.length>72) return false;
  const allowed=new Set(weekendMoves(t).map(p=>p.join(">")));
  if(permissions.some(p=>!allowed.delete(p.join(">")))) return false;
  const needed=new Map(weekendConnections(t,permissions).map(c=>[c.from+">"+c.to,c.times]));
  return alternatives.every(({from,to,departures:[a,b]})=>{
    const k=from+">"+to;
    const dates=t.days.map(d=>d.date);
    const first=dates.indexOf(a.slice(0,10)), last=dates.indexOf(b.slice(0,10));
    return first>=0 && last>=first && last-first<=1 && needed.get(k)?.some(time=>a<=time && time<=b) && needed.delete(k);
  });
},"Invalid weekend permissions or journey evidence");
export type WeekendSequenceRequest=z.infer<typeof weekendSequenceRequest>;

// Replay from parsed guest input. The server sends only the winning order in
// the audit, never authority to change any other commitment.
export function weekendOrder(input:WeekendSequenceRequest,ids:string[]) {
  const {itinerary:t,permissions,alternatives}=input;
  if(ids.length!==t.stops.length || new Set(ids).size!==ids.length) throw new RangeError("Invalid order");
  const stops=t.stops.map((slot,i)=>{
    const row=t.stops.find(v=>v.id===ids[i]);
    if(!row || (row!==slot && !permissions.some(([a,b])=>a===row.id && b===slot.id))) throw new RangeError("Locked slot");
    return {...row,start:slot.start};
  });
  const route=["@origin",...ids,"@return"];
  const legs=t.legs.map((slot,i)=>{
    const match=(l:{from:string;to:string})=>l.from===route[i] && l.to===route[i+1];
    const original=t.legs.find(match);
    if(slot===original) return slot;
    const covers=(w:readonly string[]|null)=>w && w[0]!<=slot.depart && slot.depart<=w[1]!;
    const source=original && covers(original.departures) ? original : alternatives.find(match);
    if(!source || !covers(source.departures)) throw new RangeError("Missing connection");
    return {...source,depart:slot.depart};
  });
  return multiDayItinerary.parse({...t,stops,legs});
}

const weekendSearch=z.strictObject({
  nodeLimit:z.literal(512),visited:z.int().min(1).max(512),eligible:z.int().min(1).max(40320),
  evaluated:orderCount,unvisited:orderCount,prunedBranches:orderCount,audits:orderCount,missing:orderCount,
  uncertain:orderCount,feasible:orderCount,infeasible:orderCount,complete:z.boolean(),evidenceLimited:z.boolean(),
}).refine(s=>s.visited>=s.evaluated+s.prunedBranches && s.evaluated+s.unvisited===s.eligible &&
  s.evaluated===s.missing+s.audits && s.audits===s.feasible+s.uncertain+s.infeasible &&
  s.complete===(s.unvisited===0) && (s.complete || s.visited===s.nodeLimit) &&
  s.evidenceLimited===(s.missing+s.uncertain>0));

export const weekendSequenceResponse=z.strictObject({
  version:z.literal("weekend-sequence-1"),revision:z.string().regex(/^weekend-v1:[a-f0-9]{64}$/),
  status:z.enum(["proven_optimum","best_known","proven_infeasible","none_found"]),
  search:weekendSearch,recommendation:multiDayAuditResponse.nullable(),
}).refine(({search:s,status,recommendation:r})=>status.startsWith("proven_")===(s.complete && !s.evidenceLimited) &&
  (!!r)===(s.feasible>0) && (!!r)===(status==="best_known" || status==="proven_optimum") &&
  (!r || (r.verdict==="meets_checked" && r.schedule.verdict==="meets_checked" && r.budget.cumulative.verdict==="meets_checked" &&
    r.budget.cumulative.costComplete && !!r.schedule.returnAt && r.schedule.returnAt[1]<=r.schedule.deadline &&
    !r.findings.length && r.schedule.visits.length<=8 && r.budget.daily.every(d=>d.costComplete && d.verdict==="meets_checked"))));
export type WeekendSequenceResponse=z.infer<typeof weekendSequenceResponse>;
