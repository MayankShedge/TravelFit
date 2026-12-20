import { guestSequenceRequest, sequenceConnections, type Movement, type GuestSequenceRequest, type GuestSequenceResponse,
  guestOptimizationRequest, journeyCoverage, type GuestAuditRequest, type GuestAuditResponse,
  type GuestOptimizationRequest, type GuestOptimizationResponse } from "@travelfit/contracts";
import { estimate, route, type Draft, type Estimate } from "./draft";
import { estimateReaders, validate, type Errors } from "./validate";

export type Window = [string,string];
export type Pair = { from:string; to:string };
export type Shortcut = Pair & { window:Window; minutes:Estimate; fare:Estimate };
export type Options = {
  priorities: Record<string,string>;
  windows: Record<string,Window>;
  shortcuts: Shortcut[];
};
export const emptyOptions:Options = { priorities:{}, windows:{}, shortcuts:[] };
export const pairKey = ({from,to}:Pair) => from+">"+to;
export const points = (input:GuestAuditRequest) => ["@origin",...input.stops.map(s=>s.id),"@return"];

export function relevant(path:string[], priorities:Options["priorities"], pair:Pair) {
  const i=path.indexOf(pair.from), j=path.indexOf(pair.to);
  return i>=0 && j>i+1 && path.slice(i+1,j).every(id=>priorities[id]!==undefined);
}

// Keep permissions by occurrence and windows only while the same dated journey survives.
export function revised(options:Options, before:Draft, after:Draft):Options {
  const priorities=Object.fromEntries(Object.entries(options.priorities).filter(([id])=>after.visits.some(v=>v.id===id)));
  const windows=Object.fromEntries(Object.entries(options.windows).filter(([key])=>
    before.date===after.date && after.journeys.some(j=>j.key===key && before.journeys.includes(j))));
  const sameRoute=before.date===after.date && before.visits.length===after.visits.length &&
    before.visits.every((v,i)=>v.id===after.visits[i]?.id && v.guest?.name===after.visits[i]?.guest?.name);
  return {priorities,windows,shortcuts:sameRoute ? options.shortcuts : []};
}

export function retainedOptions(options:Options, before:Draft, next:Draft):Options {
  const windows:Options["windows"]={};
  for (const journey of next.journeys) {
    const [lo,hi]=journey.confirmed!.departures;
    windows[journey.key]=[lo.slice(11,16),hi.slice(11,16)];
  }
  return { priorities:revised(options,before,next).priorities, windows, shortcuts:[] };
}

function readEstimates(itinerary:GuestAuditRequest,draft:Draft,options:Options) {
  const errors:Errors={};
  const {range}=estimateReaders(errors);
  const dated=(w?:Window)=>w?.map(t=>itinerary.date+"T"+t+"+05:30");
  const originalDepartures=draft.journeys.map(j=>dated(options.windows[j.key]));
  const alternatives=options.shortcuts.map(({from,to,window,minutes,fare},i)=>({
    from,to,departures:dated(window),duration:range("alt"+i+".time",minutes,"min"),
    costPaise:range("alt"+i+".fare",fare,"₹"),
  }));
  return {originalDepartures,alternatives,errors};
}

export function sequenceSubmission(itinerary:GuestAuditRequest,draft:Draft,options:Options,permissions:Movement[]) {
  const {originalDepartures,alternatives,errors}=readEstimates(itinerary,draft,options);
  const parsed=guestSequenceRequest.safeParse({itinerary,permissions,originalDepartures,alternatives});
  const request=parsed.success && !Object.keys(errors).length ? parsed.data : undefined;
  const pairs=sequenceConnections(itinerary.stops.map(s=>s.id),permissions);
  const byPair=new Map(pairs.map(pair=>{
    const i=alternatives.findIndex(a=>pairKey(a)===pairKey(pair));
    const item=alternatives[i];
    const valid=item?.departures?.every(Boolean) && item.departures[0]!<=item.departures[1]! &&
      options.shortcuts[i]!.window.every(Boolean) && !Object.keys(errors).some(k=>k.startsWith("alt"+i+"."));
    const status:"missing"|"supplied"|"incomplete"=!item ? "missing" : valid && item.duration && item.costPaise ? "supplied" : "incomplete";
    return [pairKey(pair),{...pair,status,duration:item?.duration,costPaise:item?.costPaise}];
  }));
  const missing=pairs.filter(pair=>byPair.get(pairKey(pair))?.status==="missing");
  const supplied=[...byPair.values()].filter(row=>row.status==="supplied").length;
  return {errors,request,missing,byPair,supplied,incomplete:pairs.length-missing.length-supplied};
}

export function submission(itinerary:GuestAuditRequest,draft:Draft,options:Options) {
  const {originalDepartures,alternatives,errors}=readEstimates(itinerary,draft,options);
  const optional=itinerary.stops.flatMap(({id})=>{
    const priority=options.priorities[id];
    if (priority===undefined) return [];
    if (!/^([1-9]\d?|100)$/.test(priority)) errors[id]="Enter a priority from 1 to 100.";
    return [{id,priority:Number(priority)}];
  });
  if (optional.length===itinerary.stops.length) errors.required="Keep at least one mandatory visit.";
  const input={itinerary,optional,originalDepartures,alternatives};
  const parsed=guestOptimizationRequest.safeParse(input);
  const request=parsed.success && !Object.keys(errors).length ? parsed.data : undefined;

  // A partially edited row must not hide other connections or become a submitted estimate.
  // Only the full request above can be sent or accepted.
  const unfinished=new Set<number>();
  if (!parsed.success) {
    for (const {path} of parsed.error.issues) {
      if (path[0]==="alternatives" && typeof path[1]==="number") unfinished.add(path[1]);
    }
  }
  const inventory=unfinished.size ? guestOptimizationRequest.safeParse({
    ...input,alternatives:alternatives.filter((_,i)=>!unfinished.has(i)),
  }) : parsed;
  const coverage=inventory.success ? journeyCoverage(inventory.data) : [];
  const byPair=new Map(coverage.map(row=>[pairKey(row),row]));
  const editing=new Set(options.shortcuts.map(pairKey));
  const missing=coverage.filter(row=>row.status==="missing" && !editing.has(pairKey(row)))
    .sort((a,b)=>a.skippedCount-b.skippedCount);
  const supplied=coverage.filter(row=>row.status==="supplied").length;
  return {errors,request,missing,byPair,supplied,incomplete:coverage.length-missing.length-supplied};
}

const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const display=(pair:[number,number],scale=1)=>estimate(String(pair[0]/scale),
  pair[0]===pair[1] ? "" : String(pair[1]/scale));

// Check the server selection against this exact submission before rendering or applying it.
export function reconstruct(draft:Draft,input:GuestOptimizationRequest|GuestSequenceRequest,result:GuestOptimizationResponse|GuestSequenceResponse) {
  const {itinerary,alternatives,originalDepartures}=input;
  const sequencing="permissions" in input;
  if (sequencing!==(result.optimizationVersion==="sequence-1")) throw Error("Mode mismatch");
  const optional=sequencing ? [] : input.optional;
  const path=points(itinerary);
  const mandatory=itinerary.stops.filter(s=>!optional.some(p=>p.id===s.id)).map(s=>s.id);
  if (!same(validate(draft).request,itinerary) || !same(mandatory,result.mandatory)) throw Error("Draft mismatch");
  const r=result.recommendation;
  if (!r) return;
  const indexes=r.selected.map(id=>draft.visits.findIndex(v=>v.id===id));
  if (sequencing && (indexes.length!==draft.visits.length || indexes.some((i,slot)=>
    i<0 || (i!==slot && !input.permissions.some(([id,to])=>id===r.selected[slot] && to===itinerary.stops[slot]!.id))))) {
    throw Error("Unauthorized movement");
  }
  const visits=sequencing ? indexes.map((i,slot)=>({...draft.visits[i]!,start:draft.visits[slot]!.start}))
    : draft.visits.filter(v=>r.selected.includes(v.id));
  const omitted=draft.visits.filter(v=>!r.selected.includes(v.id)).map(v=>v.id);
  const score=optional.reduce((sum,p)=>sum+(r.selected.includes(p.id)?p.priority:0),0);
  if (!same(visits.map(v=>v.id),r.selected) || !same(omitted,r.omitted) || score!==r.priority ||
    mandatory.some(id=>!r.selected.includes(id))) throw Error("Selection mismatch");
  const next=route(draft,visits);
  next.checkWindows=true;
  next.journeys=r.journeys.map(({from,to,source,departures,duration,costPaise},i)=>{
    const index=path.indexOf(from);
    const original=path[index+1]===to;
    const edge=original ? {...itinerary.legs[index],departures:originalDepartures[index]} :
      alternatives.find(e=>e.from===from && e.to===to);
    if (!edge || !("duration" in edge) || source!==(original?"original":"alternative") || !same(edge.departures,departures) ||
      !same(edge.duration,duration) || !same(edge.costPaise,costPaise)) throw Error("Journey mismatch");
    return {key:next.journeys[i]!.key,minutes:display(duration),fare:display(costPaise,100),confirmed:{source,departures}};
  });
  const request=validate(next).request;
  const expected=sequencing ? indexes.map((i,slot)=>({...itinerary.stops[i]!,start:itinerary.stops[slot]!.start}))
    : itinerary.stops.filter(s=>r.selected.includes(s.id));
  if (!request || !("mode" in request) || !same(request.stops,expected) ||
    !same(request.legs,r.journeys.map(({duration,costPaise})=>({duration,costPaise}))) ||
    r.audit.date!==request.date || r.audit.budget.capPaise!==request.capPaise ||
    r.audit.schedule.deadline!==request.deadline ||
    r.audit.schedule.stops.some((s,i)=>s.plannedStart!==request.stops[i]?.start)) throw Error("Audit mismatch");
  return {draft:next,request};
}

// Guest audits have no windows. Compare both completion bounds plus the retained break.
export function uncovered(draft:Draft,input:GuestAuditRequest,result:GuestAuditResponse) {
  return draft.journeys.flatMap((leg,i)=>{
    const w=leg.confirmed?.departures;
    const end=i===0 ? [input.depart,input.depart] : result.schedule.stops[i-1]?.completion;
    const pause=i===0 ? 0 : input.stops[i-1]!.breakAfter*60000;
    return w && end && end.every(t=>Date.parse(w[0])<=Date.parse(t)+pause &&
      Date.parse(t)+pause<=Date.parse(w[1])) ? [] : [i+1];
  });
}
