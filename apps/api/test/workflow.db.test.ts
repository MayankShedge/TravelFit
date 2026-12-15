import { apiError, auditRequest, auditResponse, catalogueResponse } from "@travelfit/contracts";
import { Client, Pool, type PoolClient } from "pg";
import request from "supertest";
import { beforeAll, expect, it, vi } from "vitest";
import { example } from "../../../packages/contracts/test/example.js";
import { createApp } from "../src/app.js";
import { createAuditService } from "../src/audits/service.js";
import { openCatalogue } from "../src/catalogue/repository.js";
import { createCatalogueService } from "../src/catalogue/service.js";
import { listen } from "../src/server.js";
import { ensureSyntheticCatalogue } from "./fixture.js";

beforeAll(ensureSyntheticCatalogue);

it("uses the returned version and IDs through correction, replay and shutdown", async () => {
  const reader = openCatalogue("test", "synthetic");
  const log = vi.fn();
  const app = createApp({ log, ready: reader.isReady, catalogue: createCatalogueService(reader),
    audit: createAuditService(reader, () => "2026-12-14T09:00:00Z") });
  const { server, shutdown } = await listen(app, { host: "127.0.0.1", port: 0 }, reader.close);
  try {
    const http = request(server);
    for (const probe of ["live", "ready"]) await http.get("/api/v1/health/" + probe).expect(200);
    const catalogue = catalogueResponse.parse((await http.get("/api/v1/catalogue").expect(200)).body);
    expect(catalogue.version).toBeTruthy();
    await http.get("/api/v1/catalogue").query({ version: catalogue.version }).expect(200, catalogue);
    const draft = auditRequest.parse({ ...example, version: catalogue.version,
      stops: catalogue.items.map(({ id }, i) => ({ ...example.stops[i], id })) });
    const post = (body: typeof draft) => http.post("/api/v1/audits").send(body);
    const first = auditResponse.parse((await post(draft).expect(200)).body);
    expect(first).toMatchObject({ version: catalogue.version, dataset: catalogue.dataset,
      verdict: "conflict", knownCostPaise: [125000, 125000], costComplete: false });
    expect(first.schedule.stops.map(s => s.id)).toEqual(catalogue.items.map(i => i.id));
    const claims = new Set(first.evidence.map(e => e.id));
    for (const field of [...first.budget.evidence, ...first.schedule.evidence]) {
      for (const ref of field.refs) expect(claims.has(ref)).toBe(true);
    }
    expect(claims.size).toBe(12);
    expect(auditResponse.safeParse({ ...first, evidence: [{ ...first.evidence[0], citation: "private" }] }).success).toBe(false);
    const corrected = structuredClone(draft);
    corrected.capPaise = 125000;
    corrected.deadline = "2026-12-20T14:15+05:30";
    corrected.legs.at(-1)!.costPaise = [0, 0];
    const second = auditResponse.parse((await post(corrected).expect(200)).body);
    expect(second).toMatchObject({ version: catalogue.version, verdict: "meets_checked", costComplete: true });
    await post(draft).expect(200, first);
    const connect = vi.spyOn(Pool.prototype, "connect");
    try {
      connect.mockImplementationOnce(async () => { throw new Error("private connection detail"); });
      const failed = await post(draft).expect(503);
      expect(apiError.parse(failed.body)).toMatchObject({
        requestId: failed.headers["x-request-id"], code: "DATABASE_UNAVAILABLE",
      });
      expect(failed.text).not.toContain("private");
    } finally { connect.mockRestore(); }
    await http.get("/api/v1/health/ready").expect(200);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/tf23_|private|capPaise/);
  } finally { await shutdown(); }
  expect(server.listening).toBe(false);
  expect(await reader.isReady()).toBe(false);
});

it("bounds pool waiters and skips abandoned queries after checkout", async () => {
  const reader = openCatalogue("test", "synthetic");
  const connect = vi.spyOn(Pool.prototype, "connect");
  const held: PoolClient[] = [];
  try {
    expect(await reader.isReady()).toBe(true);
    const pool = connect.mock.contexts[0] as Pool;
    for (let i = 0; i < 4; i++) held.push(await pool.connect());
    expect(pool.totalCount).toBe(4);
    expect((await held[0]!.query("SHOW statement_timeout")).rows[0].statement_timeout).toBe("1s");
    const query = vi.spyOn(Client.prototype, "query");
    try {
      const controller = new AbortController();
      const waiting = Promise.allSettled(Array.from({ length: 8 }, (_, i) => i % 2
        ? reader.latestDestinations(controller.signal)
        : reader.getAttractions(example.version, ["tf23_A"], controller.signal)));
      expect(pool.waitingCount).toBe(8);
      await expect(reader.latestDestinations(controller.signal)).rejects.toMatchObject({ code: "DATABASE_UNAVAILABLE" });
      controller.abort();
      held.splice(0).forEach(client => client.release());
      expect((await waiting).every(r => r.status === "rejected")).toBe(true);
      expect(query).not.toHaveBeenCalled();
      expect(pool.waitingCount).toBe(0);
      expect(pool.idleCount).toBe(4);
    } finally { query.mockRestore(); }
    expect(await reader.isReady()).toBe(true);
  } finally {
    held.forEach(client => client.release());
    connect.mockRestore();
    await reader.close();
  }
});
