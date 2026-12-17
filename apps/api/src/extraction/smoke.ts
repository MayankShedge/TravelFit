import { newTrace } from "./normalize.js";
import { candidateFields } from "@travelfit/contracts";
import { isDeepStrictEqual } from "node:util";
import type { Diagnostic } from "./diagnostics.js";
import { extract, promptVersion, type Provider } from "./extract.js";
import { groqSettings } from "./groq.js";

// One fixed fixture. No raw content, dynamic names or excerpts leave this comparison.
const text = "Visit Coral Pavilion at 10:00 for 45 minutes. Entry is free.";
const expected = {
  "stops[0].name": "Coral Pavilion", "stops[0].start": "10:00",
  "stops[0].duration": 45, "stops[0].feePaise": [0, 0],
};

export async function smokeOnce(adapter: Provider) {
  const trace = newTrace();
  let diagnostic: Diagnostic | undefined;
  const outcome = await extract({ text }, groqSettings, adapter, undefined, detail => { diagnostic = detail; }, trace);
  if (!outcome.ok) return {
    trace, promptVersion, code: outcome.code, structured: outcome.code === "unsupported_source", accepted: false, diagnostic,
  };
  const c = outcome.candidate;
  const fields = candidateFields(c);
  const checks = {
    twoUnknownLegs: c.legs.length === 2 && c.legs.every(l => l.duration === null && l.costPaise === null),
    singleVisit: c.stops.length === 1,
    correctName: fields["stops[0].name"]?.value === expected["stops[0].name"],
    correctStart: fields["stops[0].start"]?.value === expected["stops[0].start"],
    correctDuration: fields["stops[0].duration"]?.value === expected["stops[0].duration"],
    explicitZeroAdmission: isDeepStrictEqual(fields["stops[0].feePaise"]?.value, expected["stops[0].feePaise"]),
    missingRemainNull: Object.entries(fields).every(([path, value]) => Object.hasOwn(expected, path) || value === null),
    noUnexpectedFlags: !c.issues.length && !c.unsupported.length,
  };
  const correct = Object.values(checks).every(Boolean);
  if (!correct) diagnostic = { stage: "semantic", rule: "FIXTURE_MISMATCH" };
  return { trace, promptVersion, structured: true, accepted: true, correct, checks, diagnostic };
}
