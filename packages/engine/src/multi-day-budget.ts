import type { MultiDayPlan } from "./multi-day-input.js";
import { evaluateScope, type Expense } from "./budget.js";
import { paise } from "./domain/money.js";
import { span } from "./domain/span.js";

type Amount = readonly [number,number] | null;
export interface Charge extends Expense {
  readonly date: string | null;
  readonly possibleDates: readonly string[];
  readonly quotedPaise: Amount;
}

// The overnight journey is a reference, never another charge. Keep the quote
// visible even if the departure falls outside the supplied evidence window.
export function charge(path:string, quotedPaise:Amount, date:string|null,
  possibleDates:readonly string[], applicable=true):Charge {
  const refs=Object.freeze([path]);
  const cost:Expense["cost"]=quotedPaise && applicable
    ? {kind:"traveller",value:span(paise(quotedPaise[0]),paise(quotedPaise[1])),refs}
    : {kind:"unknown",refs};
  return Object.freeze({path,quotedPaise,date,possibleDates:Object.freeze([...possibleDates]),cost:Object.freeze(cost)});
}

export function budgets(trip:MultiDayPlan,charges:readonly Charge[]) {
  function scope(date:string|null,cap:number|null) {
    const expenses=date===null ? charges : charges.filter(c=>c.date===date);
    const pending=date===null ? [] : charges.filter(c=>c.date===null && c.possibleDates.includes(date));
    const collectionComplete=!pending.length && !trip.overnights.some((night,i)=>
      night===null && (date===null || date===trip.days[i]!.date));
    const result=evaluateScope({expenses,collectionComplete},cap===null ? null : paise(cap));
    // Detail on individual expenses lives once in the cumulative findings.
    const findings=result.findings.filter(f=>date===null ||
      (f.code!=="COST_ASSUMPTION" && f.code!=="COST_UNRESOLVED"));
    return Object.freeze({...result,date,findings:Object.freeze(findings),
      unassigned:Object.freeze(pending.map(c=>c.path))});
  }
  const daily=Object.freeze(trip.days.map(d=>scope(d.date,d.capPaise)));
  const cumulative=scope(null,trip.capPaise);
  return Object.freeze({daily,cumulative,charges:Object.freeze(charges)});
}
