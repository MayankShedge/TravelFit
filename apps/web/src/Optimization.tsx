import { useLayoutEffect, useRef, useState } from "react";
import { SequenceSettings, SequenceDifference } from "./SequenceSettings";
import { sequenceConnections, type Movement, type GuestSequenceRequest, type GuestSequenceResponse } from "@travelfit/contracts";
import type { GuestAuditResponse, GuestOptimizationRequest, GuestOptimizationResponse } from "@travelfit/contracts";
import { ApiFailure, type createClient } from "./client";
import { estimate } from "./draft";
import type { EditorState } from "./editorState";
import { EstimateFields, Field } from "./Fields";
import { pairKey, points, reconstruct, relevant, submission, sequenceSubmission, uncovered,
  type Pair, type Options, type Window } from "./optimizationState";
import { bounds, clock, labels, money, searchNote } from "./presentation";
import { Button, Icon } from "./ui";
import "./optimization.css";

type Props=Pick<EditorState,"draft"|"revision"> & {
  api:ReturnType<typeof createClient>;
  audit:Extract<EditorState["audit"],{mode:"guest"}>;
  options:Options;
  change:(options:Options)=>void;
  commit:(candidate:NonNullable<ReturnType<typeof reconstruct>>,audit:GuestAuditResponse,note:string)=>void;
};
type Preview={result:GuestOptimizationResponse|GuestSequenceResponse; body:string; revision:number; generation:number};
const blank:Window=["",""];
const valid=([lo,hi]:Window)=>!!lo && !!hi && lo<=hi;

function WindowFields({value,onChange,name}:{value:Window;onChange:(w:Window)=>void;name:string}) {
  return <div className="window-fields">
    <Field label={name+" from"} type="time" value={value[0]} onChange={lo=>onChange([lo,value[1]])} error={undefined}/>
    <Field label={name+" until"} type="time" value={value[1]} onChange={hi=>onChange([value[0],hi])}
      error={value[0] && value[1] && !valid(value) ? "Choose the same time or later." : undefined}/>
  </div>;
}

const titles={
  proven_optimum:"Best match for your priorities",
  best_known:"A checked option · Other choices remain uncertain",
  none_found:"No option confirmed yet",
  proven_infeasible:"No selection meets your requirements",
};
function failure(error:unknown) {
  if (error instanceof ApiFailure && error.status===429) return "Too many requests. "+
    (error.retryAfter && /^\d+$/.test(error.retryAfter) ? "Wait "+error.retryAfter+" seconds before trying again." : "Try again later.");
  return "We couldn’t verify this trip. Check your details and try again.";
}

export function Optimization({api,audit,draft,revision,options:selection,change,commit}:Props) {
  const {request:trip,result:original}=audit;
  const [sequencing,setSequencing]=useState(false);
  const [permissions,setPermissions]=useState<Movement[]>([]);
  const [connections,setConnections]=useState<Options["shortcuts"]>([]);
  const options=sequencing ? {priorities:{},windows:selection.windows,shortcuts:connections} : selection;
  const [shared,setShared]=useState<Window>(blank);
  const [preview,setPreview]=useState<Preview>();
  const [busy,setBusy]=useState<"preview"|"audit">();
  const [error,setError]=useState("");
  const [checked,setChecked]=useState(false);
  const active=useRef<AbortController|null>(null);
  const generation=useRef(0);
  const feedback=useRef<HTMLDivElement>(null);
  const settings=useRef<HTMLDivElement>(null);
  function cancel() {
    generation.current++;
    active.current?.abort();
    active.current=null;
  }
  useLayoutEffect(()=>cancel,[]);
  useLayoutEffect(()=>{
    if (error || preview) {
      feedback.current?.focus({preventScroll:true});
      feedback.current?.scrollIntoView({block:"start"});
    }
  },[error,preview]);
  if (trip.stops.length>8) return <p className="hint">Optimization supports up to 8 visits. Your audit includes all {trip.stops.length}.</p>;

  const path=points(trip);
  const name=(id:string)=>{
    if (id==="@origin") return "Origin";
    if (id==="@return") return "Return";
    const index=path.indexOf(id);
    return index>0 ? index+". "+trip.stops[index-1]!.name : "Unknown stop";
  };
  const pair=({from,to}:Pair)=>name(from)+" → "+name(to);
  const {priorities,windows,shortcuts}=options;
  const {errors,request,missing,byPair,supplied,incomplete}=sequencing
    ? sequenceSubmission(trip,draft,options,permissions) : submission(trip,draft,options);
  const alternative=sequencing ? "journey" : "shortcut";
  const heading=sequencing ? "Journey estimate" : "Shortcut";
  const confirmed=draft.journeys.filter(j=>valid(windows[j.key]??blank)).length;
  function invalidate() {
    cancel();
    setBusy(undefined);
    setPreview(undefined);
    setError("");
  }
  function edit(next:Options) {
    invalidate();
    if (sequencing) {
      setConnections(next.shortcuts);
      change({...selection,windows:next.windows});
    } else change(next);
  }
  function prioritize(id:string,value:string|undefined) {
    const next={...priorities};
    if (value===undefined) delete next[id]; else next[id]=value;
    const allowed=(p:Pair)=>relevant(path,next,p);
    edit({...options,priorities:next,shortcuts:shortcuts.filter(allowed)});
  }
  function dismiss() {
    invalidate();
    requestAnimationFrame(()=>settings.current?.focus());
  }
  async function run(input:GuestOptimizationRequest|GuestSequenceRequest, ticket?:Preview) {
    if (active.current) return;
    const body=JSON.stringify(input);
    if (ticket && (ticket.revision!==revision || ticket.generation!==generation.current ||
      ticket.body!==body || ticket!==preview)) return;
    const controller=new AbortController();
    const {signal}=controller;
    active.current=controller;
    const serial=++generation.current;
    setBusy(ticket?"audit":"preview");
    setError("");
    setPreview(undefined);
    try {
      if (!ticket) {
        const {data}="permissions" in input ? await api.sequence(input,signal) : await api.optimize(input,signal);
        if (signal.aborted || generation.current!==serial) return;
        if (data.encounteredMissing.some(edge=>sequencing ? !byPair.has(pairKey(edge)) : !relevant(path,priorities,edge))) throw Error();
        const proposed=reconstruct(draft,input,data);
        if (proposed && uncovered(proposed.draft,proposed.request,data.recommendation!.audit).length) {
          setError("Reconfirm the journey windows. The proposed departure times are not fully covered.");
          return;
        }
        setPreview({body,result:data,revision,generation:serial});
        return;
      }
      // Stage changes locally. Only a current, checked replay may replace the editor state.
      const candidate=reconstruct(draft,input,ticket.result);
      if (!candidate) throw Error();
      const {data}=await api.guest(candidate.request,signal);
      if (signal.aborted || generation.current!==serial) return;
      const outside=uncovered(candidate.draft,candidate.request,data);
      if (outside.length) {
        setError("Reconfirm departure windows for "+outside.map(i=>pair(ticket.result.recommendation!.journeys[i-1]!)).join(", ")+
          ". The fresh check could not place every departure inside your intervals. Review the times and preview again.");
        return;
      }
      const prior=ticket.result.recommendation!.audit;
      if (data.verdict!=="meets_checked" || JSON.stringify({...data,asOf:prior.asOf})!==JSON.stringify(prior)) {
        setError("The fresh audit differs from this suggestion. Review your assumptions and preview again.");
        return;
      }
      commit(candidate,data,searchNote(ticket.result));
    } catch (cause) {
      if (!signal.aborted) setError(failure(cause));
    } finally {
      if (active.current===controller) { active.current=null; setBusy(undefined); }
    }
  }

  const commonWindow=windows[draft.journeys[0]!.key];
  const uniform=commonWindow && draft.journeys.every(j=>windows[j.key]?.join()===commonWindow.join());
  const result=preview?.result;
  const r=result?.recommendation;
  const conflicts=[...new Set(original.findings.filter(f=>f.status==="conflict").map(f=>labels[f.code]??f.reason))];
  const time=(t:string)=>clock(t,trip.date);
  function addShortcut({from,to}:Pair) {
    edit({...options,shortcuts:[...shortcuts,{from,to,minutes:estimate(),fare:estimate(),window:blank}]});
    requestAnimationFrame(()=>settings.current?.querySelector<HTMLInputElement>(
      '[data-field="alt'+shortcuts.length+'.time"]')?.focus());
  }
  function suggestions(rows:Pair[]) {
    const row=(g:Pair)=><div key={pairKey(g)} className="opt-leg">
      <div><strong>{pair(g)}</strong><p className="hint">Missing estimate</p></div>
      <button type="button" className="outline-action" aria-label={"Add "+alternative+" "+pair(g)}
        onClick={()=>addShortcut(g)}>Add {alternative}</button>
    </div>;
    return <>
      {rows.slice(0,3).map(row)}
      {rows.length>3 && <details><summary>More missing {alternative}s ({rows.length-3})</summary>
        {rows.slice(3).map(row)}
      </details>}
    </>;
  }
  return <details className="optimizer report-block" onKeyDown={e=>{
    if (e.key==="Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
  }} onToggle={e=>{if (!e.currentTarget.open) invalidate();}}>
    {/* Native toggle events can be coalesced across a rapid close and reopen. */}
    <summary onClick={event=>{
      if (event.currentTarget.closest("details")?.open) invalidate();
    }}><span><Icon name="filter"/>Optimize my trip</span></summary>
    <div className="opt-body">
      {!preview && !busy && <div ref={settings} tabIndex={-1} className="opt-settings">
        {trip.stops.length>1 && <div className="opt-modes" role="group" aria-label="Optimization mode">
          {["Select visits","Reorder visits"].map((label,i)=><button key={label} type="button" className="outline-action"
            aria-pressed={sequencing===(i===1)} onClick={()=>{invalidate();setChecked(false);setSequencing(i===1);}}>{label}</button>)}
        </div>}
        {sequencing ? <SequenceSettings trip={trip} name={name} permissions={permissions} canMove={byPair.size>0}
          onChange={next=>{
            const allowed=new Set(sequenceConnections(trip.stops.map(s=>s.id),next).map(pairKey));
            edit({...options,shortcuts:shortcuts.filter(s=>allowed.has(pairKey(s)))});
            setPermissions(next);
          }}/> : <>
        <h3>Which visits matter most?</h3>
        <p>Mandatory visits stay in your trip. Optional visits can be left out. Give each optional visit 1–100 points. We aim to keep the highest total.</p>
        <div className="opt-visits">{trip.stops.map(({id,start})=>{
          const optional=priorities[id]!==undefined;
          return <div className="opt-row" key={id}>
            <div><strong>{name(id)}</strong><p className="hint">{time(start)}</p></div>
            <select aria-label={"Preference for "+name(id)} value={optional?"optional":"mandatory"}
              onChange={e=>prioritize(id,e.target.value==="optional"?"":undefined)}>
              <option value="mandatory">Mandatory</option><option value="optional">Optional</option>
            </select>
            {optional && <label>Priority<input aria-label={"Priority for "+name(id)} type="number" min="1" max="100"
              required aria-invalid={!!(checked && errors[id])}
              aria-describedby={checked && errors[id] ? "priority-error-"+id : undefined}
              value={priorities[id]} onChange={e=>prioritize(id,e.target.value)}/>
              {checked && errors[id] && <small id={"priority-error-"+id}>{errors[id]}</small>}</label>}
          </div>;
        })}</div>
        {errors.required && <p role="alert" className="conflict">{errors.required}</p>}
        </>}
        <div className="opt-windows">
          <h4>When do your journey estimates apply?</h4>
          <p>Enter the times you can <strong>leave</strong> on {trip.date} (IST) and still rely on each fare and travel time. A trip can finish after this window. Confirm for all only if every estimate applies throughout. Otherwise use Individual windows.</p>
          <div className="opt-shared">
            <WindowFields name="Shared" value={shared} onChange={w=>{invalidate();setShared(w);}}/>
            <button type="button" className="outline-action" disabled={!valid(shared)} onClick={()=>{
              edit({...options,windows:Object.fromEntries(draft.journeys.map(j=>[j.key,shared]))});
              setShared(blank);
            }}>Confirm for all journeys</button>
          </div>
          {uniform && valid(commonWindow) && <p className="checked">All original departures · {commonWindow.join(" – ")} IST</p>}
          <details><summary>Individual windows · {confirmed} of {draft.journeys.length} confirmed</summary>
            {draft.journeys.map((leg,i)=><div className="opt-leg" key={leg.key}>
              <strong>{pair({from:path[i]!,to:path[i+1]!})}</strong>
              <WindowFields name={"Journey "+(i+1)} value={windows[leg.key]??blank}
                onChange={w=>edit({...options,windows:{...windows,[leg.key]:w}})}/>
            </div>)}
          </details>
        </div>
        {byPair.size>0 ? <section className="opt-coverage" tabIndex={-1} aria-label="Alternative journeys">
          <h4>Alternative journeys</h4>
          <p role="status" className="coverage-counts">{missing.length} missing · {incomplete} incomplete · {supplied} supplied</p>
          <p>{sequencing ? "Changing order may require new journeys in either direction." : "These shortcuts let you skip optional visits."} You can preview without every estimate.
            Missing journeys or unknown values may leave some options unconfirmed.</p>
          <p className="hint">Supplied estimates still need to cover the actual departure time.</p>
        </section> : Object.keys(priorities).length>0 && !errors.required &&
          <p className="hint">Set priorities and confirm original departure windows to see alternative journeys.</p>}
        {shortcuts.map((s,i)=>{
          const row=byPair.get(pairKey(s));
          const status=!valid(s.window) ? "Incomplete · Confirm departure window" :
            !row || (row.status==="incomplete" && row.duration!==null && row.costPaise!==null) ? "Check estimates and windows" :
            row.status==="missing" ? "Incomplete · Check estimates" :
            row.status==="supplied" ? "Supplied" :
              "Incomplete · Unknown "+[row.duration===null?"travel time":"",row.costPaise===null?"fare":""].filter(Boolean).join(" and ");
          const update=(patch:Partial<typeof s>)=>edit({...options,shortcuts:shortcuts.with(i,{...s,window:blank,...patch})});
          return <fieldset className="opt-shortcut" key={pairKey(s)}>
            <legend>{heading} · {pair(s)}</legend>
            <p className={row?.status==="supplied"?"checked":"hint"}>{status}</p>
            <p>Leave unknown estimates blank. Enter ₹0 for free travel. Changing an estimate clears its departure window.</p>
            <EstimateFields label="Travel time" unit="min" prefix={"alt"+i+".time"} value={s.minutes}
              errors={checked?errors:{}} onChange={minutes=>update({minutes})}/>
            <EstimateFields label="Fare" unit="₹" prefix={"alt"+i+".fare"} value={s.fare}
              errors={checked?errors:{}} onChange={fare=>update({fare})}/>
            <WindowFields name={heading+" "+(i+1)} value={s.window} onChange={window=>update({window})}/>
            <button type="button" className="outline-action" aria-label={"Remove "+alternative+" "+pair(s)} onClick={()=>{
              edit({...options,shortcuts:shortcuts.toSpliced(i,1)});
              requestAnimationFrame(()=>settings.current?.querySelector<HTMLElement>(".opt-coverage")?.focus());
            }}>Remove {alternative}</button>
          </fieldset>;
        })}
        {missing.length>0 && <div className="opt-suggestions">{suggestions(missing)}</div>}
      </div>}
      {busy && <div className="actions"><span role="status">{busy==="audit"?"Checking the proposed trip…":"Comparing options…"}</span>
        <button type="button" className="outline-action" onClick={()=>{invalidate();requestAnimationFrame(()=>settings.current?.focus());}}>Cancel</button></div>}
      {(error || result) && <div tabIndex={-1} ref={feedback} className="opt-result">
        {error && <div className="opt-warning" role="alert">{error} Your original itinerary is unchanged.</div>}
        {result && <>
          <p className="caption">Trip preview · {trip.date} · IST</p>
          <h3 role="status">{sequencing && result.status==="proven_optimum" ? "Best order under your estimates" :
            sequencing && result.status==="proven_infeasible" ? "No permitted order meets your requirements" : titles[result.status]}</h3>
          <p>{searchNote(result)}</p>
          {result.optimizationVersion==="sequence-1" ? <>
            <p>All visits kept at fixed slots. We prefer lower maximum expense, then earlier latest return, then original order. Numbers identify original visits.</p>
            <p>{result.search.evaluated} of {result.search.eligible} permitted orders checked · {result.search.unvisited} unchecked</p>
            {result.search.evidenceLimited && <p>Some orders lack usable estimates. A better order may still be possible.</p>}
          </> : <p>We keep the visit order and start times, then try to retain the most priority points within your limits. Results depend on your estimates.</p>}
          {r && <>
            <div className="opt-compare">{[original,r.audit].map((a,i)=><section key={i}>
              <h4>{i?"Recommended":"Original"} · {a.schedule.stops.length} visits</h4>
              <strong>{bounds(a.knownCostPaise,money)}</strong>
              <p>{a.costComplete?"Known costs":"Partial costs"}</p>
              <p>Return · {bounds(a.returnAt,time)}</p>
              <ol>{a.schedule.stops.map(s=><li key={s.id}>{name(s.id)} <span>{time(s.plannedStart)}</span></li>)}</ol>
            </section>)}</div>
            <p><strong>Mandatory visits kept</strong> · {result.mandatory.map(name).join(", ")}</p>
            {sequencing ? <SequenceDifference before={original} after={r.audit}/> : <p><strong>Left out</strong> · {r.omitted.map(name).join(", ")||"None"} · {r.priority} optional points retained</p>}
            {r.priority>0 && <p><strong>Optional visits kept</strong> · {r.selected.filter(id=>priorities[id]).map(id=>name(id)+" ("+priorities[id]+")").join(", ")}</p>}
            {conflicts.length>0 && <p><strong>Conflicts addressed</strong> · {conflicts.join(", ")}</p>}
            <details><summary>Selected journeys and departure windows</summary>
              {r.journeys.map(j=><div key={pairKey(j)} className="opt-leg">
                <strong>{pair(j)} · {j.source==="original"?"Original":heading}</strong>
                <p>{bounds(j.duration,n=>n+" min")} · {bounds(j.costPaise,money)} · Depart {bounds(j.departures,time)}</p>
              </div>)}
            </details>
          </>}
          {!!result.search.applicabilityUncertain && <p className="opt-warning">Reconfirm departure windows. At least one projected departure could not be confirmed within your times.</p>}
          {result.search.uncertain>result.search.applicabilityUncertain && <p>Some times, costs or restrictions still need confirmation.</p>}
          {!!result.search.invalid && <p>Some visits could not be evaluated within the travel day.</p>}
          {!result.search.complete && <p>The search limit left some options unchecked.</p>}
          <details><summary>How we compared options</summary>
            <p>{result.status} · {result.search.audits} options audited. {result.search.missing} lacked connections.
              {" "}{result.optimizationVersion==="sequence-1" ?
                result.search.visited+" of "+result.search.nodeLimit+" search nodes used. "+result.search.prunedBranches+" branches could not fill the remaining slots." :
                result.search.prunedSubsets+" lower-priority options skipped without auditing. Ties favour lower maximum cost, earlier return, then original order."}</p>
            {result.suppliedUnknown.map(j=><p key={pairKey(j)}>{pair(j)} · Unknown {[j.durationUnknown?"duration":"",j.costUnknown?"fare":""].filter(Boolean).join(" and ")}</p>)}
          </details>
        </>}
      </div>}
      {result && result.encounteredMissing.length>0 && <section className="opt-warning">
        <h4>Can you travel directly between these stops?</h4>
        <p>{sequencing ? "Reordering changes the route." : "Skipping visits changes the route."} Add estimates to check more options.</p>
        {suggestions(result.encounteredMissing)}
      </section>}
      {!busy && <div className="actions">
        {preview ? <>
          {r && <Button onClick={()=>{if (request) void run(request,preview);}}>Accept and recheck</Button>}
          <button type="button" className="outline-action" onClick={()=>{invalidate();requestAnimationFrame(()=>settings.current?.focus());}}>Edit preferences</button>
          <button type="button" className="outline-action" onClick={dismiss}>Dismiss preview</button>
        </> : <Button onClick={()=>{
          setChecked(true);
          if (!request || shared.some(Boolean)) {
            const firstInvalid=trip.stops.find(s=>errors[s.id]);
            setError(shared.some(Boolean)?"Confirm or clear the shared interval first.":
              errors.required ?? (firstInvalid ? "Enter 1–100 priority points for "+name(firstInvalid.id)+"." :
                confirmed<draft.journeys.length ? "Confirm the departure times for every journey using a shared or individual window." :
                "Check each "+alternative+"’s departure times, duration and fare."));
            return;
          }
          void run(request);
        }}>Preview options</Button>}
      </div>}
    </div>
  </details>;
}
