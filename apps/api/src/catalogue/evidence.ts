import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { epochMinute, type Fact, type WindowRule } from "../../../../packages/engine/src/index.js";
import { claim, identifier, type Claim } from "./records.js";

export class EvidenceError extends Error {
  constructor(readonly code: "INVALID_DATE" | "INVALID_EVIDENCE" | "UNSUPPORTED_VISIT_DATE" |
    "INVALID_SELECTION" | "INCONSISTENT_RELEASE" | "INVALID_ITINERARY") {
    super(code);
  }
}

// The repository already rejects uncleared sources. A standalone resolution must
// also fail closed, retaining only identifiers for a restricted claim.
const restricted = z.object({
  id: identifier, field: z.enum(["fee", "hours", "visit_duration"]),
  source: z.object({ id: identifier, cleared: z.literal(false) }),
});
const candidates = z.array(z.union([restricted, claim])).max(48);
type Candidate = z.infer<typeof candidates>[number];
type Known = Exclude<Claim, { status: "unknown" }>;
type Field = Claim["field"];
type Exclusion = "restricted" | "outside_date" | "future_check" | "expired" | "explicit_unknown" | "ordinary_hours";

const instant = z.union([z.iso.datetime({ precision: 0 }), z.iso.datetime({ precision: 3 })]);

// UTC text in identical fixed-width formats sorts chronologically. Do not round
// checkedAt or reviewBy through a millisecond JavaScript Date.
export function evaluationInstant(date: string, asOf: string) {
  if (!z.iso.date().safeParse(date).success || date < "1970-01-01" || !instant.safeParse(asOf).success) {
    throw new EvidenceError("INVALID_DATE");
  }
  const fraction = asOf.slice(20, -1).padEnd(6, "0");
  return asOf.slice(0, 19) + "." + fraction + "Z";
}

// Validated modern Asia/Kolkata dates and HH:mm only. No host-local parsing.
function localMinute(date: string, clock: string) {
  const minutes = Date.parse(date + "T" + clock + ":00+05:30") / 60000;
  if (minutes < 0) throw new EvidenceError("INVALID_DATE");
  return epochMinute(minutes);
}

function datedWindow(rule: Extract<Known, { field: "hours" }>["value"], date: string): WindowRule {
  if (rule.closed) return rule;
  return {
    closed: false, open: localMinute(date, rule.open), close: localMinute(date, rule.close),
    lastEntry: rule.lastEntry === null ? null : localMinute(date, rule.lastEntry),
    ticketCutoff: rule.ticketCutoff === null ? null : localMinute(date, rule.ticketCutoff),
  };
}

function resolveField<T>(claims: readonly Candidate[], date: string, now: string,
                         convert: (claim: Known) => T | undefined) {
  const current: Known[] = [];
  const excluded = new Map<string, Exclusion>();
  for (const c of claims) {
    if (!("status" in c)) excluded.set(c.id, "restricted");
    else if (date < c.validFrom || date > c.validTo) excluded.set(c.id, "outside_date");
    else if (c.checkedAt > now) excluded.set(c.id, "future_check");
    else if (c.reviewBy <= now) excluded.set(c.id, "expired");
    else if (c.status === "unknown") excluded.set(c.id, "explicit_unknown");
    else current.push(c);
  }

  const datedClosure = current.some(c => c.field === "hours" && c.value.closed &&
    c.status === "verified" && c.validFrom === c.validTo);
  if (datedClosure) {
    for (const c of current) {
      if (c.field === "hours" && !c.value.closed && c.validFrom !== c.validTo) {
        excluded.set(c.id, "ordinary_hours");
      }
    }
  }

  const active = current.filter(c => !excluded.has(c.id));
  const refs = active.map(c => c.id);
  const [first] = active;
  const disputed = first && active.some(c => !isDeepStrictEqual(c.value, first.value));
  // Select a witness only after checking all current values for exact agreement.
  const verified = active.find(c => c.status === "verified");
  const witness = verified ?? active.find(c => c.status === "estimate");

  function decide(): Fact<T> {
    if (!first) {
      const gaps = claims.filter(c => excluded.get(c.id) === "explicit_unknown");
      const stale = claims.filter(c => excluded.get(c.id) === "expired");
      if (gaps.length || !stale.length) return { kind: "unknown", refs: gaps.map(c => c.id) };
      return { kind: "expired", refs: stale.map(c => c.id) };
    }
    if (disputed) return { kind: "conflict", refs };
    if (!witness) return { kind: "reported", refs };
    // CLOSED is a hard scheduling violation. An estimated closure cannot establish it.
    if (!verified && first.field === "hours" && first.value.closed) return { kind: "unknown", refs };
    const value = convert(witness);
    if (value === undefined) throw new EvidenceError("INVALID_EVIDENCE");
    return { kind: verified ? "verified" : "estimate", refs, value };
  }
  const fact = decide();
  const reason = fact.kind === "conflict" ? "disagreement" : fact.kind === "reported" ? "reported_only"
    : fact.kind === "unknown" ? "unconfirmed_closure" : "current";
  const diagnostics = claims.map(c => ({ claim: c, reason: excluded.get(c.id) ?? reason }));
  return { fact, diagnostics };
}

export function resolveEvidence(input: readonly unknown[], date: string, asOf: string) {
  const now = evaluationInstant(date, asOf);
  const parsed = candidates.safeParse(input);
  if (!parsed.success || new Set(parsed.data.map(c => c.id)).size !== parsed.data.length) {
    throw new EvidenceError("INVALID_EVIDENCE");
  }
  const ordered = parsed.data.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  function group(field: Field) {
    const members = ordered.filter(c => c.field === field);
    if (members.length > 16) throw new EvidenceError("INVALID_EVIDENCE");
    return members;
  }
  const fee = resolveField(group("fee"), date, now, c => c.field === "fee" ? c.value : undefined);
  const duration = resolveField(group("visit_duration"), date, now,
    c => c.field === "visit_duration" ? c.value : undefined);
  const hours = resolveField(group("hours"), date, now,
    c => c.field === "hours" ? datedWindow(c.value, date) : undefined);
  return {
    fee: fee.fact, visitDuration: duration.fact, hours: hours.fact,
    diagnostics: [...fee.diagnostics, ...duration.diagnostics, ...hours.diagnostics],
  };
}
