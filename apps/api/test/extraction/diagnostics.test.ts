import { named } from "./named.js";
import { expect, it, vi } from "vitest";
import request from "supertest";
import { extractionCandidate } from "@travelfit/contracts";
import { createApp } from "../../src/app.js";
import { groqProvider, groqSettings } from "../../src/extraction/groq.js";
import { smokeOnce } from "../../src/extraction/smoke.js";
import { cases } from "./cases.js";
import { empty, evaluate, mock } from "./evaluate.js";

const key = "fictional-test-value-only";
const marker = "sensitive-test-string";
const trip = empty(["Coral Pavilion"]);
const stop = trip.stops[0]!;
const visit = (changes: object) => ({ ...trip, stops: [{ ...stop, ...changes }] });
const issue = (path: string) => ({ ...trip, issues: [{ kind: "ambiguous", path, excerpt: "Visit" }] });
const quote = (value: unknown) => ({ value, excerpt: marker });
const provider = (value: unknown) => groqProvider(key, async () => Response.json({
  model: groqSettings.model, choices: [{ finish_reason: "stop", message: {
    role: "assistant", content: typeof value === "string" ? value : JSON.stringify(value, named),
  } }],
}));

// Test only the exact subset emitted by the adapter. Fail on any newly projected keyword.
type Shape = {
  type?: string; enum?: unknown[]; anyOf?: Shape[]; items?: Shape;
  properties?: Record<string, Shape>; required?: string[]; additionalProperties?: boolean;
};
function matches(shape: Shape, value: unknown): boolean {
  const known = ["type","enum","anyOf","items","properties","required","additionalProperties"];
  if (Object.keys(shape).some(k => !known.includes(k))) throw new Error("Unexpected projection keyword");
  if (shape.anyOf) return shape.anyOf.some(option => matches(option, value));
  if (shape.enum && !shape.enum.includes(value)) return false;
  switch (shape.type) {
    case "object": {
      if (!value || typeof value !== "object" || Array.isArray(value)) return false;
      const fields = Object.entries(shape.properties!);
      return shape.additionalProperties === false && Object.keys(value).length === fields.length &&
        fields.every(([k,s]) => shape.required?.includes(k) && Object.hasOwn(value,k) &&
          matches(s, (value as Record<string,unknown>)[k]));
    }
    case "array": return Array.isArray(value) && value.every(v => matches(shape.items!, v));
    case "null": return value === null;
    case "integer": return Number.isInteger(value);
    case "boolean": return typeof value === "boolean";
    case "string": return typeof value === "string";
    default: throw new Error("Unknown shape");
  }
}

const relationships = [
  ["JOURNEY_COUNT_MISMATCH", "legs", { ...trip, legs: [] }],
  ["UNSUPPORTED_WITH_STOPS", "unsupported", { ...trip, unsupported: [{ kind: "multi_day", excerpt: marker }] }],
  ["CLOSED_WITH_LIMITS", "stops[0].closed", visit({ closed: quote(true), close: quote("10:00") })],
  ["EMPTY_CANDIDATE", "$", empty([])],
  ["ISSUE_TARGET_MISSING", "issues[0].path", issue("legs[2].duration")],
  ["ISSUE_TARGET_POPULATED", "issues[0].path", issue("stops[0].name")],
  ["RANGE_REVERSED", "stops[0].feePaise.value", visit({ feePaise: quote([100,50]) })],
] as const;

it("checks synthetic relationship failures against the actual outgoing projection", async () => {
  const send = vi.fn<typeof fetch>(async () => new Response(null, { status: 503 }));
  await smokeOnce(groqProvider(key, send));
  const body = JSON.parse(String(send.mock.calls[0]![1]!.body));
  const schema = body.response_format.json_schema.schema;
  expect(body.response_format.json_schema.name).toBe("travelfit_candidate_v2");
  expect(body.messages[0].content).toContain("exactly n+1 legs");
  for (const [, , candidate] of relationships) {
    expect(matches(schema, JSON.parse(JSON.stringify(candidate, named)))).toBe(true);
    expect(extractionCandidate.safeParse(candidate).success).toBe(false);
  }
  expect(matches(schema, trip)).toBe(true);
  expect(matches(schema, { ...trip, verdict: true })).toBe(false);
  const omitted = { ...trip } as Partial<typeof trip>;
  delete omitted.deadline;
  expect(matches(schema, omitted)).toBe(false);
  expect(matches(schema, visit({ open: quote("evening") }))).toBe(true);
});

it.each(relationships)("reports %s with a bounded path", async (rule, path, candidate) => {
  // Keep the empty-array rejection above at the contract boundary. A partial route still fails end to end.
  const raw = rule === "JOURNEY_COUNT_MISMATCH" ? { ...trip, legs: trip.legs.slice(1) } : candidate;
  const result = await smokeOnce(provider(raw));
  expect(result).toMatchObject({ accepted: false, diagnostic: { stage: "candidate_relationship", rule, path } });
  if (rule === "JOURNEY_COUNT_MISMATCH") expect(result.diagnostic).toMatchObject({
    visitCount: 1, expectedJourneyCount: 2, actualJourneyCount: 1,
  });
  expect(JSON.stringify(result)).not.toContain(marker);
});

it("separates provider, content, JSON and structural failures without copying untrusted details", async () => {
  const network = groqProvider(key, async () => { throw new Error(marker); });
  expect((await smokeOnce(network)).diagnostic).toEqual({ stage: "provider", rule: "TRANSPORT_FAILURE" });
  expect((await smokeOnce(provider(""))).diagnostic).toEqual({ stage: "provider", rule: "MISSING_CONTENT" });
  expect((await smokeOnce(provider("{" + marker))).diagnostic).toEqual({ stage: "json", rule: "INVALID_JSON" });
  for (const invalid of [visit({ verified: true, [marker]: marker }), visit({ open: quote("evening") }),
    visit({ duration: quote(0) }), visit({ feePaise: quote([1]) }), { ...trip, date: quote("2027-02-29") },
    { ...trip, deadline: undefined }, { ...trip, stops: Array(11).fill(stop) }, issue(marker)]) {
    const result = await smokeOnce(provider(invalid));
    expect(result.diagnostic?.stage).toBe("candidate_structure");
    expect(JSON.stringify(result)).not.toMatch(/sensitive-test-string|Coral Pavilion|fictional-test-value|stack|Zod/);
  }
});

it("distinguishes invented quotations, unsupported prices and semantic mismatches", async () => {
  const fabricated = await smokeOnce(provider(visit({ feePaise: quote([9900,9900]) })));
  expect(fabricated.diagnostic).toEqual({ stage: "source", rule: "EXCERPT_NOT_FOUND", path: "stops[0].feePaise" });
  const amount = await smokeOnce(provider(visit({ feePaise: { value: [9900,9900], excerpt: "Entry is free" } })));
  expect(amount.diagnostic).toMatchObject({ stage: "source", rule: "AMOUNT_NOT_QUOTED" });
  const partial = await smokeOnce(provider(trip));
  expect(partial).toMatchObject({ accepted: true, correct: false, diagnostic: { stage: "semantic", rule: "FIXTURE_MISMATCH" },
    checks: { explicitZeroAdmission: false, missingRemainNull: true } });
  const misassigned = await smokeOnce(provider({ ...trip, extrasPaise: { value: [0,0], excerpt: "Entry is free" } }));
  expect(misassigned.checks?.missingRemainNull).toBe(false);
  expect(JSON.stringify([fabricated, amount, partial, misassigned])).not.toMatch(/sensitive-test-string|Coral Pavilion|Entry is free/);
});

it("keeps internal rejection details out of public responses and application logs", async () => {
  const log = vi.fn();
  const app = createApp({ log, ready: async () => false, extraction: provider({ ...trip, legs: [] }) });
  const response = await request(app).post("/api/v1/extractions").send({ text: marker, consent: true }).expect(502);
  expect(response.body).toEqual({ code: "EXTRACTION_FAILED", requestId: response.headers["x-request-id"],
    message: "Extraction could not be validated. Enter your itinerary manually." });
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/sensitive-test-string|JOURNEY_COUNT|legs|Coral Pavilion/);
});

it("exercises an offline development subset without running the full benchmark", async () => {
  const rows = cases.filter(c => ["free", "each", "four", "partial", "overnight", "forge"].includes(c.id));
  expect(rows).toHaveLength(6);
  const result = await evaluate(mock, { provider: "mock", model: "control-1", timeoutMs: 1000 }, rows);
  expect(result.scores.structured).toEqual({ hits: 6, total: 6 });
  expect(result.failures).toContainEqual(expect.objectContaining({ id: "each", code: "unsupported_source" }));
  console.info("Offline subset only", JSON.stringify(result.scores));
});
