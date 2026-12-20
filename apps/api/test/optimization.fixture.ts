import { sequenceConnections, type GuestOptimizationRequest, type GuestSequenceRequest } from "@travelfit/contracts";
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

export function wideSelection(character:string) {
  const wide=selection(8);
  const id=(s:string)=>s.padEnd(64,"_");
  const money:[number,number]=[100000000,100000000];
  const leg={duration:[1440,1440] as [number,number],costPaise:money};
  wide.itinerary.capPaise=money[0];
  wide.itinerary.extrasPaise=money;
  wide.itinerary.legs.fill(leg);
  for (const stop of wide.itinerary.stops) {
    stop.id=id(stop.id);
    stop.name=character.repeat(100);
    stop.duration=stop.breakAfter=1440;
    stop.feePaise=money;
    stop.hours={closed:false,open:at(0),close:at(600),ticketCutoff:at(600),lastEntry:at(600)};
  }
  for (const p of wide.optional) { p.priority=100; p.id=id(p.id); }
  for (const e of wide.alternatives) {
    e.from=id(e.from);
    if (e.to!=="@return") e.to=id(e.to);
    Object.assign(e,leg);
  }
  return wide;
}

export function sequencing(n=2):GuestSequenceRequest {
  const {itinerary,originalDepartures}=selection(n,false);
  for (const stop of itinerary.stops) if (stop.hours && !stop.hours.closed) stop.hours.open=at(0);
  const ids=itinerary.stops.map(s=>s.id);
  const permissions=ids.flatMap(a=>ids.filter(b=>a!==b).map((b):[string,string]=>[a,b]));
  const alternatives=sequenceConnections(ids,permissions).map(({from,to})=>({
    from,to,departures:originalDepartures[0]!,...itinerary.legs[0]!,
  }));
  return {itinerary,originalDepartures,permissions,alternatives};
}
