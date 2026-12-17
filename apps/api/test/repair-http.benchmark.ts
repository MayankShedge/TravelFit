// Local only. Each scenario has fresh rolling windows, with production limits intact.
import { cpus } from "node:os";
import { request } from "node:http";
import { setImmediate } from "node:timers/promises";
import { createApp } from "../src/app.js";
import { listen } from "../src/server.js";
import { asOf, example } from "./repair.fixture.js";

const payloads = {
  audit: JSON.stringify(example().itinerary),
  one: JSON.stringify(example()),
  four: JSON.stringify(example(4,5)),
  ten: JSON.stringify(example(10,5)),
  exhausted: JSON.stringify(example(10,31)),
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
  const rows: {kind:Kind,status:number,ms:number,candidates:number}[] = [];
  async function post(kind: Kind) {
    const start = performance.now();
    const body = payloads[kind];
    const res = await new Promise<import("node:http").IncomingMessage>((resolve,reject) => {
      const path = "/api/v1/" + (kind === "audit" ? "guest-audits" : "guest-repairs");
      request({host:"127.0.0.1",port,path,method:"POST",agent:false,
        headers:{"Content-Type":"application/json","Content-Length":Buffer.byteLength(body)}},resolve)
        .on("error",reject).end(body);
    });
    let text = "";
    for await (const chunk of res) text += chunk;
    const ms = performance.now()-start;
    const status = res.statusCode!;
    const data = JSON.parse(text);
    if (status !== 429 && (status !== 200 || (kind !== "audit" && !data.search?.complete))) {
      throw Error("Unexpected response " + status);
    }
    rows.push({kind,status,ms,candidates:data.search?.audited ?? 0});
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
      console.log(kind,status,n,"candidates",group[0]!.candidates,"median/p95/max",
        [median,times[Math.ceil(n*.95)-1]!,times[n-1]!].map(t => t.toFixed(2)).join("/"));
    }
  }
}

console.log(process.version,process.platform,process.arch,cpus()[0]?.model);
const repeat = (kind: Kind, n: number) => Array<Kind>(n).fill(kind);
await scenario("warmup",["audit","one","four","ten","exhausted"],1,1);
for (const kind of Object.keys(payloads) as Kind[]) await scenario(kind,repeat(kind,30),1,6);
await scenario("mixed",Array.from({length:30},():Kind[] => ["ten","audit"]).flat(),4,12);
await scenario("single peer burst",repeat("ten",12),12,1);
await scenario("global burst",repeat("ten",40),10,8);
