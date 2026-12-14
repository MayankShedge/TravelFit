import { expect, it } from "vitest";
import fc from "fast-check";
import { resolveEvidence } from "../src/catalogue/evidence.js";

const date = "2026-12-20";
const now = "2026-12-14T09:00:00Z";
const fee = {
  id: "a", field: "fee", value: [0, 0], status: "verified",
  validFrom: "2026-12-01", validTo: "2026-12-31",
  checkedAt: "2026-12-01T00:00:00.000000Z", reviewBy: "2027-01-01T00:00:00.000000Z",
  source: { id: "one", citation: "Synthetic only", reuseBasis: "test", cleared: true },
};
const window = { closed: false, open: "09:00", close: "18:00", lastEntry: "17:00", ticketCutoff: "16:30" };
const hours = { ...fee, field: "hours", value: window };
const closure = { ...hours, id: "b", value: { closed: true }, validFrom: date, validTo: date };
const resolve = (...items: unknown[]) => resolveEvidence(items, date, now);

it("distinguishes free admission, explicit unknown and absence", () => {
  expect(resolve(fee).fee).toEqual({ kind: "verified", value: [0, 0], refs: ["a"] });
  expect(resolve({ ...fee, status: "unknown", value: null }).fee).toEqual({ kind: "unknown", refs: ["a"] });
  expect(resolve()).toEqual({ fee: { kind: "unknown", refs: [] }, visitDuration: { kind: "unknown", refs: [] },
    hours: { kind: "unknown", refs: [] }, diagnostics: [] });
});

it("uses both inclusive date endpoints independently of freshness", () => {
  for (const day of [fee.validFrom, fee.validTo]) {
    expect(resolveEvidence([fee], day, now).fee.kind).toBe("verified");
  }
  for (const day of ["2026-11-30", "2027-01-01"]) {
    expect(resolveEvidence([fee], day, now)).toMatchObject({
      fee: { kind: "unknown", refs: [] }, diagnostics: [{ reason: "outside_date" }],
    });
  }
});

it("includes check equality, excludes review equality and preserves sub-millisecond distinctions", () => {
  const exact = "2026-12-14T09:00:00.000000Z";
  const later = "2026-12-14T09:00:00.000001Z";
  expect(resolve({ ...fee, checkedAt: exact }).fee.kind).toBe("verified");
  expect(resolve({ ...fee, checkedAt: later })).toMatchObject({
    fee: { kind: "unknown" }, diagnostics: [{ reason: "future_check" }],
  });
  expect(resolve({ ...fee, reviewBy: exact }).fee).toEqual({ kind: "expired", refs: ["a"] });
  expect(resolve({ ...fee, reviewBy: later }).fee.kind).toBe("verified");
  expect(resolveEvidence([{ ...fee, reviewBy: later }], date, "2026-12-14T09:00:00.001Z").fee.kind).toBe("expired");
});

it("keeps expired claims and current gaps visible without manufacturing disagreement", () => {
  const stale = { ...fee, id: "b", value: [5, 6], reviewBy: "2026-12-12T00:00:00.000000Z" };
  const gap = { ...fee, id: "c", status: "unknown", value: null };
  const result = resolve(stale, gap, fee);
  expect(result.fee).toEqual(resolve(fee).fee);
  expect(result.diagnostics.map(d => d.reason)).toEqual(["current", "expired", "explicit_unknown"]);
  expect(resolve(stale, gap).fee).toEqual({ kind: "unknown", refs: ["c"] });
});

it("redacts restricted data and cannot use it to verify a price", () => {
  const result = resolve({ ...fee, source: { ...fee.source, cleared: false } });
  expect(result.fee).toEqual({ kind: "unknown", refs: [] });
  expect(result.diagnostics).toEqual([{ reason: "restricted",
    claim: { id: "a", field: "fee", source: { id: "one", cleared: false } } }]);
});

it("keeps agreeing citations and requires actual verified support", () => {
  const second = { ...fee, id: "b", status: "estimate", source: { ...fee.source, id: "two" } };
  expect(resolve(second).fee.kind).toBe("estimate");
  expect(resolve(second, fee).fee).toEqual({ kind: "verified", refs: ["a", "b"], value: [0, 0] });
  expect(resolve(second, fee).diagnostics.map(d => d.claim.source.id)).toEqual(["one", "two"]);
  expect(resolve({ ...second, status: "reported" }).fee).toEqual({ kind: "reported", refs: ["b"] });
});

it.each(["verified", "estimate", "reported"])("keeps disagreement with %s even on overlapping ranges", status => {
  const result = resolve({ ...fee, value: [10, 30] }, { ...fee, status, id: "b", value: [20, 30] });
  expect(result.fee).toEqual({ kind: "conflict", refs: ["a", "b"] });
  expect(result.diagnostics.map(d => d.reason)).toEqual(["disagreement", "disagreement"]);
});

it("converts opening, closing and separate cutoffs to dated UTC minutes with estimate intact", () => {
  const utc = (time: string) => Date.parse(date + "T" + time + ":00Z") / 60000;
  expect(resolve({ ...hours, status: "estimate" }).hours).toEqual({
    kind: "estimate", refs: ["a"], value: { closed: false, open: utc("03:30"), close: utc("12:30"),
      lastEntry: utc("11:30"), ticketCutoff: utc("11:00") },
  });
  const midnight = { ...hours, value: { ...window, open: "00:00", lastEntry: null } };
  expect(resolve(midnight).hours).toMatchObject({ value: {
    open: Date.parse("2026-12-19T18:30:00Z") / 60000, lastEntry: null,
  } });
});

it("only a verified single-date closure supersedes ordinary openings", () => {
  expect(resolve(hours, closure)).toMatchObject({
    hours: { kind: "verified", value: { closed: true }, refs: ["b"] },
    diagnostics: [{ reason: "ordinary_hours" }, { reason: "current" }],
  });
  expect(resolve({ ...hours, validFrom: date, validTo: date }, closure).hours.kind).toBe("conflict");
  expect(resolve(hours, { ...closure, validTo: fee.validTo }).hours.kind).toBe("conflict");
  expect(resolveEvidence([hours, closure], "2026-12-21", now).hours.refs).toEqual(["a"]);
  expect(resolve({ ...closure, status: "estimate" }).hours).toEqual({ kind: "unknown", refs: ["b"] });
  expect(resolve(hours, { ...closure, status: "estimate" }).hours.kind).toBe("conflict");
  expect(resolve(hours, { ...hours, id: "other", value: { ...window, lastEntry: null } }).hours.kind).toBe("conflict");
});

it("rejects malformed windows, missing cutoffs, split or overnight hours and invalid calendar inputs", () => {
  for (const value of [{ ...window, open: "9:00" }, { ...window, close: "24:00" },
    { ...window, lastEntry: "19:00" }, { ...window, open: "23:00" }, { ...window, ticketCutoff: undefined },
    { ...window, sessions: [] }, { closed: true, open: "09:00" }]) {
    expect(() => resolve({ ...hours, value })).toThrow("INVALID_EVIDENCE");
  }
  expect(() => resolveEvidence([], "2026-02-29", now)).toThrow("INVALID_DATE");
  expect(() => resolveEvidence([], date, "2026-12-14T09:00:00")).toThrow("INVALID_DATE");
  expect(() => resolve(fee, fee)).toThrow("INVALID_EVIDENCE");
  expect(() => resolve(...Array.from({ length: 17 }, (_, i) => ({ ...fee, id: String(i) })))).toThrow("INVALID_EVIDENCE");
});

it("is permutation invariant across mixed claims and repeated calls", () => {
  fc.assert(fc.property(fc.array(fc.record({
    status: fc.constantFrom("estimate", "verified", "reported"), price: fc.integer({ min: 0, max: 3 }),
    expired: fc.boolean(),
  }), { minLength: 1, maxLength: 16 }), fc.integer(), (items, seed) => {
    const claims = items.map(({ price, status, expired }, i) => ({
      ...fee, id: String(i), value: [price, price], status,
      reviewBy: expired ? "2026-12-10T00:00:00.000000Z" : fee.reviewBy,
    }));
    const [shuffled] = fc.sample(fc.shuffledSubarray(claims, { minLength: claims.length }), { seed, numRuns: 1 });
    const before = structuredClone(claims);
    expect(resolve(...claims)).toEqual(resolve(...shuffled!));
    expect(resolve(...claims)).toEqual(resolve(...before));
    expect(claims).toEqual(before);
  }));
});

it("never promotes uncertain evidence to verified", () => {
  fc.assert(fc.property(fc.array(fc.constantFrom("estimate", "reported", "unknown"), { maxLength: 16 }), statuses => {
    const claims = statuses.map((status, id) => ({ ...fee, status, id: String(id),
      value: status === "unknown" ? null : fee.value }));
    expect(resolve(...claims).fee.kind).not.toBe("verified");
  }));
});
