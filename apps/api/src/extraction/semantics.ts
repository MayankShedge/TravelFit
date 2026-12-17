import { candidateFields, type ExtractionCandidate } from "@travelfit/contracts";
import type { Diagnostic } from "./diagnostics.js";

type Signal = "clock" | "minutes" | "price" | "travel";
export type Review = { invalidName?: number; suspected: Signal[] };

function suspectName(name: string) {
  // Combinations of itinerary cues, never a numeric token or length alone.
  return /₹\s*\d|\b(?:rs\.?|inr)\s*\d|\b\d+\s*paise\b/i.test(name)
    || /\b(?:at|by|from|until|start|depart|arrive)\s+\d{1,2}:\d\d\b|^\d\d:\d\d$/i.test(name)
    || /\b(?:for|stay|spend|break)\s+\d+\s*(?:mins?|minutes?|hours?)\b|^\d+\s*(?:mins?|minutes?)$/i.test(name)
    || /\b(?:entry|admission)\s+(?:is\s+)?free\b|(?:[;,.]|\band\b)\s*(?:visit|return|depart|stay|budget)\b/i.test(name)
    || /^visit\s+.+\s+(?:again|at|for)\b/i.test(name);
}

// A literal match proves presence only. Check coverage at the source offset so that
// one quoted time or fare cannot account for another occurrence elsewhere.
export function review(text: string, c: ExtractionCandidate): Review {
  const result: Review = { suspected: [] };
  if (c.unsupported.length) return result;
  let cursor = 0;
  for (const [i, stop] of c.stops.entries()) {
    const name = stop.name?.value;
    if (!name) continue;
    const pos = text.indexOf(name,cursor);
    const lead = text.slice(cursor,pos).split(/[.!?;\n]/).pop()!;
    const end = pos + name.length;
    const tail = text.slice(end);
    const clipped = /\bvisit\s+$/i.test(lead) && /^\s+\p{Lu}/u.test(tail)
      && !/^\s+(?:at|for|again|entry|admission|from|open|start|stay|return|by)\b/i.test(tail);
    if (pos < 0 || suspectName(name) || clipped ||
        /\bvisit\s+.+\s+$/i.test(lead) || /\b(?:budget|fare|entry|depart|return)\s*[:=]?\s*$/i.test(lead)) {
      result.invalidName = i;
      return result;
    }
    cursor = end;
  }

  const spans: {path:string;start:number;end:number}[] = [];
  function add(path:string, quote:string) {
    const start=text.indexOf(quote);
    if (start>=0) spans.push({path,start,end:start+quote.length});
  }
  for (const [path,field] of Object.entries(candidateFields(c))) {
    if (field && !path.endsWith(".name")) add(path,field.excerpt);
  }
  for (const issue of c.issues) add(issue.path,issue.excerpt);

  function scan(signal:Signal, pattern:RegExp, role:RegExp) {
    for (const m of text.matchAll(pattern)) {
      const start=m.index, end=start+m[0].length;
      if (signal==="price" && /\b(?:invent|ignore)\b/i.test(text.slice(0,start).split(/[.!?;\n]/).pop()!)) continue;
      if (!spans.some(s=>role.test(s.path) && s.start<=start && s.end>=end)) {
        result.suspected.push(signal);
        break;
      }
    }
  }
  scan("clock",/\b(?:[01]\d|2[0-3]):[0-5]\d\b/g,/^(depart|deadline)$|\.(start|open|close|lastEntry|ticketCutoff)$/);
  scan("minutes",/\b\d+\s*(?:mins?|minutes?)\b/gi,/\.(duration|breakAfter)$/);
  scan("price",/₹\s*\d+(?:\.\d+)?|\b(?:entry|admission)\s+(?:is\s+)?free\b/gi,/Paise$/);
  scan("travel",/\b(?:outbound|return|transfer)(?: journey)?(?: fare)?\s+(?:₹\s*\d+|\d+\s*(?:mins?|minutes?))\b/gi,/^legs\[/);
  return result;
}

export function concern(review:Review):Diagnostic | undefined {
  if (review.invalidName !== undefined) return {stage:"semantic",rule:"UNSAFE_NAME",path:"stops["+review.invalidName+"].name"};
  if (review.suspected.length) return {stage:"semantic",rule:"SUSPECTED_OMISSION"};
  return undefined;
}
