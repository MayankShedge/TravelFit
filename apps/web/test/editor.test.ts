import { expect, it } from "vitest";
import { auditRequest, type CatalogueResponse } from "@travelfit/contracts";
import { example } from "../../../packages/contracts/test/example";
import { add, blank, demo, estimate, move, route } from "../src/draft";
import { editorReducer, start } from "../src/editorState";
import { paise, validate } from "../src/validate";
import { ApiFailure } from "../src/client";

const release: CatalogueResponse = {
  version: example.version, dataset: "synthetic",
  items: example.stops.map(({ id }) => ({
    id, name: id, entrance: "Gate", entranceId: id + "_gate", coordinates: null,
    destination: { name: "Demo", id: "demo" }, zone: "Asia/Kolkata",
    evidence: { fee: "recorded", hours: "recorded", visitDuration: "recorded" },
  })),
};
const draft = demo(release)!;

it("keeps an empty draft separate from one to ten submittable visit counts", () => {
  let current = blank(release);
  expect(current.visits).toHaveLength(0);
  expect(validate(current).request).toBeUndefined();
  for (let i = 1; i <= 10; i++) {
    current = add(current);
    expect(current.journeys).toHaveLength(i + 1);
    expect(validate(current).errors["v0.id"]).toBeTruthy();
  }
  expect(add(current)).toBe(current);
  expect(validate({ ...draft, journeys: [] }).request).toBeUndefined();
  expect(validate({ ...draft, visits: [...current.visits, ...draft.visits] }).request).toBeUndefined();
});

it("matches only adjacent directed occurrences, including repeated attractions", () => {
  const repeated = route(draft, draft.visits.map(v => ({ ...v, id: "tf23_A" })));
  const known = { ...repeated, journeys: repeated.journeys.map(leg => ({ ...leg, fare: estimate("11") })) };
  const moved = move(known, 1, 1);
  expect(moved.visits.map(v => v.key)).toEqual([1, 3, 2, 4]);
  expect(moved.journeys.map(j => j.fare.mode)).toEqual(["exact", "unknown", "unknown", "unknown", "exact"]);
  const removed = route(known, known.visits.toSpliced(1, 1));
  expect(removed.journeys.map(j => j.fare.mode)).toEqual(["exact", "unknown", "exact", "exact"]);
  const extended = add(known);
  expect(extended.journeys.slice(0, 4)).toEqual(known.journeys.slice(0, 4));
  expect(extended.journeys.slice(-2).every(j => j.fare.mode === "unknown")).toBe(true);
  expect(known.journeys.every(j => j.fare.low === "11")).toBe(true);
});

it("resets only the incident legs when an entrance or attraction changes", () => {
  const revised = { ...release, items: release.items.map((item, i) => i === 1 ? { ...item, entranceId: "new" } : item) };
  const newVisit = { ...draft.visits[1]!, id: draft.visits[0]!.id };
  for (const next of [route(draft, draft.visits, revised), route(draft, draft.visits.with(1, newVisit))]) {
    expect(next.journeys.map(j => j.minutes.low)).toEqual(["30", "", "", "15", "40"]);
  }
});

it("parses exact decimal text without allowing blanks, negatives, fractions of paise or overflow", () => {
  expect(["0", "0.29", "1.2", "1000000.00"].map(paise)).toEqual([0, 29, 120, 100000000]);
  for (const value of ["", " ", "1.", "-1", "1.999", "1000000.01", "1e5"]) expect(paise(value)).toBeUndefined();
});

it("normalizes the four-stop fixture with explicit catalogue durations and Indian timestamps", () => {
  const request = validate(draft).request;
  expect(auditRequest.parse(request)).toEqual({
    ...example, stops: example.stops.map(stop => ({ ...stop, duration: "catalogue" })),
  });
  expect(validate({ ...draft, extras: estimate("0") }).request?.extrasPaise).toEqual([0, 0]);
  expect(validate({ ...draft, extras: estimate() }).request?.extrasPaise).toBeNull();
  expect(demo({ ...release, dataset: "real" })).toBeUndefined();
  expect(demo({ ...release, version: "other" })).toBeUndefined();
});

it("blocks invalid dates, clock values, empty amounts, reversed ranges and unsupported durations", () => {
  const invalid = { ...draft, date: "2026-02-29", depart: "24:00", budget: "",
    extras: estimate("1.01", "1"), journeys: draft.journeys.map(j => ({ ...j, minutes: estimate("30", "20") })),
    visits: draft.visits.map(v => ({ ...v, catalogue: false, minutes: "0", rest: "1441", start: "13:64" })) };
  const result = validate(invalid);
  expect(result.request).toBeUndefined();
  for (const key of ["date", "depart", "budget", "extras.high", "j0.minutes.high", "v0.minutes", "v0.rest", "v0.start"]) {
    expect(result.errors[key]).toBeTruthy();
  }
  expect(validate({ ...draft, deadline: draft.depart }).errors.deadline).toBeTruthy();
  expect(validate({ ...draft, deadline: "01:00" }).errors.deadline).toBeTruthy();
  expect(validate({ ...draft, release: { ...release, version: "bad id" } }).request).toBeUndefined();
});

it("rejects obsolete responses even if transport completed before cancellation", () => {
  const pending = editorReducer(start(draft), { type: "submit", token: 1 });
  const edited = editorReducer(pending, { type: "edit", draft: { ...draft, budget: "1300" } });
  const retry = editorReducer(edited, { type: "submit", token: 2 });
  for (const [token, revision] of [[1, 1], [2, 0]] as const) {
    expect(editorReducer(retry, { type: "finish", token, revision,
      audit: { phase: "failed", error: new ApiFailure("network") } })).toBe(retry);
  }
  expect(editorReducer(pending, { type: "submit", token: 2 })).toBe(pending);
});
