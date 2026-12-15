import { apiError, catalogueResponse } from "@travelfit/contracts";
import { Client } from "pg";
import request from "supertest";
import { beforeAll, expect, it, onTestFinished, vi } from "vitest";
import { createApp } from "../src/app.js";
import { openCatalogue } from "../src/catalogue/repository.js";
import { createCatalogueService } from "../src/catalogue/service.js";
import { listen } from "../src/server.js";
import { ensureSyntheticCatalogue } from "./fixture.js";

const path = "/api/v1/catalogue";
beforeAll(ensureSyntheticCatalogue);

async function setup(mode: "real" | "synthetic" = "real") {
  const reader = openCatalogue("test", mode);
  const app = createApp({ log: vi.fn(), ready: reader.isReady, catalogue: createCatalogueService(reader) });
  const { server, shutdown } = await listen(app, { host: "127.0.0.1", port: 0 }, reader.close);
  onTestFinished(shutdown);
  return request(server);
}

it("excludes synthetic data from normal reads even with an exact version or a mode parameter", async () => {
  const http = await setup();
  await http.get(path).expect(200, { version: null, dataset: "real", items: [] });
  await http.get(path + "?version=tf23_demo").expect(409);
  await http.get(path + "?dataset=synthetic").expect(400);
  await http.get(path + "?synthetic=true").expect(400);
});

it("returns the latest eligible test release in one statement with deterministic ordering", async () => {
  const http = await setup("synthetic");
  await http.get("/api/v1/health/ready").expect(200);
  const query = vi.spyOn(Client.prototype, "query");
  try {
    const response = await http.get(path).expect(200);
    expect(query).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("LIMIT 1"), ["synthetic", null]);
    const dto = catalogueResponse.parse(response.body);
    // Both eligible fixtures have identical publication instants. ASCII version is the tie-break.
    expect(dto.version).toBe("tf23_demo");
    expect(dto.dataset).toBe("synthetic");
    expect(dto.items.map(item => item.id)).toEqual(["tf23_A", "tf23_B", "tf23_C", "tf23_D"]);
    expect(dto.items[0]).toEqual({
      id: "tf23_A", name: "Synthetic A tf23_demo", zone: "Asia/Kolkata",
      destination: { id: "tf23_north", name: "Synthetic North" },
      entrance: "Synthetic A gate", entranceId: "tf23_A_gate", coordinates: { longitude: 0.01, latitude: 0.02 },
      evidence: { fee: "recorded", hours: "recorded", visitDuration: "recorded" },
    });
    expect(response.text).not.toMatch(/tf23_primary|citation|reuseBasis|claim|source|25000|publishedAt|verified/);
    await http.get(path + "?version=tf23_demo").expect(200, dto);
  } finally {
    query.mockRestore();
  }
});

it("pins an exact version and preserves explicit unknown, recorded and absent information", async () => {
  const http = await setup("synthetic");
  const response = await http.get(path + "?version=tf23_edges").expect(200);
  const { version, items } = catalogueResponse.parse(response.body);
  expect(version).toBe("tf23_edges");
  expect(items.map(item => item.evidence.fee)).toEqual(["recorded", "unknown", "recorded", "missing"]);
  expect(items[2]?.evidence.visitDuration).toBe("recorded"); // Expired estimate, no validity assertion.
  expect(items[3]).toMatchObject({ entranceId: "tf23_D_alt", coordinates: null,
    evidence: { fee: "missing", hours: "missing", visitDuration: "missing" } });
  expect(response.text).not.toMatch(/tf23_price|tf23_old|verified|expired|tf23_demo/);
});

it("makes draft, withdrawn and nonexistent releases indistinguishable", async () => {
  const http = await setup("synthetic");
  const errors = [];
  for (const version of ["tf23_draft", "tf23_withdrawn", "tf23_absent"]) {
    const response = await http.get(path + "?version=" + version).expect(409);
    const { requestId, ...error } = apiError.parse(response.body);
    expect(requestId).toBe(response.headers["x-request-id"]);
    expect(error.code).toBe("RELEASE_UNAVAILABLE");
    errors.push(error);
  }
  expect(errors).toEqual(Array(3).fill(errors[0]));
});

it("returns 503 on a failed query, with no fallback or leaked driver detail", async () => {
  const http = await setup("synthetic");
  await http.get("/api/v1/health/ready").expect(200);
  const query = vi.spyOn(Client.prototype, "query");
  try {
    query.mockImplementationOnce(async () => { throw new Error("sensitive driver detail"); });
    const response = await http.get(path + "?version=tf23_edges").expect(503);
    expect(query).toHaveBeenCalledExactlyOnceWith(expect.any(String), ["synthetic", "tf23_edges"]);
    expect(apiError.parse(response.body).code).toBe("DATABASE_UNAVAILABLE");
    expect(response.text).not.toContain("sensitive");
  } finally {
    query.mockRestore();
  }
  await http.get("/api/v1/health/ready").expect(200);
});
