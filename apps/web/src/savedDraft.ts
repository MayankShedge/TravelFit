import { tripInputs, type TripInputs, type CatalogueResponse, type ReferenceResponse } from "@travelfit/contracts";
import type { Draft, GuestDetails, Visit } from "./draft";
import type { WeekendDraft } from "./weekendDraft";

// Persist the editor, never the reduced audit request or the editor's audit/preview state.
export function saveDay(d: Draft) {
  const { release } = d;
  return tripInputs.parse({
    schemaVersion:1, kind:"single_day", date:d.date, depart:d.depart, deadline:d.deadline,
    budget:d.budget, extras:d.extras, nextKey:d.nextKey, journeys:d.journeys,
    checkWindows:!!d.checkWindows, illustrative:!!d.illustrative,
    release:release && { version:release.version, dataset:release.dataset },
    visits:d.visits.map(({guest,...visit}) => {
      const ref=guest?.reference;
      return { ...visit, entranceId:release?.items.find(item=>item.id===visit.id)?.entranceId ?? null,
        ...(guest && {guest:{ ...guest, reference:ref && {id:ref.id,revision:ref.revision} }}) };
    }),
  });
}

export function saveWeekend(d: WeekendDraft) {
  return tripInputs.parse({ schemaVersion:1, kind:"multi_day", date:d.date, datePending:d.datePending,
    deadline:d.deadline, budget:d.budget, serial:d.serial, synthetic:d.synthetic, days:d.days,
    stops:d.stops, legs:d.legs, nights:d.nights });
}

type Sources = { catalogue?: CatalogueResponse; references?: ReferenceResponse };
type Restoration = { requiresAudit:true } & (
  | {status:"unavailable"|"changed"}
  | {status:"single_day"; draft:Draft}
  | {status:"multi_day"; draft:WeekendDraft}
);

// Resolve against fresh validated sources. Never construct a catalogue entry from user JSON.
// A failed resolution keeps the saved document intact and returns no usable audit input.
export function restoreTrip(input:TripInputs, sources:Sources = {}):Restoration {
  const data=tripInputs.parse(input);
  if (data.kind==="multi_day") {
    const {schemaVersion,kind,...draft}=data;
    return {status:kind,requiresAudit:true,draft};
  }
  const {schemaVersion,kind,release,visits,journeys,...rest}=data;
  const catalogue=release ? sources.catalogue : null;
  if (release && !catalogue) return {status:"unavailable",requiresAudit:true};
  if (release && (release.version!==catalogue?.version || release.dataset!==catalogue.dataset))
    return {status:"changed",requiresAudit:true};

  const rows: Visit[] = [];
  for (const {entranceId,guest,...visit} of visits) {
    if (catalogue && visit.id) {
      const current=catalogue.items.find(item=>item.id===visit.id);
      if (!current) return {status:"unavailable",requiresAudit:true};
      if (current.entranceId!==entranceId) return {status:"changed",requiresAudit:true};
    }
    if (!guest) { rows.push(visit); continue; }
    const {reference,...fields}=guest;
    const details:GuestDetails=fields;
    if (reference) {
      const place=sources.references?.items.find(item=>item.id===reference.id);
      if (!place) return {status:"unavailable",requiresAudit:true};
      if (place.revision!==reference.revision || place.name!==guest.name)
        return {status:"changed",requiresAudit:true};
      details.reference=place;
    }
    rows.push({...visit,guest:details});
  }
  return {status:kind,requiresAudit:true,draft:{...rest, release:catalogue ?? null, visits:rows,
    journeys:journeys.map(({confirmed,...quote})=>confirmed ? {...quote,confirmed} : quote)}};
}
