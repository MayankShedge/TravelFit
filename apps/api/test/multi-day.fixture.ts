export const path = "/api/v1/guest-multi-day-audits";
const dates = ["2028-02-28","2028-02-29","2028-03-01"];
const at = (day:number, time:string) => dates[day]+"T"+time+"+05:30";
const zero = [0,0];
const hours = { closed:false, open:"none", close:"none", lastEntry:"none", ticketCutoff:"none" };
const visit = { id:"visit", name:"private-name", duration:[10,10], start:at(0,"23:30"), breakAfter:0,
  hours, feePaise:zero };
function leg(from:string,to:string,depart:string) {
  return { from,to,depart,departures:[depart,depart],costPaise:zero,duration:zero };
}
export const trip = {
  version:"multi-day-1",zone:"Asia/Kolkata",deadline:at(1,"00:00"),capPaise:0,
  days:dates.slice(0,2).map(date=>({ date,capPaise:0,extrasPaise:zero })),
  stops:[visit],legs:[leg("@origin",visit.id,visit.start),
    {...leg(visit.id,"@return",at(0,"23:40")),duration:[20,20]}],
  overnights:[{kind:"journey",from:visit.id,to:"@return"}],
};

export function maximumTrip() {
  const capPaise=100_000_000;
  const max=[capPaise,capPaise];
  const stops=Array.from({length:10},(_,i)=>{
    const start=at(0,String(i+10)+":00");
    return {...visit,id:String(i).repeat(64),start,name:"ग".repeat(100),feePaise:max,
      duration:[1440,1440],breakAfter:1440,hours:{closed:false,open:start,close:at(0,"23:59"),
        ticketCutoff:start,lastEntry:start}};
  });
  const overnights=[0,1].map(i=>({kind:"stay",id:(i?"y":"x").repeat(64),costPaise:max,
    start:at(i,"22:00"),end:at(i+1,"07:00")}));
  const legs=stops.map((s,i)=>leg(stops[i-1]?.id ?? "@origin",s.id,s.start));
  legs.push(leg(stops[9]!.id,"@return",at(2,"07:00")));
  return {...trip,days:dates.map(date=>({date,capPaise,extrasPaise:max})),deadline:at(2,"23:59"),
    capPaise,stops,overnights,legs:legs.map(l=>({...l,duration:[1440,1440],costPaise:max}))};
}
