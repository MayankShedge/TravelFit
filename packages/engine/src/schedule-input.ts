import { minutes, type Minutes } from "./domain/duration.js";
import type { Fact } from "./domain/fact.js";
import { span, type Span } from "./domain/span.js";
import { epochMinute, type EpochMinute } from "./domain/time.js";

export type WindowRule =
  | { readonly closed: true }
  | {
      readonly closed: false;
      readonly open: EpochMinute;
      readonly close: EpochMinute;
      // Explicit null means no separate restriction. Unresolved rules need an unresolved fact.
      readonly lastEntry: EpochMinute | null;
      readonly ticketCutoff: EpochMinute | null;
    };

// Independent limits keep a known closing time usable even if ticket sales are unresolved.
type Limit = Fact<EpochMinute | "none">;
type OperatingFields = {
  readonly kind: "fields";
  readonly closed: Fact<boolean>;
  readonly open: Limit;
  readonly close: Limit;
  readonly lastEntry: Limit;
  readonly ticketCutoff: Limit;
};

type Duration = Fact<Span<Minutes>>;
export interface ScheduleStop {
  readonly start: EpochMinute;
  readonly duration: Duration;
  readonly breakAfter: Minutes;
  readonly hours: Fact<WindowRule> | OperatingFields;
}

export interface ScheduleInput {
  readonly depart: EpochMinute;
  readonly deadline: EpochMinute;
  readonly stops: readonly ScheduleStop[];
  readonly legs: readonly { readonly duration: Duration }[];
}

export function validateSchedule(input: ScheduleInput): void {
  const { depart, deadline, stops, legs } = input;
  if (epochMinute(deadline) <= epochMinute(depart)) throw new RangeError("Deadline must follow departure");
  if (!Array.isArray(stops) || !stops.length || !Array.isArray(legs) || legs.length !== stops.length + 1) {
    throw new RangeError("Expected at least one stop and one more leg than stops");
  }
}

export function readFact<T>(fact: Fact<T>, validate: (value: T) => T): T | null {
  if (!Array.isArray(fact.refs)) throw new TypeError("Expected evidence references");
  for (const ref of fact.refs) {
    if (typeof ref !== "string" || !ref.trim()) throw new TypeError("Invalid evidence reference");
  }
  switch (fact.kind) {
    case "verified":
    case "estimate":
    case "traveller":
      return validate(fact.value);
    case "unknown":
    case "expired":
    case "conflict":
    case "reported":
      if ("value" in fact) throw new TypeError("Unresolved evidence cannot carry a value");
      return null;
    default:
      throw new TypeError("Invalid evidence kind");
  }
}

export function durationBounds(value: Span<Minutes>): Span<Minutes> {
  if (!Array.isArray(value) || value.length !== 2) throw new TypeError("Expected two duration bounds");
  return span(minutes(value[0]), minutes(value[1]));
}

export function visitBounds(value: Span<Minutes>): Span<Minutes> {
  const bounds = durationBounds(value);
  if (bounds[0] === 0) throw new RangeError("Visits must take at least one minute");
  return bounds;
}

export function windowRule(rule: WindowRule): WindowRule {
  if (rule.closed === true) return rule;
  if (rule.closed !== false) throw new TypeError("Expected a closure flag");
  if (epochMinute(rule.close) <= epochMinute(rule.open)) throw new RangeError("Invalid opening interval");
  for (const limit of [rule.lastEntry, rule.ticketCutoff]) {
    if (limit !== null && epochMinute(limit) > rule.close) throw new RangeError("Cutoff after closing");
  }
  return rule;
}
