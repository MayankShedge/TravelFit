import { expect, it, vi } from "vitest";
import { guestRepairResponse, type GuestRepairRequest } from "@travelfit/contracts";
import { previewGuestRepair, guestRepairRevision } from "../src/audits/repair.js";
import * as guest from "../src/audits/guest.js";
import { asOf, at, example } from "./repair.fixture.js";

// Importing a database or model transport would violate this guest-only boundary.
vi.mock("pg",()=>{throw Error("Unexpected database dependency");});
vi.mock("../src/extraction/groq.js",()=>{throw Error("Unexpected model dependency");});

it("previews the minimum delay with one immutable snapshot and no external calls",()=>{
  const request=example();
  const copy=structuredClone(request);
  const prepare=vi.spyOn(guest,"prepareGuest");
  const project=vi.spyOn(guest,"projectGuest");
  const network=vi.spyOn(globalThis,"fetch").mockRejectedValue(new Error("Unexpected fetch"));
  try {
    const result=previewGuestRepair(request,asOf);
    expect(result).toMatchObject({repairVersion:"repair-1",outcome:"meets_checked",
      search:{audited:30,accepted:16},proposal:{
        change:{id:"stop-0",from:at(10),to:at(25),delayMinutes:15},
        targets:[{code:"LATE_ARRIVAL",path:"stops[0].start"}],
        resolved:[{code:"LATE_ARRIVAL",path:"stops[0].start"}],
        candidate:{verdict:"meets_checked",asOf,zone:"Asia/Kolkata",costComplete:true,knownCostPaise:[0,0]},
      }});
    expect(request).toEqual(copy);
    expect(prepare).toHaveBeenCalledOnce();
    const prepared=prepare.mock.results[0]!.value;
    expect(Object.isFrozen(prepared.snapshot)).toBe(true);
    expect(project).toHaveBeenCalledTimes(2);
    for (const [arg] of project.mock.calls) expect(arg.snapshot).toBe(prepared.snapshot);
    expect(network).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toMatch(/Synthetic Pavilion|entries|flexibility|visitWindow/);
    expect(guestRepairResponse.parse(JSON.parse(JSON.stringify(result)))).toEqual(result);
  } finally { vi.restoreAllMocks(); }
  const result=previewGuestRepair(request,asOf);
  expect(result.original).toEqual(guest.auditGuest(copy.itinerary,asOf).response);
  copy.itinerary.stops[0]!.start=at(25);
  expect(result.proposal?.candidate).toEqual(guest.auditGuest(copy.itinerary,asOf).response);
});

it("binds permissions to the selected repeated visit only",()=>{
  const request=example(2);
  request.itinerary.legs[0]!.duration=[0,0];
  request.itinerary.legs[1]!.duration=[50,50];
  request.flexibility.reverse();
  request.flexibility.pop();
  const result=previewGuestRepair(request,asOf);
  expect(result.proposal?.change).toEqual({id:"stop-1",from:at(55),to:at(70),delayMinutes:15});
  expect(result.proposal?.candidate.schedule.stops.map(v=>v.plannedStart)).toEqual([at(10),at(70)]);
  request.flexibility[0]!.id="stop-0";
  expect(previewGuestRepair(request,asOf).outcome).toBe("locked");
});

it("distinguishes locked, zero, insufficient flexibility and no target",()=>{
  const request=example();
  const run=()=>previewGuestRepair(request,asOf);
  request.flexibility[0]!.maxDelayMinutes=14;
  expect(run()).toMatchObject({outcome:"exhausted",proposal:null,search:{audited:14}});
  request.flexibility[0]!.maxDelayMinutes=0;
  expect(run()).toMatchObject({outcome:"locked",proposal:null,search:{audited:0}});
  request.flexibility=[];
  expect(run().outcome).toBe("locked");
  request.itinerary.stops[0]!.start=at(25);
  expect(run()).toMatchObject({outcome:"no_target",proposal:null});
});

it("keeps missing expenses and operating restrictions unresolved alongside an independent overrun",()=>{
  const request=example();
  const stop=request.itinerary.stops[0]!;
  stop.hours=null;
  stop.feePaise=null;
  const partial=previewGuestRepair(request,asOf);
  expect(partial.outcome).toBe("partial_unknown");
  expect(partial.proposal?.candidate).toMatchObject({verdict:"needs_confirmation",costComplete:false,
    budget:{evidence:expect.arrayContaining([{path:"stops[0].fee",kind:"unknown",refs:[]}])}});
  request.itinerary.extrasPaise=[10001,10001];
  const conflict=previewGuestRepair(request,asOf);
  expect(conflict.outcome).toBe("partial_conflict");
  expect(conflict.proposal?.candidate.findings).toEqual(expect.arrayContaining([
    expect.objectContaining({code:"OVER_CAP",overrunPaise:1}),
    expect.objectContaining({code:"UNRESOLVED",path:"stops[0].hours"}),
    expect.objectContaining({code:"COST_UNRESOLVED",path:"stops[0].fee"}),
  ]));
});

it("withholds a delay that makes a downstream ticket violation certain",()=>{
  const request=example(2);
  request.itinerary.legs[0]!.duration=[20,25];
  request.itinerary.legs[1]!.duration=[5,5];
  Object.assign(request.itinerary.stops[1]!,{start:at(35),hours:{
    closed:false,open:at(0),close:at(100),lastEntry:"none",ticketCutoff:at(37)}});
  request.flexibility=[{id:"stop-0",maxDelayMinutes:15}];
  const result=previewGuestRepair(request,asOf);
  expect(result).toMatchObject({outcome:"exhausted",proposal:null});
  expect(result.search.rejected.new_violation).toBeGreaterThan(0);
});
it("caps the maximum allowed search and preserves visit order tie-breaking",()=>{
  const request=example(10,5);
  request.flexibility.reverse();
  expect(previewGuestRepair(request,asOf)).toMatchObject({outcome:"partial_conflict",
    search:{generated:300,audited:300,complete:true},proposal:{change:{id:"stop-0",delayMinutes:5}}});
});

it("rejects overridden revision metadata and inconsistent responses",()=>{
  const request=example();
  expect(()=>previewGuestRepair({...request,revision:"fake"},asOf)).toThrow();
  expect(()=>guestRepairRevision({...request,revision:guestRepairRevision(request)})).toThrow();
  expect(()=>previewGuestRepair(request,"invalid")).toThrow();
  const result=previewGuestRepair(request,asOf);
  const p=result.proposal!;
  for (const patch of [{revision:"bad"},{snapshot:{}},{outcome:"locked"},{outcome:"partial_unknown"},
    {proposal:{...p,change:{...p.change,id:"other"}}},{proposal:{...p,change:{...p.change,delayMinutes:1}}},
    {proposal:{...p,targets:[]}},{proposal:{...p,candidate:{...p.candidate,asOf:"2026-12-18T00:00:00Z"}}},
    {search:{...result.search,audited:301}}]){
    expect(guestRepairResponse.safeParse({...result,...patch}).success).toBe(false);
  }
});

it("canonicalizes object order, effective permissions and trimmed names without using time",()=>{
  const request=example(2);
  const r=previewGuestRepair(request,asOf);
  const reversed=JSON.parse(JSON.stringify(request,(_,v)=>v && typeof v==="object" && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).reverse()) : v));
  reversed.flexibility.reverse();
  reversed.itinerary.stops[0].name+=" ";
  expect(previewGuestRepair(reversed,asOf)).toEqual(r);
  expect(previewGuestRepair(request,"2026-12-18T00:00:00Z").revision).toBe(r.revision);
  request.flexibility[0]!.maxDelayMinutes=0;
  const zero=guestRepairRevision(request);
  request.flexibility.shift();
  expect(guestRepairRevision(request)).toBe(zero);
});

const edits: Record<string,(r:GuestRepairRequest)=>void> = {
  order:r=>r.itinerary.stops.reverse(),
  identity:r=>{r.itinerary.stops[0]!.id="new";r.flexibility[0]!.id="new";},
  name:r=>{r.itinerary.stops[0]!.name="Other";},
  start:r=>{r.itinerary.stops[0]!.start=at(11);},
  depart:r=>{r.itinerary.depart=at(1);},
  deadline:r=>{r.itinerary.deadline=at(600);},
  budget:r=>{r.itinerary.capPaise++;},
  duration:r=>{r.itinerary.stops[0]!.duration=null;},
  break:r=>{r.itinerary.stops[0]!.breakAfter++;},
  fare:r=>{r.itinerary.legs[0]!.costPaise=null;},
  journey:r=>{r.itinerary.legs[0]!.duration=[26,27];},
  admission:r=>{r.itinerary.stops[0]!.feePaise=[1,2];},
  extras:r=>{r.itinerary.extrasPaise=null;},
  hours:r=>{r.itinerary.stops[0]!.hours=null;},
  flexibility:r=>{r.flexibility[1]!.maxDelayMinutes--;},
};
it.each(Object.keys(edits))("invalidates the old preview after an edit to %s",key=>{
  const request=example(2);
  const original=previewGuestRepair(request,asOf);
  edits[key]!(request);
  expect(guestRepairRevision(request)).not.toBe(original.revision);
});

it("keeps two permission sets distinct when the same named visits exchange allowance",()=>{
  const request=example(2);
  request.flexibility[0]!.maxDelayMinutes=0;
  const locked=previewGuestRepair(request,asOf);
  request.flexibility[0]!.maxDelayMinutes=30;
  request.flexibility[1]!.maxDelayMinutes=0;
  const movable=previewGuestRepair(request,asOf);
  expect(locked.outcome).toBe("locked");
  expect(movable.outcome).toBe("meets_checked");
  expect(locked.revision).not.toBe(movable.revision);
});

it("separates unknown and explicitly absent operating limits in the revision",()=>{
  const request=example();
  const original=guestRepairRevision(request);
  const hours=request.itinerary.stops[0]!.hours;
  if(!hours || hours.closed) throw Error("Expected synthetic opening limits");
  hours.ticketCutoff=null;
  expect(guestRepairRevision(request)).not.toBe(original);
  expect(previewGuestRepair(request,asOf).outcome).toBe("partial_unknown");
});

it("rejects malformed permission associations before preparing any guest snapshot",()=>{
  const prepare=vi.spyOn(guest,"prepareGuest");
  try {
    const request=example();
    for (const change of [{id:"absent"},{index:0},{maxDelayMinutes:31}]){
      expect(()=>previewGuestRepair({...request,flexibility:[{...request.flexibility[0],...change}]},asOf)).toThrow();
    }
    expect(prepare).not.toHaveBeenCalled();
  } finally { prepare.mockRestore(); }
});
