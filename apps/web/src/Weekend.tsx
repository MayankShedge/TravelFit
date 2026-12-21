import { WeekendSequence } from "./WeekendSequence";
import { useLayoutEffect, useEffect, useRef, useState } from "react";
import type { MultiDayAuditResponse } from "@travelfit/contracts";
import { ApiFailure, type createClient } from "./client";
import { EstimateFields, Field, GuestFields } from "./Fields";
import { Button } from "./ui";
import { addStop, blankWeekend, dateAt, edge, resize, route, validateWeekend, weekendExample,
  type Leg, type Stop, type WeekendDraft } from "./weekendDraft";
import { WeekendReport, place } from "./WeekendReport";
import "./weekend.css";

function replace<T>(rows:T[],i:number,patch:Partial<T>) {
  return rows.map((row,j)=>j===i ? {...row,...patch} : row);
}

export function Weekend({api,visible,restored,capture}:{api:ReturnType<typeof createClient>;visible:boolean;
  restored?:WeekendDraft; capture?:(draft:WeekendDraft)=>void}) {
  const [d,set]=useState(()=>restored ?? blankWeekend());
  useLayoutEffect(()=>{ if(visible) capture?.(d); },[visible,capture,d]);
  const [optimization,setOptimization]=useState<string>();
  const [revision,advance]=useState(0);
  const [checked,check]=useState(false);
  const [busy,wait]=useState(false);
  const [failure,fail]=useState("");
  const [result,show]=useState<MultiDayAuditResponse>();
  const active=useRef<AbortController | null>(null);
  const root=useRef<HTMLDivElement>(null);
  const report=useRef<HTMLDivElement>(null);
  const last=d.days.length-1;
  const validation=checked ? validateWeekend(d) : {errors:{}};
  const errors=validation.errors;
  useEffect(()=>()=>active.current?.abort(),[]);
  useEffect(()=>{ if(result && visible) report.current?.focus(); },[result]);
  if(!visible) return null;

  function edit(patch:Partial<WeekendDraft>) {
    active.current?.abort();
    active.current=null;
    wait(false); show(undefined); fail("");
    setOptimization(undefined);
    set({...d,...patch});
  }
  function focus(key:string) {
    const field=key.replace(/\.low$/,"");
    const target=root.current?.querySelector<HTMLElement>('[data-field="'+field+'"]');
    if(!target) return;
    let parent=target.parentElement;
    while(parent) {
      if(parent instanceof HTMLDetailsElement) parent.open=true;
      parent=parent.parentElement;
    }
    target.focus();
    target.scrollIntoView({block:"center"});
  }
  async function submit() {
    if(active.current) return;
    check(true);
    const {request,errors}=validateWeekend(d);
    if(!request) { focus(Object.keys(errors)[0]!); return; }
    const controller=new AbortController();
    active.current=controller;
    wait(true); fail(""); show(undefined);
    try {
      const response=await api.multiDay(request,controller.signal);
      if(active.current===controller) show(response.data);
    } catch(error) {
      if(active.current!==controller) return;
      const status=error instanceof ApiFailure ? error.status : undefined;
      fail(status===413?"Trip exceeds the 16 KiB limit. Shorten place names or remove visits, then check again. Your draft is safe.":
        status===429?"Too many checks. Wait a minute, then retry.":
        status===422?"Check the itinerary dates, visit order and overnight arrangements.":
        "Couldn’t check this trip. Your draft is safe. Check your connection and try again.");
    } finally {
      if(active.current===controller) { active.current=null; wait(false); }
    }
  }

  function journey(l:Leg,i:number) {
    const key=edge(l);
    const change=(patch:Partial<Leg>)=>{
      const moved=patch.depart!==undefined && patch.depart!==l.depart && l.window==="point";
      const legs=replace(d.legs,i,moved ? {...patch,window:"unknown"} : patch);
      edit(route({...d,legs},d.stops));
    };
    return <fieldset className="wk-leg">
      <legend>{place(d,key)}</legend>
      <div className="wk-grid">
        <label>Departure day
          <select value={l.day} disabled={i===0} onChange={e=>change({day:+e.target.value,next:false,window:"unknown"})}>
            {d.days.map((_,j)=><option key={j} value={j}>Day {j+1} · {dateAt(d.date,j)}</option>)}
          </select>
        </label>
        <Field label="Departure time" type="time" field={key+"depart"} value={l.depart}
          onChange={depart=>change({depart})} error={errors[key+"depart"]}/>
      </div>
      {l.window==="unknown" && (l.minutes.low || l.fare.low) &&
        <p className="hint">Estimates excluded. Confirm when they apply below.</p>}
      <details>
        <summary>Travel time, fare & window · {l.window==="unknown"?"Window unknown":l.window==="point"?"At departure":"Time range"}</summary>
        <div className="wk-grid">
          <EstimateFields label="Travel time" prefix={key+"minutes"} unit="min" value={l.minutes} onChange={minutes=>change({minutes})} errors={errors}/>
          <EstimateFields label="Fare" prefix={key+"fare"} unit="₹" value={l.fare} onChange={fare=>change({fare})} errors={errors}/>
        </div>
        <label>When do these estimates apply?
          <select data-field={key+"window"} value={l.window} onChange={e=>change({window:e.target.value as Leg["window"]})}>
            <option value="unknown">Unknown</option><option value="point">At planned departure only</option>
            <option value="range">Departure window</option>
          </select>
        </label>
        {l.window==="range" && <div className="wk-grid">
          <Field label="Valid from" type="time" field={key+"low"} value={l.low} error={errors[key+"low"]} onChange={low=>change({low})}/>
          <Field label="Valid until" type="time" field={key+"high"} value={l.high} error={errors[key+"high"]} onChange={high=>change({high})}/>
          {(l.day<last || l.next) && <label className="roll"><input type="checkbox" checked={l.next}
            onChange={e=>change({next:e.target.checked})}/>Ends next day</label>}
        </div>}
        <p className="hint">Only a window covering the full departure range supports the fare and arrival estimate.</p>
      </details>
    </fieldset>;
  }

  function visit(s:Stop,i:number) {
    const change=(patch:Partial<Stop>)=>{
      const renamed=patch.guest && patch.guest.name!==s.guest.name;
      const legs=renamed ? d.legs.map(l=>l.from===s.id || l.to===s.id ? {...l,window:"unknown" as const} : l) : d.legs;
      edit({stops:replace(d.stops,i,patch),legs});
    };
    const id=s.id;
    return <section className="wk-stop" key={id}>
      {journey(d.legs[i]!,i)}
      <div className="row-title"><h3>Visit {i+1}</h3>
        <button className="outline-action" onClick={()=>edit(route(d,d.stops.filter(v=>v!==s)))}>Remove visit {i+1}</button>
      </div>
      <div className="wk-grid">
        <Field label="Place name" field={id+"name"} value={s.guest.name} error={errors[id+"name"]}
          onChange={name=>change({guest:{...s.guest,name}})}/>
        <Field label="Visit start" type="time" field={id+"start"} value={s.start} error={errors[id+"start"]} onChange={start=>change({start})}/>
        <EstimateFields label="Visit duration" prefix={id+"duration"} unit="min" value={s.duration} onChange={duration=>change({duration})} errors={errors}/>
        <Field label="Break after visit" field={id+"rest"} unit="min" value={s.rest} error={errors[id+"rest"]} onChange={rest=>change({rest})}/>
      </div>
      <GuestFields guest={s.guest} prefix={id} errors={errors} change={guest=>change({guest})}
        rollover={s.day<last || s.next.length ? {next:s.next,toggle:k=>change({next:s.next.includes(k)?s.next.filter(x=>x!==k):[...s.next,k]})}:undefined}/>
    </section>;
  }

  function overnight(i:number) {
    const n=d.nights[i]!;
    const id="night"+i;
    const change=(patch:Partial<typeof n>)=>edit({nights:replace(d.nights,i,patch)});
    return <div className="wk-night">
      <label>Night {i+1} · {dateAt(d.date,i)} → {dateAt(d.date,i+1)}
        <select value={n.kind} data-field={id} onChange={e=>change({kind:e.target.value as typeof n.kind})}>
          <option value="unknown">Unknown arrangement</option><option value="stay">Overnight stay</option>
          <option value="journey">Overnight journey</option>
        </select>
      </label>
      {n.kind==="stay" && <div className="wk-grid">
        <Field label="Stay starts" type="time" field={id+"start"} value={n.start} error={errors[id+"start"]} onChange={start=>change({start})}/>
        <Field label="Ends next morning" type="time" field={id+"end"} value={n.end} error={errors[id+"end"]} onChange={end=>change({end})}/>
        <EstimateFields label="Stay cost" unit="₹" prefix={id+"cost"} value={n.cost} errors={errors} onChange={cost=>change({cost})}/>
      </div>}
      {n.kind==="journey" && <label>Journey across midnight
        <select data-field={id+"edge"} value={n.edge} onChange={e=>change({edge:e.target.value})}>
          <option value="">Choose a journey</option>
          {d.legs.filter(l=>l.day===i).map(l=><option key={edge(l)} value={edge(l)}>{place(d,edge(l))}</option>)}
        </select>
      </label>}
      {n.kind==="journey" && <p className="hint">Set the departure day on the incoming journey at its destination. Its fare counts once.</p>}
    </div>;
  }

  return <div ref={root} className="wrap editor weekend">
    <div className="row-title"><h2>Multi-day itinerary</h2>
      <button id="weekend-example" className="outline-action" onClick={()=>{
        if((d.stops.length || d.date || d.budget || d.deadline || d.days.some(v=>v.budget || v.extras.low) ||
          d.nights.some(n=>n.kind!=="unknown")) && !confirm("Replace this multi-day draft with the synthetic example?")) return;
        check(false); edit(weekendExample());
      }}>Load synthetic weekend example</button>
    </div>
    {d.synthetic && <p className="example-note">Synthetic weekend · Fictional places and estimates. All fields are editable.</p>}
    <p className="hint">All times are in India (IST). Leave estimates blank if unknown. Enter 0 for a confirmed free cost.</p>
    <p className="hint">Add visits in time order, up to 10 total. Check dated hours and travel estimates again if you change dates.</p>
    <div className="panel wk-grid">
      <Field label="First date" type="date" field="date" value={d.date} error={errors.date} onChange={date=>edit({date,
          datePending:d.datePending || (!!d.date && date!==d.date && (d.stops.length>0 ||
            d.nights.some(n=>n.kind!=="unknown") || d.days.some(row=>row.extras.low!=="")))})}/>
      <label>Trip length<select value={d.days.length} onChange={e=>{
        const count=+e.target.value;
        if(count===2 && !confirm("Remove day 3, its visits, associated journeys and night 2?")) return;
        edit(resize(d,count));
      }}><option value="2">2 days</option><option value="3">3 days</option></select></label>
      <Field label="Whole trip budget" optional unit="₹" field="budget" value={d.budget} error={errors.budget} onChange={budget=>edit({budget})}/>
      <Field label={"Return by · day "+(last+1)} type="time" field="deadline" value={d.deadline} error={errors.deadline} onChange={deadline=>edit({deadline})}/>
    </div>
    {d.datePending && d.date && <div className="panel">
      <p>Review opening hours, fees, journey windows, fares, overnight arrangements and expenses for the new dates.</p>
      <button className="outline-action" onClick={()=>edit({datePending:false})}>Confirm dated assumptions</button>
    </div>}
    {d.days.map((row,i)=><section className="panel" key={i} aria-label={"Day "+(i+1)}>
      <h2>Day {i+1} <span>{dateAt(d.date,i)}</span></h2>
      <div className="wk-grid">
        <Field label="Daily budget" optional unit="₹" field={"day"+i} value={row.budget} error={errors["day"+i]}
          onChange={budget=>edit({days:replace(d.days,i,{budget})})}/>
        <EstimateFields label="Additional expenses" unit="₹" prefix={"extra"+i} value={row.extras} errors={errors}
          onChange={extras=>edit({days:replace(d.days,i,{extras})})}/>
      </div>
      {d.stops.map((s,j)=>s.day===i && visit(s,j))}
      <button className="outline-action" data-field={i===0?"add":undefined} disabled={d.stops.length>=10}
        onClick={()=>edit(addStop(d,i))}>+ Add visit on day {i+1}</button>
      {i<last && overnight(i)}
    </section>)}
    {d.legs.length>0 && <div className="panel"><h2>Return journey</h2>{journey(d.legs.at(-1)!,d.legs.length-1)}</div>}
    {Object.keys(errors).length>0 && <div role="alert" className="feedback conflict">
      <h3>Review these fields</h3>{Object.entries(errors).map(([key,error])=>
        <button className="wk-link" key={key} onClick={()=>focus(key)}>{error}</button>)}
    </div>}
    <Button disabled={busy} onClick={submit}>{busy?"Checking…":"Check multi-day trip"}</Button>
    {failure && <p role="alert" className="feedback conflict">{failure}</p>}
    {result && validation.request && <div tabIndex={-1} ref={report}>
      <WeekendReport input={validation.request} draft={d} result={result} focus={focus} optimization={optimization}/>
      <WeekendSequence key={revision} draft={d} original={result} api={api} apply={(next,audit,note)=>{advance(n=>n+1);edit(next);setOptimization(note);show(audit);}}/>
    </div>}
  </div>;
}
