import type { AuditRequest, AuditResponse } from "@travelfit/contracts";
import { minutes, span } from "../../../../packages/engine/src/index.js";
import type { openCatalogue } from "../catalogue/repository.js";
import { auditCatalogue, type AuditDraft } from "../catalogue/snapshot.js";
import { instant, normalizeJourney, presentChecks, supplied } from "./shared.js";

type Reader = Pick<ReturnType<typeof openCatalogue>, "getAttractions" | "dataset">;

function normalize(input: AuditRequest): AuditDraft {
  return {
    ...normalizeJourney(input),
    stops: input.stops.map(({ id, start, duration, breakAfter }) => ({
      id, start: instant(start), breakAfter: minutes(breakAfter),
      duration: duration === "catalogue" ? duration : supplied(span(minutes(duration), minutes(duration))),
    })),
  };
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
  return {
    version, dataset, date, zone, asOf, publishedAt, rulesVersion, resolverVersion,
    ...presentChecks(trip, result), evidence,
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
