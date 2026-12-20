import { span, type Journey, type Shortlist } from "../src/index.js";
import { at, duration, supplied } from "./audit.fixture.js";
import { shortlist } from "./optimize.fixture.js";

export function fixture(n=2) {
  const {input,snapshot,entries}=shortlist(n);
  const visits=input.visits.map(({key,visit})=>({key,visit}));
  const keys=visits.map(v=>v.key);
  for (const [id,entry] of entries) entries.set(id,{...entry,fee:supplied(0)});
  const permissions=keys.flatMap(a=>keys.filter(b=>a!==b).map(b=>[a,b] as const));
  const journeys:Journey[]=[...input.journeys];
  for (const [from,to] of permissions) {
    if (!journeys.some(j=>j.from===from && j.to===to)) journeys.push({
      from,to,departures:span(at(0),at(700)),leg:{duration:duration(5),cost:supplied(0)},
    });
  }
  return {input:{...input,visits,journeys},snapshot,permissions};
}

export function change(input:Shortlist,from:string,to:string,patch:Partial<Journey>):Shortlist {
  return {...input,journeys:input.journeys.map(e=>e.from===from && e.to===to ? {...e,...patch} : e)};
}
