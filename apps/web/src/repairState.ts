import { guestRepairRequest, type GuestAuditRequest, type GuestAuditResponse,
  type GuestRepairResponse } from "@travelfit/contracts";
import type { Draft } from "./draft";
import { validate } from "./validate";

export type Permissions = Record<string, number>;
export function eligible(result: GuestAuditResponse, index: number) {
  return result.findings.filter(f => f.status === "conflict" && f.path === "stops[" + index + "].start" &&
    ["LATE_ARRIVAL", "OVERLAP", "BEFORE_OPEN"].includes(f.code));
}

export function submission(itinerary: GuestAuditRequest, permissions: Permissions) {
  return guestRepairRequest.parse({ itinerary, flexibility: itinerary.stops.flatMap(({ id }) =>
    permissions[id] ? [{ id, maxDelayMinutes: permissions[id] }] : []) });
}

// Serialized parsed inputs are immutable and include mode, visit order and permissions.
// Local comparisons use the same schema on both sides, never a second server hash.
export type Ticket = Readonly<{ revision: number; token: number; body: string }>;
export function current(ticket: Ticket, token: number, revision: number, draft: Draft, permissions: Permissions) {
  if (ticket.token !== token || ticket.revision !== revision || draft.release) return false;
  const { request } = validate(draft);
  return !!request && "mode" in request && JSON.stringify(submission(request, permissions)) === ticket.body;
}

export function applyChange(ticket: Ticket, token: number, revision: number, draft: Draft,
  permissions: Permissions, result: GuestRepairResponse): Draft | undefined {
  if (!current(ticket, token, revision, draft, permissions)) return;
  const change = result.proposal?.change;
  if (!change || change.delayMinutes > (permissions[change.id] ?? 0)) return;
  const index = draft.visits.findIndex(v => v.id === change.id);
  const visit = draft.visits[index];
  if (!visit || change.from !== draft.date + "T" + visit.start + "+05:30") return;
  return { ...draft, visits: draft.visits.with(index, { ...visit, start: change.to.slice(11,16) }) };
}
