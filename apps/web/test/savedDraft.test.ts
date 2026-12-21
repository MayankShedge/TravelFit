import { expect,it } from "vitest";
import { isSynthetic, type CatalogueResponse, type ReferenceResponse, type TripInputs } from "@travelfit/contracts";
import { example } from "../../../packages/contracts/test/example";
import { gateway } from "../../api/src/references/south-mumbai-v1";
import { add,blank,demo,estimate,guestExample,singleValue } from "../src/draft";
import { start } from "../src/editorState";
import { validate } from "../src/validate";
import { addStop,resize,validateWeekend,weekendExample } from "../src/weekendDraft";
import { restoreTrip,saveDay,saveWeekend } from "../src/savedDraft";

const wire=(data:TripInputs):TripInputs=>JSON.parse(JSON.stringify(data));

it("restores explicit zero, blanks, dormant ranges and stable occurrence identities into an idle editor",()=>{
  const d=guestExample();
  d.extras=singleValue(estimate("10","25"),"0.00");
  d.journeys[1]!.fare=estimate();
  const dirty={...d,audit:{verdict:"pass"},preview:{},permissions:["v2"],revision:4};
  const data=wire(saveDay(dirty));
  expect(isSynthetic(data)).toBe(true);
  expect(data).toEqual(saveDay(d));
  const r=restoreTrip(data);
  if (r.status!=="single_day") throw Error("Expected day");
  expect(start(r.draft)).toMatchObject({audit:{phase:"idle"},revision:0,checked:false});
  expect(validate(r.draft)).toEqual(validate(d));
  expect(r.draft.extras).toEqual({mode:"exact",low:"0.00",high:"25"});
  expect(validate(r.draft).request!.legs[1]!.costPaise).toBeNull();
  expect(saveDay(r.draft)).toEqual(data);
  expect(restoreTrip(wire(saveDay(add(blank(null)))))).toMatchObject({status:"single_day",requiresAudit:true});
});

it("F01 retains expired and cleared quotes but excludes unsupported and dependent evidence on re-audit",()=>{
  const d=guestExample();
  d.checkWindows=true;
  d.depart="06:20";
  for(const j of d.journeys) j.confirmed={source:"alternative",departures:["2026-12-20T06:30+05:30","2026-12-20T19:00+05:30"]};
  for(const clear of [false,true]){
    if(clear) delete d.journeys[0]!.confirmed;
    const r=restoreTrip(wire(saveDay(d)));
    if(r.status!=="single_day") throw Error("Expected day");
    expect(r.draft.journeys).toEqual(d.journeys);
    const audit=validate(r.draft);
    expect(audit.reconfirm?.index).toBe(0);
    expect(audit.request!.legs.every(l=>l.duration===null && l.costPaise===null)).toBe(true);
  }
});

it("F02 and F03 preserve pending dates and cleared windows without restoring old movement permission or results",()=>{
  const d=weekendExample();
  d.datePending=true;
  d.legs[0]!.window="unknown";
  d.days[1]!.budget="0";
  const previous={...d,permissions:[["v1","v3"]],alternatives:[{}],report:{},preview:{}};
  const r=restoreTrip(wire(saveWeekend(previous)));
  if(r.status!=="multi_day") throw Error("Expected weekend");
  expect(r.requiresAudit).toBe(true);
  expect(r.draft).toEqual(d);
  expect(validateWeekend(r.draft).request).toBeUndefined();
  const plan=validateWeekend({...r.draft,datePending:false}).request!;
  expect(plan.legs[0]).toMatchObject({departures:null,costPaise:null,duration:null});
  expect(plan.overnights).toEqual([{kind:"journey",from:"v1",to:"v2"}]);
  expect(plan.days[1]!.capPaise).toBe(0);
});

it("retains the third date, stay, incomplete visits and a midnight-spanning departure window",()=>{
  const d=addStop(resize(weekendExample(),3),2);
  Object.assign(d.legs[1]!,{window:"range",low:"23:00",high:"00:30",next:true});
  Object.assign(d.nights[1]!,{kind:"stay",start:"22:00",end:"06:00",cost:estimate("0","20")});
  expect(restoreTrip(wire(saveWeekend(d)))).toEqual({status:"multi_day",requiresAudit:true,draft:d});
});

it("cannot revive an unavailable or changed release or entrance from cached catalogue data",()=>{
  const catalogue:CatalogueResponse={version:example.version,dataset:"synthetic",
    items:example.stops.map(({id})=>({id,name:id,entrance:"Gate",entranceId:id+"_gate",coordinates:null,
      destination:{name:"Demo",id:"demo"},zone:"Asia/Kolkata",
      evidence:{fee:"recorded",hours:"recorded",visitDuration:"recorded"}}))};
  const d=demo(catalogue)!;
  const data=wire(saveDay(d));
  expect(isSynthetic(data)).toBe(true);
  expect(JSON.stringify(data)).not.toContain("evidence");
  expect(restoreTrip(data).status).toBe("unavailable");
  expect(restoreTrip(data,{catalogue:{...catalogue,version:"new"}}).status).toBe("changed");
  const r=restoreTrip(data,{catalogue});
  if (r.status!=="single_day") throw Error("Expected day");
  expect(validate(r.draft)).toEqual(validate(d));
  catalogue.items[0]!.entranceId="other_gate";
  expect(restoreTrip(data,{catalogue}).status).toBe("changed");
  catalogue.items=[];
  expect(restoreTrip(data,{catalogue}).status).toBe("unavailable");
});

it("uses a current landmark revision and never treats saved coordinates as evidence",()=>{
  const data=wire(saveDay(add(blank(null),gateway)));
  expect(JSON.stringify(data)).not.toContain("longitude");
  expect(restoreTrip(data).status).toBe("unavailable");
  const references:ReferenceResponse={version:"south-mumbai-v1",
    items:[{...gateway,nearby:{id:"csmvs",name:"Museum",straightLineMetres:1}}]};
  const r=restoreTrip(data,{references});
  if(r.status!=="single_day") throw Error("Expected day");
  expect(saveDay(r.draft)).toEqual(data);
  references.items[0]!.revision="1";
  expect(restoreTrip(data,{references}).status).toBe("changed");
});
