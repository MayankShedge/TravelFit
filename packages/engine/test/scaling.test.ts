import { expect, it } from "vitest";
import { minutes, optimize, paise, span, type Journey, type Shortlist } from "../src/index.js";
import { at, duration, supplied, unknown } from "./audit.fixture.js";
import { shortlist, tiedShortlist, without } from "./optimize.fixture.js";

const fit = {cap:paise(200000)};

it("scales through eight visits with one audited leaf at maximum priority",()=>{
  for (const n of [5,6,7,8]) {
    const {input,snapshot,visits}=shortlist(n);
    const data={...input,...fit,visits:visits.map(v=>v.kind==="optional" ? {...v,priority:100} : v)};
    const total=2**(n-1);
    const full=optimize(data,snapshot,"exhaustive");
    expect(full.search).toMatchObject({generated:total,feasible:total,audits:total});
    const result=optimize(data,snapshot,"bounded",{nodeLimit:2*n-1});
    expect(result).toMatchObject({status:"proven_optimum",recommendation:{priority:100*(n-1)},
      tree:{visited:2*n-1,leaves:1,prunedRoots:n-1,prunedSubsets:total-1,exhausted:false}});
    expect(result.recommendation).toEqual(full.recommendation);
  }
});

it("bounds occurrences and directed evidence independently even for repeated attraction IDs",()=>{
  const {input,snapshot,visits,journeys}=shortlist(8);
  const rows=visits.map(({key,visit})=>({key,visit:{...visit,id:"site-anchor"}}));
  const reverse=journeys.filter(j=>j.from!=="home" && j.to!=="end").map(j=>({...j,from:j.to,to:j.from}));
  const data={...input,visits:rows,journeys:[...journeys,...reverse]};
  expect(journeys).toHaveLength(44);
  expect(data.journeys).toHaveLength(72);
  expect(optimize(data,snapshot,"bounded",{nodeLimit:1})).toMatchObject({
    mandatory:rows.map(v=>v.key),tree:{leaves:1},recommendation:{selected:rows.map(v=>v.key)}});
  expect(()=>optimize({...data,journeys:[...data.journeys,reverse[0]!]},snapshot,"greedy")).toThrow(/journey list/);
  expect(()=>optimize({...data,visits:[...rows,{...rows[0]!,key:"H"}]},snapshot,"greedy")).toThrow(/occurrences/);
  expect(optimize(without(data,"A","B"),snapshot,"exhaustive").search.missing).toBe(1);
});

it("distinguishes the last unexplored leaf from proven infeasibility at 255 nodes",()=>{
  const {input,snapshot}=shortlist(8);
  const run=(nodeLimit:number)=>optimize({...input,deadline:at(24)},snapshot,"bounded",{nodeLimit});
  expect(run(254)).toMatchObject({status:"none_found",tree:{visited:254,unvisitedSubsets:1}});
  expect(run(255)).toMatchObject({status:"proven_infeasible",tree:{visited:255,internal:127,
    theoreticalNodes:255,leaves:128,prunedRoots:0,exhausted:false},search:{audits:128,infeasible:128}});
  expect(()=>run(256)).toThrow(/node limit/);
});

it("requires all seven additions jointly on a sparse route and never audits dominated gaps",()=>{
  const {input,snapshot,visits}=shortlist(8);
  const path=["home",...visits.map(v=>v.key),"end"];
  const data={...input,...fit,journeys:input.journeys.filter(j=>path[path.indexOf(j.from)+1]===j.to)};
  expect(optimize(data,snapshot,"greedy").status).toBe("greedy_miss");
  expect(optimize(data,snapshot,"exhaustive")).toMatchObject({status:"best_known",search:{missing:127,audits:1}});
  const run=(nodeLimit:number)=>optimize(data,snapshot,"bounded",{nodeLimit});
  expect(run(7)).toMatchObject({status:"none_found",tree:{visited:7,leaves:0}});
  expect(run(8)).toMatchObject({status:"best_known",tree:{leaves:1,exhausted:true},recommendation:{priority:28}});
  expect(run(15)).toMatchObject({status:"proven_optimum",tree:{prunedSubsets:127},search:{missing:0,audits:1}});
});

it("keeps equal-priority improvements and qualifies a missing competitive shortcut",()=>{
  const {input,snapshot}=tiedShortlist(8);
  const run=(data:Shortlist)=>optimize(data,snapshot,"bounded",{nodeLimit:255});
  expect(run(input)).toMatchObject({status:"proven_optimum",tree:{improvements:7},
    recommendation:{selected:["anchor","G"],upperCost:45000}});
  expect(run(without(input,"anchor","G"))).toMatchObject({status:"best_known",
    recommendation:{selected:["anchor","F"]},search:{complete:true,evidenceLimited:true}});
});

it("checks the entire departure interval after a break and preserves unknown or overlapping bounds",()=>{
  const {input,snapshot,visits}=shortlist(8);
  const rows=visits.map(({visit,key})=>({key,visit:key==="G" ?
    {...visit,duration:duration(10,12),breakAfter:minutes(3)} : visit}));
  const run=(patch:Partial<Journey>)=>optimize({...input,...fit,visits:rows,
    journeys:input.journeys.map(j=>j.from==="G" ? {...j,...patch} : j)},snapshot,"bounded",{nodeLimit:255});
  expect(run({departures:span(at(443),at(445))})).toMatchObject({status:"proven_optimum",
    recommendation:{upperReturn:at(450),trip:{stops:rows.map(v=>v.visit)}}});
  for (const patch of [{departures:span(at(444),at(445))},{departures:span(at(443),at(444))},
    {leg:{duration:unknown,cost:supplied(0)}},{leg:{duration:duration(5),cost:unknown}},
    {leg:{duration:duration(5,56),cost:supplied(0)}},
    {leg:{duration:duration(5),cost:{...supplied(0),value:span(paise(0),paise(20000))}}}]) {
    expect(run(patch)).toMatchObject({status:"none_found",search:{uncertain:1,complete:true}});
  }
});

it("improves a feasible incumbent before proving it and withholds proof for invalid projections",()=>{
  const {input,snapshot}=shortlist(8);
  const run=(nodeLimit:number)=>optimize(input,snapshot,"bounded",{nodeLimit});
  expect(run(102)).toMatchObject({status:"best_known",recommendation:{priority:14}});
  expect(run(113)).toMatchObject({status:"best_known",recommendation:{priority:18}});
  expect(run(119)).toMatchObject({status:"proven_optimum",recommendation:{priority:18}});
  const shortDay={...snapshot,visitWindow:span(at(0),at(19))};
  expect(optimize(input,shortDay,"bounded",{nodeLimit:255})).toMatchObject({status:"none_found",
    search:{complete:true,invalid:128,constructed:128,audits:128,evidenceLimited:false}});
});
