import { expect,it } from "vitest";
import { createTrip,updateTrip,tripPage,tripInputs,TRIP_BYTES } from "../src/trips.js";
import { dayInputs,weekendInputs } from "./trips.fixture.js";

it("retains full-size inputs and rejects unsupported formats, verdicts and private fields",()=>{
  for(const inputs of [dayInputs(10),weekendInputs()]){
    expect(tripInputs.parse(inputs)).toEqual(inputs);
    expect(Buffer.byteLength(JSON.stringify(inputs))).toBeLessThan(TRIP_BYTES);
    for(const patch of [{schemaVersion:2},{audit:{}},{session:"a"},{permissions:[]},{preview:{}},
      {date:"2027-02-29"},{budget:"0.001"},{deadline:"26:00"}]){
      expect(tripInputs.safeParse({...inputs,...patch}).success).toBe(false);
    }
  }
});

it("checks occurrence ids, endpoint direction, stale quote guards and concealed fields",()=>{
  const d=dayInputs(2);
  for(const mutate of [
    (v:typeof d)=>{v.visits[0]!.key=v.visits[1]!.key;},
    (v:typeof d)=>{v.journeys.reverse();},
    (v:typeof d)=>{v.checkWindows=false;},
    (v:typeof d)=>{v.nextKey=2;},
    (v:typeof d)=>{v.journeys[0]!.confirmed!.departures.reverse();},
    (v:typeof d)=>{Object.assign(v.visits[0]!.guest!,{verdict:"ok"});},
    (v:typeof d)=>{v.journeys[0]!.fare={mode:"range",low:"40",high:"20"};},
  ]){
    const next=structuredClone(d);mutate(next);
    expect(tripInputs.safeParse(next).success).toBe(false);
  }
});

it("checks day offsets, distinct occurrences and overnight edges without requiring a feasible plan",()=>{
  const d=weekendInputs();
  for(const mutate of [
    (v:typeof d)=>{v.legs[0]!.to="@return";},
    (v:typeof d)=>{v.stops[0]!.day=2;},
    (v:typeof d)=>{v.stops[0]!.id=v.stops[1]!.id;},
    (v:typeof d)=>{v.days.pop();},
    (v:typeof d)=>{v.nights[0]!.edge="v4>v3";},
    (v:typeof d)=>{v.legs.pop();},
    (v:typeof d)=>{v.serial=10;},
  ]){
    const next=structuredClone(d);mutate(next);
    expect(tripInputs.safeParse(next).success).toBe(false);
  }
});

it("requires explicit revisions, safe titles and bounded cursor parameters",()=>{
  const item={title:"Day",inputs:dayInputs()};
  expect(createTrip.safeParse({...item,ownerId:"fake"}).success).toBe(false);
  expect(createTrip.safeParse({...item,title:"Bad\u0000title"}).success).toBe(false);
  expect(updateTrip.safeParse(item).success).toBe(false);
  expect(updateTrip.safeParse({...item,expectedRevision:1}).success).toBe(true);
  for(const query of [{limit:"11"},{cursor:"bad"},{page:"1"}]){
    expect(tripPage.safeParse(query).success).toBe(false);
  }
});
