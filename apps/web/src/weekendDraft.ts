import { multiDayItinerary, type MultiDayItinerary } from "@travelfit/contracts";
import { estimate, guestDetails, limits, type Estimate, type GuestDetails } from "./draft";
import { estimateReaders, type Errors } from "./validate";

export type Stop = { id:string; day:number; guest:GuestDetails; start:string; duration:Estimate; rest:string; next:string[] };
export type Leg = {
  from:string; to:string; day:number; depart:string; fare:Estimate; minutes:Estimate;
  window:"unknown"|"point"|"range"; low:string; high:string; next:boolean;
};
type Night = { kind:"unknown"|"stay"|"journey"; edge:string; start:string; end:string; cost:Estimate };
export type WeekendDraft = {
  datePending:boolean; date:string; deadline:string; budget:string; serial:number; synthetic:boolean;
  days:{budget:string; extras:Estimate}[]; stops:Stop[]; legs:Leg[]; nights:Night[];
};
const day = () => ({budget:"",extras:estimate()});
const night = ():Night => ({kind:"unknown",edge:"",start:"",end:"",cost:estimate()});
export function blankWeekend():WeekendDraft {
  return {datePending:false,date:"",deadline:"",budget:"",serial:1,synthetic:false,days:[day(),day()],stops:[],legs:[],nights:[night()]};
}
export function dateAt(date:string, offset:number) {
  const time=Date.parse(date+"T00:00:00Z");
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !(time>=0) || new Date(time).toISOString().slice(0,10)!==date) return "";
  const iso=new Date(time+offset*86400000).toISOString();
  return iso.startsWith("+") ? "" : iso.slice(0,10);
}
export const edge = (l:Leg) => l.from+">"+l.to;

// Preserve estimates only when the same two occurrences are still adjacent in this direction.
export function route(d:WeekendDraft, stops:Stop[]):WeekendDraft {
  const ids=["@origin",...stops.map(s=>s.id),"@return"];
  const legs:Leg[]=stops.length ? ids.slice(1).map((to,i)=>{
    const from=ids[i]!;
    const old=d.legs.find(l=>l.from===from && l.to===to);
    if (old && old.day<d.days.length) return old;
    return {from,to,day:i===0?0:stops[i]?.day ?? d.days.length-1,depart:"",minutes:estimate(),fare:estimate(),
      window:"unknown",low:"",high:"",next:false};
  }) : [];
  const nights=d.nights.map((n,i)=>n.edge && !legs.some(l=>edge(l)===n.edge && l.day===i) ? {...n,edge:""} : n);
  return {...d,stops,legs,nights};
}
export function addStop(d:WeekendDraft, index:number) {
  const stop:Stop={id:"v"+d.serial,day:index,guest:guestDetails(),start:"",duration:estimate(),rest:"0",next:[]};
  return route({...d,serial:d.serial+1},[...d.stops,stop].sort((a,b)=>a.day-b.day));
}
export function resize(d:WeekendDraft,count:number) {
  const days=[...d.days,day()].slice(0,count);
  const nights=[...d.nights,night()].slice(0,count-1);
  return route({...d,days,nights},d.stops.filter(s=>s.day<count));
}
export function weekendExample() {
  const d=addStop(addStop(blankWeekend(),0),1);
  d.synthetic=true;
  d.date="2027-01-02";
  d.budget="1500";
  d.deadline="17:00";
  for (const row of d.days) { row.budget="800"; row.extras=estimate("100","150"); }
  d.stops.forEach((s,i)=>{
    s.guest.name=i?"Cloud Garden":"Lantern Pavilion";
    s.start=i?"09:00":"19:00";
    s.duration=estimate("45","60");
    s.guest.admission=estimate(i?"100":"0");
    s.guest.closure="open";
    for(const k of limits) s.guest.limits[k].mode="none";
  });
  d.legs.forEach((l,i)=>{
    l.day=i===2?1:0;
    l.depart=["18:00","23:30","15:30"][i]!;
    l.window="point";
    l.minutes=i===1?estimate("390","420"):estimate("30");
    l.fare=estimate(i===1?"450":"50");
  });
  d.nights[0]={...night(),kind:"journey",edge:edge(d.legs[1]!)};
  return d;
}

export function validateWeekend(d:WeekendDraft):{errors:Errors; request?:MultiDayItinerary} {
  const errors:Errors={};
  const {number,range}=estimateReaders(errors);
  const cap=(key:string,value:string)=>value===""?null:number(key,value,"₹");
  const stamp=(key:string,i:number,time:string)=>{
    if(!time) errors[key]="Enter a time in IST.";
    else if(dateAt(d.date,i)==="1970-01-01" && time<"05:30") errors[key]="Use 05:30 IST or later on 1 January 1970.";
    return dateAt(d.date,i)+"T"+time+"+05:30";
  };
  if(!dateAt(d.date,d.days.length-1)) errors.date="Choose a valid start date with room for the whole trip.";
  else if(d.datePending) errors.date="Review and confirm dated assumptions before checking this trip.";
  if(!d.stops.length) errors.add="Add at least one visit.";
  const candidate={
    version:"multi-day-1",zone:"Asia/Kolkata",deadline:stamp("deadline",d.days.length-1,d.deadline),
    capPaise:cap("budget",d.budget),
    days:d.days.map((v,i)=>({date:dateAt(d.date,i),capPaise:cap("day"+i,v.budget),extrasPaise:range("extra"+i,v.extras,"₹")})),
    stops:d.stops.map(({id,guest,day,start,rest,duration,next})=>{
      const limit=(k:typeof limits[number])=>{
        const l=guest.limits[k];
        if (l.mode!=="time") return l.mode==="none" ? "none" : null;
        const offset=day+Number(next.includes(k));
        if(offset>=d.days.length) errors[id+k]="Choose a time within the trip dates.";
        return stamp(id+k,offset,l.time);
      };
      const hours=guest.closure==="closed" ? {closed:true} :
        guest.closure==="unknown" && limits.every(k=>guest.limits[k].mode==="unknown") ? null :
        {closed:guest.closure==="unknown"?null:false,open:limit("open"),close:limit("close"),
          ticketCutoff:limit("ticketCutoff"),lastEntry:limit("lastEntry")};
      const stay=range(id+"duration",duration,"min");
      if(stay?.[0]===0) errors[id+"duration.low"]="A visit lasts at least one minute.";
      if(!guest.name.trim() || guest.name.length>100) errors[id+"name"]="Enter a place name of 1–100 characters.";
      return {id,name:guest.name,start:stamp(id+"start",day,start),duration:stay,breakAfter:number(id+"rest",rest,"min"),
        feePaise:range(id+"fee",guest.admission,"₹"),hours};
    }),
    legs:d.legs.map(l=>{
      const key=edge(l);
      const depart=stamp(key+"depart",l.day,l.depart);
      const departures=l.window==="unknown"?null:l.window==="point"?[depart,depart]:
        [stamp(key+"low",l.day,l.low),stamp(key+"high",l.day+Number(l.next),l.high)];
      if(departures && (departures[0]!>departures[1]! || (l.next && l.window==="range" && l.day===d.days.length-1)))
        errors[key+"high"]="End the window on or after its start, within the trip.";
      // A cleared applicability window keeps editable quotes only in the draft.
      if(!departures) return {from:l.from,to:l.to,depart,departures:null,duration:null,costPaise:null};
      return {from:l.from,to:l.to,depart,departures,duration:range(key+"minutes",l.minutes,"min"),costPaise:range(key+"fare",l.fare,"₹")};
    }),
    overnights:d.nights.map((n,i)=>{
      const id="night"+i;
      if(n.kind==="unknown") return null;
      if(n.kind==="journey"){
        const leg=d.legs.find(l=>edge(l)===n.edge && l.day===i);
        if(!leg) errors[id+"edge"]="Choose a journey departing on this day or mark the night unknown.";
        return leg ? {kind:"journey",from:leg.from,to:leg.to} : null;
      }
      return {kind:"stay",id,start:stamp(id+"start",i,n.start),end:stamp(id+"end",i+1,n.end),costPaise:range(id+"cost",n.cost,"₹")};
    }),
  };
  if(Object.keys(errors).length) return {errors};
  const result=multiDayItinerary.safeParse(candidate);
  if(result.success) return {errors,request:result.data};
  for(const issue of result.error.issues) {
    const [section,index,field]=issue.path;
    const i=Number(index);
    if(section==="stops"){
      const id=d.stops[i]!.id;
      if(field==="hours") errors[id+"closed"]="Check opening date, closing order and entry cutoffs.";
      else if(field==="name") errors[id+"name"]="Use a plain place name without control characters.";
      else errors[id+"start"]="Use increasing visit times before the final deadline.";
    } else if(section==="legs") errors[edge(d.legs[i]!)+"depart"]="Depart after the previous start and by the next visit or deadline. Check the selected day.";
    else if(section==="overnights") errors["night"+i]=d.nights[i]?.kind==="journey"?
      "Choose a journey that can reach midnight. Check its departure and duration.":
      "Keep stays between departure and return, clear of visits, departures and other stays.";
    else errors.date="Check the trip dates and local times.";
  }
  return {errors};
}
