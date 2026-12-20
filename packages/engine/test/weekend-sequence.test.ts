import { expect,it } from "vitest";
import { weekendConnections,weekendMoves,multiDayItinerary, type WeekendSequenceRequest } from "@travelfit/contracts";
import { weekendFixture } from "../../contracts/test/weekend.fixture.js";
import { sequenceWeekend } from "../src/index.js";

function run({itinerary,permissions,alternatives}:WeekendSequenceRequest,limit=512) {
  return sequenceWeekend(itinerary,permissions,alternatives,limit);
}

it("chooses the cheaper directed swap, retains original on ties and never uses reverse quotes",()=>{
  const input=weekendFixture();
  expect(run(input)).toMatchObject({status:"proven_optimum",selected:["v2","v1"],search:{audits:2,feasible:2}});
  const reverse=input.alternatives.find(a=>a.from==="v2" && a.to==="v1")!;
  reverse.costPaise=[0,301];
  expect(run(input).selected).toEqual(["v1","v2"]);
  for(const a of input.alternatives) {a.costPaise=[100,100]; a.duration=[5,10];}
  expect(run(input).selected).toEqual(["v1","v2"]);
  input.alternatives=input.alternatives.filter(a=>a!==reverse);
  expect(run(input)).toMatchObject({status:"best_known",selected:["v1","v2"],search:{complete:true,missing:1}});
});

it("checks daily caps independent of affordable cumulative costs and refuses proofs on unknown fares",()=>{
  const input=weekendFixture();
  const t=input.itinerary;
  input.itinerary=multiDayItinerary.parse({...t,days:[{...t.days[0],capPaise:0},t.days[1]]});
  expect(run(input)).toMatchObject({selected:["v2","v1"],search:{infeasible:1}});
  const edge=input.alternatives.find(l=>l.from==="@origin")!;
  edge.costPaise=null;
  expect(run(input)).toMatchObject({status:"none_found",search:{uncertain:1,evidenceLimited:true}});
  edge.costPaise=[1,1];
  expect(run(input)).toMatchObject({status:"proven_infeasible",selected:null});
});

it("prunes one-way grants, locks overnight endpoints and preserves fixed stay conflicts",()=>{
  const input=weekendFixture();
  expect(run({...input,permissions:[["v2","v1"]]}).search).toMatchObject({eligible:1,prunedBranches:1});
  const t=input.itinerary;
  const last=t.legs.at(-1)!;
  const depart="2027-01-02T23:55+05:30";
  const night=multiDayItinerary.parse({...t,overnights:[{kind:"journey",from:last.from,to:last.to}],
    legs:[...t.legs.slice(0,-1),{...last,depart,departures:[depart,depart]}]});
  expect(()=>run({...input,itinerary:night})).toThrow();
  const stay=multiDayItinerary.parse({...t,stops:t.stops.map(s=>({...s,breakAfter:720}))});
  expect(run({...input,itinerary:stay}).selected).toBeNull();
});

it("distinguishes deterministic exhaustion, missing nights and fully explored permutations",()=>{
  const input=weekendFixture(8);
  const before=structuredClone(input);
  const result=run(input);
  expect(result).toMatchObject({status:"best_known",search:{complete:false,visited:512,eligible:40320,evidenceLimited:false}});
  expect(run(input)).toEqual(result);
  expect(input).toEqual(before);
  expect(run(input,1)).toMatchObject({status:"none_found",search:{evaluated:0,complete:false}});
  expect(run(weekendFixture(4)).search).toMatchObject({complete:true,audits:24});
  const small=weekendFixture();
  const itinerary=multiDayItinerary.parse({...small.itinerary,overnights:[null]});
  expect(run({...small,itinerary})).toMatchObject({status:"none_found",search:{uncertain:2}});
});

it("combines independent same-day swaps across two fixed nights in a three-day audit",()=>{
  const base=weekendFixture(4).itinerary;
  const next=(s:string)=>s.replace("2027-01-03","2027-01-04").replace("2027-01-02","2027-01-03");
  const stay=base.overnights[0]!;
  if(stay.kind!=="stay") throw Error("fixture");
  const itinerary=multiDayItinerary.parse({...base,deadline:next(base.deadline),
    days:[...base.days,{...base.days[1],date:"2027-01-04"}],
    stops:base.stops.map((s,i)=>i<2?s:{...s,start:next(s.start)}),
    legs:base.legs.map((l,i)=>i<2?l:{...l,depart:next(l.depart),departures:l.departures!.map(next)}),
    overnights:[stay,{...stay,id:"second",start:next(stay.start),end:next(stay.end)}]});
  const permissions=weekendMoves(itinerary);
  const alternatives=weekendConnections(itinerary,permissions).map(({from,to,times})=>({
    from,to,departures:[times[0]!,times.at(-1)!] as [string,string],costPaise:[0,0] as [number,number],
    duration:[0,0] as [number,number],
  }));
  expect(run({itinerary,permissions,alternatives})).toMatchObject({status:"proven_optimum",
    selected:["v2","v1","v4","v3"],search:{eligible:4,audits:4,feasible:4}});
});
