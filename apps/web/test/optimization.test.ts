import { expect,it } from "vitest";
import { guestAuditRequest } from "@travelfit/contracts";
import { previewGuestOptimization } from "../../api/src/audits/optimization";
import { auditGuest } from "../../api/src/audits/guest";
import { asOf } from "../../api/test/repair.fixture";
import { add, estimate, guestExample, move } from "../src/draft";
import { editorReducer,start } from "../src/editorState";
import { reconstruct,revised,submission,uncovered,type Options } from "../src/optimizationState";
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
