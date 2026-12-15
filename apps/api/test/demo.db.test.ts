import { auditResponse, catalogueResponse, guestAuditResponse } from "@travelfit/contracts";
import { Pool } from "pg";
import request from "supertest";
import { expect, it, vi } from "vitest";
import { example } from "../../../packages/contracts/test/example.js";
import { startDemo } from "../src/demo.js";
import { ensureSyntheticCatalogue } from "./fixture.js";

const origin = "http://127.0.0.1:5173";
const env = { NODE_ENV: "test", TRAVELFIT_CORS_ORIGIN: origin };

it("rejects other targets and unsafe origins before opening a pool", async () => {
  for (const config of [{ ...env, NODE_ENV: "development" }, { NODE_ENV: "test" },
    { ...env, TRAVELFIT_CORS_ORIGIN: "https://example.com" }, { ...env, TRAVELFIT_HOST: "0.0.0.0" }]) {
    await expect(startDemo(config)).rejects.toThrow();
  }
});

it("serves the test fixture on loopback with exact CORS, fixed evaluation and pool cleanup", async () => {
  await ensureSyntheticCatalogue();
  const connect = vi.spyOn(Pool.prototype, "connect");
  const { server, shutdown } = await startDemo(env);
  try {
    expect(server.address()).toMatchObject({ address: "127.0.0.1" });
    const http = request(server);
    const path = "/api/v1/catalogue";
    const result = await http.get(path).set("Origin", origin).expect(200)
      .expect("Access-Control-Allow-Origin", origin);
    const data = catalogueResponse.parse(result.body);
    expect(data).toMatchObject({ dataset: "synthetic", version: example.version });
    expect(data.items.map(item => item.id)).toEqual(example.stops.map(stop => stop.id));
    const denied = await http.get(path).set("Origin", origin + "0").expect(200);
    expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
    await http.get(path + "?dataset=real").expect(400);
    const response = await http.post("/api/v1/audits").send(example).expect(200);
    expect(auditResponse.parse(response.body)).toMatchObject({
      dataset: "synthetic", asOf: "2026-12-14T09:00:00Z", verdict: "conflict",
    });
    // Even an ID matching a synthetic attraction must stay a guest-only occurrence.
    const checkouts = connect.mock.calls.length;
    const guest = await http.post("/api/v1/guest-audits").send({
      mode: "guest", date: example.date, zone: example.zone, depart: example.depart, deadline: example.deadline,
      capPaise: example.capPaise, extrasPaise: example.extrasPaise, legs: example.legs.slice(0, 2),
      stops: [{ ...example.stops[0], name: "Private visit", hours: null, feePaise: null }],
    }).expect(200);
    expect(guestAuditResponse.parse(guest.body)).toMatchObject({
      mode: "guest", costComplete: false, budget: { evidence: expect.arrayContaining([
        { path: "stops[0].fee", kind: "unknown", refs: [] },
      ]) },
    });
    expect(connect).toHaveBeenCalledTimes(checkouts);
    const pool = connect.mock.contexts[0] as Pool;
    expect(pool.options.database).toBe("travelfit_test");
    expect(pool.options.user).toBe("travelfit_test_app");
    await shutdown();
    expect(pool.totalCount).toBe(0);
    expect(server.listening).toBe(false);
  } finally {
    await shutdown();
    connect.mockRestore();
  }
});
