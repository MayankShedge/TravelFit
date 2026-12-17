import { expect, it } from "vitest";
import { audit, minutes, optimize, paise, span, type Shortlist } from "../src/index.js";
import { at, duration, supplied, unknown } from "./audit.fixture.js";
import { shortlist, without } from "./optimize.fixture.js";

it("keeps the default mandatory anchor and its two directed legs",()=>{
  const {input,snapshot}=shortlist(1);
  const result=optimize(input,snapshot,"exhaustive");
  expect(result).toMatchObject({status:"proven_optimum",mandatory:["anchor"],
    recommendation:{selected:["anchor"],omitted:[],priority:0,upperCost:0,upperReturn:at(25)},
    search:{theoretical:1,generated:1,constructed:1,audits:1,feasible:1,complete:true}});
  expect(result.recommendation?.trip.legs).toHaveLength(2);
});

it("greedy keeps A while exhaustive retains B and C under the same cap",()=>{
  const {input,snapshot}=shortlist();
  const before=structuredClone({input,snapshot});
  const greedy=optimize(input,snapshot,"greedy");
  const full=optimize(input,snapshot,"exhaustive");
  expect(greedy).toMatchObject({status:"best_known",recommendation:{
    selected:["anchor","A"],omitted:["B","C"],priority:10,upperCost:90000},
    search:{audits:4,complete:false,feasible:2,infeasible:2}});
  expect(full).toMatchObject({status:"proven_optimum",recommendation:{
    selected:["anchor","B","C"],omitted:["A"],priority:14,upperCost:100000},
    search:{theoretical:8,generated:8,constructed:8,audits:8,feasible:5,infeasible:3,complete:true}});
  for (const r of [greedy,full]) {
    const choice=r.recommendation!;
    expect(choice.audit).toEqual(audit(choice.trip,snapshot));
    expect(choice.audit.verdict).toBe("meets_checked");
  }
  expect({input,snapshot}).toEqual(before);
});

it("keeps repeated evidence IDs distinct and fixed extras and breaks attached to retained visits",()=>{
  const {input,snapshot,visits}=shortlist(3);
  const anchor=visits[0]!, a=visits[1]!, b=visits[2]!;
  const repeated={...b.visit,id:anchor.visit.id,breakAfter:minutes(6)};
  const result=optimize({...input,cap:paise(500),extras:supplied(500),visits:[
    anchor,{...a,visit:{...a.visit,breakAfter:minutes(19)}},{key:"B",visit:repeated,kind:"mandatory"},
  ]},snapshot,"exhaustive");
  expect(result.mandatory).toEqual(["anchor","B"]);
  const choice=result.recommendation!;
  expect(choice.selected).toEqual(["anchor","B"]);
  expect(choice.trip.stops).toEqual([anchor.visit,repeated]);
  expect(choice.trip.legs.map(j=>j.duration.refs)).toEqual([["home-anchor"],["anchor-B"],["B-end"]]);
  expect(choice.upperReturn).toBe(at(151));
  expect(choice.upperCost).toBe(500);
  expect(choice.audit.schedule.evidence).toContainEqual({path:"stops[1].hours",kind:"verified",refs:["site-anchor"]});
});

it.each([["home","anchor"],["anchor","B"],["C","end"]])("never substitutes reverse %s → %s", (from,to)=>{
  const {input,snapshot,journeys}=shortlist();
  const partial=without(input,from,to);
  const reverse={...journeys[0]!,from:to,to:from};
  const route=from==="anchor" ? {...partial,journeys:[...partial.journeys,reverse]} : partial;
  const r=optimize(route,snapshot,"exhaustive");
  expect(r.trials).toContainEqual(expect.objectContaining({status:"missing",edges:[from+">"+to]}));
  expect(r.search.audits).toBe(8-r.search.missing);
  expect(r.status).toBe(from==="home" ? "none_found" : "best_known");
});

it("can restore feasibility by adding an intermediate even after a mandatory-only failure",()=>{
  const {input,snapshot,journeys}=shortlist(2);
  const expensive={...input,journeys:journeys.map(e=>e.from==="anchor" && e.to==="end" ?
    {...e,leg:{...e.leg,cost:supplied(110000)}} : e)};
  for (const route of [expensive,without(input,"anchor","end")]) {
    for (const algorithm of ["greedy","exhaustive"] as const) {
      expect(optimize(route,snapshot,algorithm).recommendation?.selected).toEqual(["anchor","A"]);
    }
  }
});

it("a greedy miss cannot prove infeasibility when two additions are jointly needed",()=>{
  const {input,snapshot}=shortlist(3);
  const route=without(without(without({...input,cap:paise(150000)},"anchor","end"),"anchor","B"),"A","end");
  expect(optimize(route,snapshot,"greedy")).toMatchObject({status:"greedy_miss",recommendation:null});
  expect(optimize(route,snapshot,"exhaustive")).toMatchObject({status:"best_known",
    recommendation:{selected:["anchor","A","B"]},search:{missing:3,audits:1}});
});

it.each(["duration","cost","expired","window"] as const)("qualifies a feasible incumbent with unresolved %s",kind=>{
  const {input,snapshot,journeys}=shortlist(2);
  const route=journeys.map(e=> {
    if (e.from!=="A") return e;
    if (kind==="window") return {...e,departures:span(at(0),at(79))};
    return {...e,leg:{...e.leg,...(kind==="expired" ? {cost:{kind:"expired" as const,refs:["old"]}} : {[kind]:unknown})}};
  });
  expect(optimize({...input,journeys:route},snapshot,"exhaustive")).toMatchObject({
    status:"best_known",recommendation:{priority:0},search:{uncertain:1,missing:0,evidenceLimited:true,complete:true}});
});

it("requires the whole post-break departure range to be covered",()=>{
  const {input,snapshot,visits,journeys}=shortlist(1);
  const visit={...visits[0]!.visit,duration:duration(10,15),breakAfter:minutes(5)};
  const run=(end:number)=>optimize({...input,visits:[{key:"anchor",visit}],
    journeys:[journeys[0]!,{...journeys[1]!,departures:span(at(25),at(end))}]},snapshot,"exhaustive");
  expect(run(29)).toMatchObject({status:"none_found",search:{uncertain:1}});
  expect(run(30).status).toBe("proven_optimum");
});

it("distinguishes possible overrun, hard failure and invalid visit window",()=>{
  const {input,snapshot}=shortlist(1);
  const run=(patch:Partial<Shortlist>)=>optimize({...input,...patch},snapshot,"exhaustive");
  expect(run({deadline:at(24)}).status).toBe("proven_infeasible");
  expect(run({extras:supplied(100001)}).status).toBe("proven_infeasible");
  expect(run({extras:{...supplied(0),value:span(paise(0),paise(100001))}}).status).toBe("none_found");
  expect(optimize(input,{...snapshot,visitWindow:span(at(0),at(19))},"exhaustive"))
    .toMatchObject({status:"none_found",search:{invalid:1,audits:1}});
});

it.each(["open","close","ticketCutoff","lastEntry"] as const)("enforces %s through the audit",key=>{
  const {input,snapshot,entries}=shortlist(1);
  entries.set("site-anchor",{fee:supplied(0),hours:{kind:"verified",refs:[],value:{
    closed:false,open:at(0),close:at(600),ticketCutoff:null,lastEntry:null,
    [key]:at(key==="open" ? 11 : key==="close" ? 19 : 9),
  }}});
  expect(optimize(input,snapshot,"exhaustive").status).toBe("proven_infeasible");
});

it("orders tied priority by upper cost, upper return then original position",()=>{
  const {input,snapshot,entries,visits,journeys}=shortlist(3);
  visits[1]={key:"A",kind:"optional",priority:7,visit:visits[1]!.visit};
  const fee=(max:number)=>({...supplied(0),value:span(paise(50000),paise(max))});
  const setA=(max:number)=>entries.set("site-A",{...entries.get("site-A")!,fee:fee(max)});
  const pick=(max:number)=>optimize({...input,cap:paise(60000),journeys:journeys.map(e=>e.from==="A" && e.to==="end"
    ? {...e,leg:{...e.leg,duration:duration(5,max)}} : e)},snapshot,"exhaustive").recommendation!.selected;
  setA(50001);
  expect(pick(5)).toEqual(["anchor","B"]);
  setA(50000);
  expect(pick(66)).toEqual(["anchor","B"]);
  expect(pick(65)).toEqual(["anchor","A"]);
  expect(pick(5)).toEqual(["anchor","A"]);
});

it("rejects malformed classifications, counts, references and evidence even on unused edges",()=>{
  const {input,snapshot,visits,journeys}=shortlist();
  const bad=(patch:object)=>expect(()=>optimize({...input,...patch} as Shortlist,snapshot,"exhaustive")).toThrow();
  bad({visits:[]});
  bad({visits:[...visits,visits[0]]});
  bad({visits:visits.slice(1)});
  bad({visits:[visits[0],visits[0]]});
  bad({visits:[{...visits[0],priority:1}]});
  bad({visits:[{...visits[0],kind:"preferred"}]});
  for (const priority of [undefined,0,-1,1.1,101,NaN]) bad({visits:[visits[0],{...visits[1],priority}]});
  for (const change of [{from:"ghost"},{to:"home"},{from:"anchor",to:"anchor"},
    {from:"C",to:"A",leg:{duration:{...unknown,value:[0,0]}}}, {departures:[at(5),at(4)]}]) {
    bad({journeys:[{...journeys[0],...change}]});
  }
  bad({journeys:[...journeys,journeys[0]]});
  bad({deadline:at(950)});
  bad({destination:"anchor"});
});

it("preserves zero, unknown costs and evidence references without manufacturing an objective",()=>{
  const {input,snapshot,journeys}=shortlist(1);
  const outbound=journeys[0]!, back=journeys[1]!;
  const leg={duration:duration(0),cost:{...supplied(0),refs:["free"]}};
  const run=(edge:typeof outbound)=>optimize({...input,journeys:[edge,back]},snapshot,"exhaustive");
  expect(run({...outbound,leg}).recommendation!.audit.costEvidence).toContainEqual({
    kind:"traveller",refs:["free"],path:"legs[0].costPaise",
  });
  expect(run({...outbound,leg:{duration:duration(0)}})).toMatchObject({
    status:"none_found",recommendation:null,search:{uncertain:1,missing:0},
  });
});

it("separates contradictory opening evidence from an actual closure",()=>{
  const {input,snapshot,entries}=shortlist(1);
  entries.set("site-anchor",{fee:supplied(0),hours:{kind:"conflict",refs:["one","two"]}});
  expect(optimize(input,snapshot,"exhaustive").status).toBe("none_found");
  entries.set("site-anchor",{fee:supplied(0),hours:{kind:"verified",refs:["closed"],value:{closed:true}}});
  expect(optimize(input,snapshot,"exhaustive").status).toBe("proven_infeasible");
});

it("uses distinct asymmetric outward and return assumptions with a shared home",()=>{
  const {input,snapshot,journeys}=shortlist(1);
  const route={...input,destination:"home",journeys:[journeys[0]!,{...journeys[1]!,to:"home",
    leg:{duration:duration(15),cost:supplied(600)}}]};
  expect(optimize(route,snapshot,"exhaustive").recommendation).toMatchObject({upperCost:600,upperReturn:at(35)});
  expect(optimize(without(route,"anchor","home"),snapshot,"exhaustive").status).toBe("none_found");
});
