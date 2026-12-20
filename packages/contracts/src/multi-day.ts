import { z } from "zod";
import { catalogueId, connection, guestStop, leg, localTime, minutes, money, range, times } from "./itinerary-fields.js";

const daily = z.strictObject({
  date: z.iso.date().refine(date => date >= "1970-01-01"),
  capPaise: money.nullable(),
  extrasPaise: range(money).nullable(),
});
const visit = guestStop.extend({ duration: range(minutes.min(1)).nullable() });
const journey = connection.extend({
  ...leg.shape,
  depart: localTime, // planned departure, independent of evidence applicability
  departures: times,
});
const overnight = z.discriminatedUnion("kind", [
  z.strictObject({ kind:z.literal("stay"), id:catalogueId, start:localTime, end:localTime,
    costPaise:range(money).nullable() }),
  connection.extend({ kind:z.literal("journey") }),
]).nullable();

type Immutable<T> = T extends object ? { readonly [K in keyof T]: Immutable<T[K]> } : T;

// Only detached schema output reaches this point. Freeze nested ranges and records too.
function immutable<T>(value:T):Immutable<T> {
  if (value && typeof value==="object") {
    for (const child of Object.values(value)) immutable(child);
    Object.freeze(value);
  }
  return value as Immutable<T>;
}

const dated = (v:string|null):v is string => v!==null && v!=="none";
const dateOf = (time:string) => time.slice(0,10);
const dateIndex = (date:string) => Date.parse(date+"T00:00:00Z") / 86400000;

// Only the dedicated multi-day audit consumes this planning contract.
export const multiDayItinerary = z.strictObject({
  version:z.literal("multi-day-1"), zone:z.literal("Asia/Kolkata"),
  days:z.array(daily).min(2).max(3), capPaise:money.nullable(), deadline:localTime,
  stops:z.array(visit).min(1).max(10), legs:z.array(journey).min(2).max(11),
  overnights:z.array(overnight).min(1).max(2),
}).superRefine(({days,deadline,stops,legs,overnights},ctx)=>{
  function invalid(path:(string|number)[],message:string) {
    ctx.addIssue({code:"custom",path,message});
  }
  if (days.length<2 || days.length>3 || !stops.length || stops.length>10) return;
  const dates=days.map(day=>day.date);
  const dayOf=(time:string)=>dates.indexOf(dateOf(time));
  const last=dates.length-1;
  if (dates.some((date,i)=>dateIndex(date)!==dateIndex(dates[0]!)+i)) {
    invalid(["days"],"Expected consecutive local dates");
  }
  if (dayOf(deadline)!==last) invalid(["deadline"],"Return deadline must be on the final date");
  if (overnights.length!==last) return invalid(["overnights"],"Declare each night, using null when unknown");
  if (legs.length!==stops.length+1) return invalid(["legs"],"Expected one journey between each pair of points");

  const path=["@origin",...stops.map(s=>s.id),"@return"];
  const ids=new Set(path);
  if (ids.size!==path.length) invalid(["stops"],"Repeated occurrence ID");
  const start=legs[0]!.depart;
  if (dayOf(start)!==0) invalid(["legs",0,"depart"],"Departure must be on the first date");

  // Validate the order of planned instants only. Duration and cost feasibility belong to the auditor.
  legs.forEach(({from,to,depart,departures},i)=>{
    if (from!==path[i] || to!==path[i+1]) invalid(["legs",i],"Journey does not match the ordered route");
    const day=dayOf(depart);
    if (day<0 || depart<(stops[i-1]?.start ?? start) || depart>(stops[i]?.start ?? deadline)) {
      invalid(["legs",i,"depart"],"Journey departure outside planned sequence");
    }
    if (departures) {
      const first=dayOf(departures[0]), end=dayOf(departures[1]);
      if (first<0 || end<0 || day<first || day>end || end-first>1) {
        invalid(["legs",i,"departures"],"Expected a dated window on the departure day or across its midnight");
      }
    }
  });

  stops.forEach(({start:planned,hours},i)=>{
    const day=dayOf(planned);
    if (day<0 || planned>=deadline || (i>0 && planned<=stops[i-1]!.start)) {
      invalid(["stops",i,"start"],"Expected increasing visit starts before final return");
    }
    if (!hours || hours.closed) return;
    const {open,close,lastEntry,ticketCutoff}=hours;
    const latest=dated(close) ? dayOf(close) : day;
    if ((dated(open) && dayOf(open)!==day) || latest<day || latest>day+1 ||
        (dated(open) && dated(close) && open>=close) ||
        [lastEntry,ticketCutoff].some(t=>dated(t) &&
          (dayOf(t)<day || dayOf(t)>latest || (dated(close) && t>close)))) {
      invalid(["stops",i,"hours"],"Invalid opening or cutoff for this visit date");
    }
  });

  overnights.forEach((night,i)=>{
    if (!night) return;
    if (night.kind==="journey") {
      const edge=legs.find(j=>j.from===night.from && j.to===night.to);
      const midnight=Date.parse(dates[i+1]+"T00:00+05:30");
      if (!edge || dayOf(edge.depart)!==i || (edge.duration &&
          Date.parse(edge.depart)+edge.duration[1]*60000<midnight)) {
        invalid(["overnights",i],"Expected an existing journey that can reach the next day");
      }
      return;
    }
    const previous=overnights[i-1];
    if (ids.has(night.id) || dayOf(night.start)!==i || dayOf(night.end)!==i+1 ||
        night.start<start || night.end>deadline || night.start>=night.end ||
        stops.some(s=>night.start<=s.start && s.start<night.end) ||
        legs.some(j=>night.start<=j.depart && j.depart<night.end) ||
        (previous?.kind==="stay" && previous.end>night.start)) {
      invalid(["overnights",i],"Invalid or overlapping overnight commitment");
    }
    ids.add(night.id);
  });
}).transform(value=>immutable(value));

export type MultiDayItinerary = z.infer<typeof multiDayItinerary>;

// A single charge is bounded by money. A subtotal can include 10 admissions,
// 11 fares, two stays and three dated extras.
const verdict=z.enum(["conflict","needs_confirmation","meets_checked"]);
const path=z.string().min(1).max(129);
const projection=range(z.int().nonnegative()).nullable();
const scope=z.strictObject({
  verdict,capPaise:money.nullable(),knownCostPaise:range(z.int().min(0).max(2_600_000_000)),
  costComplete:z.boolean(),knownExpenseCount:z.int().min(0).max(26),
  unassigned:z.array(path).max(26),
});
const charge=z.strictObject({
  path,date:daily.shape.date.nullable(),possibleDates:z.array(daily.shape.date).max(3),
  quotedPaise:range(money).nullable(),supportedPaise:range(money).nullable(),
}).refine(c=>!c.supportedPaise || c.supportedPaise.every((n,i)=>n===c.quotedPaise?.[i]));
const finding=z.strictObject({
  code:z.enum(["CAP_UNKNOWN","ACCOUNTING_DATE","STAY_LATE","STAY_AFTER_RETURN","NIGHT_UNKNOWN",
    "NIGHT_CROSSING","DEPARTURE_LATE","DEPARTURE_WINDOW","TRAVEL_UNKNOWN","LATE_ARRIVAL",
    "VISIT_UNKNOWN","HOURS_UNKNOWN","HOURS_DATE","CLOSED","BEFORE_OPEN","TICKET_CUTOFF",
    "LAST_ENTRY","AFTER_CLOSE","RETURN_LATE","RETURN_RANGE","RETURN_UNKNOWN",
    "COST_UNRESOLVED","INCOMPLETE_EXPENSES","OVER_CAP","COST_RANGE"]),
  status:z.enum(["conflict","unknown"]),path,date:daily.shape.date.nullable(),reason:z.string().min(1).max(256),
});

export const multiDayAuditResponse=z.strictObject({
  version:z.literal("multi-day-audit-1"),inputVersion:z.literal("multi-day-1"),zone:z.literal("Asia/Kolkata"),
  verdict,findings:z.array(finding).max(256),overnights:z.array(overnight).min(1).max(2),
  schedule:z.strictObject({
    verdict,unit:z.literal("epoch-minute"),deadline:z.int().nonnegative(),returnAt:projection,
    visits:z.array(z.strictObject({id:catalogueId,start:projection,completion:projection})).min(1).max(10),
    journeys:z.array(connection.extend({departure:projection,arrival:projection})).min(2).max(11),
  }),
  budget:z.strictObject({
    daily:z.array(scope.extend({date:daily.shape.date})).min(2).max(3),
    cumulative:scope.extend({date:z.null(),unassigned:z.array(path).max(0)}),
    charges:z.array(charge).min(5).max(26),
  }),
}).refine(({schedule,budget,overnights})=>{
  const ids=schedule.visits.map(v=>v.id);
  const route=["@origin",...ids,"@return"];
  const dates=budget.daily.map(d=>d.date);
  const edges=schedule.journeys.map(j=>j.from+">"+j.to);
  const stays=overnights.flatMap(n=>n?.kind==="stay" ? [n.id] : []);
  const expected=new Set([...ids,...edges,...stays,...dates.map(d=>"extras:"+d)]);
  const costs=new Map(budget.charges.map(c=>[c.path,c]));
  return new Set(ids).size===ids.length && schedule.journeys.length===ids.length+1 &&
    schedule.journeys.every((j,i)=>j.from===route[i] && j.to===route[i+1]) &&
    dates.length===overnights.length+1 && dates.every((d,i)=>dateIndex(d)===dateIndex(dates[0]!)+i) &&
    overnights.every(n=>n?.kind!=="journey" || edges.includes(n.from+">"+n.to)) &&
    costs.size===expected.size && costs.size===budget.charges.length && budget.charges.every(c=>expected.has(c.path) &&
      (c.date===null || dates.includes(c.date)) && c.possibleDates.every(d=>dates.includes(d))) &&
    budget.daily.every(d=>d.unassigned.every(key=>{
      const c=costs.get(key);
      return c?.date===null && c.possibleDates.includes(d.date);
    }));
});
export type MultiDayAuditResponse=z.infer<typeof multiDayAuditResponse>;
