import type { TripInputs } from "../src/trips.js";

const fare = {mode:"range",low:"0.00",high:"1000000.00"} as const;
const minutes = {mode:"range",low:"1",high:"1440"} as const;
const limit = {mode:"time",time:"23:59"} as const;
const guest = {name:"旅".repeat(100), durationKnown:true, admission:fare, closure:"open",
  limits:{open:limit,close:limit,ticketCutoff:limit,lastEntry:limit}} as const;
const common = {schemaVersion:1,date:"2027-01-02",budget:"1000000.00",deadline:"23:59"} as const;

export function dayInputs(count=1):Extract<TripInputs,{kind:"single_day"}> {
  const visits=Array.from({length:count},(_,i)=>({key:i+1,id:"v"+(i+1),guest,entranceId:null,
    start:String(10+i).padStart(2,"0")+":00",catalogue:false,minutes:"1440",rest:"1440"}));
  const points=["home",...visits.map(v=>[v.key,v.guest.name]),"home"];
  return {...common,kind:"single_day",release:null,illustrative:true,checkWindows:true,depart:"06:20",
    extras:fare,nextKey:count+1,visits,journeys:points.slice(1).map((_,i)=>({
      key:JSON.stringify(points.slice(i,i+2)),fare,minutes,confirmed:{source:"alternative",
        departures:["2027-01-02T06:30+05:30","2027-01-02T23:59+05:30"]},
    }))};
}

export function weekendInputs():Extract<TripInputs,{kind:"multi_day"}> {
  const ids=["@origin",...Array.from({length:10},(_,i)=>"v"+(i+1)),"@return"];
  return {...common,kind:"multi_day",serial:11,synthetic:true,datePending:true,
    days:Array.from({length:3},()=>({budget:"1000000.00",extras:fare})),
    stops:Array.from({length:10},(_,i)=>({id:ids[i+1]!,day:Math.floor(i/4),guest,
      start:"17:00",duration:minutes,rest:"1440",next:["close","ticketCutoff","lastEntry"]})),
    legs:ids.slice(1).map((to,i)=>({from:ids[i]!,to,day:Math.floor(i/4),depart:"18:00",
      fare,minutes,window:i===1?"unknown":"range",low:"17:00",high:"23:59",next:false})),
    nights:[{kind:"journey",edge:"v3>v4",start:"22:00",end:"07:00",cost:fare},
      {kind:"stay",edge:"",start:"23:00",end:"05:00",cost:fare}]};
}
