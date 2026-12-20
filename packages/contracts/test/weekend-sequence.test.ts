import { expect,it } from "vitest";
import { multiDayItinerary,weekendConnections,weekendOrder,weekendSequenceRequest } from "../src/index.js";
import { weekendFixture } from "./weekend.fixture.js";

it("identifies only reachable alternatives, including a known pair at a new departure slot",()=>{
  const {itinerary:t,permissions}=weekendFixture(3);
  expect(weekendConnections(t,[["v1","v2"]])).toEqual([]);
  const row=weekendConnections(t,permissions).find(c=>c.from==="v1" && c.to==="v2");
  expect(row?.times).toEqual([t.legs[2]!.depart]);
  const wide=multiDayItinerary.parse({...t,legs:t.legs.map((l,i)=>i===1?{...l,departures:[l.depart,t.legs[2]!.depart]}:l)});
  expect(weekendConnections(wide,permissions)).not.toContainEqual(row);
});
it("refuses cross-day moves, duplicate permissions, unrelated edges and client budgets",()=>{
  const input=weekendFixture();
  const t=input.itinerary;
  const depart="2027-01-03T07:00+05:30";
  const split=multiDayItinerary.parse({...t,stops:[t.stops[0],{...t.stops[1],start:"2027-01-03T07:30+05:30"}],
    legs:[t.legs[0],{...t.legs[1],depart,departures:[depart,depart]},t.legs[2]]});
  expect(weekendSequenceRequest.safeParse(input).success).toBe(true);
  for(const patch of [{itinerary:split},{permissions:[...input.permissions,...input.permissions]},
    {nodeLimit:2048},{permissions:[]},{alternatives:[...input.alternatives,...input.alternatives]}])
    expect(weekendSequenceRequest.safeParse({...input,...patch}).success).toBe(false);
});
it("reconstructs only an authorized permutation with immutable dates, starts, departures and nights",()=>{
  const input=weekendFixture();
  const r=weekendOrder(input,["v2","v1"]);
  expect(r.overnights).toEqual(input.itinerary.overnights);
  expect(r.days).toEqual(input.itinerary.days);
  expect(r.stops.map(s=>s.start)).toEqual(input.itinerary.stops.map(s=>s.start));
  expect(r.legs.map(l=>l.depart)).toEqual(input.itinerary.legs.map(l=>l.depart));
  expect(()=>weekendOrder({...input,permissions:[]},["v2","v1"])).toThrow();
  expect(()=>weekendOrder({...input,alternatives:[]},["v2","v1"])).toThrow();
});
