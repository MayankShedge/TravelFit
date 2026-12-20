import type { MultiDayPlan } from "./multi-day-input.js";
import type { BudgetFinding, BudgetResult } from "./budget.js";
import { tripCalendar } from "./domain/calendar.js";
import { minutes } from "./domain/duration.js";
import { span, type Span } from "./domain/span.js";
import type { EpochMinute } from "./domain/time.js";
import { budgets, charge, type Charge } from "./multi-day-budget.js";
import { after, finishVisit, waitUntil, type Time } from "./schedule.js";

type Code = BudgetFinding["code"] | "CAP_UNKNOWN" | "ACCOUNTING_DATE" | "STAY_LATE" | "STAY_AFTER_RETURN"
  | "NIGHT_UNKNOWN" | "NIGHT_CROSSING" | "DEPARTURE_LATE" | "DEPARTURE_WINDOW" | "TRAVEL_UNKNOWN"
  | "LATE_ARRIVAL" | "VISIT_UNKNOWN" | "HOURS_UNKNOWN" | "HOURS_DATE" | "CLOSED" | "BEFORE_OPEN"
  | "TICKET_CUTOFF" | "LAST_ENTRY" | "AFTER_CLOSE" | "RETURN_LATE" | "RETURN_RANGE" | "RETURN_UNKNOWN";
export interface MultiDayFinding {
  readonly code:Code;
  readonly status:BudgetFinding["status"];
  readonly path:string;
  readonly date:string|null;
  readonly reason:string;
}
type Range=Span<EpochMinute>;
type JourneyProjection={readonly from:string;readonly to:string;readonly departure:Range|null;readonly arrival:Range|null};
type VisitProjection={readonly id:string;readonly start:Range|null;readonly completion:Range|null};
const duration=(value:readonly [number,number]|null)=>value && span(minutes(value[0]),minutes(value[1]));

// The caller supplies the immutable output of multiDayItinerary.parse.
// No schema library, host timezone, system clock or provider is used at runtime.
export function auditMultiDay(trip:MultiDayPlan) {
  if (trip.version!=="multi-day-1" || !Object.isFrozen(trip)) throw new TypeError("Expected a parsed multi-day itinerary");
  const calendar=tripCalendar(trip.days[0]!.date,trip.days.length,trip.zone);
  const {instant}=calendar;
  const first=instant(trip.legs[0]!.depart);
  const deadline=instant(trip.deadline);
  const last=instant(trip.days.at(-1)!.date+"T23:59+05:30");
  const dateAt=(at:EpochMinute)=>at>last ? null : calendar.locate(at).date;
  const findings:MultiDayFinding[]=[];
  const charges:Charge[]=[];
  const accounting:MultiDayFinding[]=[];
  const journeys:JourneyProjection[]=[];
  // Keep lower bounds for overnight checks even when no full projection exists.
  const crossings=new Map<string,{departure:Time,arrival:Time}>();
  const visits:VisitProjection[]=[];
  let ready:Time={earliest:first,range:span(first,first)};

  function report(code:Code,status:MultiDayFinding["status"],path:string,date:string|null,reason:string) {
    findings.push(Object.freeze({code,status,path,date,reason}));
  }

  function check(time:Time,limit:EpochMinute,code:Code,path:string,label:string) {
    const late=time.earliest-limit;
    if (late>0) report(code,"conflict",path,dateAt(limit),label+" at least "+late+" min late");
    else if (!time.range) report(code,"unknown",path,dateAt(limit),label+" cannot be confirmed");
    else if (time.range[1]>limit) report(code,"unknown",path,dateAt(limit),
      label+" may be "+(time.range[1]-limit)+" min late");
  }

  // Projected instants can run outside the trip. Never clamp them into a budget day.
  function account(path:string,amount:Charge["quotedPaise"],when:Time,applicable=true) {
    const lo=dateAt(when.earliest);
    const hi=when.range && dateAt(when.range[1]);
    const date=lo===hi ? lo : null;
    const possible=trip.days.map(d=>d.date).filter(d=>lo!==null && d>=lo && (!hi || d<=hi));
    if (!date) accounting.push(Object.freeze({code:"ACCOUNTING_DATE",status:"unknown",path,date:null,
      reason:"Cannot assign a single trip date. Possible trip dates include "+(possible.join(", ") || "none within the trip")}));
    charges.push(charge(path,amount,date,possible,applicable));
  }

  // Insert fixed stays before the next planned event. A stay after a leg checks
  // arrival, whereas one before a leg checks completion of the preceding break.
  const stays=trip.overnights.flatMap(n=>n?.kind==="stay" ? [n] : []);
  let nextStay=0;
  function before(event:EpochMinute) {
    while (nextStay<stays.length) {
      const stay=stays[nextStay]!;
      const start=instant(stay.start);
      if (start>event) break;
      check(ready,start,"STAY_LATE","stay:"+stay.id,"Arrival for fixed stay");
      ready=waitUntil(ready,instant(stay.end));
      nextStay++;
    }
  }

  for (const [i,leg] of trip.legs.entries()) {
    const key=leg.from+">"+leg.to;
    const planned=instant(leg.depart);
    before(planned);
    check(ready,planned,"DEPARTURE_LATE",key,"Readiness for departure");
    const departure=waitUntil(ready,planned);
    const window=leg.departures && calendar.interval(...leg.departures).bounds;
    const covered=!!(window && departure.range && window[0]<=departure.range[0] && departure.range[1]<=window[1]);
    if (!covered) report("DEPARTURE_WINDOW","unknown",key,dateAt(planned),
      "Confirm travel time and fare for the entire projected departure interval");
    account(key,leg.costPaise,departure,covered);
    if (!leg.duration) report("TRAVEL_UNKNOWN","unknown",key,dateAt(planned),"Travel duration is unknown");
    const arrival=after(departure,covered ? duration(leg.duration) : null);
    crossings.set(key,{departure,arrival});
    journeys.push(Object.freeze({from:leg.from,to:leg.to,departure:departure.range,arrival:arrival.range}));
    ready=arrival;

    const visit=trip.stops[i];
    if (!visit) break;
    const slot=instant(visit.start);
    before(slot);
    const date=dateAt(slot);
    check(ready,slot,"LATE_ARRIVAL",visit.id,"Arrival for visit");
    const hours=visit.hours;
    const operating=hours && !hours.closed ? hours : null;
    if (!hours || (operating && [operating.closed,operating.open,operating.close,operating.lastEntry,
      operating.ticketCutoff].includes(null))) {
      report("HOURS_UNKNOWN","unknown",visit.id,date,"Dated operating restrictions are incomplete");
    }
    const open=operating?.open;
    const opening=open && open!=="none" ? instant(open) : undefined;
    if (hours?.closed) report("CLOSED","conflict",visit.id,date,"Closed on the planned visit date");
    if (opening!==undefined && slot<opening) report("BEFORE_OPEN","conflict",visit.id,date,"Visit is planned before opening");
    const start=waitUntil(ready,slot,opening);
    const sameDate=start.range && start.range.every(t=>dateAt(t)===date);
    if (!sameDate) {
      report("HOURS_DATE","unknown",visit.id,date,"Recheck opening evidence for the actual visit date");
    }
    account(visit.id,visit.feePaise,start);
    if (!visit.duration) report("VISIT_UNKNOWN","unknown",visit.id,date,"Visit duration is unknown");
    const completion=finishVisit(start,duration(visit.duration));
    if (operating && dateAt(start.earliest)===date) {
      for (const [field,code,label] of [["ticketCutoff","TICKET_CUTOFF","Ticket purchase"],
        ["lastEntry","LAST_ENTRY","Entry"],["close","AFTER_CLOSE","Exit"]] as const) {
        const limit=operating[field];
        if (!limit || limit==="none") continue;
        const projected=field==="close" ? completion : start;
        const cutoff=instant(limit);
        // With an uncertain date only a proven miss of the dated slot is conclusive.
        if (sameDate || projected.earliest>cutoff) check(projected,cutoff,code,visit.id,label);
      }
    }
    visits.push(Object.freeze({id:visit.id,start:start.range,completion:completion.range}));
    const pause=minutes(visit.breakAfter);
    ready=after(completion,span(pause,pause));
  }

  for (const [i,night] of trip.overnights.entries()) {
    const date=trip.days[i]!.date;
    if (!night) {
      report("NIGHT_UNKNOWN","unknown","night:"+date,date,"Confirm overnight arrangements and any charges");
    } else if (night.kind==="stay") {
      charges.push(charge(night.id,night.costPaise,date,[date]));
      if (instant(night.start)>instant(trip.legs.at(-1)!.depart)) {
        report("STAY_AFTER_RETURN","conflict","stay:"+night.id,date,"Stay scheduled after the final return leg begins");
      }
    } else {
      const midnight=instant(trip.days[i+1]!.date+"T00:00+05:30");
      const key=night.from+">"+night.to;
      const {departure,arrival}=crossings.get(key)!;
      if (departure.earliest>=midnight || (arrival.range && arrival.range[1]<midnight)) {
        report("NIGHT_CROSSING","conflict",key,date,"Journey cannot cover the committed midnight");
      } else if (!departure.range || !arrival.range || departure.range[1]>=midnight || arrival.earliest<midnight) {
        report("NIGHT_CROSSING","unknown",key,date,"Journey may not cover the committed midnight");
      }
    }
  }
  if (ready.earliest>deadline) check(ready,deadline,"RETURN_LATE","@return","Final return");
  else if (ready.range) check(ready,deadline,"RETURN_RANGE","@return","Final return");
  else report("RETURN_UNKNOWN","unknown","@return",dateAt(deadline),"Final arrival time is unresolved");

  function verdict(rows:readonly MultiDayFinding[]):BudgetResult["verdict"] {
    return rows.some(f=>f.status==="conflict") ? "conflict"
      : rows.some(f=>f.status==="unknown") ? "needs_confirmation" : "meets_checked";
  }
  const schedule=Object.freeze({verdict:verdict(findings),journeys:Object.freeze(journeys),
    visits:Object.freeze(visits),returnAt:ready.range,deadline});
  findings.push(...accounting);
  for (const day of trip.days) charges.push(charge("extras:"+day.date,day.extrasPaise,day.date,[day.date]));
  const budget=budgets(trip,charges);
  const dates=new Map(charges.map(c=>[c.path,c.date]));
  for (const scope of [...budget.daily,budget.cumulative]) {
    const key=scope.date ? "day:"+scope.date : "trip";
    if (scope.capPaise===null) report("CAP_UNKNOWN","unknown",key,scope.date,"No confirmed budget cap");
    for (const f of scope.findings) {
      if (f.status==="advisory") continue;
      const item=f.code==="COST_UNRESOLVED";
      report(f.code,f.status,item ? f.path : key,item ? dates.get(f.path) ?? null : scope.date,f.reason);
    }
  }
  return Object.freeze({version:"multi-day-audit-1" as const,verdict:verdict(findings),budget,
    findings:Object.freeze(findings),schedule});
}
