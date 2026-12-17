import fc from "fast-check";
import { expect, it } from "vitest";
import { audit, optimize, paise, span, type Journey } from "../src/index.js";
import { at, unknown } from "./audit.fixture.js";
import { shortlist } from "./optimize.fixture.js";

it("reconciles every budget with exhaustive trials and never promotes uncertain evidence",()=>{
  fc.assert(fc.property(
    fc.array(fc.integer({min:1,max:100}),{minLength:3,maxLength:3}),
    fc.integer({min:0,max:200000}),
    fc.constantFrom("missing","duration","expired","window","unknown-cost"),
    fc.integer({min:0,max:4}),
    (priorities,cap,kind,edgeIndex)=>{
      const {input,snapshot,visits,journeys}=shortlist();
      for (const [i,priority] of priorities.entries()) {
        visits[i+1]={...visits[i+1]!,kind:"optional",priority};
      }
      // Pick a leg used by at least one subset, including origin and return.
      const edge=journeys.filter(j=>j.from!=="home" || j.to==="anchor")[edgeIndex]!;
      const changed: Journey = kind==="window" ? {...edge,departures:span(at(600),at(610))}
        : {...edge,leg:{...edge.leg,...(kind==="duration" ? {duration:unknown}
          : {cost:kind==="expired" ? {kind:"expired" as const,refs:["past"]} : unknown})}};
      const data={...input,cap:paise(cap),journeys:journeys.flatMap(j=>j!==edge ? [j] : kind==="missing" ? [] : [changed])};
      const before=structuredClone({data,snapshot});
      const full=optimize(data,snapshot,"exhaustive");
      const reference=new Map(full.trials.map(t=>[t.selected.join(),t]));
      let priorPriority=-1;
      for (let nodeLimit=1;nodeLimit<=15;nodeLimit++) {
        const run=()=>optimize(data,snapshot,"bounded",{nodeLimit});
        const result=run();
        const {tree,search,recommendation:r,status}=result;
        expect(run()).toEqual(result);
        expect(tree.visited).toBeLessThanOrEqual(nodeLimit);
        expect(tree.visited).toBe(tree.internal+tree.leaves+tree.prunedRoots);
        expect(tree.leaves+tree.prunedSubsets+tree.unvisitedSubsets).toBe(search.theoretical);
        expect(search.generated).toBe(tree.leaves);
        expect(search.generated).toBe(search.missing+search.constructed);
        expect(search.audits).toBe(search.constructed);
        expect(search.audits).toBe(search.invalid+search.feasible+search.infeasible+search.uncertain);
        expect(search.complete).toBe(!tree.exhausted);
        expect(tree.exhausted).toBe(tree.unvisitedSubsets>0);
        expect(new Set(result.trials.map(t=>t.selected.join())).size).toBe(tree.leaves);
        for (const trial of result.trials) expect(trial).toEqual(reference.get(trial.selected.join()));
        expect(r?.priority ?? -1).toBeGreaterThanOrEqual(priorPriority);
        priorPriority=r?.priority ?? -1;
        if (r) {
          expect(r.selected[0]).toBe("anchor");
          expect(r.trip.stops).toEqual(visits.filter(v=>r.selected.includes(v.key)).map(v=>v.visit));
          expect(r.trip.cap).toBe(data.cap);
          expect(r.trip.deadline).toBe(data.deadline);
          expect(r.audit.verdict).toBe("meets_checked");
          expect(audit(r.trip,snapshot)).toEqual(r.audit);
        } else expect(tree.prunedRoots).toBe(0);
        if (tree.exhausted) expect(tree.visited).toBe(nodeLimit);
        else expect(r).toEqual(full.recommendation);
        if (tree.exhausted || search.evidenceLimited || search.invalid) {
          expect(status).toBe(r ? "best_known" : "none_found");
        } else expect(status).toBe(r ? "proven_optimum" : "proven_infeasible");
        if (nodeLimit===15) expect(search.complete).toBe(true);
      }
      expect({data,snapshot}).toEqual(before);
    }),{seed:8202,numRuns:100});
});
