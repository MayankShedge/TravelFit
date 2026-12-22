import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { TRIP_LIMIT, tripId, type tripList } from "@travelfit/contracts";
import { session, type Session } from "./authClient";
import type { createClient } from "./client";
import { blank, type Draft } from "./draft";
import { blankWeekend, dateAt, type WeekendDraft } from "./weekendDraft";
import { restoreTrip, saveDay, saveWeekend } from "./savedDraft";
import { tripClient, TripError, type Binding, type Summary } from "./tripClient";
import { Button } from "./ui";
import { Editor } from "./Editor";
import { Weekend } from "./Weekend";

export type Editable=Draft|WeekendDraft;
type Props={
  listButton:RefObject<HTMLButtonElement|null>; user:Session; api:ReturnType<typeof createClient>; draft:RefObject<Editable|null>;
  capture:(d:Editable)=>void; slot:string; available:boolean;
  onPrivate:(open:boolean)=>void; signIn:(expired?:boolean)=>void; onSession:(s:Session|undefined)=>void;
};
type Page=ReturnType<typeof tripList.parse>;
type Client=ReturnType<typeof tripClient>;
const route=tripId.safeParse(location.pathname.match(/^\/trips\/([^/]+)$/)?.[1]).data;
const dashboard=location.pathname==="/dashboard" || !!route;

function describe(row:Summary) {
  const end=row.date && row.dayCount>1 ? dateAt(row.date,row.dayCount-1) : "";
  return (row.dayCount===1?"Single day":row.dayCount+" days")+" · "+(row.date || "Date unset")+
    (end?" – "+end:"")+(row.synthetic?" · Synthetic":"");
}

function problem(e:unknown){
  if(e instanceof TripError){
    if(e.status===404) return "Trip unavailable. Refresh your list or save a new copy.";
    if(e.code==="TRIP_LIMIT") return "All 20 places are used. Delete a trip before saving another.";
    if(e.code==="TRIP_VERSION") return "This draft version cannot be opened here.";
    if(e.status===409) return "This trip changed elsewhere. Your edits are intact. Save a copy or refresh the list and reopen deliberately.";
    if(e.status===429) return "Too many requests. Wait a minute and try again.";
    if(e.status===413) return "Trip exceeds the storage limit. Shorten the draft.";
    if(e.status===422) return "Check the title, dates, amounts and journey details.";
  }
  return "Could not confirm the result. Refresh your list before retrying.";
}

export function Trips({listButton,user,api,draft,capture,onPrivate,onSession,slot,available,signIn}:Props) {
  const [opened,setOpened]=useState<{initial:Editable;key:number}>();
  const [bindings,bind]=useState<Record<string,Binding>>({});
  const [note,setNote]=useState("");
  const [error,setError]=useState("");
  const [panel,setPanel]=useState<"list"|"save">();
  const [page,setPage]=useState<Page>();
  const [cursors,setCursors]=useState<string[]>([]);
  const [title,setTitle]=useState("");
  const [busy,setBusy]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const toolbar=useRef<HTMLDivElement>(null);
  const active=useRef<AbortController|null>(null);
  const serial=useRef(0);
  const authorized=user.authenticated && user.verified;
  const index=opened?"private":slot;
  const current=bindings[index];

  useLayoutEffect(()=>()=>{active.current?.abort();onPrivate(false);},[onPrivate]);
  useLayoutEffect(()=>{
    if(opened) return ()=>{draft.current=null;};
    return undefined;
  },[!!opened,draft]);
  function close(){
    active.current?.abort(); active.current=null;
    if(location.pathname==="/dashboard" || location.pathname.startsWith("/trips/")) history.replaceState(null,"","/audit");
    setBusy(false); setPanel(undefined); setPage(undefined); setCursors([]); setError(""); setTitle("");
    dialog.current?.close();
  }
  function open(mode:"list"|"save"){
    setError("");setNote("");setPanel(mode);setTitle(current?.title ?? "");
  }
  useLayoutEffect(()=>{if(panel && !dialog.current?.open) dialog.current?.showModal();},[panel]);

  async function run(task:(client:Client,signal:AbortSignal)=>Promise<void>){
    if(active.current || !authorized) return;
    const controller=new AbortController();
    active.current=controller;
    const {signal}=controller;
    setBusy(true); setError("");
    try {
      await task(tripClient(user.csrfToken,signal),signal);
    } catch(e){
      if(signal.aborted) return;
      if(e instanceof TripError && (e.status===401 || e.status===403)){
        const latest=await session().catch(()=>undefined);
        if(signal.aborted) return;
        if(latest?.authenticated && latest.email===user.email && latest.verified && e.status===403){
          onSession(latest); setError("Security check refreshed. Please confirm again.");
        } else {
          close(); onSession(undefined); signIn(true);
        }
      } else setError(problem(e));
    } finally {
      if(active.current===controller){ active.current=null;setBusy(false); }
    }
  }
  function list(history:string[]=[]){
    open("list");
    void run(async(client,signal)=>{
      const next=await client.list(history.at(-1));
      if(!signal.aborted){ setPage(next); setCursors(history); }
    });
  }
  function replace(initial?:Editable,binding?:Binding){
    if(opened && !window.confirm("Close the current private draft? Unsaved changes will be lost.")) return;
    close();
    const next={...bindings};
    if(binding) next.private=binding;
    else delete next.private;
    bind(next);
    setOpened(initial ? {initial,key:++serial.current}:undefined);
    onPrivate(!!initial);
    setNote(binding?"Restored inputs only. Check this trip for a fresh audit.":"");
    requestAnimationFrame(()=>toolbar.current?.focus());
  }
  function resume(id:string){
    open("list");
    const before=draft.current;
    void run(async(client,signal)=>{
      const {inputs,title,revision}=await client.load(id);
      signal.throwIfAborted();
      const sources:Parameters<typeof restoreTrip>[1]={};
      if(inputs.kind==="single_day"){
        if(inputs.release) sources.catalogue=(await api.catalogue(signal)).data;
        if(inputs.visits.some(v=>v.guest?.reference)) sources.references=(await api.references(signal)).data;
      }
      if(signal.aborted) return;
      if(draft.current!==before && before) return setError("Your draft changed. Choose Resume again.");
      const restored=restoreTrip(inputs,sources);
      if(restored.status==="single_day" || restored.status==="multi_day")
        replace(restored.draft,{id,title,revision});
      else setError("The referenced places are "+restored.status+". The saved trip has been left intact.");
    });
  }
  useEffect(()=>{
    if(!dashboard || !(location.pathname==="/dashboard" || location.pathname.startsWith("/trips/")) || !authorized) return;
    let mounted=true;
    queueMicrotask(()=>{if(mounted) route ? resume(route) : list();});
    return ()=>{mounted=false;};
  },[authorized]);

  function save(target?:Binding){
    const snapshot=draft.current;
    if(busy || active.current) return;
    if(!snapshot || !title.trim()) return setError("Enter a trip title.");
    let inputs;
    try {inputs="days" in snapshot ? saveWeekend(snapshot) : saveDay(snapshot);}
    catch {return setError("Check dates, names, ranges and journey details before saving.");}
    void run(async(client,signal)=>{
      const saved=await client.save(title,inputs,target);
      if(signal.aborted) return;
      bind({...bindings,[index]:saved});
      close();
      setNote(snapshot===draft.current ? "Saved revision "+saved.revision+"." : "Earlier revision saved. Save your latest edits separately.");
    });
  }
  function remove(row:Summary){
    if(!window.confirm("Delete “"+row.title+"” from your account?")) return;
    void run(async(client,signal)=>{
      await client.remove(row);
      if(signal.aborted) return;
      bind(Object.fromEntries(Object.entries(bindings).filter(([,b])=>b.id!==row.id)));
      setNote("Saved trip deleted. Any open editor remains in memory.");
      setPage(undefined); setCursors([]);
      const next=await client.list();
      if(!signal.aborted) setPage(next);
    });
  }

  if(!authorized) return <div className="wrap trip-bar">
    <button className="account-link" onClick={()=>signIn()}>{user.authenticated?"Verify email to save trips":"Save trip with an account"}</button>
    <span>Nothing uploads automatically.</span>
  </div>;
  return <>
    <div className="wrap trip-bar" ref={toolbar} tabIndex={-1}>
      <Button ref={listButton} onClick={()=>list()}>My trips</Button>
      {(opened || available) && <button className="account-link" onClick={()=>open("save")}>{current?"Update trip":"Save trip"}</button>}
      {opened && <button className="account-link" onClick={()=>replace()}>Return to guest draft</button>}
      {current && <strong>{current.title} · revision {current.revision}</strong>}
      {opened && !current && <strong>Private draft</strong>}
      {note && <span role="status">{note}</span>}
    </div>
    <dialog ref={dialog} className="account-dialog trips" aria-labelledby="trips-heading"
      onCancel={e=>{e.preventDefault();close();}}>
      <div className="flex justify-between items-center">
        <h2 id="trips-heading">{panel==="save"?"Save trip":"My trips"}</h2>
        <button className="account-link" onClick={close}>Close</button>
      </div>
      {error && <p role="alert" className="conflict">{error}</p>}
      {busy && <p role="status">Please wait…</p>}
      {panel==="save" && <form onSubmit={e=>{e.preventDefault();save(current);}}>
        <label>Trip title<input required maxLength={120} value={title} disabled={busy} onChange={e=>setTitle(e.target.value)}/></label>
        <p>Save editor inputs to {user.email}. You’ll need a fresh audit after reopening.</p>
        <Button disabled={busy} type="submit">{current?"Confirm update":"Confirm save"}</Button>
        {current && <button disabled={busy} type="button" className="account-link" onClick={()=>save()}>Save a copy</button>}
      </form>}
      {panel==="list" && <fieldset disabled={busy}>
        <div className="trip-actions">
          <Button onClick={()=>replace(blank(null))}>New day trip</Button>
          <Button onClick={()=>replace(blankWeekend())}>New weekend</Button>
        </div>
        <p>{page ? page.total+" of "+TRIP_LIMIT+" trips saved" : "Up to 20 private trips"} · {user.email}</p>
        {page?.total===0 && <p>No trips saved yet. Create a trip or save your guest draft.</p>}
        {page?.items.map(row=><article key={row.id}>
          <h3>{row.title}</h3>
          <p>{describe(row)}</p>
          <small>Updated {new Date(row.updatedAt).toLocaleString()}</small>
          <div className="trip-actions">
            <button className="account-link" onClick={()=>resume(row.id)}>Resume</button>
            <button className="account-link conflict" onClick={()=>remove(row)}>Delete</button>
          </div>
        </article>)}
        <div className="trip-actions">
          <button className="account-link" onClick={()=>list()}>Refresh list</button>
          {cursors.length>0 && <Button onClick={()=>list(cursors.slice(0,-1))}>Previous page</Button>}
          {page?.nextCursor && <Button onClick={()=>list([...cursors,page.nextCursor!])}>Next page</Button>}
        </div>
      </fieldset>}
    </dialog>
    {opened && ("days" in opened.initial ?
      <Weekend key={opened.key} api={api} visible restored={opened.initial} capture={capture}/> :
      <Editor key={opened.key} api={api} initial={opened.initial.release} visible restored={opened.initial} capture={capture}/>)}
  </>;
}
