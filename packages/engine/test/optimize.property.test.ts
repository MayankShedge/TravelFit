import fc from "fast-check";
import { expect, it } from "vitest";
import { audit, optimize, paise, type Occurrence } from "../src/index.js";
import { at, supplied } from "./audit.fixture.js";
import { shortlist } from "./optimize.fixture.js";

// Independent enumeration by recursive inclusion, using only synthetic arithmetic.
// Fixed starts are 60 minutes apart, visits take 10, every journey takes 5.
const rows = fc.array(fc.record({
  mandatory:fc.boolean(), fee:fc.integer({min:0,max:20}), priority:fc.integer({min:1,max:5}),
}),{minLength:1,maxLength:4});

it("matches independent ordered subsets, costs, return times and priority for varying mandatory positions",()=>{
  fc.assert(fc.property(rows,fc.nat(3),fc.integer({min:0,max:90}),fc.integer({min:24,max:210}),
    fc.array(fc.integer({min:0,max:5}),{minLength:14,maxLength:14}),(items,anchor,cap,deadline,costs)=>{
      const {input,snapshot,entries}=shortlist(items.length);
      const visits=input.visits.map(({key,visit},i):Occurrence=>{
        const row=items[i]!;
        entries.set(visit.id,{...entries.get(visit.id)!,fee:supplied(row.fee)});
        return row.mandatory || anchor%items.length===i ? {key,visit}
          : {key,visit,kind:"optional",priority:row.priority};
      });
      const journeys=input.journeys.map((j,i)=>({...j,leg:{...j.leg,cost:supplied(costs[i]!)}}));
      const data={...input,cap:paise(cap),deadline:at(deadline),visits,journeys,extras:supplied(2)};
      const before=structuredClone({data,snapshot});
      const subsets:number[][]=[];
      function enumerate(i:number, path:number[]) {
        if (i===items.length) { subsets.push(path); return; }
        enumerate(i+1,[...path,i]);
        if (!items[i]!.mandatory && i!==anchor%items.length) enumerate(i+1,path);
      }
      enumerate(0,[]);
      const reference=subsets.map(indices=>{
        let priority=0, cost=2;
        for (const i of indices) {
          cost+=items[i]!.fee;
          if (!items[i]!.mandatory && i!==anchor%items.length) priority+=items[i]!.priority;
        }
        const route=["home",...indices.map(i=>visits[i]!.key),"end"];
        for (let i=1;i<route.length;i++) {
          const j=input.journeys.findIndex(edge=>edge.from===route[i-1] && edge.to===route[i]);
          cost+=costs[j]!;
        }
        return {indices,priority,cost,end:25+60*indices.at(-1)!};
      }).filter(r=>r.cost<=cap && r.end<=deadline)
        // Stable sort preserves include-first traversal on ties.
        .sort((a,b)=>b.priority-a.priority || a.cost-b.cost || a.end-b.end);
      const full=optimize(data,snapshot,"exhaustive"), greedy=optimize(data,snapshot,"greedy");
      const bounded=optimize(data,snapshot,"bounded",{nodeLimit:15});
      expect(bounded.recommendation).toEqual(full.recommendation);
      expect(bounded.status).toBe(full.status);
      // Independently price every omitted subset, even infeasible ones. A complete
      // traversal may only omit subsets strictly dominated on the primary objective.
      const evaluated=new Set(bounded.trials.map(t=>t.selected.join()));
      const skipped=subsets.filter(path=>!evaluated.has(path.map(i=>visits[i]!.key).join()));
      expect(skipped).toHaveLength(bounded.tree.prunedSubsets);
      for (const path of skipped) {
        const ceiling=path.reduce((sum,i)=>sum+(items[i]!.mandatory || i===anchor%items.length ? 0 : items[i]!.priority),0);
        expect(ceiling).toBeLessThan(bounded.recommendation!.priority);
      }
      expect(full.search).toMatchObject({generated:subsets.length,audits:subsets.length,feasible:reference.length});
      expect(full.search.generated).toBeLessThanOrEqual(8);
      expect(greedy.search.generated).toBeLessThanOrEqual(4);
      const best=reference[0];
      if (best) expect(full.recommendation).toMatchObject({ordinals:best.indices,priority:best.priority,
        upperCost:best.cost,upperReturn:at(best.end)});
      else expect(full.status).toBe("proven_infeasible");
      for (const r of [greedy,full]) {
        expect(optimize(data,snapshot,r.algorithm)).toEqual(r);
        const choice=r.recommendation;
        if (!choice) continue;
        const {trip,selected}=choice;
        expect(reference.some(x=>x.indices.join()===choice.ordinals.join())).toBe(true);
        expect(trip.stops).toEqual(visits.filter(v=>selected.includes(v.key)).map(v=>v.visit));
        expect([trip.depart,trip.deadline,trip.cap,trip.extras]).toEqual([data.depart,data.deadline,data.cap,data.extras]);
        const route=[data.origin,...selected,data.destination];
        expect(trip.legs).toEqual(route.slice(1).map((to,i)=>journeys.find(j=>j.from===route[i] && j.to===to)!.leg));
        expect(audit(trip,snapshot)).toEqual(choice.audit);
        expect(choice.audit.verdict).toBe("meets_checked");
      }
      if (greedy.recommendation) {
        const g=greedy.recommendation;
        const optimum=full.recommendation!;
        const rank=(ordinals:readonly number[])=>reference.findIndex(x=>x.indices.join()===ordinals.join());
        expect(rank(optimum.ordinals)).toBe(0);
        expect(rank(optimum.ordinals)).toBeLessThanOrEqual(rank(g.ordinals));
        expect(optimum.priority).toBeGreaterThanOrEqual(g.priority);
      }
      expect({data,snapshot}).toEqual(before);
    }),{seed:8101,numRuns:200});
});
