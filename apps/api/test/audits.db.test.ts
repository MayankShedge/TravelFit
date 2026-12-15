import { auditResponse } from "@travelfit/contracts";
import request from "supertest";
import { beforeAll, expect, it, onTestFinished, vi } from "vitest";
import { example } from "../../../packages/contracts/test/example.js";
import { createApp } from "../src/app.js";
import { createAuditService } from "../src/audits/service.js";
import { openCatalogue } from "../src/catalogue/repository.js";
import { listen } from "../src/server.js";
import { ensureSyntheticCatalogue } from "./fixture.js";

beforeAll(ensureSyntheticCatalogue);
const asOf = "2026-12-14T09:00:00Z";
async function setup(dataset: "synthetic" | "real" = "synthetic") {
  const reader = openCatalogue("test", dataset);
  const app = createApp({ log: vi.fn(), ready: reader.isReady, audit: createAuditService(reader, () => asOf) });
  const { server, shutdown } = await listen(app, { host: "127.0.0.1", port: 0 }, reader.close);
  onTestFinished(shutdown);
  return (change = {}) => request(server).post("/api/v1/audits").send({ ...example, ...change });
}

it("preserves all three independent findings and replayable evidence over HTTP", async () => {
  const post = await setup();
  const response = await post().expect(200);
  const dto = auditResponse.parse(response.body);
  expect(dto).toMatchObject({ asOf, version: "tf23_demo", dataset: "synthetic", verdict: "conflict",
    budget: { capPaise: 120000, verdict: "conflict" }, schedule: { verdict: "needs_confirmation", deadline: example.deadline },
    knownCostPaise: [125000, 125000], costComplete: false,
    returnAt: ["2026-12-20T13:55+05:30", "2026-12-20T14:15+05:30"] });
  expect(dto.evidence.filter(e => e.field === "fee").map(e => e.valuePaise)).toEqual(Array(4).fill([25000, 25000]));
  expect(dto.schedule.stops[3]?.completion).toEqual(Array(2).fill("2026-12-20T13:15+05:30"));
  expect(dto.findings.filter(f => f.status !== "advisory")).toMatchObject([
    { code: "COST_UNRESOLVED", path: "legs[4].costPaise" },
    { code: "OVER_CAP", overrunPaise: 5000, reason: "Known minimum exceeds cap by 5000 paise", refs: expect.arrayContaining(["tf23_A_fee"]) },
    { code: "RETURN_RANGE", lateMinutes: 15, path: "deadline" },
  ]);
  const legacy = dto.findings.map(({ overrunPaise, lateMinutes, ...rest }) => rest);
  expect(auditResponse.safeParse({ ...dto, findings: legacy }).success).toBe(true);
  for (const bad of [{ overrunPaise: -1 }, { lateMinutes: 1.5 }, { overrunPaise: Number.MAX_SAFE_INTEGER + 1 }]) {
    expect(auditResponse.safeParse({ ...dto, findings: [{ ...legacy[0], ...bad }] }).success).toBe(false);
  }
  expect(response.text).not.toMatch(/citation|reuseBasis|cleared|diagnostics|Synthetic fixture/);
  expect((await post()).body).toEqual(dto);
});

it("meets the corrected limits under an explicit zero return fare", async () => {
  const post = await setup();
  const response = await post({ capPaise: 125000, deadline: "2026-12-20T14:15+05:30",
    legs: [...example.legs.slice(0, 4), { duration: [40, 60], costPaise: [0, 0] }] }).expect(200);
  const dto = auditResponse.parse(response.body);
  expect(dto).toMatchObject({ verdict: "meets_checked", costComplete: true, knownCostPaise: [125000, 125000] });
  expect(dto.budget.evidence).toContainEqual({ path: "legs[4].costPaise", kind: "traveller", refs: [] });
});

it("keeps repeated visits, catalogue estimates and simultaneous violations", async () => {
  const post = await setup();
  const response = await post({ deadline: "2026-12-20T13:00+05:30",
    stops: example.stops.map(s => ({ ...s, id: "tf23_A", duration: "catalogue" })) }).expect(200);
  const dto = auditResponse.parse(response.body);
  expect(dto.knownCostPaise).toEqual([125000, 125000]);
  expect(dto.schedule.evidence.filter(e => e.kind === "estimate")).toHaveLength(4);
  expect(dto.schedule.verdict).toBe("conflict");
  expect(dto.budget.verdict).toBe("conflict");
});

it("preserves expired duration and competing prices with no dependent projection", async () => {
  const post = await setup();
  const response = await post({ version: "tf23_edges", stops: example.stops.map(s => ({ ...s, duration: "catalogue" })) }).expect(200);
  const dto = auditResponse.parse(response.body);
  expect(dto.budget.evidence[2]).toMatchObject({ kind: "conflict", refs: ["tf23_price_a", "tf23_price_b"] });
  expect(dto.schedule.evidence).toContainEqual({ path: "stops[2].duration", kind: "expired", refs: ["tf23_old"] });
  expect(dto.returnAt).toBeNull();
});

it("distinguishes missing stops and rollover from indistinguishable unavailable versions", async () => {
  const post = await setup();
  for (const version of ["tf23_draft", "tf23_withdrawn", "absent"]) {
    expect((await post({ version }).expect(409)).body.code).toBe("RELEASE_UNAVAILABLE");
  }
  for (const update of [{ id: "absent" }, { start: "2026-12-20T23:55+05:30" }]) {
    await post({ stops: [{ ...example.stops[0], ...update }, ...example.stops.slice(1)] }).expect(422);
  }
  const normal = await setup("real");
  await normal().expect(409);
  await normal({ dataset: "synthetic" }).expect(422);
});
