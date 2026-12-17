import fc from "fast-check";
import { expect, it } from "vitest";
import { audit, minutes, optimize, paise, type Journey, type Occurrence, type Shortlist } from "../src/index.js";
import { at, duration, supplied, unknown } from "./audit.fixture.js";
import { shortlist } from "./optimize.fixture.js";

// Independent include-first enumeration. Synthetic hours always cover fixed starts.
// A missing or unknown leg cannot yield a checked pass, regardless of other conflicts.
function reference(data: Shortlist, fees: number[]) {
  const subsets:{keys:string[],priority:number,cost:number,end:number,pass:boolean}[]=[];
  function enumerate(i:number, path:number[]) {
    if (i<data.visits.length) {
      enumerate(i+1,[...path,i]);
      if (data.visits[i]!.kind==="optional") enumerate(i+1,path);
      return;
    }
    const rows=path.map(index=>data.visits[index]!);
    const keys=rows.map(row=>row.key);
    const priority=rows.reduce((sum,row)=>sum+(row.priority ?? 0),0);
    let cost=path.reduce((sum,index)=>sum+fees[index]!,2);
    let end=Number(data.depart), from=data.origin, pass=true;
    for (const [j,to] of [...keys,data.destination].entries()) {
      const leg=data.journeys.find(e=>e.from===from && e.to===to)?.leg;
      if (!leg?.cost || !("value" in leg.cost) || !("value" in leg.duration)) { pass=false; break; }
      cost+=leg.cost.value[1];
      end+=leg.duration.value[1];
      const stop=rows[j]?.visit;
      if (stop) {
        if (end>stop.start) pass=false;
        end=stop.start+10+stop.breakAfter;
      }
      from=to;
    }
    subsets.push({keys,priority,cost,end,pass:pass && end<=data.deadline && cost<=data.cap});
  }
  enumerate(0,[]);
  // Positive priorities exclude proper-prefix ties. Stable order resolves the rest.
  const valid=subsets.filter(s=>s.pass).sort((a,b)=>b.priority-a.priority || a.cost-b.cost || a.end-b.end);
  return {subsets,valid};
}

it("checks larger directed routes against independent arithmetic and strict dominance",()=>{
  for (const n of [5,6,7,8]) {
    const fixed=<T>(arb:fc.Arbitrary<T>,size:number)=>fc.array(arb,{minLength:size,maxLength:size});
    fc.assert(fc.property(fc.record({
      anchor:fc.nat(n-1),fees:fixed(fc.nat(20),n),rests:fixed(fc.nat(5),n),
      priorities:fixed(fc.integer({min:0,max:10}),n),
      legs:fixed(fc.record({cost:fc.nat(6),time:fc.nat(65)}),n*(n+3)/2),
      cap:fc.nat(130),deadline:fc.integer({min:100,max:520}),
      gap:fc.constantFrom("none","missing","time","cost"),edge:fc.nat(n),
      limit:fc.constantFrom(1,7,8,15,31,63,127,254),
    }),s=>{
      const {input,snapshot,entries}=shortlist(n);
      const visits=input.visits.map(({key,visit},i):Occurrence=>{
        entries.set(visit.id,{...entries.get(visit.id)!,fee:supplied(s.fees[i]!)});
        const row={key,visit:{...visit,breakAfter:minutes(s.rests[i]!)}};
        const priority=s.priorities[i]!;
        return i===s.anchor || !priority ? row : {...row,kind:"optional",priority};
      });
      const path=[input.origin,...visits.map(v=>v.key),input.destination];
      const journeys=input.journeys.flatMap((e,i):Journey[]=>{
        const gap=e.from===path[s.edge] && e.to===path[s.edge+1] ? s.gap : "none";
        const leg=s.legs[i]!;
        return gap==="missing" ? [] : [{...e,leg:{
          duration:gap==="time" ? unknown : duration(e.from==="home" ? leg.time%11 : leg.time),
          cost:gap==="cost" ? unknown : supplied(leg.cost),
        }}];
      });
      const data={...input,visits,journeys,cap:paise(s.cap),deadline:at(s.deadline),extras:supplied(2)};
      const before=structuredClone({data,snapshot});
      const {valid,subsets}=reference(data,s.fees);
      const full=optimize(data,snapshot,"exhaustive");
      expect(full.search).toMatchObject({generated:subsets.length,feasible:valid.length});
      expect(full.recommendation?.selected).toEqual(valid[0]?.keys);
      const run=(nodeLimit:number)=>optimize(data,snapshot,"bounded",{nodeLimit});
      for (const result of [full,optimize(data,snapshot,"greedy"),run(s.limit),run(255)]) {
        const {recommendation:r,search:q}=result;
        const seen=new Set(result.trials.map(t=>t.selected.join()));
        expect(seen.size).toBe(q.generated);
        expect(q.generated).toBe(q.missing+q.constructed);
        expect(q.constructed).toBe(q.audits);
        expect(q.audits).toBe(q.invalid+q.feasible+q.infeasible+q.uncertain);
        const best=valid.find(v=>seen.has(v.keys.join()));
        expect(r?.selected).toEqual(best?.keys);
        if (r) {
          expect([r.priority,r.upperCost,r.upperReturn]).toEqual([best!.priority,best!.cost,best!.end]);
          const route=[input.origin,...r.selected,input.destination];
          expect(r.trip).toEqual({depart:data.depart,deadline:data.deadline,cap:data.cap,extras:data.extras,
            stops:visits.filter(v=>r.selected.includes(v.key)).map(v=>v.visit),
            legs:route.slice(1).map((to,i)=>journeys.find(e=>e.from===route[i] && e.to===to)!.leg)});
          expect(audit(r.trip,snapshot)).toEqual(r.audit);
          expect(r.audit.verdict).toBe("meets_checked");
        }
        if (result.algorithm!=="bounded") continue;
        const t=result.tree;
        expect(run(t.nodeLimit)).toEqual(result);
        expect(t.visited).toBeLessThanOrEqual(t.nodeLimit);
        expect(t.visited).toBe(t.internal+t.leaves+t.prunedRoots);
        expect(t.leaves).toBe(q.generated);
        expect(t.leaves+t.prunedSubsets+t.unvisitedSubsets).toBe(subsets.length);
        expect(q.complete).toBe(t.unvisitedSubsets===0);
        expect(t.exhausted).toBe(!q.complete);
        if (t.nodeLimit===255) expect(q.complete).toBe(true);
        if (q.complete) {
          expect(r).toEqual(full.recommendation);
          for (const sub of subsets) {
            if (!seen.has(sub.keys.join())) expect(sub.priority).toBeLessThan(r!.priority);
          }
        } else expect(t.visited).toBe(t.nodeLimit);
        const proof=q.complete && !q.missing && !q.invalid && !q.uncertain;
        expect(result.status).toBe(r ? proof ? "proven_optimum" : "best_known" :
          proof ? "proven_infeasible" : "none_found");
      }
      expect({data,snapshot}).toEqual(before);
    }),{seed:8300+n,numRuns:40});
  }
});
