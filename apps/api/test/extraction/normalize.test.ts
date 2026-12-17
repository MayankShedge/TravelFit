import { expect, it } from "vitest";
import { extractionCandidate } from "@travelfit/contracts";
import { extract, type Provider } from "../../src/extraction/extract.js";
import { groqSettings } from "../../src/extraction/groq.js";
import { newTrace, normalize } from "../../src/extraction/normalize.js";
import { smokeOnce } from "../../src/extraction/smoke.js";
import { empty } from "./evaluate.js";

const adapter = (raw: unknown): Provider => ({
  id: "groq", generate: async () => ({ json: JSON.stringify(raw) }),
});
const trip = empty(["Coral Pavilion"]);
const missing = { ...trip, legs: [] };
const leg = trip.legs[0]!;

it.each([1,4,10])("constructs only unknown slots for %i stops and is idempotent", n => {
  const expected = empty(Array<string>(n).fill("Oak Hall"));
  const raw = { ...expected, legs: [] };
  expect(extractionCandidate.safeParse(raw).success).toBe(false);
  const first = normalize(raw);
  expect(first).toEqual({ ok: true, data: expected });
  expect(raw.legs).toHaveLength(0);
  if (first.ok) expect(normalize(first.data)).toEqual(first);
});

it("preserves unsupported input and zero visits, rejects mixed and malformed data", async () => {
  const unsupported = { ...empty([]), unsupported: [{ kind: "other", excerpt: "Visit" }] };
  expect(await smokeOnce(adapter(unsupported))).toMatchObject({ accepted: true, correct: false,
    trace: { normalizedLegs: 0, constructed: false } });
  for (const raw of [empty([]), { ...unsupported, legs: [leg] }, { ...missing, unsupported: unsupported.unsupported },
    { ...missing, verified: true }, { ...missing, legs: null }, { ...missing, legs: [{}] }]) {
    expect(await smokeOnce(adapter(raw))).toMatchObject({ accepted: false, trace: { constructed: false } });
  }
});

it.each([1,3,12])("never fills or trims an ambiguous array of length %i", async n => {
  const result = await smokeOnce(adapter({ ...trip, legs: Array(n).fill(leg) }));
  expect(result).toMatchObject({ accepted: false, diagnostic: { path: "legs",
    rule: n > 11 ? "TOO_LARGE" : "JOURNEY_COUNT_MISMATCH" } });
});

it("preserves distinct supplied inbound and return associations", async () => {
  const c = empty(["Oak Hall"]);
  c.legs[0]!.duration = { value: [5,5], excerpt: "Outbound 5 minutes" };
  c.legs[1]!.costPaise = { value: [300,300], excerpt: "Return ₹3" };
  expect(await extract({ text: "Outbound 5 minutes. Oak Hall. Return ₹3" }, groqSettings, adapter(c)))
    .toMatchObject({ ok: true, candidate: c });
});

it("rehearses both symptoms with invented casing, not a replay of discarded content", async () => {
  const stop = { ...trip.stops[0], start: { value: "10:00", excerpt: "10:00" },
    duration: { value: 45, excerpt: "45 minutes" }, feePaise: { value: [0,0], excerpt: "ENTRY is free" } };
  const report = await smokeOnce(adapter({ ...missing, stops: [stop] }));
  expect(report).toMatchObject({ accepted: true, correct: true, trace: {
    visits: 1, rawLegs: 0, normalizedLegs: 2, constructed: true,
    quotes: expect.arrayContaining([expect.objectContaining({ exact: false, resolution: "formatting" })]),
  } });
  expect(JSON.stringify(report)).not.toMatch(/Pavilion|ENTRY|minutes/);
});

it.each(["Entry is free", "entry IS Free", "Entry  is\tfree", "Entry is free."])("returns actual source for %s", async excerpt => {
  const trace = newTrace();
  const raw = { ...empty([]), extrasPaise: { value: [0,0], excerpt } };
  const result = await extract({ text: "Entry is free" }, groqSettings, adapter(raw), undefined, undefined, trace);
  expect(result).toMatchObject({ ok: true, candidate: { extrasPaise: { excerpt: "Entry is free" } } });
  expect(trace.quotes[0]?.exact).toBe(excerpt === "Entry is free");
});

it.each([
  ["Free and free", "FREE", 0], ["No charge", "Free", 0], ["Free", "Complimentary", 0],
  ["Entry is not free", "FREE", 0], ["Not FREE", "Not FREE", 0], ["Budget ₹50", "Budget ₹51", 5100],
  ["Budget ₹50", "budget ₹50", 5100], ["Budget ₹5.00", "budget ₹500", 50000],
  ["Budget ₹5.25", "budget ₹5", 500], ["Budget ₹5 each", "budget ₹5", 500],
  ["Budget ₹5 per  person", "budget ₹5", 500], ["Around ₹5", "₹5", 500],
  ["Budget approx. ₹5", "₹5", 500], ["Budget ₹5", "budget ₹5.", 500],
])("refuses unsafe source %s with %s", async (text, excerpt, value) => {
  const raw = { ...empty([]), capPaise: { value, excerpt } };
  expect(await extract({ text }, groqSettings, adapter(raw))).toEqual({ ok: false, code: "unsupported_source" });
});

it("rejects a repeated folded span with only safe path metadata", async () => {
  const trace = newTrace();
  const raw = { ...empty([]), capPaise: { value: 0, excerpt: "FREE" } };
  const result = await extract({ text: "Free and free" }, groqSettings, adapter(raw), undefined, undefined, trace);
  expect(result.ok).toBe(false);
  expect(trace.quotes).toEqual([{ path: "capPaise", exact: false, multiple: true, formattingMatch: false }]);
});
