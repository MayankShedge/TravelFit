import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { connect } from "../../../db/migrations.mjs";
import { openCatalogue } from "../src/catalogue/repository.js";
import { claim } from "../src/catalogue/records.js";
import { ensureSyntheticCatalogue } from "./fixture.js";

const demo = "tf23_demo";
const edges = "tf23_edges";
const ids = ["tf23_A", "tf23_B", "tf23_C", "tf23_D"];
const repository = openCatalogue("test", "synthetic");

beforeAll(ensureSyntheticCatalogue);
afterAll(() => repository.close());

it("lists published synthetic releases in deterministic order and selects an exact version", async () => {
  const list = await repository.listReleases();
  expect(list.filter(r => r.version.startsWith("tf23_")).map(r => r.version)).toEqual([demo, edges]);
  expect(await repository.getRelease(demo)).toEqual({
    version: demo, dataset: "synthetic", publishedAt: "2026-12-10T00:00:00.000000Z",
  });
});

it("excludes synthetic releases by default, including explicit selection", async () => {
  const normal = openCatalogue("test");
  try {
    expect(await normal.listReleases()).toEqual([]);
    await expect(normal.getRelease(demo)).rejects.toMatchObject({ code: "RELEASE_UNAVAILABLE" });
    expect(() => openCatalogue("dev", "synthetic")).toThrow("INVALID_INPUT");
  } finally {
    await normal.close();
  }
});

it.each(["tf23_draft", "tf23_withdrawn", "tf23_absent"])("does not reveal %s", async version => {
  // Attach all rejection assertions before any parallel read can finish.
  await Promise.all([
    repository.getRelease(version), repository.listDestinations(version), repository.getAttractions(version, []),
  ].map(read => expect(read).rejects.toMatchObject({ code: "RELEASE_UNAVAILABLE" })));
});

it("groups versioned entries by destination with the selected gate, not parking", async () => {
  const { destinations } = await repository.listDestinations(demo);
  expect(destinations.map(d => [d.id, d.attractions.map(a => a.id)])).toEqual([
    ["tf23_north", ids.slice(0,2)], ["tf23_south", ids.slice(2)],
  ]);
  expect(destinations[0]?.attractions[0]).toMatchObject({
    name: "Synthetic A tf23_demo", zone: "Asia/Kolkata",
    entrance: { id: "tf23_A_gate", coordinates: { longitude: 0.01, latitude: 0.02 } },
  });
});

it("batches all four attractions and claims in one bound query with stable order", async () => {
  const query = vi.spyOn(Pool.prototype, "query");
  try {
    const selection = [...ids].reverse();
    const result = await repository.getAttractions(demo, [...selection, "tf23_A"]);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("ANY($3::text[])"), ["synthetic", demo, selection]);
    expect(result.attractions.map(a => a.id)).toEqual(ids);
    for (const item of result.attractions) {
      expect(item.claims).toMatchObject([
        { field: "fee", value: [25000,25000], status: "verified" },
        { field: "hours", value: { open: "09:00", close: "18:00", lastEntry: null, ticketCutoff: null } },
        { field: "visit_duration", value: [45,45], status: "estimate" },
      ]);
    }
    expect(await repository.getAttractions(demo, ids)).toEqual(result);
  } finally {
    query.mockRestore();
  }
});

it("preserves validity, source permission and microsecond UTC metadata", async () => {
  const { attraction } = await repository.getAttraction(demo, "tf23_A");
  expect(attraction.destinationId).toBe("tf23_north");
  expect(attraction.claims[0]).toMatchObject({
    validFrom: "2026-12-01", validTo: "2026-12-31",
    checkedAt: "2026-12-01T03:30:00.123456Z", reviewBy: "2027-01-01T00:00:00.000000Z",
    source: { id: "tf23_primary", citation: "Synthetic fixture A", reuseBasis: "Internal test only", cleared: true },
  });
});

it("keeps free, unknown, missing, disputed and past-review evidence distinct", async () => {
  const { attractions: [a,b,c,d] } = await repository.getAttractions(edges, ids);
  expect(a?.claims[0]).toMatchObject({ field: "fee", value: [0,0] });
  expect(b?.claims).toMatchObject([
    { field: "fee", status: "unknown", value: null },
    { field: "hours", value: { lastEntry: "17:00", ticketCutoff: "16:30" } },
  ]);
  expect(c?.claims).toMatchObject([
    { value: [100,100], source: { id: "tf23_primary" } },
    { value: [200,200], source: { id: "tf23_other" } },
    { value: [30,60], status: "estimate", reviewBy: "2026-12-10T00:00:00.000000Z" },
  ]);
  expect(d).toMatchObject({ entrance: { id: "tf23_D_alt", coordinates: null }, claims: [] });
});

it("distinguishes empty ID lists from a missing member of a batch", async () => {
  expect((await repository.getAttractions(demo, [])).attractions).toEqual([]);
  await expect(repository.getAttractions(demo, ["tf23_A", "absent"]))
    .rejects.toMatchObject({ code: "ATTRACTION_MISSING" });
});

it("rejects malformed identifiers and oversized batches before querying", async () => {
  const query = vi.spyOn(Pool.prototype, "query");
  try {
    for (const id of ["", "a".repeat(65), "invalid id", "'"]) {
      await expect(repository.getRelease(id)).rejects.toMatchObject({ code: "INVALID_INPUT" });
      await expect(repository.getAttraction(demo, id)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    }
    await expect(repository.getAttractions(demo, Array(11).fill("tf23_A")))
      .rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(query).not.toHaveBeenCalled();
  } finally {
    query.mockRestore();
  }
});

it("rejects invalid JSON shapes and inconsistent evidence without resolving claims", async () => {
  const { attraction } = await repository.getAttraction(demo, "tf23_A");
  for (const change of [
    { value: [2,1] }, { value: [0,Number.MAX_SAFE_INTEGER + 1] }, { value: null },
    { field: "visit_duration", value: [0,0] }, { field: "hours", value: { closed: false } },
    { status: "unknown" }, { validTo: "2026-02-30" }, { reviewBy: "2020-01-01T00:00:00.000000Z" },
  ]) expect(claim.safeParse({ ...attraction.claims[0], ...change }).success).toBe(false);
});

it("enforces visibility and isolation through the actual test reader", async () => {
  const db = await connect("test", "app");
  try {
    const { rows } = await db.query(`
      SELECT current_user AS role, current_database() AS db,
        has_database_privilege('travelfit_dev','CONNECT') AS dev,
        (SELECT count(*)::int FROM travelfit.source WHERE id='tf23_uncleared') AS restricted,
        (SELECT count(*)::int FROM travelfit.entry WHERE version IN ('tf23_draft','tf23_withdrawn')) AS entries,
        (SELECT count(*)::int FROM travelfit.claim WHERE version IN ('tf23_draft','tf23_withdrawn')) AS claims,
        (SELECT count(*)::int FROM travelfit.claim WHERE version=$1) AS visible
    `, [demo]);
    expect(rows).toEqual([{role:"travelfit_test_app",db:"travelfit_test",dev:false,
      restricted:0,entries:0,claims:0,visible:12}]);
    for (const sql of ["UPDATE travelfit.entry SET display_name='blocked' WHERE false",
      "CREATE TABLE travelfit.forbidden_probe(id int)"]) {
      await db.query("BEGIN READ WRITE");
      try { await expect(db.query(sql)).rejects.toMatchObject({ code: "42501" }); }
      finally { await db.query("ROLLBACK"); }
    }
  } finally {
    await db.end();
  }
});

it("closes the pool and rejects later reads", async () => {
  const scoped = openCatalogue("test", "synthetic");
  try { await scoped.getRelease(demo); } finally { await scoped.close(); }
  await expect(scoped.listReleases()).rejects.toMatchObject({ code: "CLOSED" });
});

it("sanitizes a driver failure and distinguishes invalid records from missing data", async () => {
  const query = vi.spyOn(Pool.prototype, "query");
  try {
    query.mockImplementationOnce(async () => { throw new Error("private driver detail"); });
    await expect(repository.listReleases()).rejects.toMatchObject({
      code: "DATABASE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE",
    });
    query.mockImplementationOnce(async () => ({ rows: [{ version: demo, publishedAt: "invalid" }] }));
    await expect(repository.getRelease(demo)).rejects.toMatchObject({ code: "INVALID_RECORD" });
  } finally {
    query.mockRestore();
  }
});

it("verifies hidden rows exist and rejects a zero-minute estimate in a rolled-back test probe", async () => {
  const db = await connect("test", "migrator");
  try {
    await db.query("BEGIN");
    const { rows } = await db.query(`
      SELECT version, published_at IS NULL AS draft, withdrawn_at IS NOT NULL AS withdrawn,
        (SELECT count(*)::int FROM travelfit.claim c WHERE c.version=r.version) AS claims
      FROM travelfit.release r WHERE version IN ('tf23_draft','tf23_withdrawn') ORDER BY version
    `);
    expect(rows).toEqual([
      { version: "tf23_draft", draft: true, withdrawn: false, claims: 12 },
      { version: "tf23_withdrawn", draft: false, withdrawn: true, claims: 12 },
    ]);
    await expect(db.query(`UPDATE travelfit.claim SET value='[0,45]'
      WHERE version='tf23_draft' AND claim_id='tf23_A_visit_duration'`))
      .rejects.toMatchObject({code:"23514", constraint:"visit_duration_positive"});
  } finally {
    try { await db.query("ROLLBACK"); } finally { await db.end(); }
  }
});
