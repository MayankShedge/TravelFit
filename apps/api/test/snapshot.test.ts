import { expect, it, vi } from "vitest";
import { audit, minutes } from "../../../packages/engine/src/index.js";
import { at, duration, fixture, unknown } from "../../../packages/engine/test/audit.fixture.js";
import { attraction, claim } from "../src/catalogue/records.js";
import { auditCatalogue, buildSnapshot } from "../src/catalogue/snapshot.js";

const selection = {
  version: "demo", dataset: "synthetic", date: "2026-12-20", asOf: "2026-12-14T09:00:00Z",
} as const;

function setup() {
  const fee = {
    id: "price", field: "fee", status: "verified", value: [25000, 25000],
    validFrom: "2026-12-01", validTo: "2026-12-31",
    checkedAt: "2026-12-01T00:00:00.000000Z", reviewBy: "2027-01-01T00:00:00.000000Z",
    source: { id: "s", citation: "Synthetic", reuseBasis: "test", cleared: true },
  };
  const record = attraction.parse({
    id: "A", name: "A", destinationId: "test", zone: "Asia/Kolkata",
    entrance: { id: "gate", label: "Gate", coordinates: null },
    claims: [fee, { ...fee, id: "stay", field: "visit_duration", status: "estimate", value: [30, 45] },
      { ...fee, id: "window", field: "hours", value: {
        closed: false, open: "09:00", close: "18:00", lastEntry: null, ticketCutoff: null,
      } }],
  });
  const batch = { version: "demo", dataset: "synthetic" as const,
    publishedAt: "2026-12-10T00:00:00.000000Z", attractions: [record] };
  const reader = { getAttractions: vi.fn(async () => batch) };
  const { corrected } = fixture();
  const draft = { ...corrected, stops: corrected.stops.map(s => ({ ...s, id: "A" })) };
  return { draft, reader, batch, record };
}

it("reads exactly one batch and preserves repeated visits, costs, references and replay", async () => {
  const { draft, reader } = setup();
  const before = structuredClone(draft);
  const { trip, snapshot, result } = await auditCatalogue(reader, selection, draft);
  expect(reader.getAttractions).toHaveBeenCalledExactlyOnceWith("demo", ["A"]);
  expect(snapshot).toMatchObject({ ...selection, zone: "Asia/Kolkata", rulesVersion: "audit-1",
    resolverVersion: "evidence-1", publishedAt: "2026-12-10T00:00:00.000000Z" });
  expect(result.knownCostPaise).toEqual([125000, 125000]);
  expect(result.costEvidence.filter(c => c.refs.includes("price")).map(c => c.path))
    .toEqual([0, 1, 2, 3].map(i => "stops[" + i + "].fee"));
  expect(result.schedule.stops.map(s => s.plannedStart)).toEqual(before.stops.map(s => s.start));
  expect(draft).toEqual(before);
  expect(audit(trip, snapshot)).toEqual(result);
  expect((await auditCatalogue(reader, selection, draft)).result).toEqual(result);
});

it("isolates mutable reader and guest aliases during and after the read", async () => {
  const { draft, reader, record } = setup();
  const pending = auditCatalogue(reader, selection, draft);
  draft.stops[0]!.id = "changed";
  const { snapshot, trip, result } = await pending;
  record.claims[0]!.source.citation = "changed";
  record.claims.length = 0;
  const evidence = snapshot.evidence.A!;
  expect(evidence.diagnostics[0]?.claim.source).toMatchObject({ citation: "Synthetic" });
  expect(snapshot.entries).not.toHaveProperty("set");
  for (const value of [snapshot, snapshot.entries, snapshot.entries.get("A"), snapshot.visitWindow,
    snapshot.evidence, evidence, evidence.hours, evidence.fee.refs, evidence.diagnostics,
    evidence.diagnostics[0]!.claim.source, trip.stops[0]!.duration]) expect(Object.isFrozen(value)).toBe(true);
  expect(() => Object.assign(snapshot.entries.get("A")!.hours, { kind: "unknown" })).toThrow();
  expect(() => Object.assign(evidence.diagnostics[0]!.claim.source, { id: "other" })).toThrow();
  expect(audit(trip, snapshot)).toEqual(result);
});

it("uses catalogue duration only on explicit selection and preserves traveller refs and gaps", async () => {
  const { draft, reader } = setup();
  const [a, b, c, d] = draft.stops;
  const stops = [
    { ...a!, duration: { ...duration(35), refs: ["guest"] } },
    { ...b!, duration: "catalogue" as const }, { ...c!, duration: unknown }, d!,
  ];
  const { trip, durationChoices, result, snapshot } = await auditCatalogue(reader, selection, { ...draft, stops });
  expect(durationChoices).toEqual(["traveller", "catalogue", "unknown", "traveller"]);
  expect(trip.stops[0]?.duration).toEqual(stops[0]!.duration);
  expect(trip.stops[1]?.duration).toEqual({ kind: "estimate", value: [30, 45], refs: ["stay"] });
  expect(snapshot.evidence.A?.visitDuration).toEqual(trip.stops[1]?.duration);
  expect(result.schedule.evidence.filter(e => e.path.startsWith("stops") && e.path.endsWith("duration")))
    .toMatchObject([{ kind: "traveller", refs: ["guest"] }, { kind: "estimate", refs: ["stay"] },
      { kind: "unknown", refs: [] }, { kind: "traveller" }]);
  expect(result.returnAt).toBeNull();
  expect(stops[1]!.duration).toBe("catalogue");
});

it("rejects a guest claiming independent verification", async () => {
  const { draft, reader } = setup();
  draft.stops[0]!.duration = { ...duration(30), kind: "verified" };
  await expect(auditCatalogue(reader, selection, draft)).rejects.toMatchObject({ code: "INVALID_ITINERARY" });
  expect(reader.getAttractions).not.toHaveBeenCalled();
});

it("traces a dated closure into CLOSED, but leaves an estimated closure unresolved", async () => {
  const { draft, reader, record } = setup();
  const closure = { ...record.claims[0], id: "exception", field: "hours",
    validFrom: selection.date, validTo: selection.date, value: { closed: true } };
  record.claims.push(claim.parse(closure));
  const { result } = await auditCatalogue(reader, selection, draft);
  expect(result.findings.filter(f => f.code === "CLOSED").map(f => f.refs))
    .toEqual(Array(4).fill(["exception"]));
  record.claims = [record.claims[0]!, claim.parse({ ...closure, status: "estimate" })];
  const uncertain = await auditCatalogue(reader, selection, draft);
  expect(uncertain.result.verdict).toBe("needs_confirmation");
  expect(uncertain.result.findings).toContainEqual(expect.objectContaining({
    path: "stops[0].hours", code: "UNRESOLVED", refs: ["exception"],
  }));
});

it("preserves the claim IDs for independent ticket and admission violations", async () => {
  const { draft, reader, record } = setup();
  record.claims = [record.claims[0]!, claim.parse({ ...record.claims[0], id: "limits", field: "hours",
    value: { closed: false, open: "09:00", close: "18:00", ticketCutoff: "09:15", lastEntry: "09:30" } })];
  const { result } = await auditCatalogue(reader, selection, draft);
  expect(result.findings.filter(f => f.code === "TICKET_CUTOFF")).toHaveLength(4);
  expect(result.findings.filter(f => f.code === "LAST_ENTRY").map(f => f.refs)).toEqual(Array(3).fill(["limits"]));
});

it("rejects a different visit day before I/O, even for a repeated ID", async () => {
  const { draft, reader } = setup();
  draft.stops[1]!.start = at(1440);
  await expect(auditCatalogue(reader, selection, draft)).rejects.toMatchObject({ code: "UNSUPPORTED_VISIT_DATE" });
  await expect(buildSnapshot(reader, selection, Array(11).fill("A"))).rejects.toThrow("INVALID_SELECTION");
  expect(reader.getAttractions).not.toHaveBeenCalled();
});

it("rejects projected rollover, including known lower bounds after missing travel times", async () => {
  const { draft, reader } = setup();
  draft.stops[3]!.start = at(890);
  await expect(auditCatalogue(reader, selection, draft)).rejects.toThrow("UNSUPPORTED_VISIT_DATE");
  draft.stops[3]!.start = at(210);
  draft.stops[1]!.breakAfter = minutes(1000);
  const legs = [{ duration: unknown }, ...draft.legs.slice(1)];
  await expect(auditCatalogue(reader, selection, { ...draft, legs })).rejects.toThrow("UNSUPPORTED_VISIT_DATE");
});

it("allows a projected return alone to cross midnight and reports it late", async () => {
  const { draft, reader } = setup();
  const legs = [...draft.legs.slice(0, 4), { duration: duration(1000) }];
  const { result } = await auditCatalogue(reader, selection, { ...draft, legs });
  expect(result.returnAt).toEqual([at(1255), at(1255)]);
  expect(result.findings.some(f => f.code === "RETURN_LATE")).toBe(true);
});

it("checks the submitted duration range even when the arrival is unknown", async () => {
  const { draft, reader } = setup();
  draft.stops[3]!.start = at(890); // 23:50 local
  draft.stops[3]!.duration = duration(5, 10);
  const legs = [{ duration: unknown }, ...draft.legs.slice(1)];
  await expect(auditCatalogue(reader, selection, { ...draft, legs })).rejects.toThrow("UNSUPPORTED_VISIT_DATE");
});

it("rejects a substituted release, dataset, future publication or wrong membership", async () => {
  const { batch, record } = setup();
  for (const change of [{ version: "new" }, { dataset: "real" as const },
    { publishedAt: "2026-12-14T09:00:00.000001Z" }, { attractions: [] },
    { attractions: [{ ...record, id: "B" }] }]) {
    const reader = { getAttractions: async () => ({ ...batch, ...change }) };
    await expect(buildSnapshot(reader, selection, ["A"])).rejects.toMatchObject({ code: "INCONSISTENT_RELEASE" });
  }
});

it("fails closed on lost visibility without attempting another version", async () => {
  const { reader } = setup();
  const error = Object.assign(new Error("RELEASE_UNAVAILABLE"), { code: "RELEASE_UNAVAILABLE" });
  reader.getAttractions.mockRejectedValueOnce(error);
  await expect(buildSnapshot(reader, selection, ["A"])).rejects.toBe(error);
  expect(reader.getAttractions).toHaveBeenCalledOnce();
});
