import fc from "fast-check";
import { expect, it } from "vitest";
import { multiDayItinerary } from "@travelfit/contracts";
import { auditMultiDay, tripCalendar } from "../src/index.js";

const dates=["2026-12-31","2027-01-01","2027-01-02"];
const at=(d:number,t:string)=>dates[d]+"T"+t+"+05:30";
const {instant}=tripCalendar(dates[0]!,3,"Asia/Kolkata");
const zero=[0,0];
const open={closed:false,open:"none",close:"none",lastEntry:"none",ticketCutoff:"none"};
const a={id:"v1",name:"Pavilion",start:at(0,"22:00"),duration:[30,30],breakAfter:0,feePaise:[100,100],hours:open};
const b={...a,id:"v2",start:at(1,"00:30"),feePaise:[200,250]};
const leg=(from:string,to:string,depart:string,duration:number[],costPaise:number[])=>({
  from,to,depart,departures:[depart,depart],duration,costPaise,
});
const out=leg("@origin","v1",at(0,"21:30"),[30,30],zero);
const train=leg("v1","v2",at(0,"23:40"),[40,40],[300,300]);
const back=leg("v2","@return",at(1,"01:00"),[20,20],[50,50]);
const night={kind:"journey",from:"v1",to:"v2"};
const days=dates.map(date=>({date,capPaise:1000,extrasPaise:[10,10]}));
const two={version:"multi-day-1",zone:"Asia/Kolkata",days:days.slice(0,2),capPaise:1000,
  stops:[a,b],legs:[out,train,back],overnights:[night],deadline:at(1,"01:20")};
const stay={kind:"stay",id:"rest",start:at(1,"22:00"),end:at(2,"07:00"),costPaise:[500,600]};
const home=leg("v2","@return",stay.end,[20,20],[50,50]);
const three={...two,days,capPaise:2000,legs:[out,train,home],overnights:[night,stay],deadline:at(2,"07:20")};
const run=(patch:object={})=>auditMultiDay(multiDayItinerary.parse({...two,...patch}));

it("crosses the year boundary, preserves repeated names and charges the train exactly once",()=>{
  const input=multiDayItinerary.parse(two);
  const r=auditMultiDay(input);
  expect(r.verdict).toBe("meets_checked");
  expect(r.schedule.journeys[1]?.arrival).toEqual([instant(at(1,"00:20")),instant(at(1,"00:20"))]);
  expect(r.schedule.visits.map(v=>v.id)).toEqual(["v1","v2"]);
  expect(r.budget.daily.map(d=>d.knownCostPaise)).toEqual([[410,410],[260,310]]);
  expect(r.budget.cumulative).toMatchObject({knownCostPaise:[670,720],knownExpenseCount:7,costComplete:true});
  expect(r.budget.charges.filter(c=>c.path==="v1>v2")).toHaveLength(1);
  expect(auditMultiDay(input)).toEqual(r);
  expect(Object.isFrozen(r.budget.charges[0]?.cost)).toBe(true);
});

it("charges a fixed stay on arrival day and honors a third-day departure and deadline",()=>{
  const r=run(three);
  expect(r.verdict).toBe("meets_checked");
  expect(r.budget.daily.map(d=>d.knownCostPaise)).toEqual([[410,410],[710,860],[60,60]]);
  expect(r.budget.cumulative.knownCostPaise).toEqual([1180,1330]);
  expect(r.schedule.returnAt).toEqual([instant(three.deadline),instant(three.deadline)]);
});

it("checks daily and cumulative caps independently, including a binding zero",()=>{
  const daily=run({days:[{...days[0],capPaise:0},days[1]]});
  expect(daily.budget.cumulative.verdict).toBe("meets_checked");
  expect(daily.findings).toContainEqual(expect.objectContaining({date:dates[0],code:"OVER_CAP",status:"conflict"}));
  const trip=run({capPaise:669});
  expect(trip.budget.daily.every(d=>d.verdict==="meets_checked")).toBe(true);
  expect(trip.findings).toContainEqual(expect.objectContaining({path:"trip",code:"OVER_CAP"}));
  expect(run({capPaise:700}).verdict).toBe("needs_confirmation");
  expect(run({capPaise:720}).verdict).toBe("meets_checked");
  expect(run({capPaise:null}).findings).toContainEqual(expect.objectContaining({code:"CAP_UNKNOWN"}));
});

it("does not turn missing accommodation or prices into free travel",()=>{
  const r=run({overnights:[null],stops:[{...a,feePaise:null},b]});
  expect(r.verdict).toBe("needs_confirmation");
  expect(r.budget.cumulative).toMatchObject({costComplete:false,knownCostPaise:[570,620]});
  expect(r.findings).toContainEqual(expect.objectContaining({code:"NIGHT_UNKNOWN",date:dates[0]}));
  expect(r.findings).toContainEqual(expect.objectContaining({code:"COST_UNRESOLVED",path:"v1",date:dates[0]}));
  expect(run({overnights:[null],capPaise:1}).verdict).toBe("conflict");
});

it("retains both sides of an uncertain overnight crossing",()=>{
  const r=run({legs:[out,{...train,duration:[10,50]},back]});
  expect(r.schedule.journeys[1]?.arrival).toEqual([instant(at(0,"23:50")),instant(at(1,"00:30"))]);
  expect(r.findings).toContainEqual(expect.objectContaining({code:"NIGHT_CROSSING",status:"unknown",path:"v1>v2"}));
  expect(r.verdict).toBe("needs_confirmation");
  expect(run({legs:[out,{...train,duration:[20,20]},back]}).verdict).toBe("meets_checked");
});

it("keeps an uncertain-date admission in the cumulative ledger exactly once",()=>{
  const first={...a,start:at(0,"23:50"),duration:[1,1]};
  const inbound={...out,duration:[140,155]};
  const secondLeg=leg("v1","v2",at(1,"00:10"),[5,5],zero);
  const r=run({stops:[first,b],legs:[inbound,secondLeg,back],overnights:[null]});
  expect(r.budget.charges.find(c=>c.path==="v1")).toMatchObject({date:null,possibleDates:dates.slice(0,2)});
  expect(r.budget.daily.map(d=>d.unassigned)).toEqual([["v1"],["v1"]]);
  expect(r.budget.cumulative.knownCostPaise).toEqual([370,420]);
  expect(r.findings).toContainEqual(expect.objectContaining({code:"ACCOUNTING_DATE",path:"v1"}));
  expect(r.findings).toContainEqual(expect.objectContaining({code:"HOURS_DATE",path:"v1"}));
});

it("assigns no daily fare when departure ranges over midnight but its window covers both bounds",()=>{
  const first={...a,duration:[90,125]};
  const crossing={...train,departures:[at(0,"23:40"),at(1,"00:05")],duration:[20,20]};
  const r=run({stops:[first,b],legs:[out,crossing,back]});
  expect(r.budget.daily.map(d=>d.unassigned)).toEqual([["v1>v2"],["v1>v2"]]);
  expect(r.budget.cumulative).toMatchObject({knownCostPaise:[670,720],costComplete:true});
  expect(r.verdict).toBe("needs_confirmation");
  expect(r.findings).toContainEqual(expect.objectContaining({code:"DEPARTURE_LATE",status:"unknown"}));
});

it("reports a missed train after a break and cannot verify a departure after midnight",()=>{
  const r=run({stops:[{...a,breakAfter:100},b]});
  expect(r.findings).toContainEqual(expect.objectContaining({code:"DEPARTURE_LATE",status:"conflict",path:"v1>v2"}));
  expect(r.findings).toContainEqual(expect.objectContaining({code:"NIGHT_CROSSING",status:"conflict"}));
  expect(r.schedule.journeys[1]?.arrival).toBeNull();
});

it("requires departure evidence for both bounds and never infers a missing duration",()=>{
  for (const patch of [{departures:null},{departures:[at(0,"23:41"),at(0,"23:50")]},{duration:null}]) {
    const r=run({legs:[out,{...train,...patch},back]});
    expect(r.verdict).toBe("needs_confirmation");
    expect(r.schedule.returnAt).toBeNull();
    expect(r.findings).toContainEqual(expect.objectContaining({code:"RETURN_UNKNOWN"}));
  }
});

it("checks the second occurrence's closure and preserves the next date on an overnight closing",()=>{
  const r=run({stops:[{...a,hours:{...open,open:at(0,"21:00"),close:at(1,"00:00")}},
    {...b,hours:{closed:true}}]});
  expect(r.findings).toMatchObject([{code:"CLOSED",path:"v2",date:dates[1]}]);
  expect(r.verdict).toBe("conflict");
});

it.each([["close","00:59","AFTER_CLOSE"],["ticketCutoff","00:29","TICKET_CUTOFF"],
  ["lastEntry","00:29","LAST_ENTRY"],["open","00:31","BEFORE_OPEN"]])("checks dated %s", (field,t,code)=>{
  const r=run({stops:[a,{...b,hours:{...open,[field]:at(1,t)}}]});
  expect(r.findings).toContainEqual(expect.objectContaining({code,status:"conflict",path:"v2",date:dates[1]}));
});

it("checks arrival at a fixed stay between a leg and a visit",()=>{
  const lodging={...stay,start:at(0,"23:50"),end:at(1,"00:25")};
  const r=run({overnights:[lodging]});
  expect(r.findings).toContainEqual(expect.objectContaining({code:"STAY_LATE",status:"conflict",path:"stay:rest"}));
  const uncertain=run({overnights:[lodging],legs:[out,{...train,duration:[5,20]},back]});
  expect(uncertain.findings).toContainEqual(expect.objectContaining({code:"STAY_LATE",status:"unknown"}));
});

it("enforces final return with exact, uncertain, late and out-of-calendar arrivals",()=>{
  for (const [duration,status] of [[[20,21],"unknown"],[[21,22],"conflict"],[[1440,1440],"conflict"]] as const) {
    const r=run({legs:[out,train,{...back,duration}]});
    expect(r.findings).toContainEqual(expect.objectContaining({code:status==="unknown" ? "RETURN_RANGE":"RETURN_LATE",status,date:dates[1]}));
  }
});

it("never treats a fare outside its applicability window as confirmed spending",()=>{
  const r=run({legs:[out,train,{...back,departures:[at(1,"01:01"),at(1,"01:05")],costPaise:[5000,5000]}]});
  expect(r.schedule.returnAt).toBeNull();
  expect(r.budget.charges.find(c=>c.path==="v2>@return")).toMatchObject({
    quotedPaise:[5000,5000],cost:{kind:"unknown"},date:dates[1]});
  expect(r.budget.cumulative).toMatchObject({costComplete:false,verdict:"needs_confirmation"});
  expect(r.verdict).toBe("needs_confirmation");
});

it("distinguishes a free trip from an unknown daily cap or missing stay cost",()=>{
  const free={...three,capPaise:0,days:days.map(d=>({...d,capPaise:0,extrasPaise:zero})),
    stops:three.stops.map(s=>({...s,feePaise:zero})),legs:three.legs.map(l=>({...l,costPaise:zero})),
    overnights:[night,{...stay,costPaise:zero}]};
  expect(run(free).verdict).toBe("meets_checked");
  const unpriced=run({...free,overnights:[night,{...stay,costPaise:null}]});
  expect(unpriced.budget.daily.map(d=>d.costComplete)).toEqual([true,false,true]);
  expect(unpriced.budget.cumulative.costComplete).toBe(false);
  expect(unpriced.schedule.verdict).toBe("meets_checked");
  expect(run({...free,days:free.days.map(d=>({...d,capPaise:null}))}).verdict).toBe("needs_confirmation");
});

it("moves a late admission to the actual next day and avoids applying stale closing hours",()=>{
  const first={...a,start:at(0,"23:55"),duration:[1,1],hours:{...open,close:at(0,"23:59")}};
  const late=leg("@origin","v1",at(0,"23:40"),[25,25],zero);
  const r=run({stops:[first,b],legs:[late,leg("v1","v2",at(1,"00:10"),zero,zero),back],
    overnights:[{kind:"journey",from:"@origin",to:"v1"}]});
  expect(r.budget.daily.map(d=>d.knownCostPaise)).toEqual([[10,10],[360,410]]);
  expect(r.findings.map(f=>f.code)).toEqual(["LATE_ARRIVAL","HOURS_DATE"]);
  expect(r.verdict).toBe("conflict");
});

it("checks independent daily and cumulative sums for 100 generated three-day plans",()=>{
  const amount=fc.integer({min:0,max:100000});
  const bounds=fc.tuple(amount,amount).map(([a,b])=>[Math.min(a,b),Math.max(a,b)]);
  fc.assert(fc.property(fc.array(bounds,{minLength:9,maxLength:9}),values=>{
    const r=run({...three,
      days:days.map((d,i)=>({...d,extrasPaise:values[i]})),
      legs:three.legs.map((l,i)=>({...l,costPaise:values[i+3]})),
      stops:three.stops.map((s,i)=>({...s,feePaise:values[i+6]})),
      overnights:[night,{...stay,costPaise:values[8]}]});
    const sum=(indexes:number[])=>[0,1].map(bound=>indexes.reduce((n,i)=>n+values[i]![bound]!,0));
    expect(r.budget.daily.map(d=>d.knownCostPaise)).toEqual([sum([0,3,4,6]),sum([1,7,8]),sum([2,5])]);
    expect(r.budget.cumulative.knownCostPaise).toEqual(sum([0,1,2,3,4,5,6,7,8]));
    expect(r.budget.cumulative.knownExpenseCount).toBe(9);
  }),{numRuns:100,seed:10702});
});

it("keeps a proven missed midnight even when an earlier gap prevents a full departure projection",()=>{
  const r=run({stops:[{...a,breakAfter:90},b],legs:[{...out,duration:null},train,back]});
  expect(r.schedule.journeys[1]?.departure).toBeNull();
  expect(r.findings).toContainEqual(expect.objectContaining({
    path:"v1>v2",code:"NIGHT_CROSSING",status:"conflict",date:dates[0],
  }));
});

it("an unknown inbound duration cannot erase a provable dated cutoff or closing violation",()=>{
  const hours={...open,lastEntry:at(1,"00:29"),ticketCutoff:at(1,"00:29"),close:at(1,"00:59")};
  const r=run({stops:[a,{...b,hours}],legs:[out,{...train,duration:null},back]});
  expect(r.schedule.visits[1]!.start).toBeNull();
  expect(r.findings.filter(f=>f.path==="v2" && f.status==="conflict").map(f=>f.code))
    .toEqual(["TICKET_CUTOFF","LAST_ENTRY","AFTER_CLOSE"]);
  expect(r.verdict).toBe("conflict");
});

it("checks minimum duration against closing when only the latest start crosses midnight",()=>{
  const first={...a,start:at(0,"23:50"),hours:{...open,close:at(0,"23:59")}};
  const r=run({stops:[first,b],legs:[{...out,duration:[140,155]},leg("v1","v2",at(1,"00:25"),zero,zero),back],
    overnights:[null]});
  expect(r.findings).toContainEqual(expect.objectContaining({path:"v1",code:"AFTER_CLOSE",status:"conflict"}));
});

it("keeps correlated admission and fare dates unresolved without duplicating either amount",()=>{
  const amount=fc.integer({min:0,max:100_000_000});
  fc.assert(fc.property(amount,amount,(fee,fare)=>{
    const first={...a,start:at(0,"23:50"),duration:[1,1],feePaise:[fee,fee]};
    const edge={...train,depart:at(0,"23:51"),departures:[at(0,"23:51"),at(1,"00:06")],
      duration:[10,10],costPaise:[fare,fare]};
    const r=run({stops:[first,b],legs:[{...out,duration:[140,155]},edge,back]});
    expect(r.schedule.journeys[1]!.departure).toEqual(edge.departures.map(instant));
    for (const day of r.budget.daily) expect(day).toMatchObject({costComplete:false,unassigned:["v1","v1>v2"]});
    expect(r.budget.daily.map(d=>d.knownCostPaise)).toEqual([[10,10],[260,310]]);
    expect(r.budget.cumulative).toMatchObject({knownCostPaise:[270+fee+fare,320+fee+fare],
      costComplete:true,knownExpenseCount:7});
  }),{seed:10703,numRuns:100});
});

it("rejects a window ending one minute before the latest possible next-day departure",()=>{
  const first={...a,duration:[90,125]};
  const edge={...train,departures:[train.depart,at(1,"00:04")]};
  const r=run({stops:[first,b],legs:[out,edge,back]});
  expect(r.schedule.journeys[1]?.arrival).toBeNull();
  expect(r.budget.charges.find(c=>c.path==="v1>v2")).toMatchObject({date:null,quotedPaise:[300,300],cost:{kind:"unknown"}});
  expect(r.findings).toContainEqual(expect.objectContaining({code:"DEPARTURE_WINDOW",path:"v1>v2"}));
});

it("accepts exact daily and cumulative limits with an overnight return at the midnight deadline",()=>{
  const r=run({stops:[a],legs:[out,{...train,to:"@return",duration:[20,20]}],
    overnights:[{...night,to:"@return"}],deadline:at(1,"00:00"),capPaise:420,
    days:[{...days[0],capPaise:410},{...days[1],capPaise:10}]});
  expect(r.verdict).toBe("meets_checked");
  expect(r.schedule.returnAt).toEqual([r.schedule.deadline,r.schedule.deadline]);
  expect(r.budget.cumulative.knownCostPaise).toEqual([420,420]);
});

it("flags a fixed stay after the final return leg",()=>{
  const r=run({...three,legs:two.legs});
  expect(r.findings).toContainEqual(expect.objectContaining({code:"STAY_AFTER_RETURN",status:"conflict",path:"stay:rest"}));
});

it("sums all 26 maximum charges beyond signed 32-bit limits and replays without mutation",()=>{
  const max=[100_000_000,100_000_000];
  const hour=(h:number)=>at(0,String(h).padStart(2,"0")+":00");
  const stops=Array.from({length:10},(_,i)=>({...a,id:"s"+i,start:hour(i+8),feePaise:max}));
  const legs=stops.map((s,i)=>leg(stops[i-1]?.id ?? "@origin",s.id,s.start,zero,max));
  const rest={...stay,costPaise:max};
  const input=multiDayItinerary.parse({...three,days:days.map(d=>({...d,extrasPaise:max})),stops,
    legs:[...legs,leg("s9","@return",rest.end,zero,max)],
    overnights:[{...rest,id:"first",start:at(0,"20:00"),end:at(1,"06:00")},rest]});
  const before=structuredClone(input);
  const result=auditMultiDay(input);
  expect(result.schedule.verdict).toBe("meets_checked");
  expect(result.budget.daily.map(d=>d.knownCostPaise[0])).toEqual([2_200_000_000,200_000_000,200_000_000]);
  expect(result.budget.cumulative).toMatchObject({knownExpenseCount:26,knownCostPaise:[2_600_000_000,2_600_000_000]});
  expect(auditMultiDay(input)).toEqual(result);
  expect(input).toEqual(before);
});
