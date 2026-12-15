import type { AuditRequest, AuditResponse } from "@travelfit/contracts";
import { epochMinute, minutes, paise, span, type EpochMinute, type Span } from "../../../../packages/engine/src/index.js";
import type { openCatalogue } from "../catalogue/repository.js";
import { auditCatalogue, type AuditDraft } from "../catalogue/snapshot.js";

type Reader = Pick<ReturnType<typeof openCatalogue>, "getAttractions" | "dataset">;
const instant = (value: string) => epochMinute(Date.parse(value) / 60000);
const supplied = <T>(value: T) => ({ kind: "traveller", value, refs: [] } as const);
const unknown = { kind: "unknown", refs: [] } as const;

function cost(value: [number, number] | null) {
  return value === null ? unknown : supplied(span(paise(value[0]), paise(value[1])));
}

function normalize(input: AuditRequest): AuditDraft {
  return {
    depart: instant(input.depart), deadline: instant(input.deadline), cap: paise(input.capPaise),
    extras: cost(input.extrasPaise),
    stops: input.stops.map(({ id, start, duration, breakAfter }) => ({
      id, start: instant(start), breakAfter: minutes(breakAfter),
      duration: duration === "catalogue" ? duration : supplied(span(minutes(duration), minutes(duration))),
    })),
    legs: input.legs.map(({ duration, costPaise }) => ({
      duration: duration === null ? unknown : supplied(span(minutes(duration[0]), minutes(duration[1]))),
      cost: cost(costPaise),
    })),
  };
}

// Fixed +05:30 for supported modern Kolkata dates. UTC formatting avoids host timezone changes.
function local(time: EpochMinute) {
  return new Date((time + 330) * 60000).toISOString().slice(0, 16) + "+05:30";
}
function times(value: Span<EpochMinute> | null): [string, string] | null {
  return value && [local(value[0]), local(value[1])];
}

type Run = Awaited<ReturnType<typeof auditCatalogue>>;
function present({ trip, result, snapshot }: Run): AuditResponse {
  const { version, dataset, date, zone, asOf, publishedAt, rulesVersion, resolverVersion } = snapshot;
  const evidence: AuditResponse["evidence"] = [];
  for (const [attractionId, entry] of Object.entries(snapshot.evidence)) {
    for (const { claim, reason } of entry.diagnostics) {
      if (!("status" in claim) || !claim.source.cleared) continue;
      const item: AuditResponse["evidence"][number] = {
        attractionId, id: claim.id, sourceId: claim.source.id, status: claim.status, field: claim.field,
        checkedAt: claim.checkedAt, reviewBy: claim.reviewBy, reason,
      };
      if (claim.field === "fee" && claim.value) item.valuePaise = [claim.value[0], claim.value[1]];
      if (claim.field === "visit_duration" && claim.value) item.valueMinutes = [claim.value[0], claim.value[1]];
      evidence.push(item);
    }
  }
  const attribution = ({ path, kind, refs }: Run["result"]["costEvidence"][number]) => ({ path, kind, refs: [...refs] });
  return {
    version, dataset, date, zone, asOf, publishedAt, rulesVersion, resolverVersion,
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
    evidence,
  };
}

export function createAuditService(reader: Reader, clock: () => string = () => new Date().toISOString()) {
  return async (input: AuditRequest, signal: AbortSignal) => {
    const selection = { version: input.version, dataset: reader.dataset, date: input.date, asOf: clock() };
    const run = await auditCatalogue({
      async getAttractions(version, ids) {
        signal.throwIfAborted();
        const batch = await reader.getAttractions(version, ids, signal);
        signal.throwIfAborted();
        return batch;
      },
    }, selection, normalize(input));
    return present(run);
  };
}
export type AuditService = ReturnType<typeof createAuditService>;
