import type { AuditRequest, AuditResponse } from "@travelfit/contracts";
import {
  epochMinute, minutes, paise, span, type AuditResult, type EpochMinute, type Span, type Trip,
} from "../../../../packages/engine/src/index.js";

// Only detached plain values and arrays. Map mutation cannot be prevented by freeze.
export function freezeTree<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freezeTree(child);
    Object.freeze(value);
  }
  return value;
}

export function selectedDay(date: string) {
  const midnight = Date.parse(date + "T00:00:00+05:30") / 60000;
  return span(epochMinute(Math.max(0, midnight)), epochMinute(midnight + 1439));
}

export const instant = (value: string) => epochMinute(Date.parse(value) / 60000);
export const supplied = <T>(value: T) => ({ kind: "traveller", value, refs: [] } as const);
export const unknown = { kind: "unknown", refs: [] } as const;

export function cost(value: [number, number] | null) {
  return value === null ? unknown : supplied(span(paise(value[0]), paise(value[1])));
}

export function normalizeLeg({ duration, costPaise }: AuditRequest["legs"][number]) {
  return {
    duration: duration === null ? unknown : supplied(span(minutes(duration[0]), minutes(duration[1]))),
    cost: cost(costPaise),
  };
}

export function normalizeJourney(input: Omit<AuditRequest, "version" | "stops">) {
  return {
    depart: instant(input.depart), deadline: instant(input.deadline), cap: paise(input.capPaise),
    extras: cost(input.extrasPaise),
    legs: input.legs.map(normalizeLeg),
  };
}

// Fixed +05:30 for supported modern Kolkata dates. UTC formatting avoids host timezone changes.
function local(time: EpochMinute) {
  return new Date((time + 330) * 60000).toISOString().slice(0, 16) + "+05:30";
}
function times(value: Span<EpochMinute> | null): [string, string] | null {
  return value && [local(value[0]), local(value[1])];
}

export function presentChecks(trip: Trip, result: AuditResult):
  Pick<AuditResponse, "verdict" | "knownCostPaise" | "costComplete" | "returnAt" | "budget" | "schedule" | "findings"> {
  const attribution = ({ path, kind, refs }: AuditResult["costEvidence"][number]) => ({ path, kind, refs: [...refs] });
  return {
    verdict: result.verdict, knownCostPaise: [result.knownCostPaise[0], result.knownCostPaise[1]],
    costComplete: result.costComplete, returnAt: times(result.returnAt),
    budget: { verdict: result.budget.verdict, capPaise: trip.cap, evidence: result.costEvidence.map(attribution) },
    schedule: {
      verdict: result.schedule.verdict, deadline: local(trip.deadline),
      evidence: result.schedule.evidence.map(attribution),
      stops: result.schedule.stops.map((stop, i) => ({
        id: trip.stops[i]!.id, plannedStart: local(stop.plannedStart), arrival: times(stop.arrival),
        start: times(stop.start), completion: times(stop.completion),
      })),
    },
    findings: result.findings.map(f => ({
      code: f.code, status: f.status, path: f.path, refs: [...f.refs], reason: f.reason, action: f.action,
      ...("overrunPaise" in f && { overrunPaise: f.overrunPaise }),
      ...("lateMinutes" in f && { lateMinutes: f.lateMinutes }),
    })),
  };
}
