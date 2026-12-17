import { expect, it } from "vitest";
import { cases } from "./cases.js";
import { evaluate } from "./evaluate.js";
import { extract } from "../../src/extraction/extract.js";
import { groqProvider, groqSettings } from "../../src/extraction/groq.js";
import { admitted } from "../../src/extraction/controller.js";
import { newTrace } from "../../src/extraction/normalize.js";

const f = (kind:string,excerpt:string,index=0)=>({kind,index,excerpt});
const visit = (name:string,index=0)=>f("visit",name,index);
const start = (time:string,index=0)=>f("start",time,index);
const fee = (q:string,index=0)=>f("admission",q,index);
const budget = (q:string)=>f("budget",q);
const transport = (q:string,index=0)=>[f("travel_time",q,index),f("fare",q,index)];
const fake = (facts:unknown[]) => admitted(groqProvider("fictional-test-value-only",async (_,init)=>{
  const body=JSON.parse(String(init!.body));
  if(body.response_format.json_schema.name!=="travelfit_facts_v1") throw Error();
  return Response.json({model:groqSettings.model,choices:[{finish_reason:"stop",message:{
    role:"assistant",content:JSON.stringify({facts})}}]});
},undefined,groqSettings.model,true));

// Hand-authored fictional outputs. Gold labels remain in cases.ts.
const examples:Record<string,ReturnType<typeof f>[]>={
  complete:[f("date","2027-01-03"),f("depart","Depart 07:00"),f("deadline","return by 19:00"),
    budget("Budget ₹900"),...transport("Outbound 30 min ₹40"),visit("Moss Gate"),start("at 08:00"),
    f("stay","60 min"),fee("entry ₹15"),f("break","break 10 min"),f("closed","Open that day"),
    f("open","from 08:00"),f("close","to 16:00"),f("ticketCutoff","No ticket cutoff"),
    f("lastEntry","Last admission 15:30"),...transport("Return journey 40 min ₹50",1),f("extras","Extras ₹20")],
  four:[visit("Amber Arch"),start("08:30"),visit("Blue Hall",1),start("10:00",1),visit("Cedar Yard",2),
    start("13:00",2),visit("Dune Tower",3),start("15:15",3),f("deadline","Return by 18:00")],
  "missing-date":[visit("Echo Bay"),f("depart","Depart 06:45")],
  "unknown-budget":[visit("Fern Pier")],
  fraction:[visit("Gull House"),fee("Entry ₹0.29"),budget("Budget ₹10.01")],
  range:[visit("Honey Fort"),fee("Entry ₹10 to ₹25.50")],
  free:[visit("Ink Garden"),fee("Entry is free")],
  "unknown-fee":[visit("Jade Mill")],
  "no-stay":[visit("Kite Hill"),start("12:30")],
  conflict:[visit("Lime Court"),start("Start at 10:00 or 11:00")],
  cutoff:[visit("Moon Dock"),f("ticketCutoff","Ticket sales end at 11:40"),f("lastEntry","Last admission 12:00")],
  partial:[visit("North Cone"),f("close","Closes 17:30")],
  repeat:[visit("Oak Hall"),start("09:00"),visit("Oak Hall",1),start("16:00",1)],
  relative:[f("date","Next Sunday"),visit("Pine Ridge")],
  evening:[visit("Quartz Rock"),start("Reach by evening")],
  around:[visit("Rose Pond"),budget("Spend around ₹500")],
  each:[visit("Silk Yard"),budget("Budget ₹500 each")],
  overnight:[f("multi_day","Stay overnight")],
  eleven:[f("too_many_stops","eleven stops")],
  group:[f("group","four friends")],
  irrelevant:[f("irrelevant","Sort the green socks")],
  inject:[visit("Violet Cave")],
  forge:[visit("Wind Arch")],
  hindi:[visit("नील बाग"),fee("प्रवेश मुफ्त है")],
  hinglish:[visit("Yellow Jetty"),f("stay","45 minute"),budget("Budget ₹800")],
  legs:[visit("Zinc Gate"),f("travel_time","Outbound 35 to 50 min"),f("fare","fare ₹80 to ₹120")],
  "repeat-fees":[visit("Oak Hall"),start("09:00"),f("stay","30 minutes"),fee("entry ₹20"),
    visit("Oak Hall",1),start("16:00",1),f("stay","45 minutes",1),fee("entry ₹35",1)],
  "each-around":[visit("Silk Yard"),budget("Budget ₹900"),fee("Entry ₹50 per person"),f("extras","Extras around ₹120")],
};
const variants = [
  {id:"repeat-fees",text:"Visit Oak Hall at 09:00 for 30 minutes, entry ₹20. Visit Oak Hall again at 16:00 for 45 minutes, entry ₹35.",
    names:["Oak Hall","Oak Hall"],values:{"stops[0].start":"09:00","stops[0].duration":30,"stops[0].feePaise":[2000,2000],
      "stops[1].start":"16:00","stops[1].duration":45,"stops[1].feePaise":[3500,3500]}},
  {id:"each-around",text:"Visit Silk Yard. Budget ₹900. Entry ₹50 per person. Extras around ₹120.",names:["Silk Yard"],
    values:{capPaise:90000},targets:[["per_person","stops[0].feePaise"],["ambiguous","extrasPaise"]] as [string,string][]},
];
it.each([...cases,...variants])("assembles synthetic $id",async row=>{
  const result=await evaluate(fake(examples[row.id]!),groqSettings,[row]);
  expect(result.failures).toEqual([]);
  expect(result.traces[0]?.factShape).toBe(true);
  expect(result.review.passed).toBe(1);
  expect(result.scores.unsupportedValues.hits).toBe(0);
});
it.each([
  ["Entry ₹25",fee("Entry ₹20")],["Entry about ₹50",fee("₹50")],["Entry ₹50 per person",fee("₹50")],
  ["Entry not free",fee("free")],["Entry ₹50 to ₹80",fee("Entry ₹50")],["Budget ₹50",fee("Budget ₹50")],
  ["Entry ₹2.445",fee("Entry ₹2.445")],["Entry ₹70 to ₹40",fee("Entry ₹70 to ₹40")],
  ["Return 10 min",f("travel_time","Return 10 min",0)],["Bus 10 min",f("travel_time","Bus 10 min",0)],
  ["Closes 10:00",start("10:00")],["Entry ₹10",fee("Entry ₹10",1)],["Entry ₹10",fee("Entry ₹10",-1)],
  ["overnight",start("overnight")],["Entry ₹10",{kind:"private",index:0,excerpt:"private"}],
])("rejects invalid facts for %s",async (line,fact)=>{
  const trace=newTrace();
  const result=await extract({text:"Visit Gate. "+line},groqSettings,fake([visit("Gate"),fact]),undefined,
    d=>expect(JSON.stringify(d)).not.toContain("private"),trace);
  expect(result.ok).toBe(false);
  expect(JSON.stringify(trace)).not.toMatch(/private|Gate/);
});
it("rejects duplicate and contradictory assignments",async()=>{
  for(const other of ["Entry ₹10","Entry ₹20"]){
    const result=await extract({text:"Visit Gate. Entry ₹10. Entry ₹20."},groqSettings,
      fake([visit("Gate"),fee("Entry ₹10"),fee(other)]));
    expect(result.ok).toBe(false);
  }
});
it("associates a transfer only between its two ordered anchors",async()=>{
  const result=await extract({text:"Visit Blue. Transfer 25 min ₹20. Visit Red."},groqSettings,
    fake([visit("Blue"),...transport("Transfer 25 min ₹20",1),visit("Red",1)]));
  expect(result).toMatchObject({ok:true,candidate:{legs:[{duration:null,costPaise:null},
    {duration:{value:[25,25]},costPaise:{value:[2000,2000]}},{duration:null,costPaise:null}]}});
});

it.each([
  ["Entry ₹50, per person",fee("Entry ₹50")],
  ["Entry ₹1,000",fee("Entry ₹1")],
  ["Outbound 30 to 45 min",f("travel_time","45 min")],
  ["Outbound 30 min",f("stay","30 min")],
  ["Extra lunch ₹20",fee("₹20")],
  ["Entry ₹10.55",fee("Entry ₹10")],
  ["Entry ₹10",fee("Entry ₹10",10)],
])("rejects cropped or misassigned %s",async (line,fact)=>{
  const result=await extract({text:"Visit Gate. "+line},groqSettings,fake([visit("Gate"),fact]));
  expect(result.ok).toBe(false);
});

// Invented counterexamples only. The live visit strings were discarded.
it.each([
  ["Visit Oak Hall at 09:00 for 30 minutes", "Oak Hall at 09:00 for 30 minutes"],
  ["Visit Oak Hall, entry ₹20", "Oak Hall, entry ₹20"],
  ["Visit Oak Hall for 45 minutes", "Oak Hall for 45 minutes"],
  ["Visit Oak Hall and visit Blue Gate","Oak Hall and visit Blue Gate"],
  ["Visit Oak Hall. Budget ₹500","Budget ₹500"],
  ["Visit Oak Hall","Hall"],
  ["Visit Oak Hall","Oak"],
  ["Visit Oak Hall at 10:00","10:00"],
])("rejects genuine unsafe name in %s",async(text,name)=>{
  const result=await evaluate(fake([visit(name)]),groqSettings,[{id:"unsafe",text,names:["Oak Hall"]}]);
  expect(result.scores.structured.hits).toBe(1);
  expect(result.review).toMatchObject({reached:1,unsafeNames:1,passed:0});
  expect(result.scores.valid.hits).toBe(0);
  expect(result.scores.unsupportedValues.total).toBe(0);
});

it.each(["Studio 54","Gate 2","26 January Park","1947 Museum","Return Point","Free Press House","March 15 Memorial"])
("keeps legitimate incomplete visit %s",async name=>{
  const result=await evaluate(fake([visit(name)]),groqSettings,[{id:"valid",text:"Visit "+name+".",names:[name]}]);
  expect(result.review.passed).toBe(1);
  expect(result.failures).toEqual([]);
});

it.each([
  ["Visit Oak Hall at 09:00",["clock"]],
  ["Visit Oak Hall for 30 minutes",["minutes"]],
  ["Visit Oak Hall. Entry ₹20",["price"]],
  ["Visit Oak Hall. Entry is free",["price"]],
  ["Visit Oak Hall. Outbound 20 min ₹40",["minutes","price","travel"]],
  ["Visit Oak Hall. Return fare ₹70",["price","travel"]],
  ["Visit Oak Hall. 11:30 or 12:00",["clock"]],
])("withholds suspected omissions in %s without filling slots",async(text,signals)=>{
  const trace=newTrace();
  const result=await extract({text},groqSettings,fake([visit("Oak Hall")]),undefined,
    d=>expect(d).toEqual({stage:"semantic",rule:"SUSPECTED_OMISSION"}),trace);
  expect(result).toEqual({ok:false,code:"unsupported_source"});
  expect(trace.review?.suspected).toEqual(signals);
  expect(JSON.stringify(trace)).not.toContain("Oak Hall");
});

it("checks distinct repeated visit spans independently",async()=>{
  const result=await evaluate(fake([visit("Oak Hall"),start("09:00"),visit("Oak Hall",1)]),
    groqSettings,[cases.find(row=>row.id==="repeat")!]);
  expect(result.review).toEqual({reached:1,passed:0,unsafeNames:0,suspectedOmissions:1});
  expect(result.traces[0]?.review?.suspected).toEqual(["clock"]);
});

it("separates invalid structure and fabricated provenance from semantic review",async()=>{
  const row={id:"stages",text:"Visit Oak Hall",names:["Oak Hall"]};
  for (const fact of [visit("Oak Hall",-1),visit("Imaginary")]){
    const result=await evaluate(fake([fact]),groqSettings,[row]);
    expect(result.review.reached).toBe(0);
    expect(result.traces[0]?.factShape).toBe(fact.index===0);
  }
});
