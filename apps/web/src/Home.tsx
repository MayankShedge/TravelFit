import { useState } from "react";
import type { Session } from "./authClient";
import { Valley } from "./Valley";
import "./home.css";

export type Destination = "home"|"audit"|"day"|"weekend"|"trips"|"login"|"register";

const features = [
  ["M12 3a9 9 0 1 0 .1 0M12 7v5l4 2","Check a day trip","Compare arrival times with opening hours and your return deadline. Try a small schedule repair when a visit starts too early."],
  ["M3 19V6m0 9h18v4m0-4v-4a2 2 0 0 0-2-2h-7v6M7 9a2 2 0 1 0 .1 0","Plan a weekend","Check two or three days together, including overnight stays, journeys across midnight and the final ride home."],
  ["M20 8H5a2 2 0 0 1 0-4h13v4M3 6v12q0 2 2 2h15V8m0 4h-5v4h5","See where the money goes","Compare fares, admissions and extras with your budget. Keep ranges and see which costs are still missing."],
  ["M5 4v16m0-12h14l3-3-3-3H5m0 10h12l3 3-3 3H5","Choose what to keep","Mark must-see stops and rank optional visits on a day trip. Compare a smaller plan that keeps your priorities in order."],
  ["M5 5h12a4 4 0 0 1 0 8H7a3 3 0 0 0 0 6h13M8 2 5 5l3 3m9 8 3 3-3 3","Compare visit orders","Allow specific stops to swap time slots within a day. Review the new order and travel estimates before accepting."],
  ["M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6z","Take your report along","After a check, download a text report or print it. Choose Save as PDF if your browser offers it."]
];
const steps = [
  ["Start with your stops","Choose one day or a weekend. Add your places in order, or open a fictional example below."],
  ["Add your estimates","Enter your budget, visit times and return deadline. Include each journey in its travel direction, with a range if needed."],
  ["Check the plan","Run the audit. Read the timeline and spending breakdown to see where the plan fits and what needs attention."],
  ["Compare changes","Edit a tight connection, try a repair or compare allowed orders. Accept a suggestion explicitly and check the revised plan."],
  ["Save or export","Download or print a current report as a guest. With a verified account you can also save the editable plan and check it again later."]
];
const questions = [
  ["What is TravelFit?","A trip checker that compares your itinerary with the time, cost and place restrictions you supply. Conditions can change, so confirm important details before travelling."],
  ["Do I need an account?","No. You can check, adjust and export a trip as a guest. Save a copy before leaving the page if you want to keep your work."],
  ["Is TravelFit free to use?","Yes. The beta has usage limits. If you reach one, wait before trying again."],
  ["Does it generate itineraries automatically?","You choose the places and times. TravelFit can suggest changes within the choices you allow, such as dropping optional stops or swapping fixed slots."],
  ["Are traffic, routes or fares live?","No. Enter your own journey estimates. A return trip can take longer or cost more than the outward journey. Check schedules and fares with the operator."],
  ["What if I don’t know a journey time or cost?","Use unknown or supply a realistic range. Enter zero only when you know the journey takes no time or has no cost."],
  ["What does “Needs confirmation” mean?","Missing details or a range could change the answer. Check the highlighted assumptions and run the audit again."],
  ["Can I plan overnight or multi-day trips?","Yes, up to three days. Include overnight commitments and daily budgets. Visit swaps stay within the same day."],
  ["How do saving and exports work?","Save explicitly to your verified account to reopen a draft on another device. Run a fresh audit after opening it. Text and print reports are snapshots, not editable backups."],
  ["How is my account and trip data handled?","TravelFit stores your email, a password hash and saved plans on the server. Brevo processes account emails, including your address and manual codes, and may track opens. Keep codes private. You can delete trips or your account. Downloaded copies remain on your device."]
];

export function Home({user,navigate,privateOpen}:{
  user:Session|undefined; navigate:(target:Destination)=>void; privateOpen:boolean;
}) {
  const [step,setStep]=useState(0);
  const check=<button className="go" onClick={()=>navigate("audit")}>{privateOpen?"Return to current trip":"Check my trip"} <span aria-hidden="true">→</span></button>;
  return <div className="landing">
    <main>
      <section className="vista">
        <Valley/>
        <div className="wrap">
          <p className="kicker">Day trips &amp; weekends</p>
          <h1 tabIndex={-1} id="home-title">A great trip starts<br/> with a plan that<br/> <em>actually works.</em></h1>
          <p className="intro">Check your itinerary against your budget, opening hours and travel times before you set off.</p>
          <div className="home-actions">{check}<a className="go outline-go" href="#guide"><svg width="15" height="16" viewBox="0 0 15 16" aria-hidden="true"><path d="M2 2v12l11-6z" fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.7"/></svg>Explore a demo</a></div>
          <p className="note">No account needed to check a trip.</p>
        </div>
      </section>
      <section className="wrap block-space">
        <p className="kicker">Before you leave</p>
        <h2>Spot the gaps in your plan</h2>
        <div className="scenarios">
          <article><b>4:40 pm · Museum arrival</b><h3>Last entry was at four.</h3><p>Check closing times and allow enough time to get there and look around.</p></article>
          <article><b>₹1,500 · Daily budget</b><h3>Does that include the ride back?</h3><p>See how much you’ve accounted for and which missing fares could put you over budget.</p></article>
          <article><b>12:15 am · Overnight bus</b><h3>Which night is that?</h3><p>Follow your journey past midnight and catch overlaps with a stay or the next morning’s plans.</p></article>
        </div>
      </section>
      <section id="guide">
        <div className="wrap block-space split">
          <div><p className="kicker">How it works</p><h2>From first stop to last</h2>
            {steps.map(([title],i)=><button key={title} aria-pressed={step===i} aria-controls="instruction" onClick={()=>setStep(i)}><span>0{i+1}</span>{title}</button>)}
          </div>
          <div className="instruction">
            <div id="instruction" aria-live="polite"><p className="kicker">Step {step+1} of 5</p><h3>{steps[step]![0]}</h3><p>{steps[step]![1]}</p></div>
            <h4>Try a fictional itinerary</h4>
            {privateOpen ? <><p>Return to your guest draft in the auditor before loading an example.</p>{check}</> :
              <div className="home-actions"><button className="go" onClick={()=>navigate("day")}>Day trip demo</button><button className="go outline-go" onClick={()=>navigate("weekend")}>Weekend demo</button></div>}
          </div>
        </div>
      </section>
      <section className="wrap block-space" id="features">
        <p className="kicker">Features</p><h2>Make time for the stops you love</h2>
        <div className="home-tools">{features.map(([path,title,copy])=><article key={title}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={path}/></svg>
          <h3>{title}</h3><p>{copy}</p></article>)}</div>{check}
      </section>
      <section className="results"><div className="wrap block-space split">
        <div><p className="kicker">Reading your results</p><h2>How well does it fit?</h2>
          <p>Suggestions explore a limited set of options. An unfinished search can give you the best plan found so far without proving it’s the best possible one.</p></div>
        <dl><dt>Meets checked constraints</dt><dd>The details checked fit within your limits. Real conditions can still change.</dd>
          <dt>Confirmed conflict</dt><dd>A known cost or timing breaks a requirement, even in the best case.</dd>
          <dt>Needs confirmation</dt><dd>A detail is uncertain or missing. Unknown costs and times never count as confirmed zero.</dd></dl>
      </div></section>
      <section className="wrap block-space split">
        <div><p className="kicker">My trips</p><h2>Pick up where you left off</h2></div>
        <div><p>Verify your email with a manual code to save private itineraries to your dashboard. Update a trip on another device or manage your password and account from the navigation bar.</p>
          <div className="home-actions">{!user ? check : user.authenticated ? <button className="go" onClick={()=>navigate("trips")}>{user.verified?"My trips":"Verify email"}</button> :
            <><button className="go" onClick={()=>navigate("register")}>Create account</button><button className="go outline-go" onClick={()=>navigate("login")}>Sign in</button></>}</div></div>
      </section>
      <section className="wrap block-space split" id="faq">
        <h2>Frequently asked questions</h2>
        <div>{questions.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
      </section>
    </main>
    <footer><div className="wrap"><strong>TravelFit</strong><button onClick={()=>navigate("audit")}>Trip Auditor</button><a href="#guide">Getting started</a><a href="#faq">FAQ &amp; privacy</a>
      <p>Plans rely on your estimates. Confirm routes and costs before travel. Account email is processed by Brevo.</p></div></footer>
  </div>;
}
