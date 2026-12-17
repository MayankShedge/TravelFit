import { createHash } from "node:crypto";
import {
  guestRepairRequest, guestRepairResponse, type GuestRepairRequest, type GuestRepairResponse,
} from "@travelfit/contracts";
import { minutes, repair, RULES_VERSION, type RepairResult } from "../../../../packages/engine/src/index.js";
import { prepareGuest, projectGuest } from "./guest.js";

const repairVersion = "repair-1";

// Sort object keys explicitly. Arrays preserve the order of visits, legs and range endpoints.
// Only parsed guest JSON enters here. Missing and zero permissions both mean locked.
function bind({ itinerary, flexibility }: GuestRepairRequest) {
  const limits = new Map(flexibility.map(p => [p.id, p.maxDelayMinutes]));
  const permissions = itinerary.stops.map(({id}, index) => ({
    id, index, maxDelay: minutes(limits.get(id) ?? 0),
  }));
  const canonical = JSON.stringify({ itinerary, permissions, repairVersion, auditVersion: RULES_VERSION },
    (_, value) => value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value);
  const revision = "guest-v1:" + createHash("sha256").update(canonical).digest("hex");
  return { permissions, revision };
}

// Compare with a newly supplied draft. No stored revision or identity assertion.
export function guestRepairRevision(raw: unknown): string {
  return bind(guestRepairRequest.parse(raw)).revision;
}

type Prepared = ReturnType<typeof prepareGuest>;
function identity({code, path}: RepairResult["original"]["findings"][number]) {
  return {code, path};
}

export function projectRepair(prepared: Prepared, revision: string, result: RepairResult): GuestRepairResponse {
  const original = projectGuest(prepared, result.original);
  const p = result.proposal;
  let proposal = null;
  if (p) {
    // presentChecks uses the audit projection for times and the unchanged trip for IDs and limits.
    const candidate = projectGuest(prepared, p.candidate);
    proposal = {
      change: {
        id: p.id, from: original.schedule.stops[p.index]!.plannedStart,
        to: candidate.schedule.stops[p.index]!.plannedStart, delayMinutes: p.delay,
      },
      targets: p.targets.map(identity), resolved: p.resolved.map(identity), preference: p.preference, candidate,
    };
  }
  return guestRepairResponse.parse({ repairVersion, revision, original, outcome: result.outcome, search: result.search, proposal });
}

export function previewGuestRepair(raw: unknown, asOf: string): GuestRepairResponse {
  return previewValidatedGuestRepair(guestRepairRequest.parse(raw), asOf);
}

// HTTP validates before global admission. Both entry points share this exact execution path.
export function previewValidatedGuestRepair(input: GuestRepairRequest, asOf: string): GuestRepairResponse {
  const {permissions, revision} = bind(input);
  const prepared = prepareGuest(input.itinerary, asOf);
  return projectRepair(prepared, revision, repair(prepared.trip, prepared.snapshot, permissions));
}
