import type { CatalogueResponse, Landmark } from "@travelfit/contracts";

export type Estimate = { mode: "unknown" | "exact" | "range"; low: string; high: string };
export type Limit = { mode: "unknown" | "none" | "time"; time: string };
export const limits = ["open", "close", "ticketCutoff", "lastEntry"] as const;
export type GuestDetails = {
  reference?: Landmark | undefined;
  name: string;
  durationKnown: boolean;
  admission: Estimate;
  closure: "unknown" | "open" | "closed";
  limits: Record<typeof limits[number], Limit>;
};
export type Visit = {
  key: number;
  id: string;
  start: string;
  catalogue: boolean;
  guest?: GuestDetails;
  minutes: string;
  rest: string;
};
export type Journey = {
  key: string; minutes: Estimate; fare: Estimate;
  confirmed?: { departures: [string,string]; source: "original" | "alternative" };
};
export type Draft = {
  release: CatalogueResponse | null;
  illustrative?: boolean;
  checkWindows?: boolean;
  date: string;
  depart: string;
  deadline: string;
  budget: string;
  extras: Estimate;
  visits: Visit[];
  journeys: Journey[];
  nextKey: number;
};

export function estimate(low = "", high = ""): Estimate {
  return { mode: high ? "range" : low ? "exact" : "unknown", low, high };
}

export function blank(release: CatalogueResponse | null): Draft {
  return { release, date: "", depart: "", deadline: "", budget: "", extras: estimate(),
    visits: [], journeys: [], nextKey: 1 };
}

// Each directed edge belongs to two particular occurrences at particular entrances.
// A deleted edge is forgotten, even if the traveller later restores that order.
export function route(draft: Draft, visits: Visit[], release = draft.release): Draft {
  const old = new Map(draft.journeys.map(journey => [journey.key, journey]));
  const endpoints = visits.map(v => {
    if (v.guest) return [v.key, v.guest.name];
    const item = release?.items.find(item => item.id === v.id);
    return [v.key, v.id, item?.entranceId ?? null];
  });
  const points = ["home", ...endpoints, "home"];
  const journeys = visits.length ? points.slice(1).map((to, i) => {
    const key = JSON.stringify([points[i], to]);
    return old.get(key) ?? { key, minutes: estimate(), fare: estimate() };
  }) : [];
  return { ...draft, release, visits, journeys };
}

export function add(draft: Draft, reference?: Landmark): Draft {
  if (draft.visits.length >= 10) return draft;
  const visit: Visit = { key: draft.nextKey, id: "", start: "", catalogue: false, minutes: "", rest: "0" };
  if (!draft.release) {
    visit.id = "v" + visit.key;
    visit.guest = guestDetails();
    if (reference) {
      visit.guest.name = reference.name;
      visit.guest.reference = reference;
    }
  }
  return { ...route(draft, [...draft.visits, visit]), nextKey: draft.nextKey + 1 };
}

export function move(draft: Draft, index: number, offset: -1 | 1): Draft {
  const visits = [...draft.visits];
  if (!visits[index] || !visits[index + offset]) return draft;
  visits.splice(index + offset, 0, ...visits.splice(index, 1));
  return route(draft, visits);
}

export function demo(release: CatalogueResponse): Draft | undefined {
  const ids = ["tf23_A", "tf23_B", "tf23_C", "tf23_D"];
  if (release.dataset !== "synthetic" || release.version !== "tf23_demo" ||
      !ids.every(id => release.items.some(item => item.id === id))) return;
  const visits = ["09:30", "10:30", "11:30", "12:30"].map((start, index) => ({
    key: index + 1, id: ids[index]!, start, catalogue: true, minutes: "", rest: "0",
  }));
  const draft = route(blank(release), visits);
  return { ...draft, date: "2026-12-20", depart: "09:00", deadline: "14:00", budget: "1200",
    extras: estimate("50"), nextKey: 5,
    journeys: draft.journeys.map((leg, i) => ({
      ...leg, minutes: i === 4 ? estimate("40", "60") : estimate(i ? "15" : "30"),
      fare: i === 4 ? estimate() : estimate("50"),
    })),
  };
}

function limit(time = ""): Limit {
  return { mode: time === "none" ? "none" : time ? "time" : "unknown", time: time === "none" ? "" : time };
}

export function guestDetails(): GuestDetails {
  return { name: "", durationKnown: false, admission: estimate(), closure: "unknown",
    limits: { open: limit(), close: limit(), ticketCutoff: limit(), lastEntry: limit() } };
}

// Fictional four-stop example from docs/API.md. All inputs remain editable assumptions.
export function guestExample(): Draft {
  const rows = [
    ["Hill garden", "09:00", "60", "0", "0", "09:00", "17:00"],
    ["Cave walk", "11:00", "90", "30", "25", "09:00", "12:20"],
    ["Local museum", "13:30", "60", "0", "50", "10:00", "16:30"],
    ["Lake viewpoint", "15:30", "45", "0", "0", "08:00", "17:30"],
  ] as const;
  const draft = route(blank(null), rows.map(([name, start, minutes, rest, fee, open, close], i) => ({
    key: i + 1, id: "v" + (i + 1), catalogue: false, start, minutes, rest,
    guest: { name, durationKnown: true, admission: estimate(fee), closure: "open",
      limits: { open: limit(open), close: limit(close), lastEntry: limit("none"),
        ticketCutoff: limit(i === 1 ? "" : "none") } },
  })));
  const times = [["120", "150"], ["25", "45"], ["15", "30"], ["20", "40"], ["120", "150"]];
  return { ...draft, illustrative: true, date: "2026-12-20", depart: "06:30", deadline: "19:00",
    budget: "2000", nextKey: 5, extras: estimate("200", "300"),
    journeys: draft.journeys.map((leg, i) => ({
      ...leg, minutes: estimate(...times[i]!), fare: estimate(i === 0 || i === 4 ? "400" : "100"),
    })) };
}

// Preserve raw text while editing. A hidden upper bound is inactive until restored.
export function singleValue(value: Estimate, low: string): Estimate {
  return { ...value, low, mode: low === "" ? "unknown" : "exact" };
}

export function unanswered(value: Estimate) {
  return value.mode === "unknown" || (value.mode === "range" && !value.low && !value.high);
}
