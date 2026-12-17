import { guestAuditRequest, guestAuditResponse, type GuestAuditRequest } from "@travelfit/contracts";
import {
  audit, minutes, RULES_VERSION, span, type AuditResult, type CatalogueEntry, type Snapshot, type Trip,
} from "../../../../packages/engine/src/index.js";
import { cost, freezeTree, instant, normalizeJourney, presentChecks, selectedDay, supplied, unknown } from "./shared.js";

type GuestStop = GuestAuditRequest["stops"][number];

function operatingFields(hours: GuestStop["hours"]): CatalogueEntry["hours"] {
  if (hours === null) return unknown;
  if (hours.closed) return supplied({ closed: true } as const);
  function limit(time: string | null) {
    if (time === null) return unknown;
    return time === "none" ? supplied("none" as const) : supplied(instant(time));
  }
  return {
    kind: "fields", closed: hours.closed === null ? unknown : supplied(false),
    open: limit(hours.open), close: limit(hours.close),
    ticketCutoff: limit(hours.ticketCutoff), lastEntry: limit(hours.lastEntry),
  };
}

// The format revision identifies the interpretation of the input, never a published release.
export function prepareGuest(input: GuestAuditRequest, asOf: string) {
  const entries = new Map<string, CatalogueEntry>();
  const trip: Trip = freezeTree({
    ...normalizeJourney(input),
    stops: input.stops.map(({ id, start, duration, breakAfter, feePaise, hours }) => {
      entries.set(id, freezeTree({ fee: cost(feePaise), hours: operatingFields(hours) }));
      return {
        id, start: instant(start), breakAfter: minutes(breakAfter),
        duration: duration === null ? unknown : supplied(span(minutes(duration), minutes(duration))),
      };
    }),
  });
  // The map stays private. Only frozen entries can leave the lookup.
  const snapshot = freezeTree({
    mode: input.mode, version: "guest-1", date: input.date, zone: input.zone,
    asOf, rulesVersion: RULES_VERSION, visitWindow: selectedDay(input.date),
    entries: { get: (id: string) => entries.get(id) },
  } as const satisfies Snapshot & Pick<GuestAuditRequest, "mode" | "date" | "zone">);
  return { trip, snapshot };
}

export function projectGuest({ trip, snapshot }: ReturnType<typeof prepareGuest>, result: AuditResult) {
  return {
    mode: snapshot.mode, inputVersion: snapshot.version, date: snapshot.date, zone: snapshot.zone,
    asOf: snapshot.asOf, rulesVersion: result.rulesVersion, ...presentChecks(trip, result),
  };
}

export function auditGuest(raw: unknown, asOf: string) {
  const prepared = prepareGuest(guestAuditRequest.parse(raw), asOf);
  const result = audit(prepared.trip, prepared.snapshot);
  return { ...prepared, response: guestAuditResponse.parse(projectGuest(prepared, result)) };
}
