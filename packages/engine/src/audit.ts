import { evaluateBudget, type BudgetFinding, type BudgetResult, type Expense } from "./budget.js";
import type { Fact } from "./domain/fact.js";
import type { Paise } from "./domain/money.js";
import type { Span } from "./domain/span.js";
import type { EpochMinute } from "./domain/time.js";
import { evaluateSchedule, type ScheduleResult, type TemporalFinding } from "./schedule.js";
import type { ScheduleStop, WindowRule } from "./schedule-input.js";

export interface Visit extends Omit<ScheduleStop, "hours"> {
  readonly id: string;
}

export interface Leg {
  readonly duration: ScheduleStop["duration"];
  readonly cost?: Expense["cost"];
}

export interface Trip {
  readonly depart: EpochMinute;
  readonly deadline: EpochMinute;
  readonly cap: Paise;
  readonly stops: readonly Visit[];
  readonly legs: readonly Leg[];
  readonly extras?: Expense["cost"];
}

export interface CatalogueEntry {
  readonly fee?: Expense["cost"];
  readonly hours: Fact<WindowRule>;
}

interface Replay {
  readonly version: string;
  readonly asOf: string;
  readonly rulesVersion: string;
}

export interface Snapshot extends Replay {
  readonly entries: Pick<ReadonlyMap<string, CatalogueEntry>, "get">;
  /** Inclusive applicability bounds for dated entries, when supplied. */
  readonly visitWindow?: Span<EpochMinute>;
}

type Finding = BudgetFinding | TemporalFinding;
export interface AuditResult extends Replay {
  readonly verdict: BudgetResult["verdict"];
  readonly budget: BudgetResult;
  readonly schedule: ScheduleResult;
  readonly knownCostPaise: BudgetResult["knownCostPaise"];
  readonly costComplete: boolean;
  readonly costEvidence: readonly {
    readonly path: string;
    readonly kind: Expense["cost"]["kind"];
    readonly refs: readonly string[];
  }[];
  readonly returnAt: ScheduleResult["returnAt"];
  readonly findings: readonly Finding[];
}

export const RULES_VERSION = "audit-1";

function validateSnapshot({ version, rulesVersion, asOf, entries }: Snapshot): void {
  if (typeof version !== "string" || !version.trim() || typeof entries?.get !== "function") {
    throw new TypeError("Expected a versioned catalogue lookup");
  }
  if (rulesVersion !== RULES_VERSION) throw new RangeError("Unsupported audit rules version");
  // Only explicit UTC instants. Round-trip to reject normalized invalid dates such as Feb 30.
  if (typeof asOf !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{3})?Z$/.test(asOf) ||
      new Date(asOf).toISOString() !== asOf.replace(/(\d\d:\d\d:\d\d)Z$/, "$1.000Z")) {
    throw new RangeError("Expected a valid UTC evaluation timestamp");
  }
}

// A second source of fees, hours or expenses would make accounting ambiguous.
function checkFields(record: object, fields: readonly string[]): void {
  if (!record || typeof record !== "object" || Array.isArray(record) ||
      Object.keys(record).some(key => !fields.includes(key))) {
    throw new TypeError("Unexpected normalized audit fields");
  }
}

function expense(path: string, cost: Expense["cost"] = { kind: "unknown", refs: [] }): Expense {
  return { path, cost };
}

// Each leg/stop has a bounded number of checks. Sort only within that occurrence.
function orderedFindings(budget: BudgetResult, schedule: ScheduleResult): readonly Finding[] {
  const groups = Array.from({ length: 2 * schedule.stops.length + 3 }, (): Finding[] => []);
  for (const finding of [...budget.findings, ...schedule.findings]) {
    const match = /^(legs|stops)\[(\d+)\]\./.exec(finding.path);
    const index = match
      ? 2 * Number(match[2]) + (match[1] === "stops" ? 1 : 0)
      : groups.length - (finding.path === "deadline" ? 1 : 2);
    const group = groups[index];
    if (!group) throw new RangeError("Finding outside itinerary");
    group.push(finding);
  }
  for (const group of groups) {
    group.sort((a, b) => a.code < b.code ? -1 : a.code > b.code ? 1 : 0);
  }
  return Object.freeze(groups.flat());
}

function validateTrip(trip: Trip): void {
  checkFields(trip, ["depart", "deadline", "cap", "stops", "legs", "extras"]);
  if (!Array.isArray(trip.stops) || !Array.isArray(trip.legs)) {
    throw new TypeError("Expected ordered stops and journey legs");
  }
}

export function audit(trip: Trip, snapshot: Snapshot): AuditResult {
  validateSnapshot(snapshot);
  validateTrip(trip);

  const expenses: Expense[] = [];
  const stops: ScheduleStop[] = [];
  for (const [i, visit] of trip.stops.entries()) {
    checkFields(visit, ["id", "start", "duration", "breakAfter"]);
    if (typeof visit.id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(visit.id)) {
      throw new TypeError("Invalid attraction ID");
    }
    const entry = snapshot.entries.get(visit.id);
    if (!entry) throw new RangeError("Attraction missing from snapshot");
    checkFields(entry, ["fee", "hours"]);
    stops.push({ start: visit.start, duration: visit.duration, breakAfter: visit.breakAfter, hours: entry.hours });
    expenses.push(expense(`stops[${i}].fee`, entry.fee));
  }
  for (const [i, leg] of trip.legs.entries()) {
    checkFields(leg, ["duration", "cost"]);
    expenses.push(expense(`legs[${i}].costPaise`, leg.cost));
  }
  expenses.push(expense("extrasPaise", trip.extras));

  // Scheduling validates n + 1 legs. Every expected charge now has a slot, even if unpriced.
  const schedule = evaluateSchedule({ depart: trip.depart, deadline: trip.deadline, stops, legs: trip.legs },
    snapshot.visitWindow);
  const budget = evaluateBudget({ capPaise: trip.cap, expenses, collectionComplete: true });
  // Keep the link from each charge to its sources even when subtotal citations coincide.
  const costEvidence = expenses.map(({ path, cost }) => Object.freeze({
    path, kind: cost.kind, refs: Object.freeze([...cost.refs]),
  }));
  const verdicts = [budget.verdict, schedule.verdict];
  const verdict = verdicts.includes("conflict") ? "conflict"
    : verdicts.includes("needs_confirmation") ? "needs_confirmation" : "meets_checked";

  return Object.freeze({
    version: snapshot.version, rulesVersion: snapshot.rulesVersion, asOf: snapshot.asOf,
    verdict, budget, schedule, knownCostPaise: budget.knownCostPaise,
    costComplete: budget.costComplete, costEvidence: Object.freeze(costEvidence), returnAt: schedule.returnAt,
    findings: orderedFindings(budget, schedule),
  });
}
