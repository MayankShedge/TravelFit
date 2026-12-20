import { expect, it } from "vitest";
import { guestSequenceRequest, sequenceConnections, type Movement, journeyCoverage, type GuestOptimizationRequest } from "../src/index.js";
import { example } from "./example.js";

const {version, ...base} = example;
const window: [string,string] = [base.depart, base.deadline];
function request(optional: string[], ids = ["A","B","C","D"]): GuestOptimizationRequest {
  const stops = ids.map((id,i) => ({
    ...base.stops[i % base.stops.length]!, id, name:"Same place", hours:null, feePaise:null,
    duration:45,
  }));
  const legs = Array.from({length:ids.length+1}, () => base.legs[0]!);
  return {
    itinerary:{...base,mode:"guest",stops,legs},
    originalDepartures:legs.map(()=>window),
    optional:optional.map(id=>({id,priority:1})),
    alternatives:[],
  };
}

it("keeps mandatory barriers and both anchors even with repeated display names", () => {
  expect(journeyCoverage(request([]))).toEqual([]);
  expect(journeyCoverage(request(["A","C"]))).toEqual([
    {from:"@origin",to:"B",status:"missing",skippedCount:1},
    {from:"B",to:"D",status:"missing",skippedCount:1},
  ]);
  expect(journeyCoverage(request(["D"]))).toEqual([
    {from:"C",to:"@return",status:"missing",skippedCount:1},
  ]);
});

it("preserves a zero range, unknown fields and an absent connection independently", () => {
  const input = request(["B","C"]);
  input.alternatives = [
    {from:"B",to:"D",departures:window,duration:null,costPaise:[0,0]},
    {from:"A",to:"C",departures:[base.depart,base.depart],duration:[0,0],costPaise:[0,0]},
  ];
  const before = structuredClone(input);
  const rows = journeyCoverage(input);
  expect(rows).toEqual([
    {...input.alternatives[1],status:"supplied",skippedCount:1},
    {from:"A",to:"D",status:"missing",skippedCount:2},
    {...input.alternatives[0],status:"incomplete",skippedCount:1},
  ]);
  expect(input).toEqual(before);
  input.alternatives.reverse();
  input.optional.reverse();
  expect(journeyCoverage(input)).toEqual(rows);
  input.alternatives[0]!.duration![0] = 1;
  expect(rows[0]).toMatchObject({duration:[0,0]});
});

it("never treats missing fare or two unknown estimates as zero", () => {
  const input = request(["B"]);
  for (const duration of [null,[5,10] as [number,number]]) {
    input.alternatives = [{from:"A",to:"C",departures:window,duration,costPaise:null}];
    expect(journeyCoverage(input)[0]).toMatchObject({status:"incomplete",duration,costPaise:null});
  }
});

it("rejects reverse evidence, jumps over mandatory visits and invalid windows", () => {
  const input = request(["B"]);
  const edge = {from:"A",to:"C",departures:window,duration:[0,0],costPaise:[0,0]};
  for (const change of [{from:"C",to:"A"},{to:"D"},{departures:[...window].reverse()},
    {departures:[base.depart,base.deadline.replace("20T","21T")]}]) {
    expect(()=>journeyCoverage({...input,alternatives:[{...edge,...change}]})).toThrow();
  }
});

// Independent oracle: collect new adjacencies across every allowed retained subset.
it("matches all eight-stop mandatory/optional patterns and never exceeds 28 shortcuts", () => {
  const ids = Array.from("ABCDEFGH");
  const full = ["@origin",...ids,"@return"];
  let maximum = 0;
  for (let mask=0;mask<255;mask++) {
    const input = request(ids.filter((_,i)=>mask & (1<<i)),ids);
    const expected = new Set<string>();
    for (let omit=mask;omit>0;omit=(omit-1)&mask) {
      const path = ["@origin",...ids.filter((_,i)=>!(omit & (1<<i))),"@return"];
      for (let i=1;i<path.length;i++) {
        const a=path[i-1]!, b=path[i]!;
        if (full.indexOf(b)>full.indexOf(a)+1) expected.add(a+">"+b);
      }
    }
    const rows = journeyCoverage(input);
    expect(rows).toHaveLength(expected.size);
    expect(new Set(rows.map(r=>r.from+">"+r.to))).toEqual(expected);
    maximum = Math.max(maximum, rows.length);
  }
  expect(maximum).toBe(28);
});

it("requires a complete assignment before suggesting a directed sequencing leg",()=>{
  const ids=["A","B","C","D"];
  const moves:Movement[]=[["B","A"]];
  expect(sequenceConnections(ids,moves)).toEqual([]);
  moves.push(["A","B"]);
  expect(sequenceConnections(ids,moves)).toEqual([
    {from:"@origin",to:"B"},{from:"A",to:"C"},{from:"B",to:"A"}]);
  moves.push(["C","B"]);
  expect(sequenceConnections(ids,moves)).toHaveLength(3);
});

it("rejects ungranted edges, duplicates, optional selection and resource overrides",()=>{
  const {optional,...base}=request([]);
  const data={...base,permissions:[["A","B"],["B","A"]]};
  const leg={from:"B",to:"A",departures:window,duration:[0,0],costPaise:null};
  expect(guestSequenceRequest.parse({...data,alternatives:[leg]}).alternatives[0]).toEqual(leg);
  for (const patch of [{optional},{nodeLimit:999},{permissions:[["A","A"]]},{permissions:[["A","X"]]},
    {permissions:[["A","B"],["A","B"]]},{alternatives:[leg,leg]},
    {alternatives:[{...leg,from:"C"}]},{alternatives:[{...leg,from:"A",to:"B"}]},
    {originalDepartures:[]}]) expect(guestSequenceRequest.safeParse({...data,...patch}).success).toBe(false);
});

it("finds all 63 new directed connections at eight unlocked visits",()=>{
  const ids=Array.from("ABCDEFGH");
  expect(sequenceConnections(ids,ids.flatMap(a=>ids.filter(b=>b!==a).map((b):Movement=>[a,b])))).toHaveLength(63);
});
