import { expect, it } from "vitest";
import { optimize, paise, span, type NodeBudget } from "../src/index.js";
import { at, supplied, unknown } from "./audit.fixture.js";
import { equalPriority, shortlist, without } from "./optimize.fixture.js";

it("counts a mandatory-only root as one completed leaf, even at the limit",()=>{
  const {input,snapshot}=shortlist(1);
  expect(optimize(input,snapshot,"bounded",{nodeLimit:1})).toMatchObject({
    status:"proven_optimum",recommendation:{selected:["anchor"]},
    tree:{theoreticalNodes:1,visited:1,leaves:1,internal:0,improvements:1,exhausted:false},
  });
});

it("rejects missing, malformed and unsupported budgets",()=>{
  const {input,snapshot}=shortlist();
  for (const budget of [undefined,null,{},[],{nodeLimit:1,extra:true},
    ...[0,-1,1.5,256,NaN,Infinity,"2",true].map(nodeLimit=>({nodeLimit}))]) {
    expect(()=>optimize(input,snapshot,"bounded",budget as NodeBudget)).toThrow();
  }
});

it("counts a dominated leaf as one visited prune root, with no audit",()=>{
  const {input,snapshot}=shortlist(2);
  const run=(nodeLimit:number)=>optimize(input,snapshot,"bounded",{nodeLimit});
  expect(run(1)).toMatchObject({status:"none_found",tree:{internal:1,unvisitedSubsets:2,exhausted:true}});
  expect(run(2)).toMatchObject({status:"best_known",tree:{leaves:1,unvisitedSubsets:1,prunedSubsets:0}});
  expect(run(3)).toMatchObject({status:"proven_optimum",search:{complete:true,audits:1},
    tree:{visited:3,internal:1,leaves:1,prunedRoots:1,prunedSubsets:1,exhausted:false}});
});

it("charges visited prune roots but no descendants and does not certify their evidence",()=>{
  const {input,snapshot}=shortlist();
  const route=without({...input,cap:paise(200000)},"anchor","B");
  expect(optimize(route,snapshot,"exhaustive").search.missing).toBe(2);
  const r=optimize(route,snapshot,"bounded",{nodeLimit:7});
  expect(r).toMatchObject({status:"proven_optimum",recommendation:{priority:24},
    search:{theoretical:8,generated:1,constructed:1,audits:1,missing:0,complete:true},
    tree:{theoreticalNodes:15,nodeLimit:7,visited:7,internal:3,leaves:1,prunedRoots:3,
      prunedSubsets:7,unvisitedSubsets:0,improvements:1,exhausted:false}});
});

it("finds the counterexample incumbent at node 8, then improves on greedy",()=>{
  const {input,snapshot}=shortlist();
  const run=(nodeLimit:number)=>optimize(input,snapshot,"bounded",{nodeLimit});
  expect(run(7)).toMatchObject({status:"none_found",recommendation:null,tree:{leaves:3,prunedRoots:0}});
  expect(run(8)).toMatchObject({status:"best_known",recommendation:{priority:10},
    tree:{visited:8,leaves:4,unvisitedSubsets:4,exhausted:true,improvements:1}});
  expect(run(15)).toMatchObject({status:"proven_optimum",recommendation:{priority:14},
    tree:{improvements:2,exhausted:false}});
  expect(run(15).recommendation).toEqual(optimize(input,snapshot,"exhaustive").recommendation);
});

it.each([
  ["expense",100001,5],["return",100000,66],["ordinal sequence",100000,65],
] as const)("explores equality to improve %s",(_,fee,minutes)=>{
  const {input,snapshot}=equalPriority(fee,minutes);
  const data={...input,cap:paise(fee)};
  const r=optimize(data,snapshot,"bounded",{nodeLimit:15});
  expect(r.trials.filter(t=>t.status==="feasible").map(t=>t.selected))
    .toEqual([["anchor","B"],["anchor","A","C"]]);
  expect(r.tree.improvements).toBe(2);
  expect(r.recommendation?.selected).toEqual(["anchor","A","C"]);
  expect(r.recommendation).toEqual(optimize(data,snapshot,"exhaustive").recommendation);
});

it("visits the full tree before proving deadline infeasibility",()=>{
  const {input,snapshot}=shortlist();
  const run=(nodeLimit:number)=>optimize({...input,deadline:at(24)},snapshot,"bounded",{nodeLimit});
  expect(run(14)).toMatchObject({status:"none_found",tree:{unvisitedSubsets:1,prunedRoots:0}});
  expect(run(15)).toMatchObject({status:"proven_infeasible",tree:{visited:15,internal:7,leaves:8,
    prunedRoots:0,improvements:0,exhausted:false},search:{infeasible:8,audits:8}});
});

it("keeps computational limits separate from missing, uncertain and invalid evaluations",()=>{
  const {input,snapshot}=shortlist();
  const missing=without(input,"anchor","B");
  const run=(nodeLimit:number)=>optimize(missing,snapshot,"bounded",{nodeLimit});
  expect(run(11)).toMatchObject({status:"best_known",tree:{exhausted:true},search:{missing:1,evidenceLimited:true}});
  expect(run(15)).toMatchObject({status:"best_known",tree:{exhausted:false},search:{missing:1,evidenceLimited:true}});
  expect(optimize(without(input,"home","anchor"),snapshot,"bounded",{nodeLimit:15}))
    .toMatchObject({status:"none_found",search:{missing:8,audits:0,complete:true}});
  expect(optimize({...input,extras:unknown},snapshot,"bounded",{nodeLimit:15}))
    .toMatchObject({status:"none_found",tree:{prunedRoots:0},search:{evidenceLimited:true}});
  expect(optimize(input,{...snapshot,visitWindow:span(at(0),at(19))},"bounded",{nodeLimit:15}))
    .toMatchObject({status:"none_found",search:{invalid:8,complete:true}});
});

it("retains larger feasible routes even with impossible or missing shortcuts",()=>{
  const {input,snapshot,journeys}=shortlist(3);
  const data={...input,cap:paise(150000)};
  const missing=without(without(without(data,"anchor","end"),"anchor","B"),"A","end");
  const expensive={...data,journeys:journeys.map(e=>e.from==="anchor" && e.to==="end" ?
    {...e,leg:{...e.leg,cost:supplied(160000)}} : e)};
  for (const route of [missing,expensive]) {
    const r=optimize(route,snapshot,"bounded",{nodeLimit:15});
    expect(r.recommendation?.selected).toEqual(["anchor","A","B"]);
    expect(r.recommendation).toEqual(optimize(route,snapshot,"exhaustive").recommendation);
  }
});

it("preserves repeated attraction identities and distinct occurrence keys",()=>{
  const {input,snapshot,visits}=shortlist(2);
  visits[1]={key:"A",kind:"optional",priority:1,visit:{...visits[1]!.visit,id:"site-anchor"}};
  const before=structuredClone({input,snapshot});
  const r=optimize(input,snapshot,"bounded",{nodeLimit:3});
  expect(r.recommendation?.selected).toEqual(["anchor","A"]);
  expect(r.recommendation?.trip.stops).toEqual(visits.map(v=>v.visit));
  expect({input,snapshot}).toEqual(before);
});
