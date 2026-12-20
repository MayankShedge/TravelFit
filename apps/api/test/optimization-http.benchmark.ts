import { weekendFixture } from "../../../packages/contracts/test/weekend.fixture.js";
import { sequenceWeekend } from "../../../packages/engine/src/index.js";
// Local only. Each scenario has fresh rolling windows, with production limits intact.
import { cpus } from "node:os";
import { request } from "node:http";
import { setImmediate } from "node:timers/promises";
import { createApp } from "../src/app.js";
import { listen } from "../src/server.js";
import { asOf, example } from "./repair.fixture.js";

import { selection, sequencing, shortcut, wideSelection } from "./optimization.fixture.js";
import { at } from "./repair.fixture.js";

const tie=selection(8);
for (const [i,stop] of tie.itinerary.stops.entries()) {
  if (i) stop.feePaise=[9000-400*i,9000-400*i];
}
const partial=structuredClone(tie);
partial.alternatives.shift();
const impossible=selection(8);
impossible.itinerary.deadline=at(19);
const sparse=sequencing(8);
sparse.alternatives=[];
const weekend=weekendFixture(8);
const payloads = {
  wk4:JSON.stringify(weekendFixture(4)),wk8:JSON.stringify(weekend),
  wkSparse:JSON.stringify({...weekend,alternatives:[]}),dayAudit:JSON.stringify(weekend.itinerary),
  seq4:JSON.stringify(sequencing(4)),seq8:JSON.stringify(sequencing(8)),seqSparse:JSON.stringify(sparse),
  audit: JSON.stringify(shortcut().itinerary),
  repair: JSON.stringify(example(4,5)),
  one: JSON.stringify(selection(1)),
  four: JSON.stringify(selection(4)),
  fit: JSON.stringify(selection(8)),
  tie: JSON.stringify(tie),
  impossible: JSON.stringify(impossible),
  partial: JSON.stringify(partial),
  wide: JSON.stringify(wideSelection("\ud800")),
};
type Kind = keyof typeof payloads;

async function scenario(name: string, jobs: Kind[], concurrency: number, clients: number) {
  const app = createApp({ ready:async () => false, log:() => {}, guestClock:() => asOf });
  let sequence = 0;
  const { server, shutdown } = await listen((req,res) => {
    // Distinct synthetic peers on loopback only. Never trust forwarded headers.
    if (clients > 1) Object.defineProperty(req.socket,"remoteAddress",
      { value:"192.0.2." + (1 + sequence++ % clients), configurable:true });
    app(req,res);
  }, {host:"127.0.0.1",port:0},async () => {});
  const address = server.address();
  if (!address || typeof address === "string") throw Error("missing port");
  const port = address.port;
  const rows: {kind:Kind,status:number,ms:number,nodes:number,candidates:number,bytes:number}[] = [];
  async function post(kind: Kind) {
    const start = performance.now();
    const body = payloads[kind];
    const res = await new Promise<import("node:http").IncomingMessage>((resolve,reject) => {
      const path = "/api/v1/" + (kind.startsWith("wk") ? "guest-multi-day-sequences" : kind==="dayAudit" ? "guest-multi-day-audits" : kind.startsWith("seq") ? "guest-sequences" : kind === "audit" ? "guest-audits" : kind === "repair" ? "guest-repairs" : "guest-optimizations");
      request({host:"127.0.0.1",port,path,method:"POST",agent:false,
        headers:{"Content-Type":"application/json","Content-Length":Buffer.byteLength(body)}},resolve)
        .on("error",reject).end(body);
    });
    let text = "";
    for await (const chunk of res) text += chunk;
    const ms = performance.now()-start;
    const status = res.statusCode!;
    const data = JSON.parse(text);
    if (status !== 429 && (status !== 200 || (kind==="dayAudit" ? !data.budget : kind.startsWith("wk") ? data.search?.complete!==(kind==="wk4") : kind.startsWith("seq") ? data.search?.complete!==(kind==="seq4") : kind !== "audit" && !data.search?.complete))) {
      throw Error("Unexpected response " + status);
    }
    rows.push({kind,status,ms,nodes:data.search?.visited ?? 0,candidates:data.search?.audits ?? data.search?.audited ?? 0,bytes:Buffer.byteLength(text)});
  }
  let last = performance.now();
  let gap = 0;
  const tick = () => {
    const now = performance.now();
    gap = Math.max(gap,now-last);
    last = now;
  };
  const timer = setInterval(tick,1);
  try {
    let index = 0;
    await Promise.all(Array.from({length:concurrency}, async () => {
      while (index < jobs.length) await post(jobs[index++]!);
    }));
    await setImmediate();
    tick();
  } finally {
    clearInterval(timer);
    await shutdown();
  }
  console.log(name,{clients,concurrency,maxTimerGapMs:gap.toFixed(2)});
  for (const kind of new Set(jobs)) {
    for (const status of [200,429]) {
      const group = rows.filter(r => r.kind === kind && r.status === status);
      const times = group.map(r => r.ms).sort((a,b) => a-b);
      const n = times.length;
      if (!n) continue;
      const median = (times[Math.floor((n-1)/2)]! + times[Math.floor(n/2)]!)/2;
      console.log(kind,status,n,group[0]!.nodes,group[0]!.candidates,
        Buffer.byteLength(payloads[kind]),group[0]!.bytes,
        [median,times[Math.ceil(n*.95)-1]!,times[n-1]!].map(t => t.toFixed(2)).join("/"));
    }
  }
}

console.log(process.version,process.platform,process.arch,cpus()[0]?.model);
const repeat = (kind: Kind, n: number) => Array<Kind>(n).fill(kind);
const kinds=Object.keys(payloads).filter(k=>!k.startsWith("seq") && !k.startsWith("wk") && k!=="dayAudit") as Kind[];
if(process.argv.includes("--weekend")) {
  console.log("kind status count nodes audits requestBytes responseBytes median/p95/max ms");
  await scenario("warmup",["wk4","wk8","wkSparse"],1,1);
  for(const limit of [512,2048]) {
    const times=Array.from({length:7},()=>{
      const start=performance.now();
      const result=sequenceWeekend(weekend.itinerary,weekend.permissions,weekend.alternatives,limit);
      return {ms:performance.now()-start,audits:result.search.audits};
    }).sort((a,b)=>a.ms-b.ms);
    console.log("engine median",limit,times[3]);
  }
  for(const kind of ["dayAudit","wk4","wk8","wkSparse"] as const) await scenario(kind,repeat(kind,10),1,2);
  await scenario("mixed",Array.from({length:6},()=>["dayAudit","wk8"] as Kind[]).flat(),6,6);
} else if (process.argv.includes("--sequence")) {
  console.log("kind status count nodes audits requestBytes responseBytes median/p95/max ms");
  await scenario("warmup",["seq4","seq8","seqSparse"],1,1);
  for (const kind of ["seq4","seq8","seqSparse"] as const) await scenario(kind,repeat(kind,10),1,2);
  await scenario("mixed burst",Array.from({length:6},()=>["audit","seq8"] as Kind[]).flat(),6,6);
} else {
console.log("kind status count nodes audits requestBytes responseBytes median/p95/max ms");
await scenario("warmup",kinds,1,7);
for (const kind of kinds) await scenario(kind,repeat(kind,30),1,6);
for (const kind of ["audit","repair"] as const) await scenario(kind+" baseline",repeat(kind,30),4,6);
for (const mix of [["audit","tie"],["audit","repair","tie"]] as const) {
  await scenario("mixed",Array.from({length:30},()=>[...mix]).flat(),4,17);
}
await scenario("single peer burst",repeat("tie",12),12,1);
await scenario("global burst",repeat("tie",40),10,8);
}
