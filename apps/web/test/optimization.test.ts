import { expect,it } from "vitest";
import { guestAuditRequest } from "@travelfit/contracts";
import { previewGuestOptimization, previewValidatedSequence } from "../../api/src/audits/optimization";
import { auditGuest } from "../../api/src/audits/guest";
import { asOf } from "../../api/test/repair.fixture";
import { add, estimate, guestExample, move, route } from "../src/draft";
import { editorReducer,start } from "../src/editorState";
import { reconstruct,revised,submission,sequenceSubmission,uncovered,type Options } from "../src/optimizationState";
import { validate } from "../src/validate";

function fixture() {
  const draft=guestExample();
  draft.visits[2]!.guest!.name=draft.visits[0]!.guest!.name;
  const trip=guestAuditRequest.parse(validate(draft).request);
  const settings:Options={priorities:{v2:"7"},windows:Object.fromEntries(draft.journeys.map(j=>[j.key,["06:30","19:00"]])),
    shortcuts:[{from:"v1",to:"v3",window:["10:00","10:00"],minutes:estimate("30"),fare:estimate("0")}]};
  const input=submission(trip,draft,settings).request!;
  const result=previewGuestOptimization(input,asOf);
  return {trip,draft,settings,input,result};
}

it("locks all unmarked visits and checks explicit integer priorities and windows",()=>{
  const {trip,draft,settings}=fixture();
  const submit=()=>submission(trip,draft,settings);
  expect(submit().request?.optional).toEqual([{id:"v2",priority:7}]);
  for (const p of ["","0","101","5.2"]) {
    settings.priorities.v2=p;
    expect(submit().request).toBeUndefined();
  }
  settings.priorities={v1:"1",v2:"100",v3:"1",v4:"1"};
  expect(submit().errors.required).toBeTruthy();
  settings.priorities={v2:"100"};
  expect(submit().request).toBeDefined();
  settings.windows={};
  expect(submit().request).toBeUndefined();
});

it("preserves repeat occurrence IDs, selected assumptions, fixed costs and zero shortcut fares",()=>{
  const {draft,input,result}=fixture();
  const original=structuredClone(draft);
  const next=reconstruct(draft,input,result)!;
  expect(next.request.stops).toEqual(input.itinerary.stops.filter(s=>s.id!=="v2"));
  expect(next.request.extrasPaise).toEqual([20000,30000]);
  expect(next.request.legs[1]).toEqual({duration:[30,30],costPaise:[0,0]});
  expect(next.draft.journeys[1]!.confirmed).toEqual({departures:input.alternatives[0]!.departures,source:"alternative"});
  expect(draft).toEqual(original);
  expect(auditGuest(next.request,asOf).response).toEqual(result.recommendation!.audit);
});

it("checks both completion bounds, retained breaks, unknown time and outbound departure independently",()=>{
  const {draft,input,result}=fixture();
  const next=reconstruct(draft,input,result)!;
  const audit=structuredClone(result.recommendation!.audit);
  const check=()=>uncovered(next.draft,next.request,audit);
  expect(check()).toEqual([]);
  const stop=audit.schedule.stops[0]!;
  stop.completion![1]="2026-12-20T10:01+05:30";
  expect(check()).toEqual([2]);
  stop.completion![1]=stop.completion![0];
  next.request.stops[0]!.breakAfter=1;
  expect(check()).toEqual([2]);
  stop.completion=null;
  next.request.depart="2026-12-20T06:29+05:30";
  expect(check()).toEqual([1,2]);
});

it("invalidates changed journey identities and protects stale commits",()=>{
  const {draft,input,result,settings}=fixture();
  const moved=move(draft,1,1);
  const updated=revised(settings,draft,moved);
  expect(updated.priorities).toEqual({v2:"7"});
  expect(updated.shortcuts).toEqual([]);
  expect(Object.keys(updated.windows)).toHaveLength(2);
  expect(()=>reconstruct(moved,input,result)).toThrow();
  const next=reconstruct(draft,input,result)!;
  const audit={phase:"success",mode:"guest",illustrative:true,request:next.request,result:result.recommendation!.audit} as const;
  const current={...start(draft),revision:2,audit};
  expect(editorReducer(current,{type:"optimized",revision:1,draft:next.draft,audit})).toBe(current);
});

it("rejects a mismatched shortcut, source or planned start even with a checked response",()=>{
  const {draft,input,result}=fixture();
  for (const patch of [{source:"original"},{costPaise:[1,1]},{departures:input.originalDepartures[1]}]) {
    const changed=structuredClone(result);
    Object.assign(changed.recommendation!.journeys[1]!,patch);
    expect(()=>reconstruct(draft,input,changed)).toThrow();
  }
  result.recommendation!.audit.schedule.stops[0]!.plannedStart=input.itinerary.depart;
  expect(()=>reconstruct(draft,input,result)).toThrow();
});

it("keeps nine and ten visits auditable while limiting optimization to eight",()=>{
  let {draft,settings}=fixture();
  for (let i=5;i<=10;i++) {
    draft=add(draft);
    draft.visits.at(-1)!.guest!.name="Park";
    draft.visits.at(-1)!.start="17:00";
    settings.windows=Object.fromEntries(draft.journeys.map(j=>[j.key,["06:30","19:00"]]));
    const trip=guestAuditRequest.parse(validate(draft).request);
    expect(submission(trip,draft,settings).request!==undefined).toBe(i<=8);
    expect(auditGuest(trip,asOf).response.schedule.stops).toHaveLength(i);
  }
});

it("replays repeated places with distinct outward, shortcut and return costs through each tie-break",()=>{
  const draft=guestExample();
  draft.visits=draft.visits.slice(0,3);
  draft.visits.forEach((v,i)=>{
    v.guest!.name="Same place";
    v.start=["09:10","09:55","10:40"][i]!;
    v.minutes="10";
    v.rest="0";
    v.guest!.admission=estimate(i?"60":"0");
    v.guest!.limits=structuredClone(draft.visits[0]!.guest!.limits);
  });
  const data=route(draft,draft.visits);
  data.depart="09:00";
  data.budget="100";
  data.extras=estimate("1","3");
  data.journeys.forEach((leg,i)=>{
    leg.minutes=estimate("0");
    leg.fare=estimate(["4","0","0","7"][i]!);
  });
  const trip=guestAuditRequest.parse(validate(data).request);
  const options:Options={priorities:{v2:"1",v3:"1"},
    windows:Object.fromEntries(data.journeys.map(j=>[j.key,["09:00","19:00"]])),
    shortcuts:[
      {from:"v1",to:"v3",window:["09:20","09:20"],minutes:estimate("10"),fare:estimate("0")},
      {from:"v2",to:"@return",window:["10:05","10:05"],minutes:estimate("45"),fare:estimate("7")},
    ]};
  function pick() {
    const input=submission(trip,data,options).request!;
    const result=previewGuestOptimization(input,asOf);
    const next=reconstruct(data,input,result)!;
    const replay=auditGuest(next.request,asOf).response;
    expect(replay).toEqual(result.recommendation!.audit);
    // ₹60 admission + ₹4 outbound + ₹7 return + ₹1–3 fixed extras.
    expect(replay.knownCostPaise).toEqual([7200,7400]);
    return result.recommendation!.selected;
  }
  expect(pick()).toEqual(["v1","v2"]); // Both return at 10:50, earlier occurrence wins.
  options.shortcuts[1]!.minutes=estimate("46");
  expect(pick()).toEqual(["v1","v3"]);
  options.shortcuts[1]!.minutes=estimate("1");
  options.shortcuts[1]!.fare=estimate("7","7.01");
  expect(pick()).toEqual(["v1","v3"]); // One paise outweighs earlier return.
  options.priorities.v2="2";
  options.shortcuts[1]!.fare=estimate("7");
  options.shortcuts[1]!.minutes=estimate("46");
  expect(pick()).toEqual(["v1","v2"]);
});

it("shows single skips first and keeps incomplete drafts out of the submitted request",()=>{
  const {trip,draft,settings}=fixture();
  settings.priorities.v3="2";
  settings.shortcuts=[];
  const coverage=()=>submission(trip,draft,settings);
  expect(coverage().missing.map(m=>[m.from,m.to])).toEqual([["v1","v3"],["v2","v4"],["v1","v4"]]);
  expect(coverage().request?.alternatives).toEqual([]);
  settings.shortcuts.push({from:"v1",to:"v3",minutes:estimate("0","30"),fare:estimate("0"),window:["09:00","10:00"]},
    {from:"v2",to:"v4",minutes:estimate(),fare:estimate(),window:["",""]});
  const pending=coverage();
  expect(pending.request).toBeUndefined();
  expect(pending.missing.map(m=>m.to)).toEqual(["v4"]);
  expect(pending).toMatchObject({incomplete:1,supplied:1});
  expect(pending.byPair.get("v1>v3")).toMatchObject({status:"supplied",duration:[0,30],costPaise:[0,0]});
  settings.shortcuts[1]!.window=["11:00","11:00"];
  expect(coverage().request?.alternatives[1]).toMatchObject({duration:null,costPaise:null});
  expect(coverage().byPair.get("v2>v4")?.status).toBe("incomplete");
  settings.shortcuts[1]!.fare=estimate("3","1");
  expect(coverage().request).toBeUndefined();
  expect(coverage()).toMatchObject({supplied:1,incomplete:1});
});

it("recomputes shortcut direction by occurrence after a route change",()=>{
  const {draft,settings}=fixture();
  const next=move(draft,1,1);
  const options=revised(settings,draft,next);
  const trip=guestAuditRequest.parse(validate(next).request);
  expect(submission(trip,next,options).byPair.size).toBe(0);
  options.windows=Object.fromEntries(next.journeys.map(j=>[j.key,["06:30","19:00"]]));
  const result=submission(trip,next,options);
  expect(result.missing).toEqual([{from:"v3",to:"v4",skippedCount:1,status:"missing"}]);
  expect(result.byPair.has("v1>v3")).toBe(false);
});

it("rejects a checked sequence after movement permission is revoked",()=>{
  const draft=guestExample();
  draft.visits[1]!.guest!.limits.ticketCutoff={mode:"none",time:""};
  const trip=guestAuditRequest.parse(validate(draft).request);
  const window:[string,string]=["06:30","19:00"];
  const options:Options={priorities:{},windows:Object.fromEntries(draft.journeys.map(j=>[j.key,window])),
    shortcuts:[["@origin","v2"],["v2","v1"],["v1","v3"]].map(([from,to])=>({
      from:from!,to:to!,minutes:estimate("0"),fare:estimate("0"),window,
    }))};
  const input=sequenceSubmission(trip,draft,options,[["v1","v2"],["v2","v1"]]).request!;
  const result=previewValidatedSequence(structuredClone(input),asOf);
  expect(reconstruct(draft,input,result)?.request.stops.map(s=>s.id)).toEqual(["v2","v1","v3","v4"]);
  expect(()=>reconstruct(draft,{...input,permissions:[]},result)).toThrow("Unauthorized movement");
});

it("excludes an expired outbound quote and dependent windows without losing independent conflicts",()=>{
  const {draft,input,result}=fixture();
  const next=reconstruct(draft,input,result)!.draft;
  next.depart="06:20";
  next.budget="1100";
  const check=()=>auditGuest(guestAuditRequest.parse(validate(next).request),asOf).response;
  const report=check();
  expect({cost:report.knownCostPaise,verdict:report.verdict}).toEqual({cost:[25000,35000],verdict:"needs_confirmation"});
  expect(report.costComplete).toBe(false);
  expect(report.returnAt).toBeNull();
  expect(report.schedule.stops.every(s=>s.arrival===null)).toBe(true);
  expect(next.journeys[0]!.fare).toEqual(estimate("400"));
  expect(next.journeys[0]!.confirmed!.departures[0]).toContain("06:30");
  next.budget="49";
  next.visits[0]!.guest!.closure="closed";
  const conflict=check();
  expect(conflict.budget.verdict).toBe("conflict");
  expect(conflict.schedule.verdict).toBe("conflict");
  expect(conflict.findings.some(f=>f.code==="CLOSED")).toBe(true);
});

it("checks both time bounds and excludes the first unsupported shortcut and later quotes",()=>{
  const {draft,input,result}=fixture();
  const next=reconstruct(draft,input,result)!.draft;
  next.depart="06:31"; // Arrival 08:31–09:01, shortcut departure 10:00–10:01.
  const trip=guestAuditRequest.parse(validate(next).request);
  expect(trip.legs[0]).toEqual(input.itinerary.legs[0]);
  expect(trip.legs.slice(1)).toEqual(Array(3).fill({duration:null,costPaise:null}));
  expect(next.journeys[1]!.fare).toEqual(estimate("0"));
});

it("waits for opening and the break, and never confirms through an unknown visit duration",()=>{
  const {draft,input,result}=fixture();
  const next=reconstruct(draft,input,result)!.draft;
  const stop=next.visits[0]!;
  stop.guest!.limits.open.time="09:05";
  stop.rest="5";
  const check=()=>guestAuditRequest.parse(validate(next).request);
  const confirmation=validate(next).reconfirm!;
  expect(confirmation).toEqual({index:1,departures:Array(2).fill("2026-12-20T10:10+05:30")});
  expect(check().legs[1]!.costPaise).toBeNull();
  next.journeys[1]!.confirmed!.departures=confirmation.departures;
  expect(check().legs[1]!.costPaise).toEqual([0,0]);
  stop.guest!.durationKnown=false;
  expect(validate(next).reconfirm).toBeUndefined();
  expect(check().legs[1]).toEqual({duration:null,costPaise:null});
  expect(check().legs[0]).toEqual(input.itinerary.legs[0]);
});
