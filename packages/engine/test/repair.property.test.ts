import fc from "fast-check";
import { expect, it } from "vitest";
import { audit, minutes, repair, type Trip } from "../src/index.js";
import { at, duration, supplied } from "./audit.fixture.js";
import { example } from "./repair.fixture.js";

const small = fc.array(fc.record({
  opening:fc.integer({min:0,max:7}), allowance:fc.integer({min:0,max:8}),
  travel:fc.integer({min:0,max:18}), stay:fc.integer({min:5,max:20}),
}),{minLength:1,maxLength:4});

it("agrees with an independent exhaustive reference for spaced visits with opening and arrival constraints",()=>{
  fc.assert(fc.property(small,rows=>{
    const {trip,snapshot,entries,permissions}=example(rows.length);
    // Spacing prevents spillover. The reference enumerates even non-conflicting
    // visits and uses arithmetic for eligibility, without calling audit or repair.
    const safe:{index:number;delay:number}[]=[];
    const stops=rows.map((row,index)=>{
      const id=trip.stops[index]!.id;
      const planned=10+60*index;
      const earliest=Math.max(planned+row.opening,index===0?row.travel:planned);
      entries.set(id,{fee:supplied(100),hours:{kind:"verified",refs:[id],value:{
        closed:false,open:at(planned+row.opening),close:at(800),lastEntry:null,ticketCutoff:null}}});
      for(let d=row.allowance;d>0;d--){
        if (earliest>planned && planned+d>=earliest) safe.push({index,delay:d});
      }
      return {...trip.stops[index]!,duration:duration(row.stay)};
    });
    safe.sort((a,b)=>a.delay-b.delay || a.index-b.index);
    const input:Trip={...trip,stops,legs:[...rows.map(row=>({duration:duration(row.travel),cost:supplied(0)})),trip.legs.at(-1)!]};
    const allowed=permissions.map((p,i)=>({...p,maxDelay:minutes(rows[i]!.allowance)})).reverse();
    const copy=structuredClone({input,allowed,entries});
    const r=repair(input,snapshot,allowed);
    expect(r.search.accepted).toBe(safe.length);
    expect(r.search.audited).toBeLessThanOrEqual(300);
    expect(r.search.generated).toBe(r.search.audited);
    expect(r).toEqual(repair(input,snapshot,allowed));
    expect({input,allowed,entries}).toEqual(copy);
    if(!safe.length){expect(r.proposal).toBeNull();return;}
    expect(r.proposal).toMatchObject(safe[0]!);
    const p=r.proposal!;
    expect(p.delay).toBeGreaterThan(0);
    expect(p.delay).toBeLessThanOrEqual(rows[p.index]!.allowance);
    expect(p.to-p.from).toBe(p.delay);
    const edited=input.stops.map((s,i)=>i===p.index?{...s,start:p.to}:s);
    expect(edited.filter((s,i)=>s!==input.stops[i])).toHaveLength(1);
    expect(p.candidate).toEqual(audit({...input,stops:edited},snapshot));
    expect(p.candidate.costEvidence).toEqual(r.original.costEvidence);
    expect(p.candidate.schedule.evidence).toEqual(r.original.schedule.evidence);
    expect(p.candidate.budget).toEqual(r.original.budget);
    for(const f of p.candidate.findings){
      const prior=r.original.findings.find(old=>old.path===f.path && old.code===f.code);
      expect(prior).toEqual(f);
    }
  }),{numRuns:80,seed:7101});
});

it("keeps both interval endpoints safe for a ranged arrival and fixed last admission",()=>{
  fc.assert(fc.property(fc.integer({min:1,max:12}),fc.integer({min:0,max:8}),
    fc.integer({min:0,max:22}),fc.integer({min:0,max:30}),(late,width,cutoff,limit)=>{
      const {trip,entries,snapshot,permissions}=example();
      entries.set("v0",{fee:supplied(100),hours:{kind:"verified",refs:[],value:{
        closed:false,open:at(0),close:at(800),lastEntry:at(10+cutoff),ticketCutoff:null}}});
      const input={...trip,legs:[{duration:duration(10+late,10+late+width),cost:supplied(0)},trip.legs[1]! ]};
      const r=repair(input,snapshot,[{...permissions[0]!,maxDelay:minutes(limit)}]);
      const expected=Array.from({length:limit},(_,i)=>i+1).filter(d=>
        d>=late+width && Math.max(0,d-cutoff)<=Math.max(0,late-cutoff));
      expect(r.proposal?.delay).toBe(expected[0]);
      expect(r.search.accepted).toBe(expected.length);
      expect(r.search.audited).toBe(limit);
    }),{numRuns:100,seed:7102});
});
