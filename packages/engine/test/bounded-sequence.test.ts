import { expect, it } from "vitest";
import { audit, boundedSequence, minutes, paise, sequence, span, type Shortlist,
  type SlotPermission, type Snapshot } from "../src/index.js";
import { at, duration, supplied, unknown } from "./audit.fixture.js";
import { shortlist, without } from "./optimize.fixture.js";
import { change, fixture } from "./sequence.fixture.js";

const full={nodeLimit:109601};
function compare(input:Shortlist,snapshot:Snapshot,permissions:readonly SlotPermission[]) {
  const oracle=sequence(input,snapshot,permissions);
  const result=boundedSequence(input,snapshot,permissions,full);
  expect(result.recommendation).toEqual(oracle.recommendation);
  const {search}=result;
  expect(search).toMatchObject({eligible:oracle.trials.length,evaluated:oracle.trials.length,
    complete:true,unvisited:0,evidenceLimited:oracle.evidenceLimited});
  for (const status of ["missing","invalid","uncertain","infeasible","feasible"] as const) {
    expect(search[status]).toBe(oracle.trials.filter(t=>t.status===status).length);
  }
  expect(search.audits).toBe(search.evaluated-search.missing);
  expect(result.status).toBe(oracle.recommendation ?
    (oracle.evidenceLimited || search.invalid ? "best_known":"proven_optimum") : oracle.status);
  return result;
}

it("matches the reference across all 64 three-visit permission graphs",()=>{
  const {input,snapshot,permissions}=fixture(3);
  const data=change(input,"anchor","A",{leg:{duration:duration(55),cost:supplied(0)}});
  for (let mask=0;mask<64;mask++) compare(data,snapshot,permissions.filter((_,i)=>mask & (1<<i)));
});

it.each([1,2,3,4])("matches the exhaustive reference with %i visits, ties and evidence gaps",n=>{
  const {input,snapshot,permissions}=fixture(n);
  const result=compare(input,snapshot,permissions);
  expect(result.recommendation?.selected).toEqual(input.visits.map(v=>v.key));
  expect(boundedSequence({...input,journeys:[...input.journeys].reverse()},snapshot,
    [...permissions].reverse(),full)).toEqual(result);
  compare(without(input,"home","anchor"),snapshot,permissions);
  compare(change(input,"home","anchor",{leg:{duration:unknown,cost:supplied(0)}}),snapshot,permissions);
  compare({...input,deadline:at(1)},snapshot,permissions);
  compare(input,{...snapshot,visitWindow:span(at(0),at(9))},permissions);
});

it("prunes an impossible suffix while preserving a locked commitment and exact budget completion",()=>{
  const {input,snapshot}=fixture(3);
  // A may take anchor's slot, but anchor cannot leave it. B cannot fill A's slot.
  const grants=[["A","anchor"]] as const;
  const r=compare(input,snapshot,grants);
  expect(r.search).toMatchObject({prunedBranches:1,visited:5,eligible:1,audits:1});
  expect(boundedSequence(input,snapshot,grants,{nodeLimit:4}).search).toMatchObject({
    visited:4,prunedBranches:0,complete:true,unvisited:0});
});

it("never promotes a truncated incumbent or the failure of its first candidate to proof",()=>{
  const {input,snapshot,permissions}=fixture();
  const data=change(input,"anchor","A",{leg:{duration:duration(0),cost:supplied(1)}});
  const run=(nodeLimit:number,cap=paise(1))=>boundedSequence({...data,cap},snapshot,permissions,{nodeLimit});
  expect(run(1)).toMatchObject({status:"none_found",search:{visited:1,evaluated:0,unvisited:2,complete:false}});
  expect(run(3)).toMatchObject({status:"best_known",recommendation:{upperCost:1},search:{unvisited:1}});
  expect(run(4,paise(0))).toMatchObject({status:"none_found",search:{infeasible:1,complete:false}});
  expect(run(5,paise(0))).toMatchObject({status:"proven_optimum",recommendation:{selected:["A","anchor"],upperCost:0}});
  expect(run(3)).toEqual(run(3));
});

it("does not infer the reverse journey or prune an unknown fare",()=>{
  const {input,snapshot,permissions}=fixture();
  const data=change({...input,cap:paise(0)},"anchor","A",{leg:{duration:duration(0),cost:supplied(1)}});
  for (const trip of [without(data,"A","anchor"),change(data,"A","anchor",{leg:{duration:duration(0),cost:unknown}})]) {
    expect(compare(trip,snapshot,permissions)).toMatchObject({status:"none_found",
      search:{infeasible:1,evaluated:2,complete:true,evidenceLimited:true,prunedBranches:0}});
  }
});

it("rechecks moved repeated occurrences, including break and both departure bounds",()=>{
  const {input,snapshot,permissions}=fixture();
  const row=input.visits[1]!;
  input.visits[1]={...row,visit:{...row.visit,id:input.visits[0]!.visit.id,duration:duration(10,15),breakAfter:minutes(5)}};
  const data=change(input,"anchor","A",{leg:{duration:duration(60),cost:supplied(0)}});
  const run=(end:number)=>compare(change(data,"A","anchor",{departures:span(at(25),at(end))}),snapshot,permissions);
  expect(run(29)).toMatchObject({status:"none_found",search:{uncertain:1}});
  const choice=run(30).recommendation!;
  expect(choice.selected).toEqual(["A","anchor"]);
  expect(choice.trip.stops.map(v=>v.start)).toEqual([at(10),at(70)]);
  expect(choice.audit).toEqual(audit(choice.trip,snapshot));
});

it("counts all eight-visit orders under a small budget and completes a constrained eight",()=>{
  const {input,snapshot,permissions}=fixture(8);
  expect(boundedSequence(input,snapshot,permissions,{nodeLimit:9})).toMatchObject({
    status:"best_known",search:{visited:9,eligible:40320,evaluated:1,unvisited:40319,complete:false}});
  const paired=permissions.filter(([a,b])=>Math.abs(input.visits.findIndex(v=>v.key===a)-input.visits.findIndex(v=>v.key===b))===1);
  const result=boundedSequence(input,snapshot,paired,full);
  expect(result.search).toMatchObject({eligible:34,feasible:34,complete:true});
  expect(result.search.prunedBranches).toBeGreaterThan(0);
  expect(result.recommendation?.selected).toEqual(input.visits.map(v=>v.key));
});

it("rejects invalid budgets, oversized or optional shortlists and unknown grants",()=>{
  const {input,snapshot}=fixture();
  for (const nodeLimit of [0,-1,1.5,NaN,109602]) {
    expect(()=>boundedSequence(input,snapshot,[],{nodeLimit})).toThrow(/node limit/);
  }
  expect(()=>boundedSequence({...input,visits:Array(9).fill(input.visits[0])},snapshot,[],full)).toThrow(/occurrences/);
  expect(()=>boundedSequence(shortlist(2).input,snapshot,[],full)).toThrow(/mandatory/);
  expect(()=>boundedSequence(input,snapshot,[["A","unknown"]],full)).toThrow(/permission/);
});

it("reports only encountered missing directions and uncovered departures",()=>{
  const {input,snapshot,permissions}=fixture();
  const trip=without(change(input,"anchor","A",{departures:span(at(1),at(2))}),"A","anchor");
  expect(boundedSequence(trip,snapshot,permissions,full)).toMatchObject({
    missingEdges:["A>anchor"],applicabilityUncertain:1,status:"none_found"});
  expect(boundedSequence(trip,snapshot,permissions,{nodeLimit:3}).missingEdges).toEqual([]);
});
