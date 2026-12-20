import { weekendOrder, type WeekendSequenceRequest, type MultiDayAuditResponse } from "@travelfit/contracts";
import { estimate } from "./draft";
import { edge, validateWeekend, type WeekendDraft } from "./weekendDraft";

// Keep the editor's original text, stable IDs and dormant ranges. Slot times
// stay fixed. Transfer evidence from the selected directed pair, never its reverse.
export function replayOrder(d:WeekendDraft,input:WeekendSequenceRequest,audit:MultiDayAuditResponse) {
  const ids=audit.schedule.visits.map(v=>v.id);
  const plan=weekendOrder(input,ids);
  const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
  if(!same(audit.overnights,plan.overnights) || audit.schedule.deadline!==Date.parse(plan.deadline)/60000 ||
    audit.budget.cumulative.capPaise!==plan.capPaise ||
    audit.budget.daily.some((v,i)=>v.date!==plan.days[i]?.date || v.capPaise!==plan.days[i]?.capPaise) ||
    audit.schedule.visits.some((v,i)=>v.start?.some(t=>t!==Date.parse(plan.stops[i]!.start)/60000) ?? true) ||
    audit.schedule.journeys.some((v,i)=>v.departure?.some(t=>t!==Date.parse(plan.legs[i]!.depart)/60000) ?? true))
    throw new Error("Mismatched weekend preview");
  const stops=ids.map((id,i)=>({...d.stops.find(s=>s.id===id)!,start:d.stops[i]!.start}));
  const legs=plan.legs.map((l,i)=>{
    const key=l.from+">"+l.to;
    const prior=d.legs.findIndex(v=>edge(v)===key);
    const {day,depart}=d.legs[i]!;
    if(prior>=0 && same({...input.itinerary.legs[prior],depart:l.depart},l)) return {...d.legs[prior]!,day,depart};
    const [lo,hi]=l.departures!;
    const [a,b]=l.duration!,[x,y]=l.costPaise!;
    const rupees=(n:number)=>Math.floor(n/100)+"."+String(n%100).padStart(2,"0");
    return {from:l.from,to:l.to,day,depart,window:"range" as const,low:lo.slice(11,16),high:hi.slice(11,16),
      next:lo.slice(0,10)!==hi.slice(0,10),minutes:estimate(String(a),a===b?"":String(b)),
      fare:estimate(rupees(x),x===y?"":rupees(y))};
  });
  const next={...d,stops,legs};
  const request=validateWeekend(next).request;
  if(!request || !same(plan,request)) throw new Error("Weekend evidence changed");
  return {next,request};
}
