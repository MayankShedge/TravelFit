import { request as sendRequest } from "node:http";
import request from "supertest";
import { expect, it, onTestFinished, vi } from "vitest";
import { createApp } from "../src/app.js";
import { listen } from "../src/server.js";

const live = "/api/v1/health/live";
const ready = "/api/v1/health/ready";
const origin = "http://localhost:5173";

async function setup(probe: (signal: AbortSignal) => Promise<boolean> = async () => true, allow?: string) {
  const log = vi.fn();
  const app = createApp({ ready: probe, log, origin: allow });
  const { server, shutdown } = await listen(app, { host: "127.0.0.1", port: 0 }, async () => {});
  onTestFinished(shutdown);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a loopback port");
  return { http: request(server), log, port: address.port };
}

function checkError(response: request.Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(response.type).toBe("application/json");
  expect(response.headers["x-request-id"]).toMatch(/^[a-f0-9-]{36}$/);
  expect(response.body).toEqual({ code, message: expect.any(String), requestId: response.headers["x-request-id"] });
}

it("constructs independent Express apps without running a probe or opening a pool", () => {
  const services = { ready: vi.fn(), log: vi.fn() };
  const app = createApp(services);
  expect(app).not.toBe(createApp(services));
  expect(app.get("trust proxy")).toBe(false);
  expect(services.ready).not.toHaveBeenCalled();
});

it("reports liveness with safe headers and no dependency calls", async () => {
  const probe = vi.fn(async () => false);
  const { http } = await setup(probe);
  const response = await http.get(live).expect(200, { status: "live" });
  expect(probe).not.toHaveBeenCalled();
  expect(response.headers).toMatchObject({
    "cache-control": "no-store", "x-content-type-options": "nosniff", "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
  });
  expect(response.headers).not.toHaveProperty("x-powered-by");
});

it("injects readiness and reports recovery without restarting", async () => {
  const probe = vi.fn(async () => true).mockResolvedValueOnce(false);
  const { http } = await setup(probe);
  checkError(await http.get(ready), 503, "NOT_READY");
  await http.get(live).expect(200);
  await http.get(ready).expect(200, { status: "ready" });
  expect(probe).toHaveBeenCalledTimes(2);
});

it("handles async exceptions without trusting their status or exposing their message", async () => {
  const { http, log } = await setup(async () => {
    throw Object.assign(new Error("private driver detail"), { status: 400, type: "entity.parse.failed" });
  });
  const response = await http.get(ready);
  checkError(response, 500, "INTERNAL_ERROR");
  expect(JSON.stringify([response.body, log.mock.calls])).not.toContain("private driver detail");
});

it("correlates failures and logs using unique server IDs without logging user-controlled data", async () => {
  const { http, log } = await setup();
  const response = await http.post("/secret-path?name=secret-query")
    .set("Authorization", "secret-header").set("X-Request-Id", "secret-id").send({ text: "secret-body" });
  checkError(response, 404, "NOT_FOUND");
  const second = await http.get(live);
  expect(second.headers["x-request-id"]).not.toBe(response.body.requestId);
  expect(log.mock.calls[0]).toEqual([{
    requestId: response.body.requestId, operation: "other", status: 404, elapsedMs: expect.any(Number),
  }]);
  expect(JSON.stringify([response.body, log.mock.calls])).not.toContain("secret-");
});

it("returns 404 for unavailable routes on a health-only app without a catalogue service", async () => {
  const { http } = await setup();
  for (const path of ["/health/live", "/api/v1/catalogue", "/api/v1/audits", "/api/v2/health/ready"]) {
    checkError(await http.get(path), 404, "NOT_FOUND");
  }
});

it("sanitizes malformed JSON before routing", async () => {
  const { http, log } = await setup();
  const response = await http.post("/api/v1/missing").type("json").send('{"private input":');
  checkError(response, 400, "MALFORMED_REQUEST");
  expect(JSON.stringify([response.body, log.mock.calls])).not.toContain("private input");
});

it("accepts exactly 16 KiB and rejects one additional byte including multibyte text", async () => {
  const { http } = await setup();
  const data = { x: "₹".repeat(5458) + "ab" };
  expect(Buffer.byteLength(JSON.stringify(data))).toBe(16384);
  checkError(await http.post("/api/v1/missing").send(data), 404, "NOT_FOUND");
  checkError(await http.post("/api/v1/missing").send({ x: data.x + "a" }), 413, "BODY_TOO_LARGE");
});

it("rejects non-JSON, unsupported charset and compressed input", async () => {
  const { http } = await setup();
  const send = () => http.post("/api/v1/missing");
  checkError(await send().type("text").send("hello"), 415, "UNSUPPORTED_MEDIA");
  checkError(await send().set("Content-Type", "application/json; charset=ascii").send(Buffer.from("{}")), 415, "UNSUPPORTED_MEDIA");
  checkError(await send().type("json").set("Content-Encoding", "gzip").send("{}"), 415, "UNSUPPORTED_MEDIA");
});

it("enforces the byte limit during a chunked upload without Content-Length", async () => {
  const { port } = await setup();
  const status = await new Promise<number | undefined>((resolve, reject) => {
    const req = sendRequest({ host: "127.0.0.1", port, method: "POST", path: "/api/v1/missing",
      headers: { "Content-Type": "application/json" } }, response => {
      response.resume();
      resolve(response.statusCode);
    });
    req.on("error", reject);
    req.write('{"data":"');
    req.end("a".repeat(16384) + '"}');
  });
  expect(status).toBe(413);
});

it("defaults to same-origin and never reflects arbitrary origins", async () => {
  const { http } = await setup();
  const response = await http.get(live).set("Origin", origin);
  expect(response.headers).not.toHaveProperty("access-control-allow-origin");
  const allowed = await setup(undefined, origin);
  const denied = await allowed.http.get(live).set("Origin", "http://localhost:5174");
  expect(denied.headers).not.toHaveProperty("access-control-allow-origin");
});

it("allows one configured local origin and limits preflight to read methods", async () => {
  const { http } = await setup(undefined, origin);
  const response = await http.get(live).set("Origin", origin);
  expect(response.headers["access-control-allow-origin"]).toBe(origin);
  expect(response.headers.vary).toContain("Origin");
  expect(response.headers).not.toHaveProperty("access-control-allow-credentials");
  const options = await http.options(ready).set("Origin", origin).set("Access-Control-Request-Method", "GET").expect(204);
  expect(options.headers["access-control-allow-methods"]).toBe("GET, HEAD");
  await http.options(ready).set("Origin", origin).set("Access-Control-Request-Method", "POST").expect(404);
  const oversized = await http.options(ready).set("Origin", origin).set("Access-Control-Request-Method", "GET")
    .send({ value: "a".repeat(16384) });
  checkError(oversized, 413, "BODY_TOO_LARGE");
});

it("aborts slow work at the three-second deadline and suppresses late success", async () => {
  const probe = vi.fn((signal: AbortSignal) => new Promise<boolean>(resolve => {
    signal.addEventListener("abort", () => resolve(true), { once: true });
  }));
  const { http, log } = await setup(probe);
  checkError(await http.get(ready), 503, "REQUEST_TIMEOUT");
  expect(probe.mock.calls[0]?.[0].aborted).toBe(true);
  expect(log).toHaveBeenCalledOnce();
}, 6000);
