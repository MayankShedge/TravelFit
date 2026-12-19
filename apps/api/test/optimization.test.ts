import { expect, it, vi } from "vitest";
import { guestAuditRequest, guestOptimizationResponse, type GuestOptimizationRequest } from "@travelfit/contracts";
import * as guest from "../src/audits/guest.js";
import { bindOptimization, previewGuestOptimization } from "../src/audits/optimization.js";
import { at, asOf } from "./repair.fixture.js";
import { selection, shortcut } from "./optimization.fixture.js";

vi.mock("pg",()=>{throw Error("Unexpected database dependency");});
vi.mock("../src/extraction/groq.js",()=>{throw Error("Unexpected model dependency");});
const preview=(input:GuestOptimizationRequest)=>previewGuestOptimization(input,asOf);

// Replay using only the submitted draft and JSON preview. Ordinary audit cannot check windows.
function replay(input:GuestOptimizationRequest) {
  const result=guestOptimizationResponse.parse(JSON.parse(JSON.stringify(preview(input))));
  const r=result.recommendation!;
  const original=input.itinerary;
  const stops=original.stops.filter(s=>r.selected.includes(s.id));
  expect(stops.map(s=>s.id)).toEqual(r.selected);
  expect(result.mandatory).toEqual(original.stops.filter(s=>!input.optional.some(p=>p.id===s.id)).map(s=>s.id));
  expect(r.selected).toEqual(expect.arrayContaining(result.mandatory));
  const path=["@origin",...original.stops.map(s=>s.id),"@return"];
  const legs=r.journeys.map(({source,from,to,departures,...leg})=>{
    const i=path.indexOf(from);
    if (path[i+1]===to) {
      expect(source).toBe("original");
      expect(departures).toEqual(input.originalDepartures[i]);
      expect(leg).toEqual(original.legs[i]);
    } else {
      expect(source).toBe("alternative");
      expect(input.alternatives).toContainEqual({from,to,departures,...leg});
    }
    return leg;
  });
  const request=guestAuditRequest.parse({...original,stops,legs});
  expect(guest.auditGuest(request,asOf).response).toEqual(r.audit);
  return result;
}

it("uses a single frozen guest snapshot with no database, model, network or draft mutation",()=>{
  const data=selection(8,false);
  const before=structuredClone(data);
  const prepare=vi.spyOn(guest,"prepareGuest");
  const network=vi.spyOn(globalThis,"fetch").mockRejectedValue(Error("Unexpected fetch"));
  try {
    const result=preview(data);
    expect(prepare).toHaveBeenCalledOnce();
    expect(Object.isFrozen(prepare.mock.results[0]!.value.snapshot)).toBe(true);
    expect(network).not.toHaveBeenCalled();
    expect(data).toEqual(before);
    expect(Object.isFrozen(data.itinerary.stops[0])).toBe(false);
    expect(result).toMatchObject({status:"proven_optimum",encounteredMissing:[],
      search:{nodeLimit:255,visited:15,generated:1,audits:1,prunedSubsets:127,missing:0},
      recommendation:{priority:7,omitted:[],audit:{asOf}}});
    expect(JSON.stringify(result)).not.toMatch(/Synthetic Pavilion|entries|snapshot|trials|visitWindow/);
  } finally { vi.restoreAllMocks(); }
  replay(data);
  const unused=selection(8);
  unused.alternatives[0]!.duration=null;
  expect(preview(unused)).toMatchObject({status:"proven_optimum",search:{evidenceLimited:false},
    suppliedUnknown:[{durationUnknown:true}]});
  expect(replay(selection(1))).toMatchObject({mandatory:["stop-0"],search:{visited:1},recommendation:{priority:0}});
});

it("omits only the expensive optional occurrence and replays its explicit free shortcut",()=>{
  const data=shortcut();
  const before=structuredClone(data);
  const result=replay(data);
  expect(result).toMatchObject({status:"proven_optimum",recommendation:{
    selected:["stop-0","stop-2"],omitted:["stop-1"],upperCostPaise:200,upperReturn:at(110),
    audit:{knownCostPaise:[130,200],budget:{evidence:expect.arrayContaining([
      {kind:"traveller",refs:[],path:"legs[1].costPaise"}])}}}});
  expect(data).toEqual(before);
  data.optional=[];
  data.alternatives=[];
  expect(preview(data)).toMatchObject({status:"proven_infeasible",recommendation:null});
});

it("distinguishes missing, unknown and uncovered travel after the retained break",()=>{
  const data=shortcut();
  const edge=data.alternatives[0]!;
  expect(preview({...data,alternatives:[]})).toMatchObject({status:"none_found",recommendation:null,
    encounteredMissing:[{from:"stop-0",to:"stop-2"}],search:{missing:1,audits:1,infeasible:1}});
  for (const patch of [{costPaise:null},{duration:null}]) {
    expect(preview({...data,alternatives:[{...edge,...patch}]})).toMatchObject({
      status:"none_found",encounteredMissing:[],search:{uncertain:1,missing:0,evidenceLimited:true},
      suppliedUnknown:[{from:"stop-0",to:"stop-2",source:"alternative",
        costUnknown:"costPaise" in patch,durationUnknown:"duration" in patch}]});
  }
  edge.departures=[at(20),at(22)];
  expect(preview(data)).toMatchObject({status:"none_found",search:{applicabilityUncertain:1}});
  edge.departures=[at(23),at(23)];
  data.originalDepartures[3]=[at(111),at(120)];
  expect(preview(data)).toMatchObject({status:"none_found",search:{applicabilityUncertain:2}});
});

it("handles origin and return shortcuts even when visit IDs resemble internal anchors",()=>{
  const data=selection(3,false);
  const [a,b,c]=data.itinerary.stops;
  a!.id="origin"; b!.id="origin_"; c!.id="return";
  a!.hours=c!.hours={closed:true};
  data.optional=[{id:"origin",priority:100},{id:"return",priority:1}];
  data.alternatives=[{from:"@origin",to:"origin_",departures:[at(0),at(0)],duration:[1,2],costPaise:[1,2]},
    {from:"origin_",to:"@return",departures:[at(65),at(65)],duration:[2,4],costPaise:[3,4]}];
  expect(replay(data)).toMatchObject({status:"proven_optimum",recommendation:{
    selected:["origin_"],upperCostPaise:6,upperReturn:at(69)}});
  data.alternatives=[];
  expect(preview(data).encounteredMissing).toEqual(expect.arrayContaining([
    {from:"@origin",to:"origin_"},{from:"origin_",to:"@return"}]));
});

it("deduplicates encountered gaps without proving a blocked route impossible",()=>{
  const data=selection(8,false);
  data.itinerary.capPaise=0;
  data.itinerary.extrasPaise=[1,1];
  const result=preview(data);
  expect(result).toMatchObject({status:"none_found",recommendation:null,
    search:{complete:true,visited:255,generated:128,missing:127,infeasible:1,audits:1}});
  expect(result.encounteredMissing).toHaveLength(28);
  const dense=selection(8);
  dense.itinerary.deadline=at(19);
  expect(preview(dense)).toMatchObject({status:"proven_infeasible",recommendation:null,
    search:{visited:255,infeasible:128,audits:128,missing:0}});
});

it("keeps a checked suggestion qualified when another competitive path is missing",()=>{
  const data=selection(3);
  data.itinerary.stops[1]!.feePaise=data.itinerary.stops[2]!.feePaise=[6000,6000];
  data.alternatives.shift();
  expect(replay(data)).toMatchObject({status:"best_known",search:{complete:true,evidenceLimited:true},
    encounteredMissing:[{from:"stop-0",to:"stop-2"}],recommendation:{priority:1,selected:["stop-0","stop-1"]}});
});

it("binds effective inputs independently of evaluation time and unordered collection order",()=>{
  const data=selection(4);
  const revision=bindOptimization(data).revision;
  data.alternatives.reverse();
  data.optional.reverse();
  data.itinerary.stops[0]!.name+=" ";
  expect(previewGuestOptimization(data,"2026-12-19T00:00:00.000Z").revision).toBe(revision);
  const mandatory=selection(3,false);
  mandatory.optional=[];
  const order=bindOptimization(mandatory).revision;
  mandatory.itinerary.stops.reverse();
  expect(bindOptimization(mandatory).revision).not.toBe(order);
  mandatory.itinerary.stops.reverse();
  mandatory.optional=[{id:"stop-1",priority:1}];
  expect(bindOptimization(mandatory).revision).not.toBe(order);
  for (const edit of [
    (d:GuestOptimizationRequest)=>d.optional[0]!.priority++,
    (d:GuestOptimizationRequest)=>d.itinerary.stops[0]!.breakAfter++,
    (d:GuestOptimizationRequest)=>d.itinerary.legs[0]!.costPaise=null,
    (d:GuestOptimizationRequest)=>d.itinerary.capPaise++,
    (d:GuestOptimizationRequest)=>d.originalDepartures[0]![1]=at(500),
    (d:GuestOptimizationRequest)=>d.alternatives[0]!.duration=null,
    (d:GuestOptimizationRequest)=>d.alternatives[0]!.departures[1]=at(500),
  ]) {
    const copy=structuredClone(data);
    edit(copy);
    expect(bindOptimization(copy).revision).not.toBe(revision);
  }
});

it("rejects leaked diagnostics, inconsistent counts and broken recommendation routes",()=>{
  const result=preview(shortcut());
  const r=result.recommendation!;
  for (const patch of [{trials:[]},{status:"greedy_miss"},{recommendation:null},
    {search:{...result.search,audits:129}},{recommendation:{...r,journeys:r.journeys.slice(1)}},
    {recommendation:{...r,selected:r.selected.slice().reverse()}},{recommendation:{...r,upperCostPaise:0}}]) {
    expect(guestOptimizationResponse.safeParse({...result,...patch}).success).toBe(false);
  }
});
