import { validateSnapshot, type Leg, type Snapshot, type Trip, type Visit } from "./audit.js";
import { readBounds } from "./budget.js";
import { minutes } from "./domain/duration.js";
import { paise } from "./domain/money.js";
import { span, type Span } from "./domain/span.js";
import { epochMinute, type EpochMinute } from "./domain/time.js";
import { durationBounds, readFact, visitBounds } from "./schedule-input.js";
import { operatingHours } from "./schedule.js";

export const MAX_OCCURRENCES = 8;

// key identifies one occurrence. visit.id addresses the original snapshot entry.
export type Occurrence = { readonly key: string; readonly visit: Visit } & (
  | { readonly kind?: "mandatory"; readonly priority?: never }
  | { readonly kind: "optional"; readonly priority: number }
);

export interface Journey {
  readonly from: string;
  readonly to: string;
  readonly departures: Span<EpochMinute>;
  readonly leg: Leg;
}

export interface Shortlist extends Omit<Trip, "stops" | "legs"> {
  readonly origin: string;
  readonly destination: string;
  readonly visits: readonly Occurrence[];
  readonly journeys: readonly Journey[];
}

function fields(value: object, allowed: string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !allowed.includes(key))) throw new TypeError("Unexpected shortlist fields");
}

function id(value: string) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(value)) throw new TypeError("Invalid identity");
}

function windowOf(range: Span<EpochMinute>) {
  if (!Array.isArray(range) || range.length !== 2) throw new TypeError("Expected applicability interval");
  span(epochMinute(range[0]), epochMinute(range[1]));
}

function day(time: EpochMinute) {
  return Math.floor((epochMinute(time) + 330) / 1440);
}

// Validate even unused facts. A missing shortcut must not mask malformed input.
export function indexShortlist(input: Shortlist, snapshot: Snapshot) {
  fields(input, ["origin","destination","depart","deadline","cap","extras","visits","journeys"]);
  validateSnapshot(snapshot);
  if (snapshot.visitWindow !== undefined) windowOf(snapshot.visitWindow);
  const { origin, destination, visits, journeys, depart, deadline, extras } = input;
  id(origin);
  id(destination);
  if (!Array.isArray(visits) || visits.length < 1 || visits.length > MAX_OCCURRENCES) {
    throw new RangeError(`Expected 1–${MAX_OCCURRENCES} occurrences`);
  }
  if (day(depart) !== day(deadline) || depart >= deadline) throw new RangeError("Expected one ordered travel day");
  paise(input.cap);
  if (extras !== undefined) readBounds({path:"extras",cost:extras});

  const keys = new Set<string>();
  const optional: number[] = [], mandatory: string[] = [];
  for (const [i, item] of visits.entries()) {
    fields(item, ["key","visit","kind","priority"]);
    const { key, visit } = item;
    id(key);
    if (keys.has(key) || key === origin || key === destination) throw new TypeError("Duplicate route identity");
    keys.add(key);
    if (item.kind === "optional") {
      if (!Number.isInteger(item.priority) || item.priority < 1 || item.priority > 100) {
        throw new RangeError("Optional priority must be an integer from 1 to 100");
      }
      optional.push(i);
    } else {
      if ((item.kind !== undefined && item.kind !== "mandatory") || "priority" in item) {
        throw new TypeError("Invalid mandatory classification");
      }
      mandatory.push(key);
    }
    fields(visit, ["id","start","duration","breakAfter"]);
    id(visit.id);
    if (day(visit.start) !== day(depart)) throw new RangeError("Visit outside travel day");
    minutes(visit.breakAfter);
    readFact(visit.duration,visitBounds);
    const entry = snapshot.entries.get(visit.id);
    if (!entry) throw new RangeError("Missing snapshot entry");
    fields(entry, ["fee","hours"]);
    if (entry.fee !== undefined) readBounds({path:"fee",cost:entry.fee});
    operatingHours("hours",entry.hours,(_,fact,validate) => readFact(fact,validate));
  }
  if (!mandatory.length) throw new RangeError("At least one mandatory visit required");

  // n inbound + n outbound + n(n-1) inter-visit arcs, including reverse directions.
  if (!Array.isArray(journeys) || journeys.length > visits.length * (visits.length+1)) {
    throw new RangeError("Invalid journey list");
  }
  const edges = new Map<string,Journey>();
  for (const edge of journeys) {
    fields(edge, ["from","to","departures","leg"]);
    const { from, to, departures, leg } = edge;
    const key = from + ">" + to;
    if (from === to || (!keys.has(from) && from !== origin) || (!keys.has(to) && to !== destination) ||
        (from === origin && to === destination) || edges.has(key)) throw new TypeError("Invalid directed journey");
    windowOf(departures);
    fields(leg, ["duration","cost"]);
    readFact(leg.duration,durationBounds);
    if (leg.cost !== undefined) readBounds({path:"cost",cost:leg.cost});
    edges.set(key,edge);
  }
  return { optional, mandatory, edges };
}
