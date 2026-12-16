import { expect, it } from "vitest";
import { extractionInput, extractionCandidate, groundedCandidate } from "../src/index.js";

const text = "Oak Hall at 09:00. Entry free. Budget ₹20.05.";
const base = {
  date: null, depart: null, deadline: null, capPaise: null, extrasPaise: null,
  stops: [], legs: [], issues: [], unsupported: [],
};
const stop = {
  name: { value: "Oak Hall", excerpt: "Oak Hall" }, start: { value: "09:00", excerpt: "09:00" },
  duration: null, breakAfter: null, feePaise: null, closed: null, open: null, close: null, ticketCutoff: null, lastEntry: null,
};
const leg = { costPaise: null, duration: null };
const partial = { ...base, stops: [stop], legs: [leg, leg] };
const accepted = (patch: object) => extractionCandidate.safeParse({ ...partial, ...patch }).success;
const visit = (patch: object) => accepted({ stops: [{ ...stop, ...patch }] });

it("bounds traveller text and accepts no model settings from the browser", () => {
  expect(extractionInput.parse({ text })).toEqual({ text });
  for (const raw of [{ text: " " }, { text: "x".repeat(6001) }, { text, model: "override" }, { text: "\0" }])
    expect(extractionInput.safeParse(raw).success).toBe(false);
});

it("accepts partial visits and keeps zero, unknown and absent restrictions distinct", () => {
  expect(groundedCandidate({ text }, partial)?.stops[0]?.feePaise).toBeNull();
  const free = { ...stop, feePaise: { value: [0,0], excerpt: "Entry free" } };
  expect(groundedCandidate({ text }, { ...partial, stops: [free] })?.stops[0]?.feePaise?.value).toEqual([0,0]);
  expect(visit({ ticketCutoff: { value: "none", excerpt: "No cutoff" } })).toBe(true);
  expect(visit({ closed: { value: true, excerpt: "Closed" }, close: stop.start })).toBe(false);
});

it("rejects invalid amounts, durations, dates, relative clocks and range order", () => {
  for (const value of [-1, 0.1, 100000001]) expect(accepted({ capPaise: { value, excerpt: text } })).toBe(false);
  for (const value of [0, 1441, 1.5]) expect(visit({ duration: { value, excerpt: text } })).toBe(false);
  for (const value of ["evening", "24:00", "08:00Z", "10:30:00"]) expect(visit({ start: { value, excerpt: text } })).toBe(false);
  expect(accepted({ date: { value: "2027-02-29", excerpt: text } })).toBe(false);
  for (const value of [[2,1], [1], [0,1,2]]) expect(visit({ feePaise: { value, excerpt: text } })).toBe(false);
});

it("blocks mixed unsupported routes, extra stops, bad legs, fake evidence and model IDs", () => {
  const unsupported = [{ kind: "too_many_stops", excerpt: "eleven visits" }];
  expect(extractionCandidate.safeParse({ ...base, unsupported }).success).toBe(true);
  expect(accepted({ unsupported })).toBe(false);
  expect(accepted({ stops: Array(11).fill(stop), legs: Array(12).fill(leg) })).toBe(false);
  expect(accepted({ legs: [] })).toBe(false);
  expect(accepted({ verdict: "safe" })).toBe(false);
  expect(visit({ verified: true })).toBe(false);
  expect(visit({ id: "v1" })).toBe(false);
});

it("requires genuine excerpts and a null field at each ambiguity path", () => {
  for (const path of ["stops[0].name", "stops[2].feePaise", "__proto__"])
    expect(accepted({ issues: [{ kind: "ambiguous", path, excerpt: text }] })).toBe(false);
  expect(groundedCandidate({ text }, { ...partial, issues: [{ kind: "relative", path: "date", excerpt: "tomorrow" }] })).toBeUndefined();
  expect(groundedCandidate({ text }, { ...partial, stops: [{ ...stop, name: { value: "Fake", excerpt: text } }] })).toBeUndefined();
});

it("checks paise against excerpts but cannot certify which expense a quoted price belongs to", () => {
  const fee = (n: number, excerpt: string) => groundedCandidate({ text }, {
    ...partial, stops: [{ ...stop, feePaise: { value: [n,n], excerpt } }],
  });
  expect(fee(9900, "Entry ₹99")).toBeUndefined();
  expect(fee(9900, "Entry free")).toBeUndefined();
  expect(fee(2005, "Budget ₹20.05")).toBeDefined(); // Semantic error for review and evaluation.
});

it("rejects cropped per-person or approximate amounts and invented dates and clocks", () => {
  const capPaise = { value: 50000, excerpt: "₹500" };
  for (const source of ["Budget ₹500 each", "Spend around ₹500", "₹500 per person"])
    expect(groundedCandidate({ text: source }, { ...base, capPaise })).toBeUndefined();
  expect(groundedCandidate({ text: "Next Sunday" }, { ...base,
    date: { value: "2027-01-03", excerpt: "Next Sunday" } })).toBeUndefined();
  expect(groundedCandidate({ text: "by evening" }, { ...base,
    deadline: { value: "18:00", excerpt: "by evening" } })).toBeUndefined();
});
