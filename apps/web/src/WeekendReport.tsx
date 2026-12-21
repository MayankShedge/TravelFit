import { Export, heading, hoursText, issue, spending } from "./Export";
import type { MultiDayAuditResponse, MultiDayItinerary } from "@travelfit/contracts";
import { bounds, money, verdicts } from "./presentation";
import { dateAt, type WeekendDraft } from "./weekendDraft";
import { Status } from "./ui";

export function place(d:WeekendDraft,key:string):string {
  if(key.includes(">")) return key.split(">").map(id=>place(d,id)).join(" → ");
  if(key==="@origin") return "Origin";
  if(key==="@return") return "Return";
  if(key==="trip") return "Whole trip";
  if(key.startsWith("extras:")) return "Additional expenses · "+key.slice(7);
  if(key.startsWith("day:")) return "Budget · "+key.slice(4);
  if(key.startsWith("night:")) return "Night · "+key.slice(6);
  if(key.startsWith("stay:") || key.startsWith("night")) return "Night "+(Number(key.at(-1))+1);
  const i=d.stops.findIndex(s=>s.id===key);
  const name=d.stops[i]?.guest.name;
  return "Visit "+(i+1)+(name?" · "+name:"");
}

type Finding=MultiDayAuditResponse["findings"][number];
function target(d:WeekendDraft,{path,code}:Finding) {
  const day=d.days.findIndex((_,i)=>path.endsWith(dateAt(d.date,i)));
  if(path.startsWith("extras:")) return "extra"+day;
  if(path.startsWith("night:")) return "night"+day;
  if(path.startsWith("day:")) return "day"+day;
  if(path.startsWith("stay:")) return path.slice(5)+"start";
  if(path.startsWith("night")) return path+"cost";
  if(path==="trip") return "budget";
  if(path==="@return") return "deadline";
  if(path.includes(">")) return path+(code==="DEPARTURE_WINDOW"?"window":code==="TRAVEL_UNKNOWN"?"minutes":
    code==="COST_UNRESOLVED"?"fare":"depart");
  return path+(code==="COST_UNRESOLVED"?"fee":code==="VISIT_UNKNOWN"?"duration":
    code==="LATE_ARRIVAL" || code==="ACCOUNTING_DATE"?"start":"closed");
}

// Format projected epoch minutes even when a late return exceeds the selected dates.
export const time=(minute:number)=>new Date((minute+330)*60000).toISOString().replace("T"," ").split(".")[0]!.slice(0,-3);

type Props={draft:WeekendDraft;result:MultiDayAuditResponse;input:MultiDayItinerary;
  focus:(key:string)=>void;optimization:string|undefined};

function weekendLines({draft:d,result:r,input}:Props) {
  const {schedule,budget}=r;
  const stamp=(v:string)=>v.slice(0,16).replace("T"," ");
  return [
    ...heading(d.date+" to "+budget.daily.at(-1)!.date,d.synthetic,r.verdict),
    "\nBudget",
    ...[budget.cumulative,...budget.daily].map(row=>(row.date ?? "Whole trip")+" · "+spending(row)+" · "+verdicts[row.verdict].title),
    ...budget.charges.map(c=>(c.date ?? "Date unresolved")+" · "+place(d,c.path)+" · "+bounds(c.supportedPaise,money)),
    "Each supported charge counts once for the trip. Daily totals exclude charges with unresolved dates.",
    "\nSchedule · "+verdicts[schedule.verdict].title,
    ...schedule.journeys.flatMap((j,i)=>{
      const visit=schedule.visits[i], stop=input.stops[i], leg=input.legs[i]!;
      return [
        place(d,j.from+">"+j.to)+" · Planned departure "+stamp(leg.depart),
        "Depart "+bounds(j.departure,time)+" · Arrive "+bounds(j.arrival,time),
        "Quote window · "+(leg.departures?.map(stamp).join(" – ") ?? "Unknown"),
        ...(visit && stop?["Planned start "+stamp(stop.start)+" · Start "+bounds(visit.start,time)+
          " · Finish "+bounds(visit.completion,time)+" · Break "+stop.breakAfter+" min",
          hoursText(stop.hours,stop.start.slice(0,10))]:[]),
      ];
    }),
    "Projected return "+bounds(schedule.returnAt,time)+" · Deadline "+time(schedule.deadline),
    "\nOvernight arrangements",
    ...r.overnights.map((n,i)=>budget.daily[i]!.date+" · "+(!n?"Unknown":n.kind==="journey"?
      place(d,n.from+">"+n.to)+" · No separate overnight fare":"Stay "+stamp(n.start)+" → "+stamp(n.end))),
    "\nFindings",
    ...r.findings.map(f=>issue(f.code,f.status,(f.date?f.date+" · ":"")+place(d,f.path))),
    r.findings.length?"":"No unresolved checks or conflicts.",
  ];
}

export function WeekendReport(props:Props) {
  const {draft:d,result:r,focus}=props;
  const summary=verdicts[r.verdict];
  const {schedule,budget}=r;
  function total(row:typeof budget.daily[number] | typeof budget.cumulative) {
    const verdict=verdicts[row.verdict];
    return <div key={row.date ?? "trip"}>
      <h3>{row.date ?? "Whole trip"}</h3>
      <Status tone={verdict.tone}>{verdict.short}</Status>
      <p>{row.costComplete?"Total":"Known subtotal"} {bounds(row.knownCostPaise,money)}</p>
      <p>Budget {row.capPaise===null?"unknown":money(row.capPaise)}</p>
      {row.unassigned.map(key=><p key={key} className="hint">Unassigned · {place(d,key)}</p>)}
    </div>;
  }
  return <section className="feedback wk-report" aria-label="Multi-day audit">
    <h2>{summary.title}</h2><p>{summary.note}</p>
    <p>Projected return · {bounds(schedule.returnAt,time)} IST<br/>Deadline · {time(schedule.deadline)} IST</p>
    <div className="wk-totals">{total(budget.cumulative)}{budget.daily.map(total)}</div>
    {budget.charges.some(c=>!c.date) && <p className="example-note">Some charges have no confirmed date.
      Supported amounts count once in the whole trip. Daily subtotals exclude unassigned charges. Don’t add them together to estimate the trip total.</p>}
    {!budget.cumulative.costComplete && <p className="hint">Unknown prices or overnight arrangements leave the subtotal incomplete.</p>}
    {d.synthetic && <p>Synthetic example · Fictional inputs, possibly edited.</p>}
    <p className="hint">Totals include all submitted costs. Known subtotals exclude unresolved amounts and may rise.</p>
    <Export lines={weekendLines(props)} search={props.optimization}/>
    <h3>Overnight arrangements</h3>
    {r.overnights.map((n,i)=><p key={i}>{dateAt(d.date,i)} · {!n?"Unknown":n.kind==="journey"?
      place(d,n.from+">"+n.to)+" · No separate overnight fare":
      "Stay "+n.start.slice(11,16)+" → "+n.end.slice(0,16).replace("T"," ")}</p>)}
    {r.findings.length>0 && <><h3>Review findings</h3>
      <ul>{r.findings.map((f,i)=><li key={i}>
        <strong className={f.status==="conflict"?"conflict":"uncertain"}>{f.status==="conflict"?"Conflict":"Check"}</strong>
        {" · "}{f.date && f.date+" · "}{place(d,f.path)} — {f.reason.replace(/(\d+) paise/g,(_,amount:string)=>money(Number(amount)))}
        <button className="wk-link" onClick={()=>focus(target(d,f))}>Review {place(d,f.path)}</button>
      </li>)}</ul></>}
    <details><summary>Schedule projections · IST</summary>
      {schedule.journeys.map((j,i)=>{
        const visit=schedule.visits[i];
        return <div key={j.from}>
          <strong>{place(d,j.from+">"+j.to)}</strong>
          <p>Depart {bounds(j.departure,time)} · Arrive {bounds(j.arrival,time)}</p>
          {visit && <p>Visit {i+1} · Start {bounds(visit.start,time)} · Finish {bounds(visit.completion,time)}</p>}
        </div>;
      })}
    </details>
    <details><summary>Expense details</summary>
      {budget.charges.map(c=><p key={c.path}>{place(d,c.path)} · {c.date ?? "Date unresolved"} · {bounds(c.supportedPaise,money)}
        {!c.supportedPaise && c.quotedPaise && " (excluded quote "+bounds(c.quotedPaise,money)+")"}</p>)}
    </details>
  </section>;
}
