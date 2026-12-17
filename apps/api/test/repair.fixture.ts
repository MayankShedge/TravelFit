import type { GuestRepairRequest } from "@travelfit/contracts";

export const asOf = "2026-12-17T05:30:00.000Z";
export function at(offset: number) {
  const minutes = 540 + offset;
  return "2026-12-20T" + String(Math.floor(minutes/60)).padStart(2,"0") + ":" +
    String(minutes%60).padStart(2,"0") + "+05:30";
}

// Every occurrence has the same fictional name but its own stable ID.
export function example(count=1, openingDelay=0): GuestRepairRequest {
  const stops = Array.from({length:count},(_,i)=>({
    id:"stop-"+i, name:"Synthetic Pavilion", start:at(10+45*i), duration:10, breakAfter:0,
    feePaise:[0,0] as [number,number],
    hours:{closed:false as const,open:at(10+45*i+openingDelay),close:at(600),
      ticketCutoff:"none" as const,lastEntry:"none" as const},
  }));
  return {
    itinerary:{ mode:"guest",date:"2026-12-20",zone:"Asia/Kolkata",depart:at(0),deadline:at(650),
      capPaise:10000,extrasPaise:[0,0],stops,
      legs:Array.from({length:count+1},(_,i)=>({
        duration:i===0 && !openingDelay ? [25,25] : [0,0],costPaise:[0,0],
      })),
    },
    flexibility:stops.map(({id})=>({id,maxDelayMinutes:30})),
  };
}
