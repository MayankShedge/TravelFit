// Offline synthetic benchmark. Independent stage samples need not sum to total latency.
import { cpus } from "node:os";
import { performance } from "node:perf_hooks";
import { guestRepairRequest } from "@travelfit/contracts";
import { minutes, repair } from "../../../packages/engine/src/index.js";
import { prepareGuest } from "../src/audits/guest.js";
import { guestRepairRevision, previewGuestRepair, projectRepair } from "../src/audits/repair.js";
import { asOf, example } from "./repair.fixture.js";

function measure(run: () => unknown) {
  for (let i=0; i<10; i++) run();
  const times = Array.from({length:100}, () => {
    const start = performance.now();
    run();
    return performance.now()-start;
  }).sort((a,b)=>a-b);
  return { median: (times[49]!+times[50]!)/2, p95: times[94] };
}

console.log(process.version, process.platform, process.arch, cpus()[0]?.model);
for (const [count, delay] of [[1,0],[4,5],[10,5],[10,31]] as const) {
  const raw=example(count,delay);
  const {itinerary,flexibility}=guestRepairRequest.parse(raw);
  const bind=()=>guestRepairRevision(raw);
  const revision=bind();
  const prepare=()=>prepareGuest(itinerary,asOf);
  const prepared=prepare();
  // The synthetic fixture grants every occurrence the same maximum delay in visit order.
  const permissions=flexibility.map(({id,maxDelayMinutes},index)=>({id,index,maxDelay:minutes(maxDelayMinutes)}));
  const search=()=>repair(prepared.trip,prepared.snapshot,permissions);
  const result=search();
  const project=()=>projectRepair(prepared,revision,result);
  const full=()=>previewGuestRepair(raw,asOf);
  const {audited,accepted}=full().search;
  console.log({count,delay,audited,accepted,validationAndBinding:measure(bind),
    normalizationAndSnapshot:measure(prepare),engine:measure(search),projection:measure(project),total:measure(full)});
}
