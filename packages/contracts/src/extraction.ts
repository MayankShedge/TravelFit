import { z } from "zod";

export const extractionInput = z.strictObject({
  text: z.string().min(1).max(6000).refine(s => !!s.trim() && !s.includes("\0")),
});
export type ExtractionInput = z.infer<typeof extractionInput>;

const excerpt = z.string().min(1).max(180).refine(s => !!s.trim());
const stated = <T extends z.ZodType>(value: T) => z.strictObject({ value, excerpt }).nullable();
const money = z.int().min(0).max(100_000_000);
const minutes = z.int().min(0).max(1440);
const pair = (unit: z.ZodNumber) => z.array(unit).length(2).refine(a => a[0]! <= a[1]!);
const time = z.iso.time({ precision: -1 });
const limit = stated(z.union([time, z.literal("none")]));
const name = z.string().min(1).max(100).regex(/^[^\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]+$/u)
  .refine(s => !!s.trim());

const visit = z.strictObject({
  name: stated(name), start: stated(time), duration: stated(minutes.min(1)), breakAfter: stated(minutes),
  feePaise: stated(pair(money)), closed: stated(z.boolean()),
  open: limit, close: limit, ticketCutoff: limit, lastEntry: limit,
});
const journey = z.strictObject({ duration: stated(pair(minutes)), costPaise: stated(pair(money)) });
const issue = z.strictObject({
  kind: z.enum(["ambiguous", "conflict", "relative", "per_person"]),
  path: z.string().max(48).regex(/^(?:date|depart|deadline|capPaise|extrasPaise|stops\[[0-9]\]\.(?:name|start|duration|breakAfter|feePaise|closed|open|close|ticketCutoff|lastEntry)|legs\[(?:[0-9]|10)\]\.(?:duration|costPaise))$/),
  excerpt,
});

// A null field means missing unless an issue identifies why it was withheld.
export const extractionCandidate = z.strictObject({
  date: stated(z.iso.date()), depart: stated(time), deadline: stated(time),
  capPaise: stated(money), extrasPaise: stated(pair(money)),
  stops: z.array(visit).max(10), legs: z.array(journey).max(11),
  issues: z.array(issue).max(32),
  unsupported: z.array(z.strictObject({
    kind: z.enum(["multi_day", "too_many_stops", "group", "irrelevant", "other"]), excerpt,
  })).max(5),
}).superRefine((c, ctx) => {
  function invalid() { ctx.addIssue({ code: "custom", message: "Inconsistent candidate" }); }
  if (c.legs.length !== (c.stops.length ? c.stops.length + 1 : 0)) invalid();
  if (c.unsupported.length && c.stops.length) invalid();
  if (c.stops.some(s => s.closed?.value && (s.open || s.close || s.ticketCutoff || s.lastEntry))) invalid();
  const fields = candidateFields(c);
  if (!c.stops.length && !c.unsupported.length && !c.issues.length && !Object.values(fields).some(Boolean)) invalid();
  for (const i of c.issues) if (fields[i.path] !== null) invalid();
});
export type ExtractionCandidate = z.infer<typeof extractionCandidate>;

type Value = { value: string | number | boolean | number[]; excerpt: string } | null;
type Shape = { stops: z.infer<typeof visit>[]; legs: z.infer<typeof journey>[];
  date: Value; depart: Value; deadline: Value; capPaise: Value; extrasPaise: Value };

export function candidateFields(c: Shape) {
  const { date, depart, deadline, capPaise, extrasPaise } = c;
  const fields: Record<string, Value> = { date, depart, deadline, capPaise, extrasPaise };
  for (const key of ["stops", "legs"] as const) {
    c[key].forEach((item, i) => {
      for (const [field, value] of Object.entries(item)) fields[key + "[" + i + "]." + field] = value;
    });
  }
  return fields;
}

// Check immediate context too, since a model can crop "each" out of its excerpt.
function qualifiedCost(text: string, excerpt: string) {
  const position = text.indexOf(excerpt);
  const before = text.slice(Math.max(0, position - 28), position);
  const after = text.slice(position + excerpt.length, position + excerpt.length + 24);
  return /\b(each|per person|per head|around|about|roughly|approx(?:imately)?|lagbhag)\b|लगभग/iu.test(excerpt)
    || /^\s*(?:each\b|per (?:person|head)\b|\/person\b)/iu.test(after)
    || /(?:around|about|roughly|approx(?:imately)?|lagbhag|लगभग|~)\s*₹?\s*$/iu.test(before);
}

// A matching amount is necessary, never sufficient to prove the role of that price.
function supportsCost(quote: string, amount: number) {
  if (amount === 0 && /\b(free|muft)\b|मुफ्त|निःशुल्क/iu.test(quote)) return true;
  const prices = quote.replace(/\b\d{1,2}:\d{2}\b|\b\d{4}-\d{2}-\d{2}\b/g, "");
  const tokens = prices.replace(/(\d)-(\d)/g, "$1 $2").match(/[-+]?\d+(?:,\d+)*(?:\.\d+)?/g) ?? [];
  return tokens.some(token => {
    if (!/^(?:\d+|\d{1,3}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/.test(token)) return false;
    const [whole, fraction = ""] = token.replaceAll(",", "").split(".");
    return Number(whole + fraction.padEnd(2, "0")) === amount;
  });
}

export function groundedCandidate(input: ExtractionInput, raw: unknown): ExtractionCandidate | undefined {
  const parsed = extractionCandidate.safeParse(raw);
  if (!parsed.success) return;
  return hasSourceSupport(input, parsed.data) ? parsed.data : undefined;
}

export function hasSourceSupport(input: ExtractionInput, c: ExtractionCandidate): boolean {
  if ([...c.issues, ...c.unsupported].some(i => !input.text.includes(i.excerpt))) return false;
  for (const [path, entry] of Object.entries(candidateFields(c))) {
    if (!entry) continue;
    const { value, excerpt } = entry;
    if (!input.text.includes(excerpt)) return false;
    if (path.endsWith(".name") && !excerpt.includes(String(value))) return false;
    if (path === "date" && !excerpt.includes(String(value).slice(0, 4))) return false;
    if (typeof value === "string" && /^\d\d:\d\d$/.test(value) && !/\d/.test(excerpt)) return false;
    if (path.endsWith("Paise")) {
      if (qualifiedCost(input.text, excerpt)) return false;
      const amounts = Array.isArray(value) ? value : [Number(value)];
      if (!amounts.every(n => supportsCost(excerpt, n))) return false;
    }
  }
  return true;
}
