import { expect, it } from "vitest";
import { guestAuditRequest, guestOptimizationRequest } from "../src/index.js";
import { example } from "./example.js";

const {version,...trip}=example;
const itinerary={...trip,mode:"guest",stops:trip.stops.map(s=>({...s,name:"Repeated",hours:null,feePaise:null}))};
const window=[trip.depart,trip.deadline];
const edge={from:"tf23_A",to:"tf23_C",departures:window,costPaise:[0,0],duration:null};
const request={itinerary,originalDepartures:trip.legs.map(()=>window),optional:[{id:"tf23_B",priority:1}],alternatives:[edge]};
const accepts=(patch:object)=>guestOptimizationRequest.safeParse({...request,...patch}).success;

it("requires explicit bounded priorities for unique existing optional occurrences",()=>{
  expect(accepts({})).toBe(true);
  expect(accepts({optional:[{id:"tf23_B",priority:100}]})).toBe(true);
  const check=(optional:unknown)=>expect(accepts({optional,alternatives:[]})).toBe(false);
  for (const priority of [undefined,"1",0,1.2,101]) check([{id:"tf23_B",priority}]);
  check([...request.optional,...request.optional]);
  check([{id:"missing",priority:1}]);
  check(itinerary.stops.map(({id})=>({id,priority:1})));
  expect(accepts({itinerary:{...itinerary,stops:itinerary.stops.map(s=>({...s,id:"A"}))}})).toBe(false);
});

it("keeps the eight-visit boundary local and rejects client policy, revisions and context",()=>{
  const stops=Array.from({length:9},(_,i)=>({...itinerary.stops[0],id:"v"+i}));
  const legs=Array(10).fill(trip.legs[0]);
  expect(guestAuditRequest.safeParse({...itinerary,stops,legs}).success).toBe(true);
  expect(accepts({itinerary:{...itinerary,stops,legs},optional:[],alternatives:[],originalDepartures:Array(10).fill(window)})).toBe(false);
  for (const patch of [{revision:"override"},{asOf:trip.depart},{nodeLimit:255},{algorithm:"bounded"},
    {snapshot:{}},{optional:[{...request.optional[0],kind:"optional"}]}]) expect(accepts(patch)).toBe(false);
});

it("requires one ordered same-day interval per original leg and each shortcut",()=>{
  for (const originalDepartures of [undefined,[],request.originalDepartures.slice(1),
    Array(5).fill([...window].reverse()),Array(5).fill([trip.depart,trip.deadline.replace("20T","21T")])]) {
    expect(accepts({originalDepartures})).toBe(false);
  }
  expect(accepts({alternatives:[]})).toBe(true);
  for (const patch of [{departures:null},{departures:[...window].reverse()},
    {departures:[trip.depart,trip.deadline.replace("20T","21T")]},{duration:[2,1]},{costPaise:[-1,0]},{kind:"verified"}]) {
    expect(accepts({alternatives:[{...edge,...patch}]})).toBe(false);
  }
});

it("rejects overwrites, repeated pairs, invalid anchors, backwards or mandatory-skipping arcs",()=>{
  for (const patch of [{from:"@return"},{to:"@origin"},{from:"@origin"},{to:"@return"},{from:"missing"},
    {to:"missing"},{to:"tf23_A"},{to:"tf23_B"},{from:"tf23_D",to:"tf23_A"}]) {
    expect(accepts({alternatives:[{...edge,...patch}]})).toBe(false);
  }
  for (const duration of [null,[0,0]]) expect(accepts({alternatives:[edge,{...edge,duration}]})).toBe(false);
});
