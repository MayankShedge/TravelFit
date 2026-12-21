// Local synthetic comparison. No database, credentials or network beyond loopback.
import { cpus } from "node:os";
import { setImmediate } from "node:timers/promises";
import request from "supertest";
import { hashPassword, verifyPassword } from "../src/accounts/password.js";
import { createApp } from "../src/app.js";
import { sequencing } from "./optimization.fixture.js";
import { asOf } from "./repair.fixture.js";

const password = "synthetic benchmark only";
const samples = 15;
const stats = (ms: number[]) => {
  const sorted = ms.slice().sort((a,b) => a-b);
  return { n: ms.length, medianMs: +sorted[Math.floor(ms.length/2)]!.toFixed(2),
    maxMs: +sorted.at(-1)!.toFixed(2) };
};
let peak = process.memoryUsage.rss();
const start = peak;
const memory = setInterval(() => { peak = Math.max(peak,process.memoryUsage.rss()); }, 1);
try {
  const hash = await hashPassword(password);
  const hashTimes: number[] = [];
  for (let i=0;i<samples;i++) {
    const before = performance.now();
    if (!await verifyPassword(password, hash)) throw Error("Verification failed");
    hashTimes.push(performance.now()-before);
  }
  console.log(process.version, cpus()[0]?.model, "verify", stats(hashTimes), {
    startMiB: +(start/2**20).toFixed(1), sampledHashPeakMiB: +(peak/2**20).toFixed(1),
  });
  const data = sequencing(8);
  const make = () => request(createApp({ log: () => {}, ready: async () => false, guestClock: () => asOf }));
  const post = async (http: ReturnType<typeof make>) => {
    const before = performance.now();
    const res = await http.post("/api/v1/guest-sequences").send(data).expect(200);
    if (res.body.search.visited !== 2048) throw Error("Unexpected workload");
    return performance.now()-before;
  };
  for (let i=0;i<3;i++) await post(make());
  const solo = { request: [] as number[], gap: 0 };
  const mixed = { request: [] as number[], gap: 0, verify: [] as number[] };
  // Alternate order. Each app receives five requests at the existing client limit.
  let plain = make(), paired = make();
  for (let i=0;i<samples;i++) {
    if (i && i%5===0) { plain=make(); paired=make(); }
    for (const concurrent of i%2 ? [true,false] : [false,true]) {
      const row = concurrent ? mixed : solo;
      let last = performance.now();
      const tick = () => {
        const now=performance.now();
        row.gap=Math.max(row.gap,now-last);
        last=now;
      };
      const timer = setInterval(tick,1);
      try {
        const before=performance.now();
        const work = concurrent ? verifyPassword(password,hash).then(ok => {
          if (!ok) throw Error("Verification failed");
          mixed.verify.push(performance.now()-before);
        }) : undefined;
        const [ms] = await Promise.all([post(concurrent ? paired : plain),work]);
        row.request.push(ms);
        await setImmediate();
        tick();
      } finally { clearInterval(timer); }
    }
  }
  console.log("sequence alone",stats(solo.request),"max timer gap ms",solo.gap.toFixed(2));
  console.log("sequence with verify",stats(mixed.request),"max timer gap ms",mixed.gap.toFixed(2),
    "verify",stats(mixed.verify),"overall sampled peak MiB",(peak/2**20).toFixed(1));
} finally { clearInterval(memory); }
