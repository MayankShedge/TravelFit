import { multiDayItinerary, weekendConnections, weekendMoves, type WeekendSequenceRequest } from "../src/index.js";

// Synthetic dense case. Every visit has the same name, distinct ID and fixed slot.
export function weekendFixture(n=2):WeekendSequenceRequest {
  const at=(day:number,h:number,m="00")=>"2027-01-0"+(2+day)+"T"+String(h).padStart(2,"0")+":"+m+"+05:30";
  const stops=Array.from({length:n},(_,i)=>({id:"v"+(i+1),name:"Synthetic park",start:at(0,8+i,"30"),
    feePaise:[0,0],duration:[15,20],breakAfter:0,hours:{closed:false,open:"none",close:"none",lastEntry:"none",ticketCutoff:"none"}}));
  const ids=["@origin",...stops.map(s=>s.id),"@return"];
  const legs=ids.slice(1).map((to,i)=>{
    const depart=i===n ? at(1,8) : at(0,8+i);
    return {from:ids[i],to,depart,departures:[depart,depart],costPaise:[100,100],duration:[5,10]};
  });
  const itinerary=multiDayItinerary.parse({version:"multi-day-1",zone:"Asia/Kolkata",deadline:at(1,12),
    capPaise:10000,days:[0,1].map(i=>({date:at(i,0).slice(0,10),capPaise:10000,extrasPaise:[0,0]})),
    stops,legs,overnights:[{kind:"stay",id:"rest",start:at(0,20),end:at(1,7),costPaise:[0,0]}]});
  const permissions=weekendMoves(itinerary);
  const alternatives=weekendConnections(itinerary,permissions).map(({from,to,times})=>({
    from,to,departures:[times[0]!,times.at(-1)!] as [string,string],costPaise:[0,0] as [number,number],
    duration:[0,0] as [number,number],
  }));
  return {itinerary,permissions,alternatives};
}
