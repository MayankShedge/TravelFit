import { minutes, type Minutes } from "./domain/duration.js";
import type { Fact } from "./domain/fact.js";
import { span, type Span } from "./domain/span.js";
import { addMinutes, advance, epochMinute, type EpochMinute } from "./domain/time.js";
import {
  durationBounds, readFact, validateSchedule, visitBounds, windowRule, type ScheduleInput, type ScheduleStop,
} from "./schedule-input.js";

type Range = Span<EpochMinute>;
type Code = "UNRESOLVED" | "ASSUMPTION" | "OVERLAP" | "LATE_ARRIVAL" | "CLOSED" |
  "BEFORE_OPEN" | "LAST_ENTRY" | "TICKET_CUTOFF" | "AFTER_CLOSE" |
  "RETURN_LATE" | "RETURN_RANGE" | "RETURN_UNKNOWN";

export interface TemporalFinding {
  readonly code: Code;
  readonly status: "conflict" | "unknown" | "advisory";
  readonly path: string;
  readonly refs: readonly string[];
  readonly lateMinutes?: Minutes;
  readonly reason: string;
  readonly action: string;
}

export interface StopProjection {
  readonly plannedStart: EpochMinute;
  readonly arrival: Range | null;
  readonly start: Range | null;
  readonly completion: Range | null;
}

interface Evidence {
  readonly path: string;
  readonly kind: Fact<unknown>["kind"];
  readonly refs: readonly string[];
}

export interface ScheduleResult {
  readonly verdict: "conflict" | "needs_confirmation" | "meets_checked";
  readonly stops: readonly StopProjection[];
  readonly returnAt: Range | null;
  readonly evidence: readonly Evidence[];
  readonly findings: readonly TemporalFinding[];
}

// After a gap the lower bound can still prove lateness, but cannot predict an arrival.
export interface Time {
  readonly earliest: EpochMinute;
  readonly range: Range | null;
}

export function after(time: Time, duration: Span<Minutes> | null): Time {
  if (duration === null) return { earliest: time.earliest, range: null };
  if (time.range === null) return { earliest: addMinutes(time.earliest, duration[0]), range: null };
  const range = advance(time.range, duration);
  return { earliest: range[0], range };
}

export function finishVisit(start: Time, duration: Span<Minutes> | null): Time {
  // A visit occupies at least one minute, even when its actual length is missing.
  if (duration === null) return { earliest: addMinutes(start.earliest, minutes(1)), range: null };
  return after(start, duration);
}

export function waitUntil(arrival: Time, planned: EpochMinute, opening?: EpochMinute): Time {
  const limit = Math.max(planned, opening ?? planned);
  const earliest = epochMinute(Math.max(arrival.earliest, limit));
  const range = arrival.range && span(earliest, epochMinute(Math.max(arrival.range[1], limit)));
  return { earliest, range };
}

export class VisitDateError extends RangeError {
  readonly code = "UNSUPPORTED_VISIT_DATE";
  constructor() { super("UNSUPPORTED_VISIT_DATE"); }
}

export function evaluateSchedule(input: ScheduleInput, visitWindow?: Range): ScheduleResult {
  validateSchedule(input);
  if (visitWindow) span(epochMinute(visitWindow[0]), epochMinute(visitWindow[1]));
  const { depart, deadline, stops, legs } = input;
  const projections: StopProjection[] = [];
  const evidence: Evidence[] = [];
  const findings: TemporalFinding[] = [];

  function report(code: Code, status: TemporalFinding["status"], path: string,
                  refs: readonly string[], reason: string, action: string, lateMinutes?: Minutes) {
    findings.push(Object.freeze({ code, status, path, refs: Object.freeze([...refs]), reason, action,
      ...(lateMinutes === undefined ? {} : { lateMinutes }) }));
  }

  function resolve<T>(path: string, fact: Fact<T>, validate: (value: T) => T): T | null {
    const value = readFact(fact, validate);
    const refs = Object.freeze([...fact.refs]);
    evidence.push(Object.freeze({ path, kind: fact.kind, refs }));
    if (value === null) {
      report("UNRESOLVED", "unknown", path, refs, `Evidence is ${fact.kind}`, "Confirm this field");
    } else if (fact.kind !== "verified") {
      report("ASSUMPTION", "advisory", path, refs,
        fact.kind === "estimate" ? "Using an estimate" : "Using traveller input", "Check this assumption");
    }
    return value;
  }

  function checkLimit(time: Time, limit: EpochMinute, code: Code, path: string,
                      refs: readonly string[], label: string, action: string) {
    if (time.earliest > limit) {
      const late = minutes(time.earliest - limit);
      report(code, "conflict", path, refs, `${label} at least ${late} min late`, action, late);
    } else if (time.range && time.range[1] > limit) {
      const late = minutes(time.range[1] - limit);
      report(code === "RETURN_LATE" ? "RETURN_RANGE" : code, "unknown", path, refs,
        `${label} may be ${late} min late`, action, late);
    }
  }

  function journey(index: number): Span<Minutes> | null {
    const leg = legs[index];
    if (!leg) throw new TypeError("Missing journey leg");
    return resolve(`legs[${index}].duration`, leg.duration, durationBounds);
  }

  let ready: Time = { earliest: depart, range: span(depart, depart) };
  let previousEnd: Time | undefined;
  for (const [i, stop] of stops.entries()) {
    const path = `stops[${i}]`;
    const planned = epochMinute(stop.start);
    const pause = minutes(stop.breakAfter);
    const arrival = after(ready, journey(i));
    const duration = resolve(path + ".duration", stop.duration, visitBounds);
    const hours = operatingHours(path + ".hours", stop.hours, resolve);
    const hoursRefs = (field: string) => {
      if (stop.hours.kind === "fields") return [path + ".hours." + field];
      return stop.hours.refs.length ? stop.hours.refs : [path + ".hours"];
    };

    // Check the submitted commitments independently of accumulated delays.
    if (previousEnd) {
      checkLimit(previousEnd, planned, "OVERLAP", path + ".start",
        [`stops[${i - 1}].duration`, `stops[${i - 1}].breakAfter`],
        "Previous visit and break finish", "Review the planned gap");
    }
    checkLimit(arrival, planned, "LATE_ARRIVAL", path + ".start",
      [`legs[${i}].duration`], "Arrival", "Review departure and preceding travel");

    const window = hours && !hours.closed ? hours : null;
    if (hours?.closed) {
      report("CLOSED", "conflict", path + ".hours", hoursRefs("closed"), "Closed for this visit", "Check another date");
    } else if (window && window.open !== null && planned < window.open) {
      report("BEFORE_OPEN", "conflict", path + ".start", hoursRefs("open"),
        `Planned start is ${window.open - planned} min before opening`, "Review the planned start");
    }

    const start = waitUntil(arrival, planned, window?.open ?? undefined);
    const completion = finishVisit(start, duration);
    if (visitWindow) {
      // Even after a gap, the visit must fit at its earliest possible start.
      // With known arrivals, check the full projected range. Never infer an ETA.
      const startBound = start.range?.[1] ?? start.earliest;
      if (planned < visitWindow[0] || (duration?.[1] ?? 1) > visitWindow[1] - startBound) {
        throw new VisitDateError();
      }
    }
    if (window) {
      if (window.ticketCutoff !== null) checkLimit(start, window.ticketCutoff, "TICKET_CUTOFF",
        path + ".start", hoursRefs("ticketCutoff"), "Ticket purchase", "Check the ticket cutoff");
      if (window.lastEntry !== null) checkLimit(start, window.lastEntry, "LAST_ENTRY",
        path + ".start", hoursRefs("lastEntry"), "Entry", "Check last admission");
      if (window.close !== null) checkLimit(completion, window.close, "AFTER_CLOSE", path + ".duration",
        hoursRefs("close"), "Exit", "Check closing time and visit length");
    }

    projections.push(Object.freeze({
      plannedStart: planned, arrival: arrival.range, start: start.range, completion: completion.range,
    }));
    const rest = span(pause, pause);
    const submitted = { earliest: planned, range: span(planned, planned) };
    previousEnd = after(finishVisit(submitted, duration), rest);
    ready = after(completion, rest);
  }

  const home = after(ready, journey(stops.length));
  const returnPath = `legs[${stops.length}].duration`;
  checkLimit(home, deadline, "RETURN_LATE", "deadline", [returnPath], "Return", "Review the return journey");
  if (!home.range) {
    const gaps = findings.filter(f => f.code === "UNRESOLVED" && f.path.endsWith(".duration"));
    report("RETURN_UNKNOWN", "unknown", "deadline", gaps.map(f => f.path),
      "Return time cannot be projected", "Confirm missing durations");
  }

  const verdict = findings.some(f => f.status === "conflict") ? "conflict"
    : findings.some(f => f.status === "unknown") ? "needs_confirmation" : "meets_checked";
  return Object.freeze({
    verdict, stops: Object.freeze(projections), returnAt: home.range,
    evidence: Object.freeze(evidence), findings: Object.freeze(findings),
  });
}

export function operatingHours(path: string, hours: ScheduleStop["hours"],
  resolve: <T>(path: string, fact: Fact<T>, validate: (value: T) => T) => T | null) {
  if (hours.kind !== "fields") return resolve(path, hours, windowRule);
  const closed = resolve(path + ".closed", hours.closed, value => {
    if (typeof value !== "boolean") throw new TypeError("Expected closure assumption");
    return value;
  });
  const fields = hours;
  function limit(key: "open" | "close" | "ticketCutoff" | "lastEntry") {
    const value = resolve(path + "." + key, fields[key], t => t === "none" ? t : epochMinute(t));
    // Unknowns have already emitted a mandatory finding. Only numeric limits can be compared.
    return value === "none" ? null : value;
  }
  const open = limit("open"), close = limit("close");
  const ticketCutoff = limit("ticketCutoff"), lastEntry = limit("lastEntry");
  if (close !== null && ((open !== null && open >= close) ||
      (ticketCutoff !== null && ticketCutoff > close) || (lastEntry !== null && lastEntry > close))) {
    throw new RangeError("Invalid operating limits");
  }
  return { closed, open, close, ticketCutoff, lastEntry };
}
