import { afterEach, expect, it, vi } from "vitest";
import { example } from "../../../packages/contracts/test/example";
import { createClient } from "../src/client";
import { initial, reducer } from "../src/state";

const origin = "http://127.0.0.1:4318";
const api = createClient(origin);
const signal = new AbortController().signal;
const requestId = "df556dc0-728b-4871-8351-c0d51c06b9ab";
const empty = { dataset: "real" as const, version: null, items: [] };
function respond(response: Response) {
  const fetch = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
afterEach(() => vi.unstubAllGlobals());

it("validates health, request identity, exact version and credential omission", async () => {
  respond(Response.json({ status: "live" }));
  expect((await api.live(signal)).data.status).toBe("live");
  respond(Response.json({ status: "live" }));
  await expect(api.ready(signal)).rejects.toMatchObject({ kind: "invalid" });
  const fetch = respond(Response.json({ ...empty, version: "v1" }, { headers: { "X-Request-Id": requestId } }));
  expect(await api.catalogue(signal, "v1")).toEqual({ data: { ...empty, version: "v1" }, requestId });
  expect(fetch).toHaveBeenCalledWith(origin + "/api/v1/catalogue?version=v1",
    expect.objectContaining({ credentials: "omit", redirect: "error" }));
  respond(Response.json(empty));
  await expect(api.catalogue(signal, "v1")).rejects.toMatchObject({ kind: "invalid" });
});

it("preserves the audit payload and a structured failure without retry", async () => {
  const detail = { code: "RATE_LIMITED", message: "Slow down", requestId };
  const fetch = respond(Response.json(detail, { status: 429, headers: { "Retry-After": "5" } }));
  await expect(api.audit(example, signal)).rejects.toMatchObject({
    kind: "http", status: 429, requestId, detail, retryAfter: "5",
  });
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0]![1].method).toBe("POST");
  expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual(example);
});

it("rejects malformed JSON, invalid shapes, HTML and inconsistent error identity", async () => {
  for (const response of [
    new Response("{", { headers: { "Content-Type": "application/json" } }),
    Response.json({ ...empty, items: [{}] }), new Response("<html>"),
    Response.json({}, { status: 500 }),
    Response.json({ code: "NOT_READY", message: "Wait", requestId },
      { status: 503, headers: { "X-Request-Id": "different" } }),
  ]) {
    respond(response);
    await expect(api.catalogue(signal)).rejects.toMatchObject({ kind: "invalid" });
  }
});

it("separates network failure, cancellation and deadline", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
  await expect(api.catalogue(signal)).rejects.toMatchObject({ kind: "network" });
  vi.stubGlobal("fetch", (_url: string, options: { signal: AbortSignal }) =>
    new Promise((_resolve, reject) => options.signal.addEventListener("abort", () => reject(options.signal.reason))));
  const controller = new AbortController();
  const pending = api.catalogue(controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  await expect(createClient(origin, 5).ready(signal)).rejects.toMatchObject({ kind: "timeout" });
});

it("ignores obsolete results and keeps the synthetic warning through refresh", () => {
  const first = reducer(initial, { type: "received", generation: 0,
    catalogue: { dataset: "synthetic", version: "a", items: [] } });
  const pending = reducer(first, { type: "refresh" });
  expect(pending).toMatchObject({ phase: "loading", synthetic: true });
  const late = { type: "received", generation: 0, catalogue: empty } as const;
  expect(reducer(pending, late)).toBe(pending);
  const latest = reducer(pending, { type: "received", generation: 1,
    catalogue: { ...empty, version: "b", items: [] } });
  expect(latest).toMatchObject({ phase: "empty", catalogue: { version: "b" } });
  expect(reducer(latest, late)).toBe(latest);
});

it("supports preview authentication only on relative requests", async () => {
  const fetch = respond(Response.json({ status: "live" }));
  await createClient("").live(signal);
  expect(fetch).toHaveBeenCalledWith("/api/v1/health/live",expect.objectContaining({credentials:"same-origin"}));
});
