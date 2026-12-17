// Standalone synthetic measurement. No timing dependency in the engine.
import { cpus } from "node:os";
import { performance } from "node:perf_hooks";
import { repair } from "../src/index.js";
import { arrival, example } from "./repair.fixture.js";

console.log(process.version, process.platform, process.arch, cpus()[0]?.model);
for (const [name, {trip, snapshot, permissions}] of [
  ["arrival", arrival()], ["four", example(4,5)], ["ten", example(10,5)],
  ["exhausted", example(10,31)],
] as const) {
  const run = () => repair(trip,snapshot,permissions);
  for (let i=0; i<10; i++) run();
  const times = Array.from({length:100},()=>{
    const start=performance.now();
    run();
    return performance.now()-start;
  }).sort((a,b)=>a-b);
  const { search, outcome } = run();
  console.log({name, outcome, generated:search.generated, audits:search.audited,
    accepted:search.accepted, complete:search.complete, samples:times.length,
    medianMs:(times[49]!+times[50]!)/2, p95Ms:times[94]});
}
