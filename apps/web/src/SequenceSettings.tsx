import type { GuestAuditRequest, GuestAuditResponse, Movement } from "@travelfit/contracts";
import { clock, money } from "./presentation";

export function SequenceSettings({trip,permissions,onChange,name,canMove}:{
  trip:GuestAuditRequest; permissions:Movement[]; onChange:(next:Movement[])=>void;
  name:(id:string)=>string; canMove:boolean;
}) {
  return <>
    <h3>Which visits can move?</h3>
    <p>All visits stay. Start times stay fixed. Open each visit to allow other slots.
      To swap two visits, allow each to take the other’s slot. Clear all its choices to lock a visit.</p>
    <div className="opt-visits">{trip.stops.map(({id,start})=>{
      const grants=permissions.filter(([key])=>key===id);
      return <details className="movement" key={id}>
        <summary>{name(id)} · {clock(start,trip.date)} · {grants.length ? grants.length+" allowed" : "Locked"}</summary>
        {trip.stops.filter(s=>s.id!==id).map(slot=>{
          const checked=grants.some(([,to])=>to===slot.id);
          return <label key={slot.id}>
            <input type="checkbox" checked={checked} aria-label={name(id)+" may take slot "+name(slot.id)}
              onChange={()=>onChange(checked ? permissions.filter(([key,to])=>key!==id || to!==slot.id)
                : [...permissions,[id,slot.id]])}/>
            {clock(slot.start,trip.date)} · {name(slot.id)}
          </label>;
        })}
      </details>;
    })}</div>
    <p role="status" className="hint">{canMove ? "Other orders are allowed. Check the new journeys below."
      : "Only the current order is allowed. Each slot needs a permitted occupant."}</p>
  </>;
}

export function SequenceDifference({before,after}:{before:GuestAuditResponse;
  after:GuestAuditResponse}) {
  const cost=after.knownCostPaise[1]-before.knownCostPaise[1];
  const time=before.returnAt && after.returnAt ? (Date.parse(after.returnAt[1])-Date.parse(before.returnAt[1]))/60000 : null;
  return <p>Maximum expense · {!before.costComplete ? "Original cost incomplete" : cost===0 ? "Unchanged" :
    money(Math.abs(cost))+(cost<0?" less":" more")}<br/>
    Latest return · {time===null ? "Original return unknown" : time===0 ? "Unchanged" :
      Math.abs(time)+(time<0?" min earlier":" min later")}</p>;
}
