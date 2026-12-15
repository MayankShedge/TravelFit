import { expect, it } from "vitest";
import { apiError, catalogueQuery, catalogueResponse, type CatalogueResponse } from "../src/index.js";

const item: CatalogueResponse["items"][number] = {
  id: "A", name: "Example", destination: { id: "D", name: "Example region" },
  zone: "Asia/Kolkata", entrance: "Gate", entranceId: "A_gate",
  coordinates: { longitude: 0, latitude: 0 },
  evidence: { fee: "recorded", hours: "unknown", visitDuration: "missing" },
};
const response = { version: "demo-1", dataset: "synthetic", items: [item] };

it("allows a single optional identifier with the approved alphabet and length", () => {
  expect(catalogueQuery.parse({})).toEqual({});
  expect(catalogueQuery.parse({ version: "A_-1".repeat(16) }).version).toHaveLength(64);
  for (const version of ["", " ", "a/b", "a".repeat(65), null, 0, ["v"]]) {
    expect(catalogueQuery.safeParse({ version }).success).toBe(false);
  }
  expect(catalogueQuery.safeParse({ dataset: "synthetic" }).success).toBe(false);
});

it("round-trips through JSON and distinguishes absent coordinates from zero", () => {
  for (const coordinates of [item.coordinates, null]) {
    const dto = { ...response, items: [{ ...item, coordinates }] };
    expect(catalogueResponse.parse(JSON.parse(JSON.stringify(dto)))).toEqual(dto);
  }
});

it("rejects private fields, malformed points and factual claims", () => {
  for (const changes of [{ source: "private" }, { coordinates: undefined },
    { destination: { ...item.destination, sourceId: "restricted" } },
    { coordinates: { longitude: 181, latitude: 0 } }, { coordinates: { longitude: 0, latitude: 91 } },
    { evidence: { ...item.evidence, fee: "verified" } }, { evidence: { fee: "missing" } }]) {
    expect(catalogueResponse.safeParse({ ...response, items: [{ ...item, ...changes }] }).success).toBe(false);
  }
  expect(catalogueResponse.safeParse({ ...response, publishedAt: "private" }).success).toBe(false);
});

it("requires sorted unique IDs and a version for nonempty results", () => {
  expect(catalogueResponse.parse({ ...response, version: null, items: [] }).version).toBeNull();
  expect(catalogueResponse.safeParse({ ...response, version: null }).success).toBe(false);
  for (const first of ["A", "Z"]) {
    expect(catalogueResponse.safeParse({ ...response, items: [{ ...item, id: first }, item] }).success).toBe(false);
  }
});

it("accepts structured errors with optional field paths and rejects internals", () => {
  const error = { requestId: "9da98f20-0ea0-402a-b539-cb024a593411", code: "INVALID_VERSION", message: "Invalid" };
  expect(apiError.parse(error)).toEqual(error);
  expect(apiError.parse({ ...error, path: "version" }).path).toBe("version");
  for (const change of [{ path: null }, { code: "42P01" }, { requestId: "missing" }, { stack: "internal" }]) {
    expect(apiError.safeParse({ ...error, ...change }).success).toBe(false);
  }
});
