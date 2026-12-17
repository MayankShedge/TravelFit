import { audit, type AuditResult, type Snapshot, type Trip } from "./audit.js";
import { minutes, type Minutes } from "./domain/duration.js";
import { addMinutes, type EpochMinute } from "./domain/time.js";
import { VisitDateError, type TemporalFinding } from "./schedule.js";

const bounds = Object.freeze({ visits: 10, delayMinutes: 30, candidateAudits: 300 });
type Finding = AuditResult["findings"][number];
type Rejection = "target_remains" | "new_violation" | "worsened" | "insufficient_information" | "date_boundary";

export interface Flexibility {
  readonly index: number;
  readonly id: string;
  readonly maxDelay: Minutes;
}

interface Search {
  readonly bounds: typeof bounds;
  readonly eligibleVisits: number;
  readonly complete: true;
  readonly skippedBoundary: number;
  readonly generated: number;
  readonly audited: number;
  readonly accepted: number;
  readonly rejected: Readonly<Record<Rejection, number>>;
}
interface Recommendation {
  readonly index: number;
  readonly id: string;
  readonly from: EpochMinute;
  readonly to: EpochMinute;
  readonly delay: Minutes;
  readonly targets: readonly TemporalFinding[];
  readonly candidate: AuditResult;
  readonly resolved: readonly Finding[];
  readonly preference: "minimum_delay_then_visit_order";
}
export type RepairResult = { readonly original: AuditResult; readonly search: Search } & (
  | { readonly outcome: "meets_checked" | "partial_conflict" | "partial_unknown"; readonly proposal: Recommendation }
  | { readonly outcome: "no_target" | "locked" | "exhausted"; readonly proposal: null }
);

function allowances(trip: Trip, permissions: readonly Flexibility[]) {
  if (!Array.isArray(permissions) || permissions.length > trip.stops.length) throw new TypeError("Invalid flexibility");
  const limits = new Map<number, Minutes>();
  for (const item of permissions) {
    if (!item || typeof item !== "object" || Object.keys(item).length !== 3 ||
        !["index","id","maxDelay"].every(key => Object.hasOwn(item,key)) ||
        !Number.isSafeInteger(item.index) || item.index < 0 || trip.stops[item.index]?.id !== item.id ||
        item.index >= trip.stops.length || limits.has(item.index)) throw new TypeError("Invalid visit permission");
    const delay = minutes(item.maxDelay);
    if (delay > bounds.delayMinutes) throw new RangeError("Delay exceeds 30 minutes");
    limits.set(item.index, delay);
  }
  return limits;
}

// Code + path identify the rule and occurrence. Status changes are compared separately.
function key(f: Finding) { return f.path + ":" + f.code; }
function sameRefs(a: Finding, b: Finding) {
  return a.refs.length === b.refs.length && a.refs.every((ref,i) => ref === b.refs[i]);
}
function measurement(f: Finding) {
  return "lateMinutes" in f ? f.lateMinutes : "overrunPaise" in f ? f.overrunPaise : undefined;
}

// lateMinutes measures minimum lateness for confirmed conflicts. Also protect
// the other end of the range when the compared limit is fixed.
function upper(result: AuditResult, f: Finding) {
  if (f.code === "RETURN_LATE" || f.code === "RETURN_RANGE") return result.returnAt?.[1];
  const index = /^stops\[(\d+)\]/.exec(f.path)?.[1];
  if (index === undefined) return undefined;
  const stop = result.schedule.stops[Number(index)]!;
  switch (f.code) {
    case "LAST_ENTRY": case "TICKET_CUTOFF": return stop.start?.[1];
    case "AFTER_CLOSE": return stop.completion?.[1];
    case "LATE_ARRIVAL": return stop.arrival?.[1];
    default: return undefined;
  }
}

function compare(original: AuditResult, before: ReadonlyMap<string, Finding>, candidate: AuditResult,
  index: number, targets: readonly TemporalFinding[]): Rejection | undefined {
  const after = new Map(candidate.findings.map(f => [key(f), f]));
  for (const f of candidate.findings) {
    const old = before.get(key(f));
    if (!old || old.status !== f.status) return "new_violation";
    if (!sameRefs(old,f)) return "insufficient_information";
    const prev = measurement(old), next = measurement(f);
    if (prev !== undefined && next !== undefined && next > prev) return "worsened";
    if (prev !== next && (prev === undefined || next === undefined)) return "insufficient_information";
    const high = upper(candidate,f), priorHigh = upper(original,old);
    if (high !== undefined && priorHigh !== undefined && high > priorHigh) return "worsened";
    // CLOSED and budget/evidence facts are invariant. BEFORE_OPEN has no numeric
    // deficit, but unchanged planned starts and identical hours imply equal severity.
    if (f.status === "conflict" && next === undefined &&
        f.code !== "CLOSED" && f.code !== "BEFORE_OPEN") return "insufficient_information";
  }
  for (const f of original.findings) {
    if (f.status !== "conflict" && !after.has(key(f))) return "insufficient_information";
  }
  const prev = original.schedule.stops[index]!, next = candidate.schedule.stops[index]!;
  if (!next.arrival || !prev.start || !next.start) return "insufficient_information";
  // If a delay actually shifts execution, a downstream gap can hide its effect.
  // If waiting already absorbed it, the same missing facts remain explicit.
  if (next.start[0] !== prev.start[0] || next.start[1] !== prev.start[1]) {
    if (!candidate.returnAt || candidate.schedule.findings.some(f => f.code === "UNRESOLVED" &&
        Number(/^stops\[(\d+)\]\.hours/.exec(f.path)?.[1]) >= index)) return "insufficient_information";
  }
  if (targets.some(f => after.has(key(f)))) return "target_remains";
  return undefined;
}

// Fixed +05:30 for supported Asia/Kolkata dates. No host clock or local Date conversion.
function day(time: EpochMinute) { return Math.floor((time + 330) / 1440); }

export function repair(trip: Trip, snapshot: Snapshot, permissions: readonly Flexibility[] = []): RepairResult {
  if (trip.stops.length > bounds.visits) throw new RangeError("Repair supports up to ten visits");
  const original = audit(trip, snapshot);
  const limits = allowances(trip,permissions);
  const selectedDay = day(trip.depart);
  if (day(trip.deadline) !== selectedDay || trip.stops.some(s => day(s.start) !== selectedDay))
    throw new RangeError("Expected a single-day itinerary");

  const before = new Map(original.findings.map(f => [key(f), f]));
  const targets = trip.stops.map((_,i) => original.schedule.findings.filter(f =>
    f.status === "conflict" && f.path === "stops["+i+"].start" &&
    (f.code === "OVERLAP" || f.code === "LATE_ARRIVAL" || f.code === "BEFORE_OPEN")));
  const eligible = targets.flatMap((group,i) => group.length && limits.get(i) ? [i] : []);
  const rejected: Record<Rejection,number> = {
    target_remains:0, new_violation:0, worsened:0, insufficient_information:0, date_boundary:0,
  };
  let generated = 0, audited = 0, accepted = 0, skippedBoundary = 0;
  let proposal: Recommendation | undefined;

  // Delay-major iteration makes the first safe edit minimal. Finish enumerating
  // for reproducible coverage counts, regardless of the order of permissions.
  for (let d=1; d<=bounds.delayMinutes; d++) {
    for (const index of eligible) {
      if (d > limits.get(index)!) continue;
      const visit = trip.stops[index]!;
      const delay = minutes(d);
      if (visit.start > Number.MAX_SAFE_INTEGER - d) { skippedBoundary++; continue; }
      const to = addMinutes(visit.start,delay);
      if (day(to) !== selectedDay) { skippedBoundary++; continue; }
      const stops = trip.stops.slice();
      stops[index] = { ...visit, start: to };
      generated++;
      let candidate: AuditResult;
      try {
        audited++;
        candidate = audit({ ...trip, stops },snapshot);
      } catch (error) {
        if (!(error instanceof VisitDateError)) throw error;
        rejected.date_boundary++;
        continue;
      }
      // Dated snapshots already enforce applicability. Plain snapshots can
      // lack a visit window, so also guard the local day of projected visits.
      if (!snapshot.visitWindow && candidate.schedule.stops.some(s =>
        s.completion && day(s.completion[1]) !== selectedDay)) {
        rejected.date_boundary++;
        continue;
      }
      const group = targets[index]!;
      const rejection = compare(original,before,candidate,index,group);
      if (rejection) { rejected[rejection]++; continue; }
      accepted++;
      if (!proposal) {
        const remaining = new Set(candidate.findings.map(key));
        proposal = Object.freeze({ index, id:visit.id, from:visit.start, to, delay, candidate,
          targets:Object.freeze(group), preference:"minimum_delay_then_visit_order",
          resolved:Object.freeze(original.findings.filter(f => !remaining.has(key(f)))) });
      }
    }
  }
  const search = Object.freeze({ bounds, complete:true as const, skippedBoundary, eligibleVisits:eligible.length, generated, audited, accepted,
    rejected:Object.freeze(rejected) });
  if (!proposal) {
    const outcome = eligible.length ? "exhausted" : targets.some(t => t.length) ? "locked" : "no_target";
    return Object.freeze({ original, search, outcome, proposal:null });
  }
  const outcome = proposal.candidate.verdict === "conflict" ? "partial_conflict" :
    proposal.candidate.verdict === "needs_confirmation" ? "partial_unknown" : "meets_checked";
  return Object.freeze({ original, search, outcome, proposal });
}
