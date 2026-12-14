import { Pool } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { audit, type Trip } from "../../../packages/engine/src/index.js";
import { at, fixture } from "../../../packages/engine/test/audit.fixture.js";
import { openCatalogue } from "../src/catalogue/repository.js";
import { auditCatalogue } from "../src/catalogue/snapshot.js";
import { ensureSyntheticCatalogue } from "./fixture.js";

const repository = openCatalogue("test", "synthetic");
const selection = {
  version: "tf23_demo", dataset: "synthetic", date: "2026-12-20", asOf: "2026-12-14T09:00:00Z",
} as const;
const { trip, corrected } = fixture();
function synthetic(input: Trip) {
  return { ...input, stops: input.stops.map(s => ({ ...s, id: "tf23_" + s.id })) };
}

beforeAll(ensureSyntheticCatalogue);
afterAll(() => repository.close());

it("audits the four-stop release and traces the minimum overrun back to each price", async () => {
  const draft = synthetic(trip);
  const original = structuredClone(draft);
  const run = await auditCatalogue(repository, selection, draft);
  const { result, snapshot } = run;
  const fees = draft.stops.map(s => s.id + "_fee");
  for (const { id } of draft.stops) {
    expect(snapshot.entries.get(id)?.fee).toEqual({ kind: "verified", value: [25000, 25000], refs: [id + "_fee"] });
    expect(snapshot.evidence[id]?.diagnostics).toContainEqual(expect.objectContaining({
      reason: "current", claim: expect.objectContaining({ id: id + "_fee",
        source: expect.objectContaining({ id: "tf23_primary", cleared: true }) }),
    }));
    expect(snapshot.evidence[id]?.visitDuration).toEqual({ kind: "estimate", value: [45, 45], refs: [id + "_visit_duration"] });
  }
  expect(run.trip.legs.slice(0, 4).map(leg => leg.cost)).toEqual(Array(4).fill({
    kind: "traveller", value: [5000, 5000], refs: [],
  }));
  expect(run.trip.extras).toMatchObject({ value: [5000, 5000] });
  expect(run.trip.cap).toBe(120000);
  expect(result).toMatchObject({
    version: "tf23_demo", verdict: "conflict", knownCostPaise: [125000, 125000], costComplete: false,
    budget: { verdict: "conflict", knownExpenseCount: 9 }, schedule: { verdict: "needs_confirmation" },
    returnAt: [at(295), at(315)],
  });
  expect(run.trip.deadline).toBe(at(300));
  expect(result.findings.filter(f => f.status !== "advisory")).toMatchObject([
    { code: "COST_UNRESOLVED", path: "legs[4].costPaise", evidenceKind: "unknown" },
    { code: "OVER_CAP", reason: "Known minimum exceeds cap by 5000 paise", refs: expect.arrayContaining(fees) },
    { code: "RETURN_RANGE", path: "deadline", refs: ["legs[4].duration"] },
  ]);
  expect(result.findings).toHaveLength(result.budget.findings.length + result.schedule.findings.length);
  expect(draft).toEqual(original);
  expect(audit(run.trip, snapshot)).toEqual(result);
});

it("meets the corrected cap and deadline exactly under traveller assumptions", async () => {
  const { result } = await auditCatalogue(repository, selection, synthetic(corrected));
  expect(result).toMatchObject({ verdict: "meets_checked", costComplete: true, knownCostPaise: [125000, 125000],
    returnAt: [at(295), at(315)], budget: { verdict: "meets_checked" }, schedule: { verdict: "meets_checked" } });
  expect(result.findings.every(f => f.status === "advisory")).toBe(true);
  expect(result.costEvidence).toContainEqual({ path: "legs[4].costPaise", kind: "traveller", refs: [] });
});

it("uses the selected edge release throughout, preserving tariffs, gaps, expiry and cutoffs", async () => {
  const draft = synthetic(corrected);
  const stops = draft.stops.map(s => ({ ...s, duration: "catalogue" as const }));
  const { snapshot, result } = await auditCatalogue(repository, { ...selection, version: "tf23_edges" }, { ...draft, stops });
  expect(result.costEvidence.slice(0, 4)).toMatchObject([
    { kind: "verified", refs: ["tf23_free"] }, { kind: "unknown", refs: ["tf23_gap"] },
    { kind: "conflict", refs: ["tf23_price_a", "tf23_price_b"] }, { kind: "unknown", refs: [] },
  ]);
  expect(snapshot.evidence.tf23_C?.diagnostics.map(d => d.claim.source.id))
    .toEqual(["tf23_primary", "tf23_other", "tf23_primary"]);
  expect(snapshot.evidence.tf23_B?.hours).toMatchObject({ value: { ticketCutoff: at(450), lastEntry: at(480) } });
  expect(result.schedule.evidence).toContainEqual({ path: "stops[2].duration", kind: "expired", refs: ["tf23_old"] });
  expect(result).toMatchObject({ verdict: "needs_confirmation", knownCostPaise: [25000, 25000],
    costComplete: false, returnAt: null });
});

it.each(["tf23_draft", "tf23_withdrawn", "tf23_absent"])("refuses %s at audit time", async version => {
  await expect(auditCatalogue(repository, { ...selection, version }, synthetic(trip)))
    .rejects.toMatchObject({ code: "RELEASE_UNAVAILABLE" });
});

it("propagates a sanitized driver failure without producing an audit", async () => {
  const query = vi.spyOn(Pool.prototype, "query");
  try {
    query.mockImplementationOnce(async () => { throw new Error("simulated connection failure"); });
    await expect(auditCatalogue(repository, selection, synthetic(trip)))
      .rejects.toMatchObject({ code: "DATABASE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
    expect(query).toHaveBeenCalledOnce();
  } finally {
    query.mockRestore();
  }
});
