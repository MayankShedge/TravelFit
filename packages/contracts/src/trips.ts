import { z } from "zod";
import { catalogueId, connection, times } from "./itinerary-fields.js";
import { landmark } from "./references.js";

export const TRIP_BYTES = 64 * 1024;
export const TRIP_BODY_BYTES = TRIP_BYTES + 2048;
export const TRIP_LIMIT = 20;
export const tripId = z.uuid();
const title = z.string().trim().min(1).max(120);
const text = z.string().max(100);
const safeText = (s: string) => !/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069\uD800-\uDFFF]/u.test(s);
const clock = z.string().regex(/^(?:([01]\d|2[0-3]):[0-5]\d)?$/);
const date = z.union([z.literal(""), z.iso.date().min(10).refine(s => s >= "1970-01-01")]);
const serial = z.int().min(1).max(2147483647);
const minute = z.string().max(16).regex(/^\d*$/).refine(s => Number(s) <= 1440);
const cost = z.string().max(19).regex(/^(?:\d{1,16}(?:\.\d{1,2})?)?$/).refine(s => Number(s) <= 1_000_000);

// Keep blanks, inactive upper bounds and exact decimal text. These are editor
// inputs, never arithmetic operands. Audit validation still decides usability.
const estimate = (value: z.ZodString) => z.strictObject({
  mode: z.enum(["unknown","exact","range"]), low: value, high: value,
}).refine(e => e.mode !== "range" || !e.low || !e.high || Number(e.low) <= Number(e.high));
const amount = estimate(cost);
const duration = estimate(minute);
const limit = z.strictObject({mode:z.enum(["unknown","none","time"]),time:clock});
const limits = z.strictObject({open:limit,close:limit,lastEntry:limit,ticketCutoff:limit});
const details = z.strictObject({
  name:text.refine(safeText), durationKnown:z.boolean(), admission:amount,
  closure:z.enum(["unknown","open","closed"]), limits,
});
const common = {
  schemaVersion:z.literal(1), date, deadline:clock, budget:cost,
};
const visit = z.strictObject({
  key:serial, id:z.union([catalogueId,z.literal("")]), start:clock,
  catalogue:z.boolean(), minutes:minute, rest:minute, entranceId:catalogueId.nullable(),
  guest:details.extend({reference:landmark.pick({id:true,revision:true}).optional()}).optional(),
});
const dayJourney = z.strictObject({
  key:z.string().max(512), minutes:duration, fare:amount,
  confirmed:z.strictObject({departures:times.unwrap(),source:z.enum(["original","alternative"])}).optional(),
});
const singleDay = z.strictObject({
  ...common, kind:z.literal("single_day"), depart:clock, extras:amount,
  release:z.strictObject({dataset:z.enum(["real","synthetic"]),version:catalogueId}).nullable(),
  illustrative:z.boolean(), checkWindows:z.boolean(), nextKey:serial,
  visits:z.array(visit).max(10), journeys:z.array(dayJourney).max(11),
}).refine(d => {
  if (d.release && (d.checkWindows || d.illustrative)) return false;
  if (new Set(d.visits.map(v=>v.key)).size !== d.visits.length) return false;
  if (d.visits.some(v => v.key >= d.nextKey || (d.release
    ? v.guest !== undefined || (!v.id && v.entranceId !== null)
    : !v.guest || v.catalogue || v.id !== "v"+v.key || v.entranceId !== null))) return false;
  // The day editor binds each directed quote to occurrence + name or entrance.
  const endpoints = ["home",...d.visits.map(v=>v.guest ? [v.key,v.guest.name] : [v.key,v.id,v.entranceId]),"home"];
  return d.journeys.length === (d.visits.length ? d.visits.length+1 : 0) &&
    d.journeys.every((j,i)=>j.key===JSON.stringify(endpoints.slice(i,i+2)) && (!j.confirmed || d.checkWindows));
});

const dayIndex = z.int().min(0).max(2);
const weekend = z.strictObject({
  ...common, kind:z.literal("multi_day"), serial, synthetic:z.boolean(), datePending:z.boolean(),
  days:z.array(z.strictObject({budget:cost,extras:amount})).min(2).max(3),
  stops:z.array(z.strictObject({
    id:z.string().regex(/^v[1-9]\d{0,9}$/), day:dayIndex, guest:details, start:clock,
    duration, rest:minute, next:z.array(limits.keyof()).max(4).refine(a=>new Set(a).size===a.length),
  })).max(10),
  legs:z.array(connection.extend({
    day:dayIndex, depart:clock, fare:amount, minutes:duration,
    window:z.enum(["unknown","point","range"]), low:clock, high:clock, next:z.boolean(),
  })).max(11),
  nights:z.array(z.strictObject({
    kind:z.enum(["unknown","stay","journey"]),edge:z.string().max(129),
    start:clock,end:clock,cost:amount,
  })).min(1).max(2),
}).refine(d => {
  const ids=["@origin",...d.stops.map(s=>s.id),"@return"];
  return d.days.length===d.nights.length+1 && new Set(ids).size===ids.length &&
    d.stops.every((s,i)=>Number(s.id.slice(1))<d.serial && s.day<d.days.length &&
      s.day>=(d.stops[i-1]?.day ?? 0)) &&
    d.legs.length===(d.stops.length ? d.stops.length+1 : 0) &&
    d.legs.every((l,i)=>l.from===ids[i] && l.to===ids[i+1] && l.day<d.days.length && (i>0 || !l.day)) &&
    d.nights.every((n,i)=>!n.edge || d.legs.some(l=>l.day===i && l.from+">"+l.to===n.edge));
});

export const tripInputs = z.discriminatedUnion("kind",[singleDay,weekend]);
export type TripInputs = z.infer<typeof tripInputs>;
const revision = z.int().positive().max(2147483647);
export const createTrip = z.strictObject({title:title.refine(safeText),inputs:tripInputs});
export const updateTrip = createTrip.extend({expectedRevision:revision});
export const removeTrip = z.strictObject({expectedRevision:revision});

const timestamp = z.iso.datetime({precision:6}).refine(s=>s>="1970" && s.endsWith("Z"));
const position = z.strictObject({createdAt:timestamp,id:tripId});
export const tripPage = z.strictObject({
  limit:z.string().regex(/^(?:[1-9]|10)$/).default("10").transform(Number),
  cursor:z.string().max(72).transform(value=>{
    const [createdAt,id,...rest]=value.split("~");
    return rest.length ? null : {createdAt,id};
  }).pipe(position).optional(),
});
const summary = position.extend({
  title:title.refine(safeText), revision, updatedAt:timestamp, schemaVersion:z.literal(1),
  kind:z.enum(["single_day","multi_day"]), synthetic:z.boolean(),
});
export const savedTrip = summary.extend({inputs:tripInputs,requiresAudit:z.literal(true)})
  .refine(t=>t.kind===t.inputs.kind && t.synthetic===isSynthetic(t.inputs));
export const tripList = z.strictObject({
  total:z.int().min(0).max(TRIP_LIMIT),
  items:z.array(summary.extend({date,dayCount:z.int().min(1).max(3)})
    .refine(item=>(item.kind==="single_day")===(item.dayCount===1))).max(10),nextCursor:z.string().max(72).refine(value=>tripPage.safeParse({cursor:value}).success).nullable(),
});
export function isSynthetic(d: TripInputs) {
  return d.kind==="multi_day" ? d.synthetic : d.illustrative || d.release?.dataset==="synthetic";
}
