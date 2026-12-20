import { path as multiDayPath, trip } from "./multi-day.fixture.js";
import { EventEmitter, once } from "node:events";
import { request as send } from "node:http";
import request from "supertest";
import { expect, it, onTestFinished, vi } from "vitest";
import { apiError } from "@travelfit/contracts";
import { example } from "../../../packages/contracts/test/example.js";
import { createApp } from "../src/app.js";
import { createAuditService } from "../src/audits/service.js";
import { CatalogueError } from "../src/catalogue/repository.js";
import { listen } from "../src/server.js";

const path = "/api/v1/audits";
async function read() {
  return {
    version: example.version, dataset: "synthetic" as const, publishedAt: "2026-12-10T00:00:00.000000Z",
    attractions: example.stops.map(({ id }) => ({
      id, name: id, zone: example.zone, destinationId: "region", claims: [],
      entrance: { id, label: "Gate", coordinates: null },
    })),
  };
}
async function setup(getAttractions = vi.fn(read), now = () => 0) {
  const log = vi.fn();
  const app = createApp({ log, now, ready: async () => true, origin: "http://localhost:5173",
    catalogue: async () => ({ version: null, dataset: "real", items: [] }),
    audit: createAuditService({ dataset: "synthetic", getAttractions }, () => "2026-12-14T09:00:00Z"),
  });
  const { server, shutdown } = await listen(app, { host: "127.0.0.1", port: 0 }, async () => {});
  onTestFinished(shutdown);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected loopback");
  const http = request(server);
  const guest = () => http.post("/api/v1/guest-audits").send({
    mode: "guest", date: example.date, zone: example.zone, depart: example.depart, deadline: example.deadline,
    capPaise: example.capPaise, extrasPaise: null, legs: example.legs.slice(0, 2),
    stops: [{ ...example.stops[0], name: "Example", hours: null, feePaise: null }],
  });
  return { http, guest, port: address.port, log, post: () => http.post(path).send(example) };
}

it("validates requests before acquiring capacity and keeps client input private", async () => {
  const reader = vi.fn(read);
  const { http, post, log } = await setup(reader);
  await http.options(path).set("Origin", "http://localhost:5173").set("Access-Control-Request-Method", "POST").expect(204);
  await http.post(path).type("json").send('{"private":').expect(400);
  await http.post(path).type("text").send("private").expect(415);
  await http.post(path).send({ data: "a".repeat(16384) }).expect(413);
  await http.post(path + "?synthetic=true").send(example).expect(400);
  for (let i = 0; i < 9; i++) {
    const response = await http.post(path).send({ ...example, capPaise: -1 }).expect(422);
    expect(apiError.parse(response.body)).toMatchObject({ path: "capPaise", requestId: response.headers["x-request-id"] });
  }
  expect(reader).not.toHaveBeenCalled();
  await post().expect(200);
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/private|tf23_demo/);
});

it("releases permits on failed and successful operations and sanitizes exceptions", async () => {
  const reader = vi.fn(read);
  const { post } = await setup(reader);
  for (let i = 0; i < 9; i++) {
    reader.mockRejectedValueOnce(new CatalogueError("DATABASE_UNAVAILABLE"));
    expect((await post().expect(503)).body.code).toBe("DATABASE_UNAVAILABLE");
    await post().expect(200);
  }
  reader.mockRejectedValueOnce(new Error("private detail"));
  expect((await post().expect(500)).text).not.toContain("private");
});

it("uses a separate rolling 30-read quota regardless of forwarded headers", async () => {
  let time = 0;
  const reader = vi.fn(read);
  const { http, post } = await setup(reader, () => time);
  for (let i = 0; i < 30; i++) await post().expect(200);
  const response = await post().set("X-Forwarded-For", "192.0.2.1").expect(429).expect("Retry-After", "60");
  expect(apiError.parse(response.body).code).toBe("RATE_LIMITED");
  expect(response.body.message).not.toContain("catalogue");
  expect(reader).toHaveBeenCalledTimes(30);
  await http.get("/api/v1/catalogue").expect(200);
  await http.get("/api/v1/health/ready").expect(200);
  time = 60000;
  await post().expect(200);
});

function blockedReads(rejectFirst = false) {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const events = new EventEmitter();
  let count = 0;
  const reader = vi.fn(async () => {
    const id = ++count;
    events.emit("started" + id);
    await gate;
    if (rejectFirst && id === 1) throw new Error("late private failure");
    return read();
  });
  return { reader, events, release };
}

it("holds all eight slots after HTTP deadlines until the underlying reads settle", async () => {
  const { reader, events, release } = blockedReads();
  const { post, log, guest, http } = await setup(reader);
  const started = once(events, "started8");
  const pending = Promise.all(Array.from({ length: 8 }, () => post().then(r => r)));
  await started;
  expect((await post().expect(503).expect("Retry-After", "1")).body.code).toBe("AUDIT_BUSY");
  await guest().expect(503).expect("Retry-After", "1");
  const busy = await http.post(multiDayPath).send(trip).expect(503).expect("Retry-After", "1");
  expect(busy.body.code).toBe("AUDIT_BUSY");
  const responses = await pending;
  for (const r of responses) {
    expect(r.status).toBe(503);
    expect(r.body.code).toBe("REQUEST_TIMEOUT");
  }
  expect((await post().expect(503)).body.code).toBe("AUDIT_BUSY");
  expect((await guest().expect(503)).body.code).toBe("AUDIT_BUSY");
  expect(reader).toHaveBeenCalledTimes(8);
  release();
  await new Promise(resolve => setImmediate(resolve));
  await post().expect(200);
  await guest().expect(200);
  await http.post(multiDayPath).send(trip).expect(200);
  expect(log).toHaveBeenCalledTimes(16);
}, 7000);

it("charges a disconnected operation until its read settles without a late response", async () => {
  const { reader, events, release } = blockedReads(true);
  const { post, port, log, guest } = await setup(reader);
  const first = once(events, "started1");
  const req = send({ host: "127.0.0.1", port, path, method: "POST", headers: { "Content-Type": "application/json" } });
  req.on("error", () => {});
  req.end(JSON.stringify(example));
  await first;
  req.destroy();
  await vi.waitFor(() => expect(log.mock.calls[0]?.[0].status).toBe(499));
  const full = once(events, "started8");
  const rest = Promise.all(Array.from({ length: 7 }, () => post().expect(200)));
  await full;
  expect((await post().expect(503)).body.code).toBe("AUDIT_BUSY");
  expect((await guest().expect(503)).body.code).toBe("AUDIT_BUSY");
  release();
  await rest;
  await post().expect(200);
  expect(log).toHaveBeenCalledTimes(11);
});
