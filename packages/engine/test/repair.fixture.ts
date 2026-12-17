import { minutes, paise, RULES_VERSION, type CatalogueEntry, type Snapshot, type Trip } from "../src/index.js";
import { at, duration, supplied } from "./audit.fixture.js";

export function example(count=1, openingDelay=0) {
  const entries = new Map<string,CatalogueEntry>();
  const snapshot: Snapshot = { entries, version:"synthetic", rulesVersion:RULES_VERSION, asOf:"2026-12-19T12:00:00Z" };
  const trip: Trip = {
    depart:at(0), deadline:at(700), cap:paise(5000), extras:supplied(0),
    stops:Array.from({length:count},(_,i)=>{
      const id="v"+i, start=at(10+i*60);
      entries.set(id,{fee:supplied(100),hours:{kind:"verified",refs:["window"+i],value:{
        closed:false,open:at(10+i*60+openingDelay),close:at(800),ticketCutoff:null,lastEntry:null,
      }}});
      return { id,start,duration:duration(10),breakAfter:minutes(0) };
    }),
    legs:Array.from({length:count+1},()=>({duration:duration(0),cost:supplied(0)})),
  };
  const permissions=trip.stops.map(({id},index)=>({id,index,maxDelay:minutes(30)}));
  return {trip,entries,snapshot,permissions};
}
export function arrival(min=25,max=min) {
  const base=example();
  return {...base,trip:{...base.trip,legs:[{duration:duration(min,max),cost:supplied(0)},base.trip.legs[1]!] }};
}
