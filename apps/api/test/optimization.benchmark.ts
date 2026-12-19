// Synthetic service-only measurements. Each stage gets separate warmups and samples.
import { cpus } from "node:os";
import { performance } from "node:perf_hooks";
import { bindOptimization, prepareOptimization, searchOptimization, projectOptimization,
  previewGuestOptimization } from "../src/audits/optimization.js";
import { selection, wideSelection } from "./optimization.fixture.js";
import { asOf, at } from "./repair.fixture.js";

const bytes=(value:unknown)=>Buffer.byteLength(JSON.stringify(value));
function time(run:()=>unknown) {
  for (let i=0;i<20;i++) run();
  const sorted=Array.from({length:100},()=>{
    const start=performance.now();
    run();
    return performance.now()-start;
  }).sort((a,b)=>a-b);
  return ((sorted[49]!+sorted[50]!)/2).toFixed(4)+"/"+sorted[94]!.toFixed(4);
}
function measure(name:string,raw:ReturnType<typeof selection>) {
  const bind=()=>bindOptimization(raw);
  const bound=bind();
  const prepare=()=>prepareOptimization(bound,asOf);
  const prepared=prepare();
  const engine=()=>searchOptimization(prepared);
  const internal=engine();
  const project=()=>projectOptimization(prepared,internal);
  const total=()=>previewGuestOptimization(raw,asOf);
  const result=total();
  console.log(name,result.status,result.search.visited,result.search.audits,result.encounteredMissing.length,
    bytes(raw),bytes(result),bytes(internal),time(bind),time(prepare),time(engine),time(project),time(total));
}

console.log(process.version,process.platform,process.arch,cpus()[0]?.model,"20 warmups, 100 samples, median/p95 ms");
console.log("case status nodes audits gaps request response internal validation+binding prepare engine project total");
measure("one",selection(1));
measure("four",selection(4));
measure("fit",selection(8));
const tie=selection(8);
for (const [i,stop] of tie.itinerary.stops.entries()) {
  if (i) stop.feePaise=[9000-400*i,9000-400*i];
}
measure("tie",tie);
tie.alternatives.shift();
measure("partial",tie);
const unknown=selection(8);
unknown.itinerary.extrasPaise=null;
measure("unknown",unknown);
for (const dense of [true,false]) {
  const data=selection(8,dense);
  data.itinerary.deadline=at(19);
  measure(dense ? "impossible" : "sparse",data);
}

// Stress compact JSON with maximal widths, including escaped lone UTF-16 units.
console.log("wide bytes",bytes(bindOptimization(wideSelection("ग")).input));
console.log("escaped bytes",bytes(bindOptimization(wideSelection("\ud800")).input));
