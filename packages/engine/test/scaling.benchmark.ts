import { cpus } from "node:os";
import { performance } from "node:perf_hooks";
import { optimize, paise, type OptimizationResult, type Shortlist } from "../src/index.js";
import { at, unknown } from "./audit.fixture.js";
import { shortlist, tiedShortlist, without } from "./optimize.fixture.js";

console.log(process.version,process.platform,process.arch,cpus()[0]?.model,"20 warmups, 100 samples per row");
console.log("n optional subsets nodes case strategy limit visited trials constructed audits pruned unvisited feasible infeasible missing uncertain invalid complete status priority paise returnMin medianMs p95Ms maxMs bytes");
function measure(n:number,name:string,run:()=>OptimizationResult) {
  for (let i=0;i<20;i++) run();
  const times=Array.from({length:100},()=>{
    const start=performance.now();
    run();
    return performance.now()-start;
  }).sort((a,b)=>a-b);
  const result=run();
  const {search:s,recommendation:r}=result;
  const t=result.algorithm==="bounded" ? result.tree : undefined;
  console.log(n,n-1,s.theoretical,2*s.theoretical-1,name,result.algorithm,t?.nodeLimit ?? "-",t?.visited ?? "-",
    result.trials.length,s.constructed,s.audits,t?.prunedSubsets ?? 0,t?.unvisitedSubsets ?? "-",
    s.feasible,s.infeasible,s.missing,s.uncertain,s.invalid,s.complete,result.status,
    r?.priority ?? "-",r?.upperCost ?? "-",r ? r.upperReturn-at(0) : "-",
    ((times[49]!+times[50]!)/2).toFixed(4),times[94]!.toFixed(4),times[99]!.toFixed(4),
    Buffer.byteLength(JSON.stringify(result)));
}

for (const n of [4,6,8]) {
  const {input,snapshot}=shortlist(n);
  const fit={...input,cap:paise(200000)};
  function compare(name:string,data:Shortlist,evidence=snapshot) {
    for (const strategy of ["greedy","exhaustive"] as const) {
      measure(n,name,()=>optimize(data,evidence,strategy));
    }
    for (const nodeLimit of n===8 ? [15,31,63,127,255] : [2**n-1]) {
      measure(n,name,()=>optimize(data,evidence,"bounded",{nodeLimit}));
    }
  }
  compare("fit",fit);
  compare("cap",{...input,cap:paise(0)});
  compare("deadline",{...fit,deadline:at(85)});
  compare("greedy-trap",input);
  const tie=tiedShortlist(n);
  compare("tie",tie.input,tie.snapshot);
  compare("gap",without(input,"anchor","B"));
  compare("unknown",{...fit,extras:unknown});
  compare("impossible",{...input,deadline:at(24)});
}
