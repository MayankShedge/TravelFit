import type { GuestOptimizationRequest } from "@travelfit/contracts";
import { example, at } from "./repair.fixture.js";

export function selection(n=3, dense=true):GuestOptimizationRequest {
  const {itinerary}=example(n);
  itinerary.legs[0]!.duration=[0,0];
  const window:[string,string]=[at(0),at(650)];
  const optional=itinerary.stops.slice(1).map(({id})=>({id,priority:1}));
  const alternatives:GuestOptimizationRequest["alternatives"]=[];
  const path=[...itinerary.stops.map(s=>s.id),"@return"];
  if (dense) for (const [i,from] of path.entries()) {
    for (const to of path.slice(i+2)) {
      alternatives.push({from,to,departures:[...window],duration:[5,10],costPaise:[0,0]});
    }
  }
  return {itinerary,optional,alternatives,originalDepartures:itinerary.legs.map(()=>[...window])};
}

export function shortcut() {
  const data=selection(3,false);
  data.optional.pop();
  data.itinerary.stops[0]!.breakAfter=3;
  data.itinerary.stops[1]!.feePaise=[20000,20000];
  data.itinerary.stops[1]!.breakAfter=10;
  data.itinerary.stops[2]!.feePaise=[100,150];
  data.itinerary.extrasPaise=[30,50];
  data.alternatives.push({from:"stop-0",to:"stop-2",departures:[at(23),at(23)],costPaise:[0,0],duration:[5,10]});
  return data;
}
