import { expect, it } from "vitest";
import { auditRequest, guestAuditRequest, guestRepairRequest } from "../src/index.js";
import { example } from "./example.js";

const time = "2026-12-20T10:00+05:30";
const hours = { closed: false, open: time, close: "none", ticketCutoff: null, lastEntry: "none" };
const visit = { ...example.stops[0], name: "गुहा", hours, feePaise: [0, 0] };
const { version, ...base } = example;
const guest = { ...base, mode: "guest", stops: [visit], legs: example.legs.slice(0, 2) };
const accepts = (input: unknown) => guestAuditRequest.safeParse(input).success;

it("keeps request modes separate and rejects privileged metadata at every level", () => {
  expect(accepts(guest)).toBe(true);
  expect(accepts(example)).toBe(false);
  expect(auditRequest.safeParse(guest).success).toBe(false);
  for (const extra of [{ version }, { rulesVersion: "audit-1" }, { snapshot: {} }, { asOf: time },
    { kind: "verified" }, { refs: ["a"] }, { sourceId: "x" }]) {
    expect(accepts({ ...guest, ...extra })).toBe(false);
    expect(accepts({ ...guest, stops: [{ ...visit, ...extra }] })).toBe(false);
    expect(accepts({ ...guest, stops: [{ ...visit, hours: { ...hours, ...extra } }] })).toBe(false);
    expect(accepts({ ...guest, legs: [{ ...guest.legs[0], ...extra }, guest.legs[1]] })).toBe(false);
  }
});

it("bounds display names and IDs and requires unique occurrence keys", () => {
  for (const change of [{ name: " " }, { name: "x".repeat(101) }, { name: "a\nb" }, { name: "x\u202e" },
    { id: "" }, { id: "x".repeat(65) }, { id: "x y" }]) {
    expect(accepts({ ...guest, stops: [{ ...visit, ...change }] })).toBe(false);
  }
  expect(accepts({ ...guest, stops: [visit, visit], legs: example.legs.slice(0, 3) })).toBe(false);
});

it("binds all commitments and limits to a single Kolkata day", () => {
  for (const change of [{ date: "2026-02-30" }, { zone: "UTC" }, { depart: time.replace("+05:30", "Z") },
    { deadline: base.depart }, { deadline: time.replace("20T", "21T") }]) {
    expect(accepts({ ...guest, ...change })).toBe(false);
  }
  for (const change of [{ close: time }, { open: time.replace("20T", "21T") },
    { lastEntry: time, close: base.depart, open: null }, { ticketCutoff: undefined },
    { closed: true }, { open: "09:30" }]) {
    expect(accepts({ ...guest, stops: [{ ...visit, hours: { ...hours, ...change } }] })).toBe(false);
  }
});

it("rejects missing, fractional, reversed and out-of-bounds guest inputs", () => {
  for (const feePaise of [undefined, 0, [-1, 1], [1, 0], [1.1, 2], [0, 100_000_001]]) {
    expect(accepts({ ...guest, stops: [{ ...visit, feePaise }] })).toBe(false);
  }
  for (const duration of [0, "catalogue", 1441, 1.5, undefined]) {
    expect(accepts({ ...guest, stops: [{ ...visit, duration }] })).toBe(false);
  }
  for (const duration of [[2, 1], [-1, 2], [0, 1441], [0, 1.2]]) {
    expect(accepts({ ...guest, legs: guest.legs.map(l => ({ ...l, duration })) })).toBe(false);
  }
});

it("fits ten fully populated visits with bounded display text in the 16 KiB transport budget", () => {
  const full = { ...guest, stops: Array.from({ length: 10 }, (_, i) => ({
    ...visit, name: "ग".repeat(100), id: "v".repeat(63) + i, duration: 1440, breakAfter: 1440,
    feePaise: [100_000_000, 100_000_000],
    hours: { closed: false, open: time, close: base.deadline, lastEntry: time, ticketCutoff: time },
  })), legs: Array.from({ length: 11 }, () => ({ costPaise: [100_000_000, 100_000_000], duration: [1440, 1440] })) };
  expect(Buffer.byteLength(JSON.stringify(guestAuditRequest.parse(full)))).toBeLessThanOrEqual(16384);
});

it("keeps permissions separate from a complete guest itinerary", () => {
  const request = {itinerary:guest, flexibility:[]};
  expect(guestRepairRequest.safeParse(request).success).toBe(true);
  expect(accepts({...guest, flexibility:[]})).toBe(false);
  for (const change of [{revision:"override"}, {asOf:time}, {flexibility:undefined},
    {itinerary:example}, {itinerary:{...guest, legs:[]}}]) {
    expect(guestRepairRequest.safeParse({...request,...change}).success).toBe(false);
  }
});
it.each([-1,31,0.5,NaN,Infinity,"1",null])("rejects invalid repair delay %s", maxDelayMinutes=>{
  expect(guestRepairRequest.safeParse({itinerary:guest,flexibility:[{id:visit.id,maxDelayMinutes}]}).success).toBe(false);
});
it("requires unique existing IDs with no client-controlled indexes",()=>{
  const p={id:visit.id,maxDelayMinutes:30};
  const valid=(flexibility:unknown[])=>guestRepairRequest.safeParse({itinerary:guest,flexibility}).success;
  expect(valid([p])).toBe(true);
  expect(valid([{...p,maxDelayMinutes:0}])).toBe(true);
  for(const list of [[p,p],[{...p,index:0}],[{...p,id:"other"}],[{...p,id:""}],[{...p,id:"bad id"}]]) {
    expect(valid(list)).toBe(false);
  }
});
