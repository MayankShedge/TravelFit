import { once, EventEmitter } from "node:events";
import request from "supertest";
import { expect, it, onTestFinished, vi } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { listen } from "../src/server.js";

const local = { host: "127.0.0.1", port: 0 } as const;

it("defaults to loopback and maps exactly one runtime database from the environment", () => {
  expect(loadConfig({ NODE_ENV: "development" })).toEqual({
    host: "127.0.0.1", port: 3000, target: "dev", origin: undefined,
  });
  const config = loadConfig({
    NODE_ENV: "test", VITEST: "true", TRAVELFIT_PORT: "4317", TRAVELFIT_HOST: "::1",
    TRAVELFIT_CORS_ORIGIN: "http://localhost:5173", PGDATABASE: "travelfit_dev", PGUSER: "ignored",
  });
  expect(config).toEqual({ target: "test", host: "::1", port: 4317, origin: "http://localhost:5173" });
  expect(Object.isFrozen(config)).toBe(true);
});

it("requires an explicit environment and blocks development credentials under test runners", () => {
  for (const env of [{}, { NODE_ENV: "production" }, { NODE_ENV: "dev" },
    { NODE_ENV: "development", VITEST: "true" }, { NODE_ENV: "development", NODE_TEST_CONTEXT: "child" }]) {
    expect(() => loadConfig(env)).toThrow();
  }
});

it("rejects public binding, invalid ports and unsafe CORS settings without echoing input", () => {
  for (const host of ["", "0.0.0.0", "::", "localhost", "192.168.1.1"]) {
    expect(() => loadConfig({ NODE_ENV: "test", TRAVELFIT_HOST: host })).toThrow();
  }
  for (const port of ["", "0", "-1", "65536", "3000.1", "80abc", "1e3", " 80"]) {
    expect(() => loadConfig({ NODE_ENV: "test", TRAVELFIT_PORT: port })).toThrow();
  }
  for (const origin of ["*", "null", "http://localhost:5173/path", "http://localhost.example",
    "http://guest@localhost", "http://127.0.0.1:99999", "https://example.com"]) {
    expect(() => loadConfig({ NODE_ENV: "test", TRAVELFIT_CORS_ORIGIN: origin }))
      .toThrow(/^Invalid local API configuration$/);
  }
});

it("stops accepting connections, drains active work and closes resources exactly once", async () => {
  const gate = new EventEmitter();
  const close = vi.fn(async () => {});
  const app = createApp({
    log: vi.fn(),
    async ready() {
      gate.emit("started");
      await once(gate, "finish");
      return true;
    },
  });
  const { server, shutdown } = await listen(app, local, close);
  onTestFinished(shutdown);
  const started = once(gate, "started");
  const response = request(server).get("/api/v1/health/ready").then(r => r);
  await started;
  const closing = shutdown();
  expect(shutdown()).toBe(closing);
  expect(server.listening).toBe(false);
  expect(close).not.toHaveBeenCalled();
  gate.emit("finish");
  expect((await response).status).toBe(200);
  await closing;
  expect(close).toHaveBeenCalledOnce();
});

it("releases the attempted server's resources if its port is already occupied", async () => {
  const app = createApp({ log: vi.fn(), ready: async () => true });
  const { server, shutdown } = await listen(app, local, async () => {});
  onTestFinished(shutdown);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a loopback port");
  expect(address.address).toBe(local.host);
  const close = vi.fn(async () => {});
  await expect(listen(app, { ...local, port: address.port }, close)).rejects.toMatchObject({ code: "EADDRINUSE" });
  expect(close).toHaveBeenCalledOnce();
});
