import { expect, it } from "vitest";
import { audit, minutes, paise, sequence, span, type Journey, type Shortlist, type SlotPermission } from "../src/index.js";
import { at, duration, supplied, unknown } from "./audit.fixture.js";
import { shortlist, without } from "./optimize.fixture.js";

function fixture(n=2) {
  const {input,snapshot,entries}=shortlist(n);
  const visits=input.visits.map(({key,visit})=>({key,visit}));
  const keys=visits.map(v=>v.key);
  for (const [id,entry] of entries) entries.set(id,{...entry,fee:supplied(0)});
  const permissions=keys.flatMap(a=>keys.filter(b=>a!==b).map(b=>[a,b] as const));
  const journeys:Journey[]=[...input.journeys];
  for (const [from,to] of permissions) {
    if (!journeys.some(j=>j.from===from && j.to===to)) journeys.push({
      from,to,departures:span(at(0),at(700)),leg:{duration:duration(5),cost:supplied(0)},
    });
  }
  return {input:{...input,visits,journeys},snapshot,permissions};
}

function change(input:Shortlist,from:string,to:string,patch:Partial<Journey>):Shortlist {
  return {...input,journeys:input.journeys.map(e=>e.from===from && e.to===to ? {...e,...patch} : e)};
}

it.each([1,2,3,4])("covers every permutation exactly once for %i mandatory visits",n=>{
  const {input,snapshot,permissions}=fixture(n);
  const before=structuredClone(input);
  const result=sequence(input,snapshot,permissions);
  const orders=result.trials.map(t=>t.selected);
  expect(orders).toHaveLength([0,1,2,6,24][n]!);
  expect(new Set(orders.map(o=>o.join(">"))).size).toBe(orders.length);
  for (const trial of result.trials) {
    expect(trial.status).toBe("feasible");
    expect([...trial.selected].sort()).toEqual(input.visits.map(v=>v.key).sort());
  }
  expect(result.recommendation?.ordinals).toEqual(input.visits.map((_,i)=>i));
  expect(sequence({...input,journeys:[...input.journeys].reverse()},snapshot,[...permissions].reverse())).toEqual(result);
  expect(input).toEqual(before);
});

it("defaults to locked, requires consent for each move and preserves the middle commitment",()=>{
  const {input,snapshot}=fixture(3);
  expect(sequence(input,snapshot).trials).toHaveLength(1);
  expect(sequence(input,snapshot,[["anchor","B"]]).trials).toHaveLength(1);
  const result=sequence(input,snapshot,[["anchor","B"],["B","anchor"],["anchor","A"]]);
  expect(result.trials.map(t=>t.selected)).toEqual([["anchor","A","B"],["B","A","anchor"]]);
});

it("permits a directed three-cycle without implicit inverse permissions",()=>{
  const {input,snapshot}=fixture(3);
  const r=sequence(input,snapshot,[["anchor","A"],["A","B"],["B","anchor"]]);
  expect(r.trials.map(t=>t.selected)).toEqual([["anchor","A","B"],["B","anchor","A"]]);
});

it("keeps repeated site IDs, breaks and durations attached to occurrences in fixed slots",()=>{
  const {input,snapshot,permissions}=fixture();
  const [first,second]=input.visits;
  const moved={...second!,visit:{...second!.visit,id:first!.visit.id,duration:duration(12,16),breakAfter:minutes(3)}};
  const trip=change({...input,visits:[first!,moved]},"anchor","A",{leg:{duration:duration(60),cost:supplied(0)}});
  const result=sequence(trip,snapshot,permissions);
  expect(result.trials.map(t=>t.status)).toEqual(["infeasible","feasible"]);
  const choice=result.recommendation!;
  expect(choice.selected).toEqual(["A","anchor"]);
  expect(choice.trip.stops).toEqual([{...moved.visit,start:at(10)},{...first!.visit,start:at(70)}]);
  expect(choice.audit).toEqual(audit(choice.trip,snapshot));
});

it("compares upper fare before upper return, then original ordinals",()=>{
  const {input,snapshot,permissions}=fixture();
  const slow=change(input,"anchor","end",{leg:{duration:duration(0,10),cost:supplied(0)}});
  const priced=change(slow,"anchor","A",{leg:{duration:duration(0),cost:{...supplied(0),value:span(paise(0),paise(1))}}});
  expect(sequence(priced,snapshot,permissions).recommendation).toMatchObject({upperCost:0,upperReturn:at(90),ordinals:[1,0]});
  const fast=change(input,"anchor","end",{leg:{duration:duration(0),cost:supplied(0)}});
  expect(sequence(fast,snapshot,permissions).recommendation?.ordinals).toEqual([1,0]);
  expect(sequence(input,snapshot,permissions).recommendation?.ordinals).toEqual([0,1]);
});

it("never fills a missing reverse edge or infers infeasibility from a partial graph",()=>{
  const {input,snapshot,permissions}=fixture();
  const partial=without(input,"A","anchor");
  const r=sequence(partial,snapshot,permissions);
  expect(r).toMatchObject({status:"feasible",evidenceLimited:true});
  expect(r.trials[1]).toMatchObject({status:"missing",edges:["A>anchor"]});
  const impossible={...input,deadline:at(50)};
  expect(sequence(impossible,snapshot,permissions).status).toBe("proven_infeasible");
  expect(sequence({...partial,deadline:at(50)},snapshot,permissions).status).toBe("none_found");
});

it.each(["duration","cost"] as const)("distinguishes unknown %s from explicit zero",field=>{
  const {input,snapshot}=fixture();
  const leg={duration:duration(0),cost:supplied(0)};
  const run=(j:Journey["leg"])=>sequence(change(input,"anchor","A",{leg:j}),snapshot);
  expect(run({...leg,[field]:unknown})).toMatchObject({status:"none_found",evidenceLimited:true});
  expect(run(leg)).toMatchObject({status:"feasible",evidenceLimited:false});
});

it("checks the full post-break departure interval after moving a visit",()=>{
  const {input,snapshot,permissions}=fixture();
  const row=input.visits[1]!;
  input.visits[1]={...row,visit:{...row.visit,duration:duration(10,15),breakAfter:minutes(5)}};
  const run=(end:number)=>sequence(change(input,"A","anchor",{departures:span(at(25),at(end))}),snapshot,permissions);
  expect(run(29).trials[1]).toMatchObject({status:"uncertain",reason:"applicability"});
  expect(run(30).trials[1]?.status).toBe("feasible");
});

it("does not promote invalid snapshot dates to a proof",()=>{
  const {input,snapshot,permissions}=fixture();
  const result=sequence(input,{...snapshot,visitWindow:span(at(0),at(40))},permissions);
  expect(result.trials.map(t=>t.status)).toEqual(["invalid","invalid"]);
  expect(result.status).toBe("none_found");
});

it("rejects unsupported counts, optional visits and malformed grants",()=>{
  const {input,snapshot}=fixture();
  const five=fixture(5);
  expect(()=>sequence(five.input,five.snapshot)).toThrow(/1–4/);
  expect(()=>sequence({...input,visits:[]},snapshot)).toThrow();
  expect(()=>sequence(shortlist(2).input,snapshot)).toThrow(/mandatory/);
  for (const grants of [[["anchor","invalid"]],[["A","A"]],[["A","anchor"],["A","anchor"]],[["A"]]]) {
    expect(()=>sequence(input,snapshot,grants as unknown as SlotPermission[])).toThrow();
  }
});
