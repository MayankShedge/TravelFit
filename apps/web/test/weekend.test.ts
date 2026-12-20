import { afterEach, expect, it, vi } from "vitest";
import { createClient } from "../src/client";
import { estimate } from "../src/draft";
import { addStop, dateAt, resize, route, validateWeekend, weekendExample } from "../src/weekendDraft";

it("derives consecutive Kolkata dates across leap and year boundaries",()=>{
  expect(dateAt("2028-02-28",1)).toBe("2028-02-29");
  expect(dateAt("2026-12-31",2)).toBe("2027-01-02");
  expect(dateAt("2027-02-29",1)).toBe("");
  expect(dateAt("9999-12-31",1)).toBe("");
});

it("preserves directed estimates only for adjacent occurrences even with identical place names",()=>{
  const d=weekendExample();
  d.stops[1]!.guest.name=d.stops[0]!.guest.name;
  const added=addStop(d,0);
  expect(added.stops.map(s=>s.id)).toEqual(["v1","v3","v2"]);
  expect(added.legs[0]).toBe(d.legs[0]);
  expect(added.legs[3]).toBe(d.legs[2]);
  expect(added.nights[0]?.edge).toBe("");
  expect(added.legs[1]?.fare).toEqual(estimate());
  expect(route(added,d.stops).legs[1]?.fare).toEqual(estimate());
});

it("encodes rounded-free integer paise, ranges, unknowns and the overnight link",()=>{
  const d=weekendExample();
  d.days[0]!.budget="0";
  d.days[1]!.budget="";
  d.days[0]!.extras=estimate("0.29","1.01");
  const r=validateWeekend(d).request!;
  expect(r.days[0]).toMatchObject({extrasPaise:[29,101],capPaise:0});
  expect(r.days[1]!.capPaise).toBeNull();
  expect(r.stops[0]).toMatchObject({feePaise:[0,0],duration:[45,60]});
  expect(r.overnights).toEqual([{kind:"journey",from:"v1",to:"v2"}]);
});

it("retains cross-midnight evidence, rejects reversed windows and validates positive visit durations",()=>{
  const d=weekendExample();
  const leg=d.legs[1]!;
  leg.window="range"; leg.low="23:15"; leg.high="00:05"; leg.next=true;
  const s=d.stops[0]!;
  s.next=["close"]; s.guest.limits.close={mode:"time",time:"00:30"};
  const request=validateWeekend(d).request!;
  expect(request.stops[0]!.hours).toMatchObject({close:"2027-01-03T00:30+05:30"});
  expect(request.legs[1]!.departures).toEqual(["2027-01-02T23:15+05:30","2027-01-03T00:05+05:30"]);
  leg.next=false; s.duration=estimate("0");
  expect(Object.keys(validateWeekend(d).errors)).toEqual(["v1duration.low","v1>v2high"]);
});

it("keeps unknown and fixed nights distinct and checks stay overlap",()=>{
  const d=resize(weekendExample(),3);
  expect(validateWeekend(d).request!.overnights[1]).toBeNull();
  Object.assign(d.nights[1]!,{kind:"stay",start:"14:00",end:"06:00",cost:estimate("0")});
  expect(validateWeekend(d).errors.night1).toMatch(/stays/);
  d.legs[2]!.day=2;
  expect(validateWeekend(d).request!.overnights[1]).toMatchObject({kind:"stay",costPaise:[0,0]});
});

afterEach(()=>vi.unstubAllGlobals());
it.each([["","same-origin"],["https://example.test","omit"]])("preserves credential policy for %s and rejects invalid output",async(origin,credentials)=>{
  const fetch=vi.fn().mockResolvedValue(Response.json({}));
  vi.stubGlobal("fetch",fetch);
  await expect(createClient(origin).multiDay(validateWeekend(weekendExample()).request!,new AbortController().signal))
    .rejects.toMatchObject({kind:"invalid"});
  expect(fetch).toHaveBeenCalledWith(origin+"/api/v1/guest-multi-day-audits",
    expect.objectContaining({method:"POST",credentials,redirect:"error",cache:"no-store"}));
});

it.each([["","same-origin"],["https://example.test","omit"]])("protects weekend sequencing against invalid previews for %s",async(origin,credentials)=>{
  const fetch=vi.fn().mockResolvedValue(Response.json({status:"proven_optimum"}));
  vi.stubGlobal("fetch",fetch);
  const itinerary=validateWeekend(weekendExample()).request!;
  await expect(createClient(origin).sequenceWeekend({itinerary,permissions:[],alternatives:[]},new AbortController().signal))
    .rejects.toMatchObject({kind:"invalid"});
  expect(fetch).toHaveBeenCalledWith(origin+"/api/v1/guest-multi-day-sequences",
    expect.objectContaining({method:"POST",credentials,redirect:"error",cache:"no-store"}));
});
