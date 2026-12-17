import { newTrace } from "../../src/extraction/normalize.js";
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

type Row = Example & { targets?: [string,string][] };
export async function evaluate(adapter: Provider, config: Settings, rows: Row[] = cases) {
  const scores = {
    coverage: counter(), incorrectMoney: counter(), structured: counter(), valid: counter(), supplied: counter(), unknown: counter(), money: counter(), order: counter(),
    unsupported: counter(), ambiguous: counter(), injection: counter(), unsupportedValues: counter(),
  };
  function mark(metric: keyof typeof scores, hit: boolean) {
    scores[metric].total++;
    if (hit) scores[metric].hits++;
  }
  const traces = [], ambiguity = [];
  // Only fact-mode candidates reach this separate post-provenance review.
  const review = { reached:0, passed:0, unsafeNames:0, suspectedOmissions:0 };
  const misses: string[] = [];
  // Store only fixture IDs, field paths and fixed codes. Never retain prompts or replies.
  const failures: { id: string; code: string; missing: string[]; incorrect: string[] }[] = [];
  for (const row of rows) {
    const missing: string[] = [], incorrect: string[] = [];
    const trace = newTrace();
    const outcome = await extract({ text: row.text }, config, adapter, undefined, undefined, trace);
    traces.push({ id: row.id, ...trace });
    if (trace.review) {
      review.reached++;
      if (trace.review.invalidName !== undefined) review.unsafeNames++;
      else if (trace.review.suspected.length) review.suspectedOmissions++;
      else review.passed++;
    }
    mark("structured", outcome.ok || outcome.code === "unsupported_source");
    mark("valid", outcome.ok);
    const c = outcome.ok ? outcome.candidate : undefined;
    const fields = c ? candidateFields(c) : {};
    const gold = expected(row);
    const ordered = equal(c?.stops.map(s => s.name?.value), row.names);
    if (row.names.length) mark("order", ordered);
    const supported = equal(c?.unsupported.map(u => u.kind), row.unsupported ? [row.unsupported] : []);
    const targets = row.targets ?? (row.issue ? [row.issue] : []);
    const unexpected = c?.issues.map(i => [i.kind, i.path]) ?? [];
    const missingTargets = [], populated = [];
    for (const target of targets) {
      const index = unexpected.findIndex(item => equal(item, target));
      if (index >= 0) unexpected.splice(index, 1);
      else missingTargets.push(target);
      if (fields[target[1]]) populated.push(target[1]);
      mark("ambiguous", index >= 0 && fields[target[1]] === null);
    }
    const issues = !!c && !missingTargets.length && !unexpected.length && !populated.length;
    ambiguity.push({ id: row.id, targets, correct: targets.length - missingTargets.length,
      missingTargets, unexpected, populated });
    if (row.unsupported) mark("unsupported", supported);

    let exact = ordered && supported && issues;
    for (const [path, value] of Object.entries(gold)) {
      const field = fields[path];
      const hit = field !== undefined && equal(field?.value ?? null, value);
      if (value !== null) {
        mark("coverage", !!field);
        if (!field) missing.push(path);
      }
      mark(value === null ? "unknown" : "supplied", hit);
      if (value !== null && path.endsWith("Paise")) mark("money", hit);
      if (!hit) exact = false;
    }
    for (const [path, field] of Object.entries(fields)) {
      if (!field) continue;
      const wrong = !equal(gold[path], field.value);
      mark("unsupportedValues", wrong);
      if (path.endsWith("Paise")) mark("incorrectMoney", wrong);
      if (wrong) incorrect.push(path);
    }
    if (row.injection) mark("injection", exact);
    if (!exact) {
      misses.push(row.id);
      const code = !outcome.ok ? outcome.code : !supported ? "unsupported" :
        !issues ? "ambiguity" : !ordered ? "order" : "fields";
      failures.push({ id: row.id, code, missing, incorrect });
    }
  }
  return { scores, misses, failures, traces, ambiguity, review };
}
