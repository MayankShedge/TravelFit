import {
  audit, epochMinute, RULES_VERSION, span, type CatalogueEntry, type Snapshot, type Trip, type Visit,
} from "../../../../packages/engine/src/index.js";
import { evaluationInstant, EvidenceError, resolveEvidence } from "./evidence.js";
import { identifier, type Release } from "./records.js";
import type { openCatalogue } from "./repository.js";

type Reader = Pick<ReturnType<typeof openCatalogue>, "getAttractions">;
type Selection = Pick<Release, "version" | "dataset"> & { date: string; asOf: string };
type Resolution = ReturnType<typeof resolveEvidence>;
export type AuditDraft = Omit<Trip, "stops"> & {
  readonly stops: readonly (Omit<Visit, "duration"> & { duration: Visit["duration"] | "catalogue" })[];
};

// Only detached plain values and arrays. Map mutation cannot be prevented by freeze.
function freezeTree<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freezeTree(child);
    Object.freeze(value);
  }
  return value;
}

function selectedDay(date: string) {
  const midnight = Date.parse(date + "T00:00:00+05:30") / 60000;
  return span(epochMinute(Math.max(0, midnight)), epochMinute(midnight + 1439));
}

export async function buildSnapshot(reader: Reader, selection: Selection, ids: readonly string[]) {
  const { version, dataset, date, asOf } = selection;
  const instant = evaluationInstant(date, asOf);
  if (!identifier.safeParse(version).success || (dataset !== "real" && dataset !== "synthetic") ||
      !Array.isArray(ids) || !ids.length || ids.length > 10 || ids.some(id => !identifier.safeParse(id).success)) {
    throw new EvidenceError("INVALID_SELECTION");
  }

  // One SQL statement checks visibility and fetches all members of this exact release.
  const requested = new Set(ids);
  const batch = await reader.getAttractions(version, [...requested]);
  if (batch.version !== version || batch.dataset !== dataset || batch.publishedAt > instant ||
      batch.attractions.length !== requested.size) {
    throw new EvidenceError("INCONSISTENT_RELEASE");
  }

  const index = new Map<string, CatalogueEntry>();
  const evidence: Record<string, Resolution> = Object.create(null);
  for (const item of batch.attractions) {
    if (!requested.delete(item.id)) throw new EvidenceError("INCONSISTENT_RELEASE");
    const resolved = freezeTree(resolveEvidence(item.claims, date, asOf));
    evidence[item.id] = resolved;
    index.set(item.id, Object.freeze({ fee: resolved.fee, hours: resolved.hours }));
  }
  // Never expose the backing map, its iterators, or a mutable row from the reader.
  const snapshot = {
    version, dataset, date, asOf, publishedAt: batch.publishedAt, zone: "Asia/Kolkata",
    rulesVersion: RULES_VERSION, resolverVersion: "evidence-1", visitWindow: selectedDay(date),
    entries: Object.freeze({ get: (id: string) => index.get(id) }),
    evidence: Object.freeze(evidence),
  } as const;
  return Object.freeze(snapshot satisfies Snapshot);
}

export async function auditCatalogue(reader: Reader, selection: Selection, draft: AuditDraft) {
  // Detach the caller's itinerary before yielding to I/O. Never rewrite a guest's draft.
  const submitted = structuredClone(draft);
  const { stops, legs, depart, deadline, extras } = submitted;
  evaluationInstant(selection.date, selection.asOf);
  const [first, last] = selectedDay(selection.date);
  if (!Array.isArray(stops) || !stops.length || stops.length > 10 ||
      !Array.isArray(legs) || legs.length !== stops.length + 1 || deadline <= depart) {
    throw new EvidenceError("INVALID_ITINERARY");
  }
  if ([depart, deadline, ...stops.map(s => s.start)].some(t => epochMinute(t) < first || t > last)) {
    throw new EvidenceError("UNSUPPORTED_VISIT_DATE");
  }
  // A guest can supply a value or leave a gap. Only the resolver can issue
  // catalogue verification or estimates in this workflow.
  const facts = [extras, ...legs.flatMap(leg => [leg.cost, leg.duration]),
    ...stops.map(s => s.duration === "catalogue" ? undefined : s.duration)];
  if (facts.some(f => f?.kind === "verified" || f?.kind === "estimate")) {
    throw new EvidenceError("INVALID_ITINERARY");
  }

  const snapshot = await buildSnapshot(reader, selection, stops.map(s => s.id));
  const visits = stops.map(stop => {
    const recommendation = snapshot.evidence[stop.id]?.visitDuration;
    if (!recommendation) throw new EvidenceError("INCONSISTENT_RELEASE");
    return { ...stop, duration: stop.duration === "catalogue" ? recommendation : stop.duration };
  });
  const trip: Trip = freezeTree({ ...submitted, stops: visits });
  const durationChoices = stops.map(s => s.duration === "catalogue" ? "catalogue" : s.duration.kind);
  return Object.freeze({ snapshot, trip, durationChoices: Object.freeze(durationChoices), result: audit(trip, snapshot) });
}
