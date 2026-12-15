import { useState } from "react";
import type { CatalogueResponse } from "@travelfit/contracts";
import { Card, Icon } from "./ui";

type Item = CatalogueResponse["items"][number];

function Attraction({ item }: { item: Item }) {
  return <details>
    <summary>
      <span className="min-w-0">
        <strong>{item.name}</strong>
        <span className="mt-1 flex items-center gap-1.5 text-sm text-muted">
          <Icon name="gate" />{item.entrance}
        </span>
      </span>
      <Icon name="down" />
    </summary>
    <dl>
      <div><dt>Entry fee</dt><dd>{item.evidence.fee}</dd></div>
      <div><dt>Opening hours</dt><dd>{item.evidence.hours}</dd></div>
      <div><dt>Visit duration</dt><dd>{item.evidence.visitDuration}</dd></div>
    </dl>
    <p className="px-5 pb-5 text-sm text-muted">Recorded details still need verification.</p>
  </details>;
}

export function Catalogue({ data }: { data: CatalogueResponse }) {
  const [destination, setDestination] = useState("");
  const groups = new Map<string, Item[]>();
  for (const item of data.items) {
    const id = item.destination.id;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(item);
  }

  return <>
    <div className="my-5 flex flex-wrap items-center justify-between gap-3">
      <label className="field">
        <Icon name="filter" /><span className="sr-only">Filter by destination</span>
        <select value={destination} onChange={event => setDestination(event.target.value)}>
          <option value="">All destinations</option>
          {[...groups].map(([id, items]) =>
            <option key={id} value={id}>{items[0]!.destination.name}</option>)}
        </select>
        <Icon name="down" />
      </label>
      <span className="text-sm text-muted">Version <code>{data.version}</code></span>
    </div>
    <div className="grid items-start gap-5 md:grid-cols-2">
      {[...groups].map(([id, items]) => destination && destination !== id ? null :
        <Card key={id}>
          <div className="card-title">
            <Icon name="pin" /><h3>{items[0]!.destination.name}</h3>
            <span className="ml-auto text-sm text-muted">{items.length} {items.length === 1 ? "attraction" : "attractions"}</span>
          </div>
          {items.map(item => <Attraction key={item.id} item={item} />)}
        </Card>)}
    </div>
  </>;
}
