import { get } from "node:http";
import { EventEmitter, once } from "node:events";
import { apiError, catalogueResponse, type ApiError, type CatalogueResponse } from "@travelfit/contracts";
import request from "supertest";
import { expect, it, onTestFinished, vi } from "vitest";
import { createApp } from "../src/app.js";
import { rollingLimiter } from "../src/rate-limit.js";
import { CatalogueError } from "../src/catalogue/repository.js";
import { createCatalogueService, type CatalogueService } from "../src/catalogue/service.js";
import { listen } from "../src/server.js";

const path = "/api/v1/catalogue";
const empty: CatalogueResponse = { version: null, dataset: "real", items: [] };
const origin = "http://localhost:5173";

async function setup(catalogue: CatalogueService, now = () => 0) {
  const log = vi.fn();
  const app = createApp({ catalogue, now, origin, ready: async () => true, log });
  const { server, shutdown } = await listen(app, { host: "127.0.0.1", port: 0 }, async () => {});
  onTestFinished(shutdown);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected loopback");
  return { http: request(server), log, port: address.port };
}

function checkError(response: request.Response, status: number, code: ApiError["code"]) {
  expect(response.status).toBe(status);
  expect(apiError.parse(response.body)).toMatchObject({ code, requestId: response.headers["x-request-id"] });
}

it("represents an empty real catalogue explicitly and keeps health routes available", async () => {
  const latestDestinations = vi.fn(async () => null);
  const { http, log } = await setup(createCatalogueService({ dataset: "real", latestDestinations, listDestinations: vi.fn() }));
  const response = await http.get(path).set("Origin", origin).expect(200, empty);
  expect(response.headers["access-control-allow-origin"]).toBe(origin);
  expect(log.mock.calls[0]?.[0]).toMatchObject({ requestId: response.headers["x-request-id"], operation: "catalogue" });
  await http.options(path).set("Origin", origin).set("Access-Control-Request-Method", "GET").expect(204);
  for (const probe of ["live", "ready"]) await http.get("/api/v1/health/" + probe).expect(200);
  expect(latestDestinations).toHaveBeenCalledOnce();
});

function summaries() {
  const point = { longitude: 0, latitude: 0, internal: "private" };
  const destinations = ["Z", "A"].map(id => ({
    id: "region_" + id, name: "Region", zone: "Asia/Kolkata" as const,
    attractions: [{ id, name: "Stop", zone: "Asia/Kolkata" as const, source: "private",
      availability: { fee: true, hours: false, visitDuration: null },
      entrance: { id: id + "_gate", label: "Gate", coordinates: point } }],
  }));
  return { version: "v1", dataset: "real" as const, destinations, publishedAt: "2026-12-10T00:00:00.000000Z" };
}

it("decodes the requested version, sorts across destinations and maps only public properties", async () => {
  const latestDestinations = vi.fn();
  const listDestinations = vi.fn(async () => summaries());
  const { http } = await setup(createCatalogueService({ dataset: "real", listDestinations, latestDestinations }));
  const response = await http.get(path + "?version=v%31").expect(200);
  expect(listDestinations).toHaveBeenCalledExactlyOnceWith("v1", expect.any(AbortSignal));
  expect(latestDestinations).not.toHaveBeenCalled();
  const dto = catalogueResponse.parse(response.body);
  expect(dto.items.map(i => i.id)).toEqual(["A", "Z"]);
  expect(dto.items[0]).toEqual({ id: "A", name: "Stop", zone: "Asia/Kolkata",
    destination: { id: "region_A", name: "Region" }, entrance: "Gate", entranceId: "A_gate",
    coordinates: { longitude: 0, latitude: 0 }, evidence: { fee: "recorded", hours: "unknown", visitDuration: "missing" } });
  expect(response.text).not.toMatch(/private|publishedAt|source/);
});

it("rejects malformed, ambiguous and unsupported input before retrieval", async () => {
  const service = vi.fn(async () => empty);
  const { http } = await setup(service);
  for (const query of ["version", "version=%ZZ", "version=%C3", "version=x&version=y", "version=x&%76ersion=x",
    "version=x&", "version[]=x", "dataset=synthetic", "synthetic=true", "unknown=x"]) {
    checkError(await http.get(path + "?" + query), 400, "MALFORMED_REQUEST");
  }
  checkError(await http.get(path).send({ version: "x" }), 400, "MALFORMED_REQUEST");
  for (const version of ["", "a".repeat(65), "a%2Fb", "a+b", "a%00"]) {
    const response = await http.get(path + "?version=" + version);
    checkError(response, 422, "INVALID_VERSION");
    expect(response.body.path).toBe("version");
  }
  expect(service).not.toHaveBeenCalled();
});

it("maps unavailable releases and infrastructure failures without disclosing internals", async () => {
  const service = vi.fn(async () => empty);
  const { http } = await setup(service);
  for (const [error, status, code] of [
    [new CatalogueError("RELEASE_UNAVAILABLE"), 409, "RELEASE_UNAVAILABLE"],
    [new CatalogueError("DATABASE_UNAVAILABLE"), 503, "DATABASE_UNAVAILABLE"],
    [new CatalogueError("CLOSED"), 503, "DATABASE_UNAVAILABLE"],
    [new CatalogueError("INVALID_RECORD"), 500, "INTERNAL_ERROR"],
    [new Error("private database detail"), 500, "INTERNAL_ERROR"],
  ] as const) {
    service.mockRejectedValueOnce(error);
    const response = await http.get(path + "?version=v1");
    checkError(response, status, code);
    expect(response.text).not.toMatch(/private|INVALID_RECORD|CLOSED/);
  }
});

it("fails closed on an inconsistent reader or malformed DTO", async () => {
  for (const change of [{ version: "v2" }, { dataset: "synthetic" as const }]) {
    const reader = { dataset: "real" as const, latestDestinations: vi.fn(),
      listDestinations: async () => ({ ...summaries(), ...change }) };
    const { http } = await setup(createCatalogueService(reader));
    checkError(await http.get(path + "?version=v1"), 500, "INTERNAL_ERROR");
    expect(reader.latestDestinations).not.toHaveBeenCalled();
  }
  const { http } = await setup(async () => ({ ...empty, secret: "private" }));
  checkError(await http.get(path), 500, "INTERNAL_ERROR");
});

it("permits 60 reads including HEAD, ignores forwarded addresses and recovers at 60 seconds", async () => {
  let time = 0;
  const service = vi.fn(async () => empty);
  const { http } = await setup(service, () => time);
  await http.head(path).expect(200);
  for (let i = 1; i < 60; i++) await http.get(path).set("X-Forwarded-For", "192.0.2." + i).expect(200);
  const blocked = await http.get(path).set("Origin", origin).set("X-Forwarded-For", "192.0.2.200");
  checkError(blocked, 429, "RATE_LIMITED");
  expect(blocked.headers["access-control-expose-headers"]).toContain("Retry-After");
  expect(blocked.headers["retry-after"]).toBe("60");
  await http.get("/api/v1/health/live").expect(200);
  time = 59_999;
  await http.get(path).expect(429).expect("Retry-After", "1");
  expect(service).toHaveBeenCalledTimes(60);
  time++;
  await http.get(path).expect(200);
});

it("expires individual reads in a rolling window and isolates clients", () => {
  let time = 0;
  const read = rollingLimiter(() => time);
  expect(read("a")).toBe(0);
  time = 30_000;
  for (let i = 0; i < 59; i++) expect(read("a")).toBe(0);
  expect(read("a")).toBe(30);
  expect(read("b")).toBe(0);
  time = 60_000;
  expect(read("a")).toBe(0);
  expect(read("a")).toBe(30);
});

it("bounds client state, keeps live counters and reclaims expired entries", () => {
  let time = 0;
  const read = rollingLimiter(() => time);
  for (let i = 0; i < 1024; i++) expect(read(String(i))).toBe(0);
  time = 1000;
  for (let i = 1; i < 60; i++) expect(read("0")).toBe(0);
  expect(read("extra")).toBe(59);
  expect(read("0")).toBe(59);
  time = 60_000;
  expect(read("extra")).toBe(0);
  expect(read("0")).toBe(0);
  expect(read("0")).toBe(1);
});

it("sends one timeout and never serializes a late result", async () => {
  const accessed = vi.fn(() => []);
  const { http, log } = await setup((_query, signal) => new Promise(resolve => {
    signal.addEventListener("abort", () => resolve({ ...empty, get items() { return accessed(); } }), { once: true });
  }));
  checkError(await http.get(path), 503, "REQUEST_TIMEOUT");
  expect(accessed).not.toHaveBeenCalled();
  expect(log).toHaveBeenCalledOnce();
}, 6000);

it("signals disconnect and suppresses work completed after the client leaves", async () => {
  const events = new EventEmitter();
  const accessed = vi.fn(() => []);
  const { port, log } = await setup(async (_query, signal) => {
    events.emit("started");
    await once(signal, "abort");
    events.emit("aborted");
    return { ...empty, get items() { return accessed(); } };
  });
  const started = once(events, "started");
  const aborted = once(events, "aborted");
  const req = get({ host: "127.0.0.1", port, path });
  req.on("error", () => {}); // Deliberate client disconnect.
  await started;
  req.destroy();
  await aborted;
  await new Promise(resolve => setImmediate(resolve));
  expect(accessed).not.toHaveBeenCalled();
  expect(log.mock.calls[0]?.[0].status).toBe(499);
});
