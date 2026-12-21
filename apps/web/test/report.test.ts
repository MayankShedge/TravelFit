import { expect, it } from "vitest";
import { bounds, classifications, clock, explain, money, supplied, target, verdicts } from "../src/presentation";
import { example } from "../../../packages/contracts/test/example";
import { editorReducer, start } from "../src/editorState";
import { blank } from "../src/draft";
import { ApiFailure } from "../src/client";

it("formats integer paise exactly with Indian grouping and ranges", () => {
  expect(money(0)).toBe("₹0");
  expect(money(123456789)).toBe("₹12,34,567.89");
  expect(money(Number.MAX_SAFE_INTEGER)).toBe("₹9,00,71,99,25,47,409.91");
  expect(bounds([125000, 125000], money)).toBe("₹1,250");
  expect(bounds([125000, 125010], money)).toBe("₹1,250 – ₹1,250.10");
  expect(bounds(null, money)).toBe("Unknown");
});

it("keeps local times and next-day labels independent of host time zone", () => {
  const time = (value: string) => clock(value, example.date);
  expect(time("2026-12-20T12:05+05:30")).toBe("12:05 PM");
  expect(bounds(["2026-12-20T23:55+05:30", "2026-12-21T00:05+05:30"], time))
    .toBe("11:55 PM – 2026-12-21 12:05 AM");
  expect(bounds(null, time)).toBe("Unknown");
});

it("distinguishes all verdicts and all seven evidence kinds", () => {
  expect(Object.values(verdicts).map(v => v.title)).toEqual([
    "Conflict found", "Needs confirmation", "Meets the checked requirements",
  ]);
  expect(new Set(Object.values(classifications)).size).toBe(7);
  expect(classifications.reported).toContain("unverified");
});

it("maps repeated stop paths, return fare and a generic finding without interpreting a verdict", () => {
  expect(target("stops[2].duration", 4).field).toBe("v2.duration");
  expect(target("legs[4].costPaise", 4)).toEqual({ label: "Return fare", field: "j4.fare" });
  expect(supplied("legs[4].costPaise", example)).toBe("Unknown");
  expect(target("new.path", 4).label).toBe("Trip details");
  expect(explain({ code: "OTHER", status: "unknown", reason: "Review 501 paise", action: "Check", refs: [], path: "x" }))
    .toBe("Review 501 paise");
});

it("discards a late completion from a cancelled attempt on the same revision", () => {
  const first = editorReducer(start(blank({ version: null, items: [], dataset: "real" })), { type: "submit", token: 1 });
  const next = editorReducer(editorReducer(first, { type: "cancel" }), { type: "submit", token: 2 });
  expect(editorReducer(next, { type: "finish", token: 1, revision: 0,
    audit: { phase: "failed", error: new ApiFailure("timeout") } })).toBe(next);
});

it("uses structured limits and evidence even when the server wording changes", () => {
  const item = { status: "unknown" as const, path: "capPaise", reason: "Different wording", refs: [], action: "Review" };
  expect(explain({ ...item, code: "COST_RANGE", overrunPaise: 501 })).toContain("₹5.01");
  expect(explain({ ...item, code: "OVER_CAP", status: "conflict", overrunPaise: 501 })).toContain("at least ₹5.01");
  expect(explain({ ...item, code: "RETURN_RANGE", lateMinutes: 1 })).toBe("Return may be 1 minute late");
  expect(explain({ ...item, code: "RETURN_LATE", status: "conflict", lateMinutes: 2 })).toBe("Return is at least 2 minutes late");
  expect(explain({ ...item, code: "COST_UNRESOLVED" }, { ...item, kind: "expired" })).toContain("Expired evidence");
  expect(explain({ ...item, code: "OVER_CAP" })).toBe(item.reason);
});

it("qualifies an accepted best-known search without claiming proof",async()=>{
  const { searchNote }=await import("../src/presentation");
  const note=searchNote({status:"best_known",search:{complete:false,evidenceLimited:true}});
  expect(note).toContain("better option may exist");
  expect(note).toContain("limit");
  expect(note).toContain("lacked usable evidence");
  expect(searchNote({status:"none_found",search:{complete:true,evidenceLimited:true}})).toContain("remains open");
});

it("keeps an explicit zero distinct from unknown and omits unknown machine codes",async()=>{
  const { issue, spending }=await import("../src/Export");
  expect(spending({costComplete:false,knownCostPaise:[0,0],capPaise:null})).toBe("Known subtotal ₹0 · Budget unknown");
  expect(spending({costComplete:true,knownCostPaise:[0,0],capPaise:0})).toBe("Complete estimate ₹0 · Budget ₹0");
  expect(issue("private_code","unknown","Return")).toBe("Needs confirmation · Return · Review this check");
});
