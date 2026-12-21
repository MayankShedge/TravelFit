import { auditRequest, guestAuditRequest, type GuestAuditRequest, type AuditRequest } from "@travelfit/contracts";
import { unanswered, limits, type GuestDetails, type Draft, type Estimate } from "./draft";

export type Errors = Record<string, string>;
type Validation = {
  errors: Errors;
  request?: AuditRequest | GuestAuditRequest;
  reconfirm?: { index:number; departures:[string,string] };
};

export function paise(value: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return;
  const [whole, fraction = ""] = value.split(".");
  const amount = Number(whole + fraction.padEnd(2, "0"));
  return amount <= 100_000_000 ? amount : undefined;
}

export function estimateReaders(errors: Errors) {
  function number(key: string, value: string, unit: "₹" | "min", min = 0) {
    if (unit === "₹") {
      const amount = paise(value);
      if (amount !== undefined) return amount;
      errors[key] = "Enter 0 to 1000000 without commas or ₹. Use up to two decimal places.";
    } else {
      const n = Number(value);
      if (/^\d+$/.test(value) && n >= min && n <= 1440) return n;
      errors[key] = `Enter ${min} to 1,440 whole minutes.`;
    }
    // An invalid field always blocks submission, including an empty amount.
    return undefined;
  }

  function range(key: string, field: Estimate, unit: "₹" | "min") {
    if (unanswered(field)) return null;
    const low = number(key + ".low", field.low, unit);
    const high = field.mode === "exact" ? low : number(key + ".high", field.high, unit);
    if (low !== undefined && high !== undefined && high < low) {
      errors[key + ".high"] = "Maximum must be at least the minimum.";
    }
    return [low, high];
  }

  return { number, range };
}

export function covers(window: [string,string] | undefined, departure: number[] | null) {
  return !!window && !!departure && departure.every(t=>Date.parse(window[0])<=t && t<=Date.parse(window[1]));
}

// Ordinary guest requests have no windows. Project just the departure bounds needed
// to filter the parsed copy. A missing duration leaves all later departures unbounded.
function applicable(draft:Draft, request:GuestAuditRequest):Validation {
  let low=Date.parse(request.depart), high=low;
  const stamp=(t:number)=>new Date(t+330*60000).toISOString().slice(0,16)+"+05:30";
  function excludeFrom(first:number) {
    for (const leg of request.legs.slice(first)) {
      leg.duration=null;
      leg.costPaise=null;
    }
  }
  for (const [index,leg] of request.legs.entries()) {
    if (!covers(draft.journeys[index]!.confirmed?.departures,[low,high])) {
      excludeFrom(index);
      if (stamp(high).startsWith(request.date)) {
        return {errors:{},request,reconfirm:{index,departures:[stamp(low),stamp(high)]}};
      }
      break;
    }
    const stop=request.stops[index];
    if (!stop) break;
    if (!leg.duration || stop.duration===null) {
      excludeFrom(index+1);
      break;
    }
    const open=stop.hours && !stop.hours.closed ? stop.hours.open : null;
    const earliest=Math.max(Date.parse(stop.start),open && open!=="none" ? Date.parse(open) : 0);
    const stay=(stop.duration+stop.breakAfter)*60000;
    low=Math.max(low+leg.duration[0]*60000,earliest)+stay;
    high=Math.max(high+leg.duration[1]*60000,earliest)+stay;
  }
  return {errors:{},request};
}

export function validate(draft: Draft): Validation {
  const errors: Errors = {};
  const { number, range } = estimateReaders(errors);
  const { date, release, visits, journeys } = draft;
  const calendar = new Date(date + "T00:00Z");
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !(calendar.valueOf() >= 0) ||
      calendar.toISOString().slice(0, 10) !== date) errors.date = "Choose a valid travel date.";
  function local(key: string, time: string) {
    const timestamp = date + "T" + time + "+05:30";
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || Date.parse(timestamp) < 0) {
      errors[key] = "Enter a valid time on the trip date.";
    }
    return timestamp;
  }
  const depart = local("depart", draft.depart);
  const deadline = local("deadline", draft.deadline);
  if (!errors.depart && !errors.deadline && deadline <= depart) {
    errors.deadline = "Return must be after departure on the same day.";
  }
  if ((release && !release.version) || !visits.length || visits.length > 10 || journeys.length !== visits.length + 1) {
    errors.route = "Add at least one visit. You can include up to 10.";
  }
  function operating(key: string, details: GuestDetails) {
    if (details.closure === "closed") return { closed: true };
    if (details.closure === "unknown" && limits.every(k => details.limits[k].mode === "unknown")) return null;
    function value(k: typeof limits[number]) {
      const field = details.limits[k];
      return field.mode === "time" ? local(key + "." + k, field.time) : field.mode === "none" ? "none" : null;
    }
    const open = value("open"), close = value("close");
    const ticketCutoff = value("ticketCutoff"), lastEntry = value("lastEntry");
    if (close && close !== "none") {
      if (open && open !== "none" && open >= close) errors[key + ".close"] = "Closing must be after opening.";
      if (ticketCutoff && ticketCutoff !== "none" && ticketCutoff > close) errors[key + ".ticketCutoff"] = "Ticket sales must end by closing.";
      if (lastEntry && lastEntry !== "none" && lastEntry > close) errors[key + ".lastEntry"] = "Last admission must be by closing.";
    }
    return { closed: details.closure === "unknown" ? null : false, open, close, ticketCutoff, lastEntry };
  }
  const candidate = {
    date, zone: "Asia/Kolkata", depart, deadline,
    capPaise: number("budget", draft.budget, "₹"),
    extrasPaise: range("extras", draft.extras, "₹"),
    stops: visits.map((v, i) => {
      const key = "v" + i;
      const common = { id: v.id, start: local(key + ".start", v.start),
        breakAfter: number(key + ".rest", v.rest, "min") };
      if (v.guest && !release) {
        const { name, admission, durationKnown } = v.guest;
        if (!guestAuditRequest.shape.stops.element.shape.name.safeParse(name).success) {
          errors[key + ".name"] = "Enter a place name of 1–100 characters without control characters.";
        }
        return { ...common, name, feePaise: range(key + ".fee", admission, "₹"),
          duration: durationKnown ? number(key + ".minutes", v.minutes, "min", 1) : null,
          hours: operating(key, v.guest) };
      }
      if (v.guest || !release?.items.some(item => item.id === v.id)) errors[key + ".id"] = "Select an available attraction.";
      return { ...common, duration: v.catalogue ? "catalogue" : number(key + ".minutes", v.minutes, "min", 1) };
    }),
    legs: journeys.map((leg, i) => ({
      duration: range("j" + i + ".minutes", leg.minutes, "min"),
      costPaise: range("j" + i + ".fare", leg.fare, "₹"),
    })),
  };
  if (Object.keys(errors).length) return { errors };
  const result = release ? auditRequest.safeParse({ ...candidate, version: release.version })
    : guestAuditRequest.safeParse({ ...candidate, mode: "guest" });
  if (!result.success) return { errors: { route: "Check the visit and itinerary details." } };
  if (draft.checkWindows && "mode" in result.data) return applicable(draft,result.data);
  return { errors, request: result.data };
}
