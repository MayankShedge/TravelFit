import { Trips, type Editable } from "./Trips";
import type { Session } from "./authClient";
import { StrictMode, useCallback, useRef, useEffect, useReducer, useState } from "react";
import { createRoot } from "react-dom/client";
import { ApiFailure, createClient } from "./client";
import { initial, reducer, type State } from "./state";
import { Button, Card, Icon, Status } from "./ui";
import { Catalogue } from "./Catalogue";
import "./style.css";
import { Home, type Destination } from "./Home";
import { Account } from "./Account";
import { Weekend } from "./Weekend";
import { Editor } from "./Editor";
import type { CatalogueResponse } from "@travelfit/contracts";

const api = createClient(import.meta.env.API_ORIGIN);

function Connection({ phase }: { phase: State["phase"] }) {
  if (phase === "loading") return <Status tone="pending">Connecting</Status>;
  if (phase === "failed") return <Status tone="uncertain">Unavailable</Status>;
  return <Status tone="checked">Connected</Status>;
}

function Notice({ state }: { state: State }) {
  if (state.phase === "loading") return <p className="notice">Loading destinations…</p>;
  if (state.phase === "empty") return <div className="notice">
    <Icon name="map" /><h3>No attractions available yet</h3>
    <p>Choose Custom itinerary above to enter your own places or try a fictional trip with Load illustrative example.</p>
    {state.catalogue.version && <code>{state.catalogue.version}</code>}
  </div>;
  if (state.phase !== "failed") return null;
  const { error } = state;
  const message = {
    network: "Check your connection and try again.",
    timeout: "The request took too long. Try again in a moment.",
    invalid: "We couldn’t read the catalogue response.",
    http: error.status === 429 ? "Too many requests. Wait before trying again." :
      "The catalogue service is unavailable. Please try again later.",
  };
  return <div className="notice" role="alert">
    <Icon name="info" /><h3>Couldn’t load the catalogue</h3>
    <p>{message[error.kind]} You can still edit a custom itinerary.</p>
    {error.requestId && <small>Request ID · {error.requestId}</small>}
  </div>;
}

function isHome() {
  return ["/","/index.html"].includes(location.pathname) && !["#audit","#catalogue"].includes(location.hash);
}

function AuditPage() {
  const [home,setHome]=useState(isHome);
  const [visited,setVisited]=useState(!home);
  const [intent,setIntent]=useState<Destination>();
  const listButton=useRef<HTMLButtonElement>(null);
  const [menu,setMenu]=useState(false);
  useEffect(()=>{
    const sync=()=>{
      const landing=isHome();
      setMenu(false); setHome(landing);
      if(!landing) setVisited(true);
    };
    window.addEventListener("popstate",sync);
    return ()=>window.removeEventListener("popstate",sync);
  },[]);
  useEffect(()=>{
    document.title=home ? "TravelFit · Check your trip" : "Trip Auditor · TravelFit";
  },[home]);
  const [state, dispatch] = useReducer(reducer, initial);
  const [user,setUser]=useState<Session>();
  const account=useRef<((expired?:boolean,register?:boolean)=>void)|null>(null);
  const draft=useRef<Editable|null>(null);
  const capture=useCallback((value:Editable)=>{draft.current=value;},[]);
  const [privateOpen,setPrivateOpen]=useState(false);
  const onSession=useCallback((value:Session|undefined)=>{
    setUser(value);
    if(!value?.authenticated || !value.verified) setPrivateOpen(false);
  },[]);
  const [weekend, setWeekend] = useState(false);
  const [custom, setCustom] = useState(false);
  const [first, setFirst] = useState<CatalogueResponse>();
  function exampleEditor(multi:boolean) {
    setWeekend(multi);
    if (!multi) setCustom(true);
    requestAnimationFrame(()=>document.getElementById(multi?"weekend-example":"day-example")?.focus());
  }
  function navigate(target:Destination) {
    setMenu(false);
    if(target==="register" || target==="login" || (target==="trips" && !(user?.authenticated && user.verified))){
      account.current?.(false,target==="register");
      return;
    }
    const landing=target==="home";
    history.pushState(null,"",landing ? "/" : "/audit");
    setHome(landing);
    if(!landing) setVisited(true);
    if(!privateOpen && (target==="day" || target==="weekend" || (!visited && target==="audit"))){
      setWeekend(target==="weekend");
      if(target!=="weekend") setCustom(true);
    }
    setIntent(target);
  }
  useEffect(()=>{
    if(!intent) return;
    setIntent(undefined);
    window.scrollTo(0,0);
    document.querySelector<HTMLElement>(home?"#home-title":"#audit h1")?.focus({preventScroll:true});
    if(intent==="trips") listButton.current?.click();
    if(!privateOpen && (intent==="day" || intent==="weekend")){
      const load=document.getElementById(intent==="day"?"day-example":"weekend-example");
      load?.click();
      load?.focus();
      load?.scrollIntoView({block:"center"});
    }
  },[intent,home,privateOpen]);
  const { generation, phase } = state;
  useEffect(() => {
    if(!visited) return;
    const controller = new AbortController();
    const { signal } = controller;
    // StrictMode can clean up the first effect before it starts network work.
    async function load() {
      await Promise.resolve();
      if (signal.aborted) return;
      try {
        const { data } = await api.catalogue(signal);
        if (signal.aborted) return;
        if (data.items.length) setFirst(previous => previous ?? data);
        dispatch({ type: "received", generation, catalogue: data });
      } catch (cause) {
        if (!signal.aborted) dispatch({ type: "failed", generation,
          error: cause instanceof ApiFailure ? cause : new ApiFailure("invalid") });
      }
    }
    void load();
    return () => controller.abort();
  }, [generation,visited]);

  return <>
    <header className={home?"home-header":undefined}>
      <div className="wrap flex items-center gap-10">
        <a className="brand" href="/" aria-label="TravelFit home" onClick={e=>{e.preventDefault(); navigate("home");}}>
          <svg width="38" height="38" viewBox="0 0 40 40" aria-hidden="true">
            <rect width="40" height="40" rx="12" fill="#105548"/>
            <circle cx="26" cy="12" r="4" fill="#ffcc76"/>
            <path d="m6 28 10-16 11 16M20 28l7-10 7 10" stroke="white" fill="none" strokeWidth="2.5" strokeLinejoin="round"/>
          </svg>TravelFit
        </a>
        {home ? <>
          <button type="button" className="home-menu" aria-label="Menu" aria-expanded={menu} aria-controls="home-nav"
            onClick={()=>setMenu(!menu)}><svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M2 5h18M2 11h18M2 17h18" stroke="currentColor" strokeWidth="2"/></svg></button>
          <nav id="home-nav" aria-label="Main" data-open={menu} onClick={()=>setMenu(false)}>
            <a href="/" aria-current="page" onClick={e=>{e.preventDefault();navigate("home");}}>Home</a>
            <a href="/audit" onClick={e=>{e.preventDefault();navigate("audit");}}>Trip Auditor</a>
            <a href="#guide">How it works</a><a href="#features">Features</a>
            {user && <button onClick={()=>navigate(user.authenticated?"trips":"register")}>{user.authenticated?"My trips":"Create account"}</button>}
          </nav>
        </> : <>
        <nav aria-label="Main"><a href="#audit" aria-label="Trip Auditor" aria-current="page"><Icon name="audit" /><span>Trip Auditor</span></a></nav>
        <div className="ml-auto" role="status" aria-label={custom || weekend ? "Draft storage" : "Catalogue connection"}>
          {custom || weekend ? <Status tone="checked">In memory</Status> : <Connection phase={phase} />}
        </div>
        </>}
        <Account onSession={onSession} trigger={account} />
      </div>
    </header>
    {home && <Home user={user} navigate={navigate} privateOpen={privateOpen}/>}
    <div hidden={home}>
    {!privateOpen && !weekend && !custom && (state.synthetic || first?.dataset === "synthetic") && <aside className="banner">
      <strong><Icon name="demo" />Synthetic demo</strong>
      <span>Fictional places · Fixed test time</span>
    </aside>}
    <main id="audit">
      <div className="hero">
        <div className="wrap">
          <h1 tabIndex={-1}>Trip Auditor</h1>
          <p>Check a one-day or weekend itinerary against your budget, opening hours and return deadline. Compare changes before accepting them.</p>
        </div>
      </div>
      {user && <Trips listButton={listButton} key={user.authenticated ? user.email : "guest"} user={user} api={api}
        draft={draft} capture={capture} onSession={onSession} onPrivate={setPrivateOpen}
        signIn={expired=>account.current?.(expired)} slot={weekend?"weekend":custom?"custom":"catalogue"}
        available={weekend || custom || !!first} />}
      {!privateOpen && <>
      <div className="wrap mode-row">
        <div role="group" aria-label="Trip length" className="mode-switch">
          <button type="button" aria-pressed={!weekend} onClick={() => setWeekend(false)}>Single day</button>
          <button type="button" aria-pressed={weekend} onClick={() => setWeekend(true)}>2–3 days</button>
        </div>
        {!weekend && <div role="group" aria-label="Itinerary type" className="mode-switch">
          <button type="button" aria-pressed={!custom} onClick={() => setCustom(false)}><Icon name="map" />Catalogue</button>
          <button type="button" aria-pressed={custom} onClick={() => setCustom(true)}><Icon name="pin" />Custom itinerary</button>
        </div>}
        <p>Drafts stay here until you reload.</p>
      </div>
      <p className="wrap sample-guide">
        {weekend ? "Try the synthetic weekend example below to check an overnight journey and compare daily spending with the trip budget." :
          custom ? "Load the illustrative example below. Check the four fictional stops to find a closing-time conflict, then compare optional stops." :
          <>Explore a synthetic trip · <button type="button" onClick={()=>exampleEditor(false)}>Four-stop day trip</button>
            {" or "}<button type="button" onClick={()=>exampleEditor(true)}>Overnight weekend</button></>}
      </p>
      </>}
      <Weekend api={api} capture={capture} visible={!privateOpen && weekend} />
      <Editor api={api} initial={null} capture={capture} visible={!privateOpen && !weekend && custom} />
      {first && <Editor api={api} initial={first} capture={capture} visible={!privateOpen && !weekend && !custom}
        latest={phase === "populated" || phase === "empty" ? state.catalogue : undefined}
        refresh={() => dispatch({ type: "refresh" })} />}
      {!privateOpen && !weekend && !custom && <section id="catalogue" aria-labelledby="heading" className="wrap py-9">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="heading">Destination catalogue</h2>
          <Button disabled={phase === "loading"} onClick={() => dispatch({ type: "refresh" })}>
            <Icon name="refresh" />{phase === "failed" ? "Try again" : "Refresh"}
          </Button>
        </div>
        <div aria-busy={phase === "loading"}>
          {phase === "populated" ? <Catalogue data={state.catalogue} /> :
            <div className="mt-5"><Card><Notice state={state} /></Card></div>}
        </div>
      </section>}
    </main>
    </div>
  </>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><AuditPage /></StrictMode>);
