import { cpus } from "node:os";
import { performance } from "node:perf_hooks";
import { optimize, paise, type OptimizationResult } from "../src/index.js";
import { at } from "./audit.fixture.js";
import { equalPriority, shortlist, without } from "./optimize.fixture.js";

console.log(process.version, process.platform, process.arch, cpus()[0]?.model, "20 warmups, 200 samples");
console.log("case algorithm generated nodes audits pruned unvisited complete evidence status priority/paise/minAfter0900 medianMs p95Ms");
function time(name:string, run:()=>OptimizationResult) {
  for (let i=0;i<20;i++) run();
  const times=Array.from({length:200},()=>{
    const start=performance.now();
    run();
    return performance.now()-start;
  }).sort((a,b)=>a-b);
  const result=run();
  const {status,search,recommendation:r}=result;
  const tree=result.algorithm==="bounded" ? result.tree : undefined;
  console.log(name,tree ? "bounded-"+tree.nodeLimit : result.algorithm,search.generated,tree?.visited ?? "-",
    search.audits,tree?.prunedSubsets ?? 0,tree?.unvisitedSubsets ?? search.theoretical-search.generated,
    search.complete,search.evidenceLimited,status,r ? [r.priority,r.upperCost,r.upperReturn-at(0)].join("/") : "-",
    ((times[99]!+times[100]!)/2).toFixed(4),times[189]!.toFixed(4));
}

function measure(name:string, {input,snapshot}:ReturnType<typeof shortlist>, limits=[15]) {
  for (const algorithm of ["greedy","exhaustive"] as const) {
    time(name,()=>optimize(input,snapshot,algorithm));
  }
  for (const nodeLimit of limits) time(name,()=>optimize(input,snapshot,"bounded",{nodeLimit}));
}

measure("anchor",shortlist(1));
measure("pair",shortlist(2));
const four=shortlist();
measure("all-fit",{...four,input:{...four.input,cap:paise(200000)}});
measure("counterexample",four,[15,7,8]);
measure("tie",equalPriority());
measure("missing",{...four,input:without(four.input,"anchor","B")});
measure("deadline",{...four,input:{...four.input,deadline:at(24)}});
