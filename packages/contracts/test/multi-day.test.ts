import { expect, it } from "vitest";
import { auditRequest, guestAuditRequest, multiDayAuditResponse, multiDayItinerary } from "../src/index.js";
import { example } from "./example.js";

const dates=["2028-02-28","2028-02-29","2028-03-01","2028-03-02"];
const at=(day:number,time:string)=>dates[day]+"T"+time+"+05:30";
const daily=(date:string)=>({date,capPaise:0,extrasPaise:null});
const hours={closed:false,open:at(0,"19:00"),close:at(1,"00:15"),lastEntry:at(0,"23:00"),ticketCutoff:"none"};
const first={id:"a",name:"Same place",start:at(0,"20:00"),duration:[20,30],breakAfter:0,feePaise:[0,0],hours};
const second={...first,id:"b",start:at(1,"00:35"),feePaise:null,hours:{closed:true}};
const outbound={from:"@origin",to:"a",depart:at(0,"19:00"),departures:null,duration:[0,0],costPaise:[0,0]};
const crossing={from:"a",to:"b",depart:at(0,"23:40"),departures:[at(0,"23:30"),at(1,"00:10")],
  duration:[30,50],costPaise:[0,500]};
const back={from:"b",to:"@return",depart:at(1,"02:00"),departures:null,duration:null,costPaise:null};
const night={kind:"journey",from:"a",to:"b"};
const trip={version:"multi-day-1",zone:"Asia/Kolkata",days:dates.slice(0,2).map(daily),deadline:at(1,"04:00"),
  capPaise:10000,stops:[first,second],legs:[outbound,crossing,back],overnights:[night]};
const accepts=(patch:object)=>multiDayItinerary.safeParse({...trip,...patch}).success;

it("keeps day-specific hours, repeated names, uncertainty, zero and missing inputs distinct",()=>{
  const parsed=multiDayItinerary.parse(trip);
  expect(parsed).toEqual(trip);
  expect(parsed.stops.map(s=>s.id)).toEqual(["a","b"]);
  expect(accepts({overnights:[null],capPaise:null})).toBe(true);
  expect(accepts({legs:[outbound,{...crossing,duration:null},back]})).toBe(true);
  expect(accepts({legs:[outbound,{...crossing,departures:[crossing.depart,crossing.depart]},back]})).toBe(true);
});

it("freezes detached evidence without freezing caller input",()=>{
  const input=structuredClone(trip);
  const parsed=multiDayItinerary.parse(input);
  input.legs[1]!.duration![0]=12;
  expect(parsed.legs[1]!.duration).toEqual([30,50]);
  for (const value of [parsed,parsed.days,parsed.stops[0]!.hours,parsed.legs[1]!.duration,parsed.overnights[0]]) {
    expect(Object.isFrozen(value)).toBe(true);
  }
});

it("supports a third date, a fixed overnight stay and a final-day return",()=>{
  const stay={id:"rest",kind:"stay",start:at(1,"21:30"),end:at(2,"07:00"),costPaise:[0,0]};
  const three={days:dates.slice(0,3).map(daily),deadline:at(2,"11:00"),overnights:[night,stay],
    legs:[outbound,crossing,{...back,depart:stay.end}]};
  expect(accepts(three)).toBe(true);
  for (const patch of [{id:"a"},{start:stay.end},{end:at(2,"12:00")},{end:at(1,"23:00")},{costPaise:[1,0]}]) {
    expect(accepts({...three,overnights:[night,{...stay,...patch}]})).toBe(false);
  }
});

it("rejects date gaps, duplicated dates, fourth days, invalid local times and return dates",()=>{
  for (const days of [[dates[0]!],dates,[dates[0]!,dates[2]!],[dates[0]!,dates[0]!],["2027-02-29",dates[1]!]]) {
    expect(accepts({days:days.map(daily)})).toBe(false);
  }
  for (const deadline of [at(0,"23:59"),at(1,"00:10"),at(2,"00:00"),at(1,"24:00"),"2028-02-29T04:00",
    "2028-02-29T04:00Z","2028-02-29T04:00+04:30","2028-02-29T04:00:00+05:30"]) {
    expect(accepts({deadline})).toBe(false);
  }
  expect(accepts({zone:"Asia/Calcutta"})).toBe(false);
});

it("rejects ambiguous occurrences, stale directions, missing legs and out-of-order commitments",()=>{
  for (const patch of [{stops:[first,{...second,id:"a"}]},{stops:[second,first]},{legs:[outbound,back]},
    {overnights:[]},{overnights:[{...night,from:"b",to:"a"}]},
    {overnights:[{kind:"stay",id:"s",start:at(0,"21:00"),end:at(1,"01:00"),costPaise:null}]}]) {
    expect(accepts(patch)).toBe(false);
  }
  for (const patch of [{from:"b",to:"a"},{depart:at(0,"18:00")},{depart:at(1,"01:00")},{duration:[0,19]},
    {departures:[at(1,"00:10"),at(0,"23:30")]},{departures:[at(1,"11:00"),at(1,"12:00")]}]) {
    expect(accepts({legs:[outbound,{...crossing,...patch},back]})).toBe(false);
  }
});

it("checks day-specific operating limits and rejects forged evidence or unsafe amounts",()=>{
  for (const patch of [{close:hours.open},{open:at(1,"00:00")},{close:at(2,"00:00")},
    {ticketCutoff:at(1,"01:00")},{lastEntry:at(1,"02:00")}]) {
    expect(accepts({stops:[{...first,hours:{...hours,...patch}},second]})).toBe(false);
  }
  for (const amount of [-1,0.5,100000001,Number.MAX_SAFE_INTEGER+1]) {
    expect(accepts({capPaise:amount})).toBe(false);
    expect(accepts({days:[{...trip.days[0],capPaise:amount},trip.days[1]]})).toBe(false);
  }
  for (const patch of [{duration:[0,1]},{duration:[10,5]},{duration:[1,1441]},{feePaise:[2,1]},{kind:"verified"}]) {
    expect(accepts({stops:[{...first,...patch},second]})).toBe(false);
  }
});

it("keeps existing single-day request boundaries isolated",()=>{
  expect(auditRequest.parse(example)).toEqual(example);
  expect(auditRequest.safeParse({...example,deadline:at(1,"04:00")}).success).toBe(false);
  expect(guestAuditRequest.safeParse(trip).success).toBe(false);
  expect(multiDayItinerary.safeParse(example).success).toBe(false);
});

it("rejects reusing one fare-bearing leg for two nights and overlapping consecutive stays",()=>{
  const three={days:dates.slice(0,3).map(daily),deadline:at(2,"11:00")};
  expect(accepts({...three,overnights:[night,null]})).toBe(true);
  expect(accepts({...three,overnights:[night,night]})).toBe(false);
  const one={kind:"stay",id:"one",start:at(0,"23:41"),end:at(1,"00:20"),costPaise:null};
  const two={...one,id:"two",start:at(1,"00:19"),end:at(2,"06:00")};
  const later={...three,stops:[first,{...second,start:at(2,"07:00")}],legs:[outbound,crossing,{...back,depart:at(2,"08:00")}]};
  expect(accepts({...later,overnights:[one,{...two,start:one.end}]})).toBe(true);
  expect(accepts({...later,overnights:[one,two]})).toBe(false);
});

it("validates response versions, directed projections, night references and unique accounting paths",()=>{
  const verdict="meets_checked";
  const scope={verdict,capPaise:0,knownCostPaise:[0,0],costComplete:true,unassigned:[]};
  const deadline=Date.parse(at(1,"00:00"))/60000;
  const span=(t:number)=>[t,t];
  const visits=[{id:"a",start:span(deadline-30),completion:span(deadline-20)}];
  const journeys=[{from:"@origin",to:"a",departure:span(deadline-30),arrival:span(deadline-30)},
    {from:"a",to:"@return",departure:span(deadline-20),arrival:span(deadline)}];
  const schedule={unit:"epoch-minute",verdict,visits,journeys,deadline,returnAt:span(deadline)};
  const daily=dates.slice(0,2).map((date,i)=>({...scope,date,knownExpenseCount:i===0?4:1}));
  const charges=["@origin>a","a","a>@return","extras:"+dates[0],"extras:"+dates[1]].map((path,i)=>{
    const date=dates[i===4?1:0];
    return {path,date,possibleDates:[date],quotedPaise:[0,0],supportedPaise:[0,0]};
  });
  const budget={daily,charges,cumulative:{...scope,date:null,knownExpenseCount:5}};
  const response={version:"multi-day-audit-1",inputVersion:trip.version,zone:trip.zone,verdict,schedule,
    budget,findings:[],overnights:[{...night,to:"@return"}]};
  expect(multiDayAuditResponse.parse(response)).toEqual(response);
  for(const patch of [{version:"unknown"},{snapshot:{}},{overnights:[night]},{schedule:{...schedule,journeys:[]}},
    {schedule:{...schedule,returnAt:[deadline,deadline-1]}},{budget:{...budget,charges:[...charges,charges[0]]}},
    {budget:{...budget,charges:[{...charges[0],supportedPaise:[1,1]},...charges.slice(1)]}},
    {budget:{...budget,daily:daily.slice(0,1)}}]) {
    expect(multiDayAuditResponse.safeParse({...response,...patch}).success).toBe(false);
  }
});
