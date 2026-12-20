import { weekendOrder, weekendSequenceResponse, type WeekendSequenceRequest } from "@travelfit/contracts";
import { sequenceWeekend } from "../../../../packages/engine/src/index.js";
import { auditGuestMultiDay } from "./multi-day.js";
import { fingerprint } from "./revision.js";

const policy={version:"weekend-sequence-1",nodeLimit:512,audit:"multi-day-audit-1"} as const;

export function previewWeekend(input:WeekendSequenceRequest) {
  const {itinerary,permissions,alternatives}=input;
  const canonical={itinerary,permissions:[...permissions].sort(),alternatives:[...alternatives].sort((a,b)=>{
    const x=a.from+">"+a.to, y=b.from+">"+b.to;
    return x<y?-1:x>y?1:0;
  })};
  const revision="weekend-v1:"+fingerprint({policy,input:canonical});
  const {status,search,selected}=sequenceWeekend(itinerary,permissions,alternatives,policy.nodeLimit);
  const recommendation=selected && auditGuestMultiDay(weekendOrder(input,selected));
  return weekendSequenceResponse.parse({version:policy.version,revision,status,search,recommendation});
}
