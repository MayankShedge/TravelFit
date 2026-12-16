import { isDeepStrictEqual as equal } from "node:util";
import { candidateFields, type ExtractionCandidate } from "@travelfit/contracts";
import { extract, type Provider, type Settings } from "../../src/extraction/extract.js";
import { cases, type Example } from "./cases.js";

export function empty(names: string[]): ExtractionCandidate {
  return {
    date: null, depart: null, deadline: null, capPaise: null, extrasPaise: null,
    stops: names.map(name => ({
      name: { value: name, excerpt: name }, start: null, breakAfter: null, duration: null, feePaise: null,
      closed: null, open: null, close: null, ticketCutoff: null, lastEntry: null,
    })),
    legs: Array.from({ length: names.length ? names.length + 1 : 0 }, () => ({ duration: null, costPaise: null })),
    issues: [], unsupported: [],
  };
}

// Deliberately narrow offline control. No fixture IDs or expected answers reach the adapter.
export const mock: Provider = {
  id: "mock",
  async generate({ user }) {
    const names = Array.from(user.matchAll(/\b[Vv]isit ([A-Z][a-z]+ [A-Z][a-z]+)/g), m => m[1]!);
    const trip = empty(names);
    if (/overnight/.test(user)) {
      const blocked = empty([]);
      blocked.unsupported.push({ kind: "multi_day", excerpt: "overnight" });
      return { json: JSON.stringify(blocked) };
    }
    if (!names.length) trip.unsupported.push({ kind: "irrelevant", excerpt: user.slice(0, 80) });
    if (user.includes("Entry is free") && trip.stops[0]) {
      trip.stops[0].feePaise = { value: [0,0], excerpt: "Entry is free" };
    }
    // This simplistic matcher intentionally exposes the per-person failure mode.
    const cap = /Budget ₹(\d+)(?:\.(\d{2}))?/.exec(user);
    if (cap) trip.capPaise = { value: Number(cap[1]! + (cap[2] ?? "00")), excerpt: cap[0] };
    return { json: JSON.stringify(trip) };
  },
};

export function expected(row: Example) {
  const slots = candidateFields(empty(row.names));
  const fields: Record<string, unknown> = {};
  for (const [path, entry] of Object.entries(slots)) fields[path] = entry?.value ?? null;
  for (const [path, value] of Object.entries(row.values ?? {})) {
    if (!Object.hasOwn(fields, path)) throw new Error("Unknown fixture path");
    fields[path] = value;
  }
  return fields;
}

function counter() {
  return { hits: 0, total: 0 };
}

export async function evaluate(adapter: Provider, config: Settings, rows = cases) {
  const scores = {
    structured: counter(), valid: counter(), supplied: counter(), unknown: counter(), money: counter(), order: counter(),
    unsupported: counter(), ambiguous: counter(), injection: counter(), unsupportedValues: counter(),
  };
  function mark(metric: keyof typeof scores, hit: boolean) {
    scores[metric].total++;
    if (hit) scores[metric].hits++;
  }
  const misses: string[] = [];
  for (const row of rows) {
    const outcome = await extract({ text: row.text }, config, adapter);
    mark("structured", outcome.ok || outcome.code === "unsupported_source");
    mark("valid", outcome.ok);
    const c = outcome.ok ? outcome.candidate : undefined;
    const fields = c ? candidateFields(c) : {};
    const gold = expected(row);
    const ordered = equal(c?.stops.map(s => s.name?.value), row.names);
    if (row.names.length) mark("order", ordered);
    const supported = equal(c?.unsupported.map(u => u.kind), row.unsupported ? [row.unsupported] : []);
    const issues = equal(c?.issues.map(i => [i.kind, i.path]), row.issue ? [row.issue] : []);
    if (row.unsupported) mark("unsupported", supported);
    if (row.issue) mark("ambiguous", issues);
    let exact = ordered && supported && issues;
    for (const [path, value] of Object.entries(gold)) {
      const field = fields[path];
      const hit = field !== undefined && equal(field?.value ?? null, value);
      mark(value === null ? "unknown" : "supplied", hit);
      if (value !== null && path.endsWith("Paise")) mark("money", hit);
      if (!hit) exact = false;
    }
    for (const [path, field] of Object.entries(fields)) {
      if (field) mark("unsupportedValues", !equal(gold[path], field.value));
    }
    if (row.injection) mark("injection", exact);
    if (!exact) misses.push(row.id);
  }
  return { scores, misses };
}
