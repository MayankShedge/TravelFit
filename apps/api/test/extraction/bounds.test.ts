import { expect, it } from "vitest";
import { extract } from "../../src/extraction/extract.js";
import { groqProvider, groqSettings as config, type Measurement } from "../../src/extraction/groq.js";
import { newTrace } from "../../src/extraction/normalize.js";
import { admitted } from "../../src/extraction/controller.js";
import { cases } from "./cases.js";
import { empty, evaluate } from "./evaluate.js";

const fake = "fictional-test-value-only";
const provider = (value: unknown) => admitted(groqProvider(fake, async () => Response.json({
  model: config.model, choices: [{ finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(value) } }],
})));
const q = (value: unknown, excerpt: string) => ({ value, excerpt });
const pair = (lowerPaise: number, upperPaise = lowerPaise) => ({ lowerPaise, upperPaise });
const complete = empty(["Moss Gate"]);
const a = { ...complete, date: q("2027-01-03","2027-01-03"), depart:q("07:00","Depart 07:00"),
  deadline:q("19:00","return by 19:00"), capPaise:q(90000,"Budget ₹900"), extrasPaise:q(pair(2000),"Extras ₹20"),
  stops:[{ ...complete.stops[0], start:q("08:00","at 08:00"), duration:q(60,"60 min"), breakAfter:q(10,"break 10 min"),
    feePaise:q(pair(1500),"entry ₹15"), open:q("08:00","from 08:00"), close:q("16:00","to 16:00"),
    closed:q(false,"Open that day"), ticketCutoff:q("none","No ticket cutoff"), lastEntry:q("15:30","Last admission 15:30") }],
  legs:[{ duration:q({lowerMinutes:30,upperMinutes:30},"Outbound 30 min"), costPaise:q(pair(4000),"₹40") },
    { duration:q({lowerMinutes:40,upperMinutes:40},"Return journey 40 min"), costPaise:q(pair(5000),"₹50") }] };
const repeat = { id:"repeat-fees", text:"Visit Oak Hall at 09:00 for 30 minutes, entry ₹20. Visit Oak Hall again at 16:00 for 45 minutes, entry ₹35.",
  names:["Oak Hall","Oak Hall"], values:{"stops[0].start":"09:00","stops[0].duration":30,"stops[0].feePaise":[2000,2000],
    "stops[1].start":"16:00","stops[1].duration":45,"stops[1].feePaise":[3500,3500]} };
const b = { ...empty([]), stops:empty(repeat.names).stops.map((s,i)=>({ ...s,
  start:i?q("16:00","16:00"):q("09:00","09:00"), duration:i?q(45,"45 minutes"):q(30,"30 minutes"),
  feePaise:i?q(pair(3500),"entry ₹35"):q(pair(2000),"entry ₹20") })) };
const targets: [string,string][] = [["per_person","stops[0].feePaise"],["ambiguous","extrasPaise"]];
const each = { id:"each-around", text:"Visit Silk Yard. Budget ₹900. Entry ₹50 per person. Extras around ₹120.",
  names:["Silk Yard"], values:{capPaise:90000}, targets };
const c = { ...empty(each.names), legs:[], capPaise:q(90000,"Budget ₹900"),
  issues:targets.map(([kind,path],i)=>({kind,path,excerpt:i?"Extras around ₹120":"Entry ₹50 per person"})) };
const d = { ...empty([]), unsupported:[{kind:"multi_day",excerpt:"Stay overnight"}] };

it("scores synthetic named responses through the admitted adapter for all four development cases", async () => {
  for (const [row,raw] of [[cases[0]!,a],[repeat,b],[each,c],[cases.find(x=>x.id==="overnight")!,d]] as const) {
    const result = await evaluate(provider(raw),config,[row]);
    expect(result.failures).toEqual([]);
    expect(result.traces[0]?.converted).toBe(true);
    expect(result.traces[0]?.constructed).toBe(raw===b||raw===c);
  }
});

it("separates multiple missing, unexpected and incorrectly populated targets", async()=>{
  const result = await evaluate(provider({...c, issues:[c.issues[0],{kind:"relative",path:"date",excerpt:"Silk Yard"}],
    extrasPaise:q(pair(90000),"Budget ₹900")}),config,[each]);
  expect(result.ambiguity[0]).toMatchObject({correct:1,missingTargets:[targets[1]],unexpected:[["relative","date"]],populated:["extrasPaise"]});
});

it.each([{}, {lowerPaise:0}, {upperPaise:0}, pair(0.5), pair(-1), pair(100000001), pair(2,1), [0], [0,0], "free"])
("rejects invalid price %#",async value=>{
  const raw = {...a,extrasPaise:q(value,"Extras ₹20")};
  expect((await extract({text:cases[0]!.text},config,provider(raw))).ok).toBe(false);
});
it.each([{lowerMinutes:1},{upperMinutes:1},{lowerMinutes:2,upperMinutes:1},{lowerMinutes:1,upperMinutes:1441}])
("rejects invalid duration %#",async value=>{
  const raw={...a,legs:[{...a.legs[0],duration:q(value,"30 min")},a.legs[1]]};
  expect((await extract({text:cases[0]!.text},config,provider(raw))).ok).toBe(false);
});
it("keeps exact zero, ranged costs and duration excerpts attached to their legs",async()=>{
  const raw={...a,legs:[{duration:q({lowerMinutes:30,upperMinutes:45},"30 to 45 min"),
    costPaise:q(pair(1000,2000),"₹10 to ₹20")},{...a.legs[1],costPaise:q(pair(0),"free")}]};
  const result=await extract({text:cases[0]!.text+" 30 to 45 min ₹10 to ₹20. Return free."},config,provider(raw));
  expect(result).toMatchObject({ok:true,candidate:{legs:[{duration:q([30,45],"30 to 45 min"),costPaise:q([1000,2000],"₹10 to ₹20")},
    {duration:q([40,40],"Return journey 40 min"),costPaise:q([0,0],"free")}]}});
});
it.each(["around ₹20","₹20 per person"])("rejects cropped %s",async text=>{
  const raw={...empty([]),extrasPaise:q(pair(2000),"₹20")};
  expect(await extract({text},config,provider(raw))).toEqual({ok:false,code:"unsupported_source"});
});
it("captures bounded metadata for invented legacy short arrays before rejection",async()=>{
  for(const raw of [{...c,extrasPaise:q([],"private")},{...b,stops:[{...b.stops[0],feePaise:q([1],"private")}]}]){
    const trace=newTrace();
    expect((await extract({text:"private"},config,provider(raw),undefined,undefined,trace)).ok).toBe(false);
    expect(trace).toMatchObject({visits:1,rawLegs:0,converted:false,bounds:[{lower:false,upper:false,length:raw.stops[0]?.feePaise===null?0:1}]});
    expect(JSON.stringify(trace)).not.toContain("private");
  }
});
it.each([["json_validate_failed","STRUCTURED_GENERATION"],["invalid_json_schema","SCHEMA"],["model_not_found","MODEL_UNAVAILABLE"],
  ["context_length_exceeded","CONTEXT_LIMIT"],["other","UNKNOWN"],["","INVALID_REQUEST"]])
("classifies HTTP 400 %s without leaking sensitive details",async(code,category)=>{
  let m:Measurement|undefined;
  const adapter=groqProvider(fake, async()=>Response.json({error:{type:code?"other":"invalid_request_error",code,message:fake,failed_generation:"private"}},{status:400}),x=>m=x);
  const result=await extract({text:"private"},config,adapter);
  expect(m).toMatchObject({status:400,category});
  expect(JSON.stringify([m,result])).not.toMatch(/private|fictional-test|failed_generation/);
});
it("bounds error bodies and fails closed on malformed JSON",async()=>{
  for(const body of ["{",JSON.stringify({error:{type:"invalid_request_error",message:"x".repeat(9000)}})]){
    const metrics:Measurement[]=[];
    await extract({text:"private"},config,groqProvider(fake,async()=>new Response(body,{status:400,headers:{"Content-Type":"application/json"}}),m=>metrics.push(m)));
    expect(metrics[0]?.category).toBe("UNKNOWN");
  }
});
