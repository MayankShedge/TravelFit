import { cpus } from "node:os";
import { performance } from "node:perf_hooks";
import { optimize, paise, type Shortlist } from "../src/index.js";
import { at } from "./audit.fixture.js";
import { shortlist, without } from "./optimize.fixture.js";

console.log(process.version, process.platform, process.arch, cpus()[0]?.model);
function measure(name:string, count:number, adjust:(input:Shortlist)=>Shortlist = input=>input) {
  const fixture=shortlist(count);
  const input=adjust(fixture.input);
  for (const algorithm of ["greedy","exhaustive"] as const) {
    const run=()=>optimize(input,fixture.snapshot,algorithm);
    for (let i=0;i<20;i++) run();
    const times=Array.from({length:200},()=>{
      const start=performance.now();
      run();
      return performance.now()-start;
    }).sort((a,b)=>a-b);
    const {status,search,recommendation:r}=run();
    console.log(name,algorithm,search.generated,search.audits,search.feasible,search.missing,
      search.complete,status,r ? [r.priority,r.upperCost,r.upperReturn-at(0)] : null,
      ((times[99]!+times[100]!)/2).toFixed(4),times[189]!.toFixed(4));
  }
}

measure("anchor",1);
measure("pair",2);
measure("all-fit",4,input=>({...input,cap:paise(200000)}));
measure("counterexample",4);
measure("missing",4,input=>without(input,"anchor","B"));
measure("deadline",4,input=>({...input,deadline:at(24)}));
