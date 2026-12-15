import type { CatalogueResponse } from "@travelfit/contracts";

export type Estimate = { mode: "unknown" | "exact" | "range"; low: string; high: string };
export type Visit = {
  key: number;
  id: string;
  start: string;
  catalogue: boolean;
  minutes: string;
  rest: string;
};
export type Journey = { key: string; minutes: Estimate; fare: Estimate };
export type Draft = {
  release: CatalogueResponse;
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

export function blank(release: CatalogueResponse): Draft {
  return { release, date: "", depart: "", deadline: "", budget: "", extras: estimate(),
    visits: [], journeys: [], nextKey: 1 };
}

// Each directed edge belongs to two particular occurrences at particular entrances.
// A deleted edge is forgotten, even if the traveller later restores that order.
export function route(draft: Draft, visits: Visit[], release = draft.release): Draft {
  const old = new Map(draft.journeys.map(journey => [journey.key, journey]));
  const endpoints = visits.map(v => {
    const item = release.items.find(item => item.id === v.id);
    return [v.key, v.id, item?.entranceId ?? null];
  });
  const points = ["home", ...endpoints, "home"];
  const journeys = visits.length ? points.slice(1).map((to, i) => {
    const key = JSON.stringify([points[i], to]);
    return old.get(key) ?? { key, minutes: estimate(), fare: estimate() };
  }) : [];
  return { ...draft, release, visits, journeys };
}

export function add(draft: Draft): Draft {
  if (draft.visits.length >= 10) return draft;
  const visit = { key: draft.nextKey, id: "", start: "", catalogue: false, minutes: "", rest: "0" };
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
