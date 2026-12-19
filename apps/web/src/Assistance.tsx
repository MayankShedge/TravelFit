import type { Landmark } from "@travelfit/contracts";
import { limits, type Draft, type GuestDetails } from "./draft";

const guides = {
  csmvs: {
    url: "https://www.csmvs.in/visit-us.html", label: "Museum visitor guide",
    tip: "Check the ticket category, closure dates and counter hours. Last admission may differ.",
  },
  "gateway-india": {
    url: "https://mumbaicity.gov.in/en/tourist-place/gateway-of-india/", label: "Mumbai City visitor guide",
    tip: "Use this for location and access context. Confirm any restrictions for your date separately.",
  },
};

export function VisitorGuide({ place }: {place: Landmark}) {
  const guide = guides[place.id];
  return <p className="hint">
    <a href={guide.url} target="_blank" rel="noopener noreferrer">{guide.label} (external)</a>
    {" · "}{guide.tip} Confirm the visitor entrance before planning travel.
  </p>;
}

const names = { open: "Opening", close: "Closing", ticketCutoff: "Ticket sales cutoff", lastEntry: "Last admission" };
type Shortcut = [field: string, label: string];

function missing(guest: GuestDetails): Shortcut[] {
  const fields: Shortcut[] = [];
  if (guest.closure === "unknown") fields.push(["closed","Open on trip date"]);
  if (guest.closure !== "closed") {
    for (const key of limits) if (guest.limits[key].mode === "unknown") fields.push([key,names[key]]);
  }
  if (!guest.durationKnown) fields.push(["duration","Visit duration"]);
  if (guest.admission.mode === "unknown") fields.push(["fee","Admission price"]);
  return fields;
}

// Use the current editor keys, never text from the server, to navigate the form.
export function Assistance({ draft, review }: { draft: Draft; review: (key:string) => void }) {
  const { visits, journeys } = draft;
  if (!visits.some(v => v.guest?.reference)) return null;
  const groups: { title:string; prefix:string; fields:Shortcut[] }[] = [];
  visits.forEach(({guest},i) => {
    if (!guest?.reference) return;
    const fields = missing(guest);
    if (fields.length) groups.push({title:"Visit "+(i+1)+" · "+guest.name, prefix:"v"+i+".", fields});
  });
  const visit = (i:number) => visits[i] ? "Visit "+(i+1) : "Origin";
  journeys.forEach(({minutes,fare},i) => {
    if (!visits[i-1]?.guest?.reference && !visits[i]?.guest?.reference) return;
    const fields: Shortcut[] = [];
    if (minutes.mode === "unknown") fields.push(["minutes","Travel time"]);
    if (fare.mode === "unknown") fields.push(["fare","Fare"]);
    if (fields.length) groups.push({title:visit(i-1)+" → "+visit(i),prefix:"j"+i+".",fields});
  });
  if (!groups.length) return null;
  return <section className="assistance" aria-label="Missing pilot details">
    <h3>Fill in missing details</h3>
    <p className="hint">Choose a field to review. Your entries are assumptions. Use ₹0 or No restriction only when confirmed.</p>
    {groups.some(g=>g.prefix.startsWith("v")) && <p className="hint">Allow time for your visit and queues. Check opening and entry rules for {draft.date}.</p>}
    {groups.some(g=>g.prefix.startsWith("j")) && <p className="hint">Check each direction for your transport and departure time. Landmark distance cannot predict travel time.</p>}
    {groups.map(({title,prefix,fields}) =>
      <details key={prefix} open={visits.length === 1}>
        <summary>{title}</summary>
        <div className="actions">{fields.map(([field,label]) =>
          <button type="button" key={field} className="outline-action" aria-label={label+" · "+title}
            onClick={() => review(prefix+field)}>{label}</button>)}</div>
      </details>)}
  </section>;
}
