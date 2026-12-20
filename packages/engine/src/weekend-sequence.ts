import { walkSlots } from "./bounded-sequence.js";
import { auditMultiDay } from "./multi-day.js";
import type { MultiDayPlan } from "./multi-day-input.js";
import { better, type Selection } from "./optimize.js";
import type { SlotPermission } from "./sequence.js";

type Leg=MultiDayPlan["legs"][number];
type Alternative=Omit<Leg,"depart">;
const pair=(l:Alternative)=>l.from+">"+l.to;
const covers=(l:Alternative|undefined,t:string)=>l?.departures && l.departures[0]<=t && t<=l.departures[1];

// The API supplies a parsed, frozen itinerary. Visits carry their evidence and
// breaks. Starts and planned departures belong to fixed chronological slots.
export function sequenceWeekend(plan:MultiDayPlan, permissions:readonly SlotPermission[],
  alternatives:readonly Alternative[], nodeLimit:number) {
  const {stops,legs}=plan;
  const n=stops.length;
  if(!Object.isFrozen(plan) || !n || n>8 || permissions.length>56 || alternatives.length>72 ||
    !Number.isInteger(nodeLimit) || nodeLimit<1 || nodeLimit>2048) throw new RangeError("Unsupported weekend search");
  const pinned=new Set(plan.overnights.flatMap(o=>o?.kind==="journey"?[o.from,o.to]:[]));
  const ids=stops.map(s=>s.id);
  const allowed=ids.map((_,i)=>new Set([i]));
  for(const [id,slot] of permissions) {
    const i=ids.indexOf(id), j=ids.indexOf(slot);
    if(i<0 || j<0 || pinned.has(id) || pinned.has(slot) || allowed[j]!.has(i) ||
      stops[i]!.start.slice(0,10)!==stops[j]!.start.slice(0,10)) throw new RangeError("Invalid weekend movement");
    allowed[j]!.add(i);
  }
  const original=new Map(legs.map(l=>[pair(l),l]));
  const extras=new Map(alternatives.map(l=>[pair(l),l]));
  if(extras.size!==alternatives.length) throw new RangeError("Duplicate directed evidence");
  type Choice=Pick<Selection,"ordinals"|"priority"|"upperCost"|"upperReturn">;
  const winner:{best:Choice|null}={best:null};
  let missing=0,uncertain=0,infeasible=0,feasible=0;
  const candidates=allowed.map(set=>ids.map((_,i)=>i).filter(i=>set.has(i)));
  const tree=walkSlots(candidates,nodeLimit,order=>{
    const visits=order.map((i,j)=>Object.freeze({...stops[i]!,start:stops[j]!.start}));
    const route=["@origin",...visits.map(v=>v.id),"@return"];
    const journeys:Leg[]=[];
    for(const [i,slot] of legs.entries()) {
      const key=route[i]+">"+route[i+1];
      const prior=original.get(key);
      const source=pair(slot)===key ? slot : covers(prior,slot.depart) ? prior : extras.get(key);
      if(!source || (source!==slot && !covers(source,slot.depart))) { missing++; return; }
      journeys.push(Object.freeze({...source,depart:slot.depart}));
    }
    const result=auditMultiDay(Object.freeze({...plan,stops:Object.freeze(visits),legs:Object.freeze(journeys)}));
    // Even a known conflict cannot establish complete evidence for the search.
    if(result.findings.some(f=>f.status==="unknown")) { uncertain++; return; }
    if(result.verdict==="conflict") { infeasible++; return; }
    if(result.verdict!=="meets_checked" || !result.schedule.returnAt) { uncertain++; return; }
    feasible++;
    const rank={priority:0,ordinals:order.slice(),upperCost:result.budget.cumulative.knownCostPaise[1],
      upperReturn:result.schedule.returnAt[1]};
    if(!winner.best || better(rank,winner.best)) winner.best=rank;
  });
  const complete=tree.eligible===tree.evaluated;
  const evidenceLimited=missing+uncertain>0;
  const proven=complete && !evidenceLimited;
  const search={...tree,nodeLimit,complete,evidenceLimited,missing,uncertain,infeasible,feasible,
    audits:tree.evaluated-missing,unvisited:tree.eligible-tree.evaluated};
  const selected=winner.best?.ordinals.map(i=>ids[i]!) ?? null;
  const status=selected ? proven?"proven_optimum":"best_known" : proven?"proven_infeasible":"none_found";
  return {status,search,selected} as const;
}
