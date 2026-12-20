import { cpus } from "node:os";
import { performance } from "node:perf_hooks";
import { boundedSequence, sequence, type BoundedSequenceResult, type SequenceResult } from "../src/index.js";
import { fixture } from "./sequence.fixture.js";

console.log(process.version,process.platform,process.arch,cpus()[0]?.model);
console.log("case samples eligible visited pruned evaluated audits complete status median_ms max_ms");
function measure(name:string,run:()=>BoundedSequenceResult|SequenceResult,samples=21) {
  const result=run();
  const times=Array.from({length:samples},()=>{
    const start=performance.now();
    run();
    return performance.now()-start;
  }).sort((a,b)=>a-b);
  const stats="search" in result ? result.search : {
    eligible:result.trials.length,visited:"-",prunedBranches:0,evaluated:result.trials.length,
    audits:result.trials.filter(t=>t.status!=="missing").length,complete:true,
  };
  console.log(name,samples,stats.eligible,stats.visited,stats.prunedBranches,stats.evaluated,stats.audits,
    stats.complete,result.status,times[Math.floor(samples/2)]!.toFixed(3),times.at(-1)!.toFixed(3));
}

for (const n of [4,8]) {
  const {input,snapshot,permissions}=fixture(n);
  if (n===4) measure("4-reference",()=>sequence(input,snapshot,permissions));
  if (n===8) {
    const keys=input.visits.map(v=>v.key);
    const adjacent=permissions.filter(([a,b])=>Math.abs(keys.indexOf(a)-keys.indexOf(b))===1);
    measure("8-adjacent",()=>boundedSequence(input,snapshot,adjacent,{nodeLimit:109601}));
    for (const nodeLimit of [255,2048]) {
      measure("8-limit-"+nodeLimit,()=>boundedSequence(input,snapshot,permissions,{nodeLimit}));
    }
  }
  measure(n+"-complete",()=>boundedSequence(input,snapshot,permissions,{nodeLimit:109601}),n===8 ? 5 : 21);
}
