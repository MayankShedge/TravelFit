import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { weekendConnections, weekendMoves, weekendSequenceRequest, type Movement,
  type MultiDayAuditResponse, type WeekendSequenceResponse, type WeekendSequenceRequest } from "@travelfit/contracts";
import { ApiFailure, type createClient } from "./client";
import { estimate, type Estimate } from "./draft";
import { EstimateFields } from "./Fields";
import { bounds, money, searchNote } from "./presentation";
import { Button } from "./ui";
import { estimateReaders, type Errors } from "./validate";
import { validateWeekend, type WeekendDraft } from "./weekendDraft";
import { replayOrder } from "./weekendOrder";
import { place, time } from "./WeekendReport";

type Props={draft:WeekendDraft;original:MultiDayAuditResponse;api:ReturnType<typeof createClient>;
  apply:(draft:WeekendDraft,audit:MultiDayAuditResponse,note:string)=>void};
type Estimates=Record<string,{minutes:Estimate;fare:Estimate}>;
type Preview={input:WeekendSequenceRequest;data:WeekendSequenceResponse};
const titles={proven_optimum:"Best order under your estimates",best_known:"Best checked order so far",
  none_found:"No order confirmed yet",proven_infeasible:"No permitted order meets the constraints"};

export function WeekendSequence({draft,original,api,apply}:Props) {
  const input=useMemo(()=>validateWeekend(draft).request!,[draft]);
  const moves=useMemo(()=>input.stops.length<=8 ? weekendMoves(input) : [],[input]);
  const [permissions,grant]=useState<Movement[]>([]);
  const [quotes,setQuotes]=useState<Estimates>({});
  const [preview,show]=useState<Preview>();
  const [message,say]=useState("");
  const [busy,setBusy]=useState(false);
  const current=useRef<AbortController|null>(null);
  const output=useRef<HTMLDivElement>(null);
  // Unmount on any editor change, mode change or re-audit. Cancel both stages.
  useLayoutEffect(()=>()=>{current.current?.abort();current.current=null;},[]);
  useLayoutEffect(()=>{if(preview) output.current?.focus();},[preview]);
  const required=useMemo(()=>moves.length ? weekendConnections(input,permissions) : [],[input,moves,permissions]);
  if(!moves.length) return <div className="panel"><h3>Reorder within days</h3>
    <p>{draft.stops.length>8?"Reordering supports up to eight visits. Auditing supports ten.":
      "No eligible swaps. Two visits on the same day must be free of overnight journey commitments."}</p></div>;
  const errors:Errors={};
  const {range}=estimateReaders(errors);
  const alternatives=required.flatMap(({from,to,times})=>{
    const k=from+">"+to, q=quotes[k];
    if(!q) return [];
    const duration=range(k+"time",q.minutes,"min"),costPaise=range(k+"cost",q.fare,"₹");
    return duration || costPaise ? [{from,to,duration,costPaise,departures:[times[0],times.at(-1)]}] : [];
  });
  const supplied=alternatives.filter(a=>a.duration && a.costPaise).length;
  const candidate=preview?.data.recommendation;
  const changed=candidate?.schedule.visits.some((v,i)=>v.id!==input.stops[i]!.id);
  function reset() {
    current.current?.abort();current.current=null;
    setBusy(false);show(undefined);say("");
  }
  async function run(ticket?:Preview) {
    if(current.current || (ticket && ticket!==preview)) return;
    const controller=new AbortController();
    current.current=controller;
    setBusy(true);say("");
    try {
      const body=weekendSequenceRequest.parse({itinerary:input,permissions,alternatives});
      if(ticket) {
        if(JSON.stringify(body)!==JSON.stringify(ticket.input)) throw new Error("Stale request");
        const recommendation=ticket.data.recommendation!;
        const {next,request}=replayOrder(draft,body,recommendation);
        const fresh=await api.multiDay(request,controller.signal);
        if(current.current!==controller) return;
        if(JSON.stringify(fresh.data)!==JSON.stringify(recommendation)) throw new Error("Audit changed");
        apply(next,fresh.data,searchNote(ticket.data));
        return;
      }
      const {data}=await api.sequenceWeekend(body,controller.signal);
      if(current.current!==controller) return;
      if(data.recommendation) replayOrder(draft,body,data.recommendation);
      show({input:body,data});
    } catch(error) {
      if(current.current!==controller) return;
      const status=error instanceof ApiFailure ? error.status : undefined;
      say(status===429?"Too many requests. Wait before retrying.":status===413?"Preview too large. Reduce the number of moves.":
        "Couldn’t verify this order. Your itinerary is unchanged. Check estimates and retry.");
    } finally {
      if(current.current===controller) {current.current=null;setBusy(false);}
    }
  }
  function cost(row:MultiDayAuditResponse["budget"]["cumulative"]|MultiDayAuditResponse["budget"]["daily"][number]) {
    return (row.costComplete?"":"Known subtotal ")+bounds(row.knownCostPaise,money);
  }
  return <details className="panel wk-sequence">
    <summary>Reorder within days</summary>
    <p>All visits start locked. Allow moves in both directions for a swap. Visit times, departure slots, stays and overnight journeys stay fixed.</p>
    <p className="hint">We minimize the upper cost estimate, then the latest return. Ties favor the original order. All daily limits apply.</p>
    {input.stops.map(s=><details key={s.id}>
      <summary>{place(draft,s.id)} · {s.start.slice(0,16).replace("T"," ")} · {permissions.some(([id])=>id===s.id)?"Movable":"Locked"}</summary>
      {!moves.some(([id])=>id===s.id) && <p>No other eligible slot that day. Overnight journey endpoints are locked.</p>}
      {moves.filter(([id])=>id===s.id).map(pair=>{
        const target=input.stops.find(v=>v.id===pair[1])!;
        const allowed=permissions.some(([a,b])=>a===pair[0] && b===pair[1]);
        return <label className="roll" key={target.id}><input type="checkbox" checked={allowed} onChange={()=>{
          reset();setQuotes({});
          grant(allowed?permissions.filter(([a,b])=>a!==pair[0] || b!==pair[1]):[...permissions,pair]);
        }}/>Allow {place(draft,s.id)} at {target.start.slice(11,16)}</label>;
      })}
    </details>)}
    <p className="hint">Changing permissions clears alternative estimates. Editing the itinerary clears this preview and permissions.</p>
    {permissions.length>0 && !required.length && <p>Only the original order is possible. Allow a return move to unlock a swap.</p>}
    {!!required.length && <>
      <h3>Alternative journeys</h3>
      <p>{supplied} of {required.length} supplied. Missing or incomplete estimates can limit the comparison.</p>
      <p className="hint">Enter estimates only if they apply throughout the displayed IST window. Existing applicable journeys are reused.</p>
      {required.map(({from,to,times})=>{
        const k=from+">"+to, q=quotes[k] ?? {minutes:estimate(),fare:estimate()};
        const row=alternatives.find(a=>a.from===from && a.to===to);
        const update=(patch:Partial<typeof q>)=>{reset();setQuotes({...quotes,[k]:{...q,...patch}});};
        return <details key={k}><summary>{place(draft,k)} · {!row?"Missing":row.duration && row.costPaise?"Supplied":"Incomplete"}</summary>
          <p>{times[0]!.slice(0,16).replace("T"," ")}{times.length>1 && " – "+times.at(-1)!.slice(0,16).replace("T"," ")} IST</p>
          <div className="wk-grid">
            <EstimateFields label="Alternative travel" prefix={k+"time"} value={q.minutes} unit="min" errors={errors} onChange={minutes=>update({minutes})}/>
            <EstimateFields label="Alternative fare" prefix={k+"cost"} value={q.fare} unit="₹" errors={errors} onChange={fare=>update({fare})}/>
          </div>
        </details>;
      })}
    </>}
    {!preview && <Button disabled={busy || !!Object.keys(errors).length} onClick={()=>run()}>Preview weekend order</Button>}
    {message && <p role="alert">{message}</p>}
    {preview && <div ref={output} tabIndex={-1} className="wk-comparison">
      <h3>{titles[preview.data.status]}</h3>
      <p>{searchNote(preview.data)}</p>
      <p>{preview.data.search.evaluated} of {preview.data.search.eligible} orders examined · {preview.data.search.audits} audited</p>
      {!preview.data.search.complete && <p>Search limit reached. {preview.data.search.unvisited} orders remain unchecked.</p>}
      {preview.data.search.evidenceLimited && <p>Orders missing connections · {preview.data.search.missing}. Audits with unresolved evidence · {preview.data.search.uncertain}.</p>}
      {candidate && <>
        <h3>Original → recommended</h3>
        {input.stops.map((s,i)=><p key={s.id}>{s.start.slice(0,16).replace("T"," ")} · {place(draft,s.id)} → {place(draft,candidate.schedule.visits[i]!.id)}</p>)}
        <details><summary>Compare arrivals and finishes · IST</summary>
          {original.schedule.visits.map((v,i)=><div key={v.id}>
            <strong>{input.stops[i]!.start.slice(0,16).replace("T"," ")} slot</strong>
            <p>Arrival · {bounds(original.schedule.journeys[i]!.arrival,time)} → {bounds(candidate.schedule.journeys[i]!.arrival,time)}</p>
            <p>Finish · {bounds(v.completion,time)} → {bounds(candidate.schedule.visits[i]!.completion,time)}</p>
          </div>)}
        </details>
        {original.budget.daily.map((v,i)=><p key={v.date}>{v.date} · {cost(v)} → {cost(candidate.budget.daily[i]!)}</p>)}
        <p>Trip · {cost(original.budget.cumulative)} → {cost(candidate.budget.cumulative)}</p>
        <p>Return IST · {bounds(original.schedule.returnAt,time)} → {bounds(candidate.schedule.returnAt,time)}</p>
        {changed ? <Button disabled={busy} onClick={()=>run(preview)}>{busy?"Rechecking…":"Accept order and recheck"}</Button>:
          <p>Keep the original order.</p>}
      </>}
      <button className="outline-action" disabled={busy} onClick={reset}>Dismiss preview</button>
    </div>}
  </details>;
}
