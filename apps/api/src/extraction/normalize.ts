import type { Review } from "./semantics.js";
import { candidateFields, extractionShape, type ExtractionCandidate } from "@travelfit/contracts";
import { candidateDiagnostic, type Diagnostic } from "./diagnostics.js";

type Match = {
  path: string; exact: boolean; multiple: boolean; formattingMatch: boolean;
  resolution?: "formatting" | "terminal_period";
};
export type Trace = {
  review?: Review;
  factShape?: boolean; factCount?: number; observations?: {path:string; exact:boolean}[];
  converted?: boolean;
  bounds?: {path: string; lower: boolean; upper: boolean; length?: number}[];
  visits?: number; rawLegs?: number; normalizedLegs?: number; constructed: boolean; quotes: Match[];
};
export function newTrace(): Trace { return { constructed: false, quotes: [] }; }

type Failure = { ok: false; diagnostic: Diagnostic };
export function normalize(raw: unknown, trace?: Trace): Failure | { ok: true; data: ExtractionCandidate } {
  // Zod clones the JSON. Never rewrite the provider's object or infer a partial route's indices.
  const parsed = extractionShape.safeParse(raw);
  if (!parsed.success) return { ok: false, diagnostic: candidateDiagnostic(parsed.error.issues[0]!) };
  const data = parsed.data;
  const visits = data.stops.length, rawLegs = data.legs.length;
  const constructed = visits > 0 && !data.unsupported.length && !rawLegs;
  if (constructed) data.legs = Array.from({ length: visits + 1 }, () => ({ duration: null, costPaise: null }));
  if (trace) Object.assign(trace, { visits, rawLegs, constructed, normalizedLegs: data.legs.length });
  return { ok: true, data };
}

// Keep UTF-16 source offsets. Never fold digits, non-ASCII letters or currency separators.
export function fold(text: string) {
  let key = "";
  const offsets: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (/^[ \t\r\n]$/.test(ch)) {
      if (key.endsWith(" ")) continue;
      key += " ";
    } else key += /[A-Z]/.test(ch) ? ch.toLowerCase() : ch;
    offsets.push(i);
  }
  offsets.push(text.length);
  return { key, offsets };
}

function unsafe(text: string, start: number, span: string, cost: boolean) {
  const left = text.slice(Math.max(0, start - 80), start);
  const right = text.slice(start + span.length, start + span.length + 80);
  const clause = left.replace(/\bapprox\./gi, "approx").split(/[!?;]|\.(?=\s)/).pop()! + span;
  if (/\b(?:not|never|without|isn['’]t|wasn['’]t|no longer|non)\b|नहीं/iu.test(clause)) return true;
  if (/\d$/.test(span) && /^(?:[.,:]\d|\d)/.test(right)) return true;
  if (/^\d/.test(span) && /\d[.,:]?$|[-+]$/.test(left)) return true;
  if (!cost) return false;
  if (/\p{L}$/u.test(left) && /^\p{L}/u.test(span) || /\p{L}$/u.test(span) && /^\p{L}/u.test(right)) return true;
  if (/\b(?:no|not|never)\b/i.test(span) || /^\s*(?:is\s+)?(?:not|never)\b/i.test(right)) return true;
  return /\b(?:no|each|per\s+(?:head|person)|around|roughly|about|approx(?:imately)?|lagbhag)\b|[~≈]|लगभग/iu.test(clause)
    || /^[\s,(/-]*(?:each\b|per\s+(?:person|head)\b|person\b|approx\b)/iu.test(right);
}

export function resolveQuotes(text: string, c: ExtractionCandidate, trace?: Trace): Diagnostic | undefined {
  const source = fold(text);
  const entries: [string, { excerpt: string } | null][] = Object.entries(candidateFields(c));
  for (const group of ["issues", "unsupported"] as const)
    c[group].forEach((item, i) => entries.push([group + "[" + i + "].excerpt", item]));

  for (const [path, item] of entries) {
    if (!item) continue;
    const quote = item.excerpt;
    const exact = text.indexOf(quote);
    const match: Match = { path, exact: exact >= 0, multiple: false, formattingMatch: false };
    trace?.quotes.push(match);
    const fail = (rule: Extract<Diagnostic, {stage: "source"}>["rule"]): Diagnostic => ({ stage: "source", rule, path });
    let start = exact;
    if (exact >= 0) {
      match.multiple = text.indexOf(quote, exact + 1) >= 0;
      // Repeated exact names need no occurrence selection. Do not choose a price context.
      if (match.multiple && !path.endsWith(".name") && !path.endsWith(".excerpt")) return fail("AMBIGUOUS_EXCERPT");
    } else {
      const key = fold(quote).key.trim();
      const period = /[a-z]\.$/.test(key);
      const needle = period ? key.slice(0, -1) : key;
      const i = source.key.indexOf(needle);
      if (i < 0 || !/[a-z0-9]/.test(needle)) return fail("EXCERPT_NOT_FOUND");
      match.multiple = source.key.indexOf(needle, i + 1) >= 0;
      if (match.multiple) return fail("AMBIGUOUS_EXCERPT");
      start = source.offsets[i]!;
      const end = source.offsets[i + needle.length]!;
      const original = text.slice(start, end);
      if (/[\p{L}\p{N}]$/u.test(text.slice(0, start)) || /^[\p{L}\p{N}]/u.test(text.slice(end))
          || (period && end !== text.length && !/^[.!?\r\n]/.test(text.slice(end)))) return fail("EXCERPT_NOT_FOUND");
      match.formattingMatch = true;
      item.excerpt = period && text[end] === "." ? original + "." : original;
    }
    if (!path.endsWith(".excerpt") && unsafe(text, start, item.excerpt, path.endsWith("Paise")))
      return fail("UNSAFE_CONTEXT");
    if (!match.exact) match.resolution = quote.trim().endsWith(".") && !item.excerpt.endsWith(".")
      ? "terminal_period" : "formatting";
  }
  return undefined;
}
