import type { AuditRequest, AuditResponse, GuestAuditRequest, GuestAuditResponse } from "@travelfit/contracts";

export type Finding = AuditResponse["findings"][number];
export type Attribution = AuditResponse["budget"]["evidence"][number];
export type Claim = AuditResponse["evidence"][number];

export const classifications = {
  verified: "Verified catalogue record",
  estimate: "Estimate, actual values may vary",
  traveller: "Provided by you",
  unknown: "Unknown",
  expired: "Expired evidence",
  conflict: "Conflicting evidence",
  reported: "Reported only, unverified",
} satisfies Record<Attribution["kind"], string>;

export const verdicts = {
  conflict: { tone: "conflict", icon: "!", title: "Conflict found", short: "Conflict",
    note: "A confirmed conflict breaks at least one requirement, even if other checks remain open." },
  needs_confirmation: { tone: "uncertain", icon: "?", title: "Needs confirmation", short: "Uncertain",
    note: "No conflict is proven, but missing details or uncertain ranges prevent a complete check." },
  meets_checked: { tone: "checked", icon: "✓", title: "Meets the checked requirements", short: "Checks passed",
    note: "Budget and timing passed under the supplied assumptions. This does not guarantee feasibility or safety." },
} as const;

export function money(paise: number) {
  const digits = String(paise).padStart(3, "0");
  const fraction = digits.slice(-2);
  return "₹" + BigInt(digits.slice(0, -2)).toLocaleString("en-IN") + (fraction === "00" ? "" : "." + fraction);
}

export function bounds<T>(pair: [T, T] | null, format: (value: T) => string) {
  if (!pair) return "Unknown";
  return pair[0] === pair[1] ? format(pair[0]) : pair.map(format).join(" – ");
}

// The shared contract already requires local minute timestamps with +05:30.
export function clock(value: string, tripDate: string) {
  const hour = Number(value.slice(11, 13));
  const date = value.startsWith(tripDate) ? "" : value.slice(0, 10) + " ";
  return date + (hour % 12 || 12) + value.slice(13, 16) + (hour < 12 ? " AM" : " PM");
}

export const labels: Record<string, string> = {
  OVER_CAP: "Minimum budget overrun", COST_RANGE: "Possible budget overrun",
  COST_UNRESOLVED: "Unresolved expense", INCOMPLETE_EXPENSES: "Missing expenses",
  COST_ASSUMPTION: "Cost assumption", ASSUMPTION: "Timing assumption", UNRESOLVED: "Missing confirmation",
  OVERLAP: "Overlapping visits", LATE_ARRIVAL: "Late arrival", CLOSED: "Closed on this date",
  BEFORE_OPEN: "Before opening", TICKET_CUTOFF: "Ticket cutoff", LAST_ENTRY: "Last entry",
  AFTER_CLOSE: "Closing time", RETURN_LATE: "Late return", RETURN_RANGE: "Possible late return",
  RETURN_UNKNOWN: "Return time unknown",
};

const timingLabels: Record<string, string> = {
  OVERLAP: "Previous visit and break finish", LATE_ARRIVAL: "Arrival", TICKET_CUTOFF: "Ticket purchase",
  LAST_ENTRY: "Entry", AFTER_CLOSE: "Exit", RETURN_LATE: "Return", RETURN_RANGE: "Return",
};

export function explain(finding: Finding, evidence?: Attribution) {
  const { code, overrunPaise, lateMinutes, status } = finding;
  if (overrunPaise !== undefined) {
    if (code === "OVER_CAP") return "You are over budget by at least " + money(overrunPaise);
    if (code === "COST_RANGE") return "Known costs could exceed your budget by up to " + money(overrunPaise);
  }
  if (lateMinutes !== undefined && Object.hasOwn(timingLabels, code)) {
    const qualifier = status === "conflict" ? " is at least " : " may be ";
    return timingLabels[code] + qualifier + lateMinutes + (lateMinutes === 1 ? " minute late" : " minutes late");
  }
  if (code === "COST_UNRESOLVED" && evidence) {
    return classifications[evidence.kind] + ". This expense is excluded from the subtotal";
  }
  // Older responses and unfamiliar codes remain readable without interpreting prose.
  return finding.reason;
}

export const restrictions = {
  closed: "Open on this date", open: "Opening time", close: "Closing time",
  ticketCutoff: "Ticket sales cutoff", lastEntry: "Last admission",
};

type Hours = GuestAuditRequest["stops"][number]["hours"];

export function operatingValues(hours: Hours, date: string) {
  if (hours?.closed) return { closed: "Assumed closed" };
  const value = (limit: string | null | undefined) =>
    !limit ? "Unknown" : limit === "none" ? "Assumed unrestricted" : clock(limit, date);
  return {
    closed: hours?.closed === false ? "Assumed open" : "Unknown",
    open: value(hours?.open), close: value(hours?.close),
    ticketCutoff: value(hours?.ticketCutoff), lastEntry: value(hours?.lastEntry),
  };
}

export function target(path: string, count: number, guest?: GuestAuditRequest) {
  const limit = /^stops\[(\d+)\]\.hours(?:\.(closed|open|close|ticketCutoff|lastEntry))?$/.exec(path);
  if (guest && limit) {
    const i = Number(limit[1]);
    const key = (limit[2] ?? "closed") as keyof typeof restrictions;
    const hours = guest.stops[i]?.hours;
    const timed = key !== "closed" && hours && !hours.closed && hours[key] && hours[key] !== "none";
    const restriction = limit[2] ? restrictions[key] : "Opening hours";
    return { restriction, label: "Visit " + (i + 1) + " · " + restriction,
      value: operatingValues(hours ?? null, guest.date)[key],
      field: "v" + i + "." + key + (timed ? ".time" : "") };
  }
  const leg = /^legs\[(\d+)\]\.(duration|costPaise)$/.exec(path);
  if (leg) {
    const i = Number(leg[1]);
    const name = i === 0 ? "Outbound" : i === count ? "Return" : "Journey " + (i + 1);
    return { label: name + (leg[2] === "duration" ? " travel time" : " fare"),
      field: "j" + i + (leg[2] === "duration" ? ".minutes" : ".fare") };
  }
  const stop = /^stops\[(\d+)\]\.(fee|hours|start|duration|breakAfter)$/.exec(path);
  if (stop) {
    const i = Number(stop[1]);
    const kind = stop[2]!;
    const names: Record<string, string> = { fee: "entry fee", hours: "opening hours", start: "planned start",
      duration: "visit duration", breakAfter: "break" };
    return { label: "Visit " + (i + 1) + " · " + names[kind],
      field: "v" + i + "." + (!guest && (kind === "fee" || kind === "hours") ? "id" : kind) };
  }
  switch (path) {
    case "capPaise": return { label: "Budget", field: "budget" };
    case "deadline": return { label: "Return deadline", field: "deadline" };
    case "depart": return { label: "Departure", field: "depart" };
    case "expenses":
    case "extrasPaise": return { label: "Additional expenses", field: "extras" };
    default: return { label: "Trip details", field: "date" };
  }
}

export function supplied(path: string, request: AuditRequest | GuestAuditRequest) {
  const fee = /^stops\[(\d+)\]\.fee$/.exec(path);
  if (fee && "mode" in request) return bounds(request.stops[Number(fee[1])]?.feePaise ?? null, money);
  if (path === "extrasPaise") return bounds(request.extrasPaise, money);
  const leg = /^legs\[(\d+)\]\.(duration|costPaise)$/.exec(path);
  if (leg) {
    const item = request.legs[Number(leg[1])];
    if (item) return leg[2] === "duration" ? bounds(item.duration, n => n + " min") : bounds(item.costPaise, money);
  }
  const visit = /^stops\[(\d+)\]\.duration$/.exec(path);
  if (visit) {
    const value = request.stops[Number(visit[1])]?.duration;
    if (typeof value === "number") return value + " min";
  }
  return undefined;
}

export function costLabel(entry: Attribution, result: AuditResponse | GuestAuditResponse, request: AuditRequest | GuestAuditRequest) {
  if (entry.kind === "traveller") return supplied(entry.path, request);
  if ("evidence" in result && (entry.kind === "verified" || entry.kind === "estimate")) {
    const claim = result.evidence.find(c => entry.refs.includes(c.id) && c.status === entry.kind && c.valuePaise);
    if (claim?.valuePaise) return bounds(claim.valuePaise, money);
  }
  return classifications[entry.kind];
}

// Describe the server's proof status, never infer optimality from the audit verdict.
export function searchNote({status,search}:{status:string;search:{complete:boolean;evidenceLimited:boolean}}) {
  return [
    status==="proven_optimum" ? "Best within permitted choices and supplied estimates." :
    status==="proven_infeasible" ? "No permitted choice meets the checked requirements." :
    status==="best_known" ? "A better option may exist." : "No confirmed option yet. Feasibility remains open.",
    !search.complete && "The search stopped at its limit.",
    search.evidenceLimited && "Some choices lacked usable evidence.",
  ].filter(Boolean).join(" ");
}
