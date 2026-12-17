import { expect, it } from "vitest";
import { audit, minutes, paise, repair, span, type Flexibility } from "../src/index.js";
import { at, duration, supplied, unknown } from "./audit.fixture.js";
import { arrival, example } from "./repair.fixture.js";

it("chooses the first safe minute and preserves all inputs and evidence",()=>{
  const {trip,snapshot,entries,permissions}=arrival();
  const copy=structuredClone({trip,entries,permissions});
  Object.freeze(trip.stops[0]); Object.freeze(trip.stops); Object.freeze(trip); Object.freeze(snapshot);
  const result=repair(trip,snapshot,permissions);
  expect(result).toMatchObject({outcome:"meets_checked",proposal:{index:0,id:"v0",from:at(10),to:at(25),delay:15,
    targets:[{code:"LATE_ARRIVAL",lateMinutes:15}],resolved:[{code:"LATE_ARRIVAL"}]},
    search:{generated:30,audited:30,accepted:16,rejected:{target_remains:14}}});
  expect(result.proposal?.candidate.schedule.evidence).toEqual(result.original.schedule.evidence);
  expect(result.proposal?.candidate.costEvidence).toEqual(result.original.costEvidence);
  expect(result.proposal?.candidate.version).toBe(snapshot.version);
  expect({trip,entries,permissions}).toEqual(copy);
});

it("repairs before opening despite the absence of a numeric finding deficit",()=>{
  const {trip,snapshot,permissions}=example(1,7);
  expect(repair(trip,snapshot,permissions).proposal).toMatchObject({delay:7,targets:[{code:"BEFORE_OPEN"}]});
});

it("clears overlap and arrival at a repeated attraction by occurrence, including break",()=>{
  const {trip,snapshot}=example(2);
  const first={...trip.stops[0]!,breakAfter:minutes(5)};
  const repeated={...trip,stops:[first,{...first,start:at(15)}]};
  const permission={id:first.id,index:1,maxDelay:minutes(10)};
  expect(repair(repeated,snapshot,[{...permission,index:0}]).outcome).toBe("locked");
  const result=repair(repeated,snapshot,[permission]);
  expect(result.proposal).toMatchObject({index:1,delay:10});
  expect(result.proposal?.resolved.map(f=>f.code)).toEqual(["LATE_ARRIVAL","OVERLAP"]);
});

it("locks by default, respects zero and reports insufficient flexibility",()=>{
  const {trip,snapshot,permissions}=arrival();
  expect(repair(trip,snapshot).outcome).toBe("locked");
  const allow=(max:number)=>repair(trip,snapshot,[{...permissions[0]!,maxDelay:minutes(max)}]);
  expect(allow(0)).toMatchObject({outcome:"locked",search:{audited:0}});
  expect(allow(14)).toMatchObject({outcome:"exhausted",search:{audited:14,rejected:{target_remains:14}}});
  expect(allow(15).proposal?.delay).toBe(15);
});

it("accepts exactly thirty minutes",()=>{
  const {trip,snapshot,permissions}=arrival(40);
  expect(repair(trip,snapshot,permissions)).toMatchObject({proposal:{delay:30},search:{accepted:1}});
});
it.each([31,-1,0.1,NaN,Infinity,"15",null])("rejects malformed delay %s",maxDelay=>{
  const {trip,snapshot}=arrival();
  expect(()=>repair(trip,snapshot,[{id:"v0",index:0,maxDelay} as Flexibility])).toThrow();
});
it("rejects stale, duplicate and contradictory permissions and oversized trips",()=>{
  const {trip,snapshot,permissions}=example(2);
  const p=permissions[0]!;
  for(const list of [[p,p],[{...p,index:1}],[{...p,index:0.5}],[{...p,locked:true}],[{...p,id:"bad"}]]){
    expect(()=>repair(trip,snapshot,list)).toThrow();
  }
  const large=example(11);
  expect(()=>repair(large.trip,large.snapshot)).toThrow();
});

it("ignores a clean trip, advisory evidence, unrelated conflicts and possible arrival delays",()=>{
  const {trip,snapshot,permissions}=example();
  expect(repair(trip,snapshot,permissions).outcome).toBe("no_target");
  expect(repair({...trip,cap:paise(0)},snapshot,permissions).outcome).toBe("no_target");
  expect(repair(arrival(5,20).trip,snapshot,permissions).outcome).toBe("no_target");
});

it("preserves independent budget conflicts including their overrun",()=>{
  const {trip,snapshot,permissions}=arrival();
  const r=repair({...trip,cap:paise(1)},snapshot,permissions);
  expect(r.outcome).toBe("partial_conflict");
  expect(r.proposal?.candidate.budget).toEqual(r.original.budget);
  expect(r.proposal?.candidate.findings).toContainEqual(expect.objectContaining({code:"OVER_CAP",overrunPaise:99}));
});
it("keeps gaps and traveller provenance visible",()=>{
  const {trip,snapshot,permissions,entries}=arrival();
  entries.set("v0",{hours:unknown,fee:{kind:"expired",refs:["old"]}});
  const r=repair(trip,snapshot,permissions);
  expect(r.outcome).toBe("partial_unknown");
  expect(r.proposal?.candidate.costComplete).toBe(false);
  expect(r.proposal?.candidate.schedule.evidence).toEqual(r.original.schedule.evidence);
  expect(r.proposal?.candidate.costEvidence).toEqual(r.original.costEvidence);
  expect(r.search.rejected.insufficient_information).toBeGreaterThan(0);
});

it("does not declare arrival fixed after an unknown journey",()=>{
  const {trip,snapshot,permissions}=example(1,5);
  const r=repair({...trip,legs:[{duration:unknown},trip.legs[1]!]},snapshot,permissions);
  expect(r).toMatchObject({outcome:"exhausted",search:{rejected:{insufficient_information:30}}});
});

// The actual start is max(planned, arrival, opening). A ranged arrival already
// risks a cutoff. At +15 the entire range breaches it, even though arrival clears.
it.each(["ticketCutoff","lastEntry","close","deadline"] as const)("rejects a confirmed %s regression",limit=>{
  const {trip,entries,snapshot,permissions}=arrival(20,25);
  const input={...trip,deadline:limit==="deadline"?at(32):trip.deadline};
  if(limit!=="deadline") entries.set("v0",{fee:supplied(100),hours:{kind:"verified",refs:[],value:{
    closed:false,open:at(0),close:at(800),ticketCutoff:null,lastEntry:null,[limit]:at(limit==="close"?32:22),
  }}});
  const r=repair(input,snapshot,permissions);
  expect(r.outcome).toBe("exhausted");
  expect(r.search.rejected.new_violation).toBeGreaterThan(0);
  const trial=audit({...input,stops:[{...trip.stops[0]!,start:at(25)}]},snapshot);
  const code={ticketCutoff:"TICKET_CUTOFF",lastEntry:"LAST_ENTRY",close:"AFTER_CLOSE",deadline:"RETURN_LATE"}[limit];
  expect(trial.findings.filter(f=>f.status==="conflict").map(f=>f.code)).toEqual([code]);
});

it("detects an entirely new downstream cutoff when a trial overshoots the minimum",()=>{
  const {trip,snapshot,permissions,entries}=example(2);
  const input={...trip,legs:[{duration:duration(15),cost:supplied(0)},...trip.legs.slice(1)],
    stops:[trip.stops[0]!,{...trip.stops[1]!,start:at(30)}]};
  entries.set("v1",{fee:supplied(0),hours:{kind:"verified",refs:[],value:{
    closed:false,open:at(0),close:at(500),ticketCutoff:at(32),lastEntry:null}}});
  const r=repair(input,snapshot,permissions);
  expect(r.proposal?.delay).toBe(5);
  expect(r.search.rejected.new_violation).toBeGreaterThan(0);
  expect(audit({...input,stops:[{...input.stops[0]!,start:at(25)},input.stops[1]!]},snapshot)
    .findings.some(f=>f.code==="TICKET_CUTOFF")).toBe(true);
});

it("refuses worsened lateness even with fewer conflicts",()=>{
  const {trip,snapshot,permissions}=arrival(20,25);
  const r=repair({...trip,deadline:at(29)},snapshot,permissions);
  expect(r.outcome).toBe("exhausted");
  expect(r.search.rejected.worsened).toBeGreaterThan(0);
});

it("rejects a newly possible overrun",()=>{
  const {trip,snapshot,permissions}=arrival();
  const r=repair({...trip,deadline:at(40),legs:[trip.legs[0]!,{duration:duration(0,5),cost:supplied(0)}]},snapshot,permissions);
  expect(r.proposal?.delay).toBe(15);
  expect(r.search.accepted).toBe(1);
  expect(r.search.rejected.new_violation).toBeGreaterThan(0);
});

it("enforces dated snapshot and local day boundaries",()=>{
  const {trip,snapshot,permissions}=arrival();
  const r=repair(trip,{...snapshot,visitWindow:span(at(0),at(35))},permissions);
  expect(r.search.accepted).toBe(1);
  expect(r.search.rejected.date_boundary).toBe(15);
  expect(()=>repair({...trip,deadline:at(900)},snapshot,permissions)).toThrow();
});

it("enumerates 300 distinct candidates and breaks ties by original order",()=>{
  const {trip,snapshot,permissions}=example(10,5);
  const r=repair(trip,snapshot,permissions.reverse());
  expect(r).toMatchObject({outcome:"partial_conflict",proposal:{index:0,delay:5},
    search:{generated:300,audited:300,accepted:260}});
  expect(r.proposal?.candidate.findings.filter(f=>f.status==="conflict")).toHaveLength(9);
});

it("rejects a smaller unsafe edit before ranking a larger safe one at another visit",()=>{
  const {trip,snapshot,entries,permissions}=example(2);
  const input={...trip,legs:[{duration:duration(12,15),cost:supplied(0)},...trip.legs.slice(1)]};
  entries.set("v0",{fee:supplied(100),hours:{kind:"verified",refs:[],value:{
    closed:false,open:at(0),close:at(800),ticketCutoff:at(13),lastEntry:null}}});
  entries.set("v1",{fee:supplied(100),hours:{kind:"verified",refs:[],value:{
    closed:false,open:at(80),close:at(800),ticketCutoff:null,lastEntry:null}}});
  expect(repair(input,snapshot,permissions)).toMatchObject({
    outcome:"partial_conflict",proposal:{index:1,delay:10}});
});

it("skips next-day edits even when no dated snapshot was supplied",()=>{
  const {trip,snapshot,entries,permissions}=example();
  entries.set("v0",{hours:unknown});
  const input={...trip,deadline:at(899),stops:[{...trip.stops[0]!,start:at(898)}],
    legs:[{duration:duration(899)},trip.legs[1]!]};
  expect(repair(input,snapshot,permissions).search).toMatchObject({audited:1,skippedBoundary:29});
});

it("rejects +15 when an arrival fix turns a later possible cutoff miss into a confirmed miss",()=>{
  const {trip,snapshot,entries,permissions}=example(2);
  const input={...trip,stops:[trip.stops[0]!,{...trip.stops[1]!,start:at(35)}],
    legs:[{duration:duration(20,25),cost:supplied(0)},{duration:duration(5),cost:supplied(0)},trip.legs[2]!]};
  entries.set("v1",{fee:supplied(100),hours:{kind:"verified",refs:[],value:{
    closed:false,open:at(0),close:at(800),ticketCutoff:at(37),lastEntry:null}}});
  const r=repair(input,snapshot,[{...permissions[0]!,maxDelay:minutes(15)}]);
  expect(r.outcome).toBe("exhausted");
  expect(r.original.findings).toContainEqual(expect.objectContaining({code:"TICKET_CUTOFF",status:"unknown"}));
  const trial=audit({...input,stops:[{...input.stops[0]!,start:at(25)},input.stops[1]!]},snapshot);
  expect(trial.findings.some(f=>f.path==="stops[0].start" && f.code==="LATE_ARRIVAL")).toBe(false);
  expect(trial.findings).toContainEqual(expect.objectContaining({
    path:"stops[1].start",code:"TICKET_CUTOFF",status:"conflict",lateMinutes:3}));
  expect(r.search.rejected.new_violation).toBeGreaterThan(0);
});
