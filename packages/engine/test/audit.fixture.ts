// Synthetic guest audit. Only the fixture converts a dated ISO timestamp.
import {
  epochMinute, minutes, paise, span,
  type CatalogueEntry, type Snapshot, type Trip,
} from "../src/index.js";

const nine = Date.parse("2026-12-20T09:00:00+05:30") / 60000;
export const at = (offset: number) => epochMinute(nine + offset);
export const unknown = { kind: "unknown", refs: [] } as const;
export const supplied = (amount: number) => ({
  kind: "traveller", refs: [], value: span(paise(amount), paise(amount)),
} as const);
export const duration = (min: number, max = min) => ({
  kind: "traveller", refs: [], value: span(minutes(min), minutes(max)),
} as const);

export function fixture() {
  const ids = ["A", "B", "C", "D"];
  const entries = new Map<string, CatalogueEntry>();
  for (const id of ids) {
    entries.set(id, {
      fee: { kind: "verified", refs: [id + "-fee"], value: span(paise(25000), paise(25000)) },
      hours: {
        kind: "verified", refs: [id + "-hours"],
        value: { closed: false, open: at(0), close: at(540), lastEntry: null, ticketCutoff: null },
      },
    });
  }
  const snapshot: Snapshot = {
    version: "demo-1", asOf: "2026-12-14T09:00:00Z", rulesVersion: "audit-1", entries,
  };
  const trip: Trip = {
    depart: at(0), deadline: at(300), cap: paise(120000), extras: supplied(5000),
    stops: ids.map((id, i) => ({
      id, start: at(30 + 60 * i), duration: duration(45), breakAfter: minutes(0),
    })),
    legs: [
      ...[30, 15, 15, 15].map(time => ({ duration: duration(time), cost: supplied(5000) })),
      { duration: duration(40, 60), cost: unknown },
    ],
  };
  const corrected: Trip = {
    ...trip, deadline: at(315), cap: paise(125000),
    legs: [...trip.legs.slice(0, 4), { duration: duration(40, 60), cost: supplied(0) }],
  };
  return { trip, snapshot, entries, corrected };
}
