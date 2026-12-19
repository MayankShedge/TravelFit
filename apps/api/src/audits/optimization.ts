import {
  guestOptimizationRequest, guestOptimizationResponse, type GuestOptimizationRequest,
  type GuestOptimizationResponse,
} from "@travelfit/contracts";
import {
  optimize, RULES_VERSION, span, type Journey, type Leg, type Occurrence, type Shortlist,
} from "../../../../packages/engine/src/index.js";
import { prepareGuest, projectGuest } from "./guest.js";
import { fingerprint } from "./revision.js";
import { freezeTree, instant, normalizeLeg } from "./shared.js";

const policy = { algorithm:"bounded", nodeLimit:255, optimizationVersion:"ordered-1",
  auditVersion:RULES_VERSION, inputVersion:"guest-1" } as const;

export function bindOptimization(raw: unknown) {
  return bindValidated(guestOptimizationRequest.parse(raw));
}

// Only detached schema output reaches this boundary.
function bindValidated(input:GuestOptimizationRequest) {
  // Only detached arrays are sorted. Preserve stop, original leg and interval order.
  const positions = ["@origin",...input.itinerary.stops.map(s=>s.id),"@return"];
  const compare = (a:string,b:string) => positions.indexOf(a)-positions.indexOf(b);
  input.optional.sort((a,b)=>compare(a.id,b.id));
  input.alternatives.sort((a,b)=>compare(a.from,b.from) || compare(a.to,b.to));
  return { input:freezeTree(input), revision:"optimization-v1:"+fingerprint({input,policy}) };
}

type Supplied = GuestOptimizationRequest["alternatives"][number] & { source:"original"|"alternative" };

export function prepareOptimization({input,revision}:ReturnType<typeof bindOptimization>, asOf:string) {
  const {itinerary,optional,originalDepartures,alternatives} = input;
  const {trip,snapshot} = prepareGuest(itinerary,asOf);
  const priorities = new Map(optional.map(p=>[p.id,p.priority]));
  const {stops,legs,...constraints} = trip;
  const visits = stops.map((visit):Occurrence=>{
    const priority = priorities.get(visit.id);
    return priority === undefined ? {key:visit.id,visit} : {key:visit.id,visit,kind:"optional",priority};
  });
  const points = ["@origin",...visits.map(v=>v.key),"@return"];
  // The engine accepts only ID characters. Allocate two disjoint, unused internal anchors.
  function anchor(key:string) {
    while (points.includes(key)) key += "_";
    return key;
  }
  const origin=anchor("origin"), destination=anchor("return");
  const internal = (id:string) => id==="@origin" ? origin : id==="@return" ? destination : id;
  const external = (id:string) => id===origin ? "@origin" : id===destination ? "@return" : id;

  // The engine shares the exact normalized leg objects with its chosen trip.
  const sources = new Map<Leg,Supplied>();
  function edge(data:Supplied, leg:Leg):Journey {
    sources.set(leg,Object.freeze(data));
    const [lo,hi] = data.departures;
    return {from:internal(data.from),to:internal(data.to),departures:span(instant(lo),instant(hi)),leg};
  }
  const journeys = legs.map((leg,i)=>edge({
    source:"original",from:points[i]!,to:points[i+1]!,departures:originalDepartures[i]!,...itinerary.legs[i]!,
  },leg));
  for (const item of alternatives) journeys.push(edge({...item,source:"alternative"},normalizeLeg(item)));
  const shortlist:Shortlist = freezeTree({...constraints,origin,destination,visits,journeys});
  // Input inventory only. An unknown on an unused branch does not qualify a proof.
  const suppliedUnknown = [...sources.values()].filter(j=>j.duration===null || j.costPaise===null)
    .map(({from,to,source,duration,costPaise})=>({from,to,source,durationUnknown:duration===null,costUnknown:costPaise===null}));
  return {shortlist,snapshot,revision,external,suppliedUnknown:freezeTree(suppliedUnknown),source:(leg:Leg)=>sources.get(leg)};
}

type Prepared = ReturnType<typeof prepareOptimization>;
export function searchOptimization({shortlist,snapshot}: Prepared) {
  return optimize(shortlist,snapshot,policy.algorithm,{nodeLimit:policy.nodeLimit});
}

export function projectOptimization(prepared:Prepared, result:ReturnType<typeof searchOptimization>):GuestOptimizationResponse {
  const {snapshot,revision,external,source} = prepared;
  const {recommendation:r,tree,search} = result;
  const missing = new Set<string>();
  let applicabilityUncertain = 0;
  for (const trial of result.trials) {
    if (trial.status==="missing") for (const pair of trial.edges) missing.add(pair);
    if (trial.status==="uncertain" && trial.reason==="applicability") applicabilityUncertain++;
  }
  const encounteredMissing = Array.from(missing,pair=>{
    // Engine edge keys use a delimiter excluded by both ID grammars.
    const [from,to] = pair.split(">");
    return {from:external(from!),to:external(to!)};
  });
  let recommendation = null;
  if (r) {
    const audit = projectGuest({trip:r.trip,snapshot},r.audit);
    recommendation = {
      selected:r.selected, omitted:r.omitted, priority:r.priority, upperCostPaise:r.upperCost,
      upperReturn:audit.returnAt?.[1], journeys:r.trip.legs.map(source), audit,
    };
  }
  const {constructed,...counts} = search;
  return guestOptimizationResponse.parse({
    optimizationVersion:result.version, revision, status:result.status, mandatory:result.mandatory,
    search:{...counts,applicabilityUncertain,nodeLimit:tree.nodeLimit,visited:tree.visited,
      prunedSubsets:tree.prunedSubsets,unvisitedSubsets:tree.unvisitedSubsets},
    encounteredMissing,suppliedUnknown:prepared.suppliedUnknown,recommendation,
  });
}

export function previewGuestOptimization(raw:unknown, asOf:string):GuestOptimizationResponse {
  return previewValidatedGuestOptimization(guestOptimizationRequest.parse(raw),asOf);
}

export function previewValidatedGuestOptimization(input:GuestOptimizationRequest, asOf:string):GuestOptimizationResponse {
  const prepared = prepareOptimization(bindValidated(input),asOf);
  return projectOptimization(prepared,searchOptimization(prepared));
}
