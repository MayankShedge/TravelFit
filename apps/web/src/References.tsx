import { useEffect, useState } from "react";
import type { Landmark, ReferenceResponse } from "@travelfit/contracts";
import type { createClient } from "./client";

export function Source({ place }: { place: Landmark }) {
  const href = "https://www.wikidata.org/w/index.php?title=" + place.wikidata + "&oldid=" + place.revision;
  return <span className="hint">Landmark only · <a href={href} target="_blank" rel="noopener noreferrer">
    Wikidata {place.wikidata}</a> · CC0 · Retrieved {place.retrieved}</span>;
}

type Props = { api: ReturnType<typeof createClient>; select: (place: Landmark) => void };

function Places({ api, select }: Props) {
  const [result, setResult] = useState<ReferenceResponse | "failed">();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api.references(signal).then(({ data }) => {
      if (!signal.aborted) setResult(data.items.length === 2 ? data : "failed");
    }).catch(() => {
      if (!signal.aborted) setResult("failed");
    });
    return () => controller.abort();
  }, [api]);

  if (!result) return <p role="status">Finding places…</p>;
  if (result === "failed") return <p role="alert">Places unavailable. Use + Add visit to enter a name manually.</p>;
  const distance = result.items[0]!.nearby.straightLineMetres;
  return <div className="panel reference-panel">
    <h3>South Mumbai pilot · Two places</h3>
    <p>About {distance} m apart in a straight line. Walking and driving distances are unknown.</p>
    <p className="hint">Only the name is filled in. Entrances, times, prices and opening rules are unverified.</p>
    {result.items.map(place => <div className="reference-place" key={place.id}>
      <div><strong>{place.name}</strong> · {place.category}<br/><Source place={place}/></div>
      <button type="button" className="outline-action" aria-label={"Add " + place.name}
        onClick={() => select(place)}>Add visit</button>
    </div>)}
  </div>;
}

export function References(props: Props) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="outline-action" aria-expanded={open}
      onClick={() => setOpen(!open)}>South Mumbai pilot · {open ? "Hide places" : "Browse places"}</button>
    {open && <Places {...props} select={place => { setOpen(false); props.select(place); }}/>}
  </>;
}
