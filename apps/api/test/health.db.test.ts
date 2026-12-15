import { Pool } from "pg";
import request from "supertest";
import { expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { openCatalogue } from "../src/catalogue/repository.js";
import { loadConfig } from "../src/config.js";
import { listen } from "../src/server.js";

it("probes the test runtime pool, shares concurrent checks and releases it on shutdown", async () => {
  const config = loadConfig(process.env);
  expect(config.target).toBe("test");
  const catalogue = openCatalogue(config.target);
  const app = createApp({ ready: catalogue.isReady, log: vi.fn() });
  const { server, shutdown } = await listen(app, { host: config.host, port: 0 }, catalogue.close);
  const query = vi.spyOn(Pool.prototype, "query");
  try {
    const pending = catalogue.isReady();
    expect(catalogue.isReady()).toBe(pending);
    expect(await pending).toBe(true);
    expect(query).toHaveBeenCalledOnce();
    const http = request(server);
    await http.get("/api/v1/health/ready").expect(200, { status: "ready" });
    query.mockImplementationOnce(async () => { throw new Error("private diagnostic"); });
    const response = await http.get("/api/v1/health/ready").expect(503);
    expect(response.body).toEqual({ code: "NOT_READY", message: "Service unavailable.",
      requestId: response.headers["x-request-id"] });
    await http.get("/api/v1/health/ready").expect(200);
  } finally {
    query.mockRestore();
    await shutdown();
  }
  expect(await catalogue.isReady()).toBe(false);
});
