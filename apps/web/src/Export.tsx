import { useLayoutEffect } from "react";
import { labels, money, bounds, operatingValues, restrictions, verdicts } from "./presentation";

export function spending(row:{costComplete:boolean;knownCostPaise:[number,number]|null;capPaise:number|null}) {
  return (row.costComplete?"Complete estimate":"Known subtotal")+" "+bounds(row.knownCostPaise,money)+
    " · Budget "+(row.capPaise===null?"unknown":money(row.capPaise));
}

export function hoursText(hours:Parameters<typeof operatingValues>[0],date:string) {
  const values=operatingValues(hours,date);
  return (Object.keys(values) as (keyof typeof restrictions)[])
    .map(key=>restrictions[key]+" · "+values[key]).join(" / ");
}

export function heading(dates:string,synthetic:boolean,verdict:keyof typeof verdicts) {
  return ["TravelFit · Trip audit · "+dates+" · IST",
    synthetic?"Synthetic example · Fictional inputs, possibly edited.":"",
    verdicts[verdict].title+" — "+verdicts[verdict].note,
    "Based on submitted assumptions. Verify times, restrictions and prices before travel.",
    "Unknown amounts are excluded from known subtotals. They may increase spending."];
}

// The print tree contains only the same allowlisted text as the download.
// Mount it for native printing too, and discard it on revision or mode changes.
export function Export({lines,search}:{lines:string[];search:string|undefined}) {
  const text=[...lines,search?"Accepted optimization · "+search:"",
    "Only this audited itinerary is included. Unaccepted previews are excluded."]
    .filter(Boolean).join("\n");
  useLayoutEffect(()=>{
    const page=document.createElement("pre");
    page.className="print-audit";
    page.textContent=text;
    const prepare=()=>document.body.append(page);
    const clear=()=>page.remove();
    window.addEventListener("beforeprint",prepare);
    window.addEventListener("afterprint",clear);
    return ()=>{
      window.removeEventListener("beforeprint",prepare);
      window.removeEventListener("afterprint",clear);
      clear();
    };
  },[text]);

  function download() {
    const link=document.createElement("a");
    const url=URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"}));
    link.href=url;
    link.download="TravelFit-audit.txt";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className="audit-export">
    {search && <p>Accepted optimization · {search}</p>}
    <p className="hint">Save this audit with its assumptions. Unaccepted changes are excluded.</p>
    <div className="actions">
      <button type="button" className="outline-action" onClick={()=>window.print()}>Print / Save as PDF</button>
      <button type="button" className="outline-action" onClick={download}>Download text report</button>
    </div>
  </div>;
}

const extraLabels:Record<string,string>={
  CAP_UNKNOWN:"Budget missing", ACCOUNTING_DATE:"Expense date unresolved",
  STAY_LATE:"Late arrival for stay", STAY_AFTER_RETURN:"Stay after return departure",
  NIGHT_UNKNOWN:"Overnight arrangement unknown", NIGHT_CROSSING:"Journey covering midnight",
  DEPARTURE_LATE:"Readiness for departure", DEPARTURE_WINDOW:"Travel time and fare outside confirmed coverage",
  TRAVEL_UNKNOWN:"Journey duration unknown", VISIT_UNKNOWN:"Visit duration unknown",
  HOURS_UNKNOWN:"Opening restrictions incomplete", HOURS_DATE:"Operating date needs review",
};

export function issue(code:string,status:"conflict"|"unknown"|"advisory",subject:string) {
  const label=Object.hasOwn(labels,code)?labels[code]:Object.hasOwn(extraLabels,code)?extraLabels[code]:"Review this check";
  const prefix={conflict:"Confirmed conflict",unknown:"Needs confirmation",advisory:"Assumption"};
  return prefix[status]+" · "+subject+" · "+label;
}
