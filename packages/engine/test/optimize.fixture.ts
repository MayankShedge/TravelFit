import { minutes, paise, RULES_VERSION, span, type CatalogueEntry, type Journey,
  type Occurrence, type Shortlist, type Snapshot } from "../src/index.js";
import { at, duration, supplied } from "./audit.fixture.js";

// Fictional anchor and optional A/B/C. Every forward pair has an explicit 5-minute free leg.
export function shortlist(count=4) {
  const entries = new Map<string,CatalogueEntry>();
  const snapshot: Snapshot = {version:"selection-fixture",asOf:"2026-12-19T12:00:00Z",
    rulesVersion:RULES_VERSION,entries,visitWindow:span(at(0),at(800))};
  const visits = ["anchor","A","B","C"].slice(0,count).map((key,i):Occurrence => {
    const id = "site-"+key;
    entries.set(id,{fee:supplied([0,90000,50000,50000][i]!),hours:{kind:"verified",refs:[id],value:{
      closed:false,open:at(0),close:at(600),ticketCutoff:null,lastEntry:null,
    }}});
    const visit = {id,start:at(10+60*i),duration:duration(10),breakAfter:minutes(0)};
    return i ? {key,visit,kind:"optional",priority:i===1 ? 10 : 7} : {key,visit};
  });
  const origin = "home", destination = "end";
  const journeys: Journey[] = [];
  const keys = visits.map(v => v.key);
  for (const [i,from] of [origin,...keys].entries()) {
    for (const to of [...keys.slice(i),destination]) {
      if (from === origin && to === destination) continue;
      journeys.push({from,to,departures:span(at(0),at(700)),leg:{
        duration:{...duration(5),refs:[from+"-"+to]},cost:supplied(0),
      }});
    }
  }
  const input: Shortlist = {origin,destination,visits,journeys,depart:at(0),deadline:at(500),
    cap:paise(100000),extras:supplied(0)};
  return {input,snapshot,entries,visits,journeys};
}

export function without(input:Shortlist, from:string, to:string): Shortlist {
  return {...input,journeys:input.journeys.filter(j => j.from!==from || j.to!==to)};
}

// Priority order explores B alone (10) before A+C (5+5). Each pair with B exceeds the cap.
export function equalPriority(bFee=100000, returnMinutes=65) {
  const fixture=shortlist();
  const {visits,entries,journeys}=fixture;
  for (const [i,row] of visits.entries()) {
    if (!i) continue;
    visits[i]={...row,kind:"optional",priority:i===2 ? 10 : 5};
    entries.set(row.visit.id,{...entries.get(row.visit.id)!,fee:supplied(i===2 ? bFee : 50000)});
  }
  const back=journeys.findIndex(e=>e.from==="B" && e.to==="end");
  journeys[back]={...journeys[back]!,leg:{duration:duration(returnMinutes),cost:supplied(0)}};
  return fixture;
}
