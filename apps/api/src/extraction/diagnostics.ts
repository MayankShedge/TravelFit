import type { z } from "zod";
import type { sourceProblem } from "@travelfit/contracts";

const relations = [
  "JOURNEY_COUNT_MISMATCH", "UNSUPPORTED_WITH_STOPS", "CLOSED_WITH_LIMITS",
  "EMPTY_CANDIDATE", "ISSUE_TARGET_MISSING", "ISSUE_TARGET_POPULATED", "RANGE_REVERSED",
] as const;

export type Diagnostic =
  | {stage:"fact";rule:"BAD_ASSOCIATION"|"DUPLICATE"|"UNSUPPORTED_EXPRESSION"|"UNSUPPORTED_ROUTE"|"BAD_EXCERPT";path:string}
  | { stage: "candidate_relationship"; rule: typeof relations[number]; path: string;
      visitCount?: number; expectedJourneyCount?: number; actualJourneyCount?: number }
  | { stage: "candidate_structure"; rule: "UNKNOWN_PROPERTY" | "INVALID_TYPE_OR_MISSING" |
      "INVALID_FORMAT" | "INVALID_CHOICE" | "TOO_SMALL" | "TOO_LARGE" | "INVALID_FIELD"; path: string }
  | { stage: "source"; rule: NonNullable<ReturnType<typeof sourceProblem>>["rule"] | "AMBIGUOUS_EXCERPT" | "UNSAFE_CONTEXT"; path: string }
  | { stage: "provider"; rule: "TRANSPORT_FAILURE" | "MISSING_CONTENT" | "BAD_ENVELOPE" |
      "TIMEOUT" | "CANCELLED" | "RATE_LIMITED" | "REFUSED" | "TRUNCATED" | "UNAUTHORIZED" | "BUSY" }
  | { stage: "json"; rule: "INVALID_JSON" }
  | { stage: "semantic"; rule: "UNSAFE_NAME"; path: string }
  | { stage: "semantic"; rule: "FIXTURE_MISMATCH" | "SUSPECTED_OMISSION" };

const keys = new Set(["facts","index","lowerMinutes","upperMinutes","lowerPaise","upperPaise","date", "depart", "deadline", "capPaise", "extrasPaise", "stops", "legs", "issues",
  "unsupported", "name", "start", "duration", "breakAfter", "feePaise", "closed", "open", "close",
  "ticketCutoff", "lastEntry", "costPaise", "kind", "path", "excerpt", "value"]);

// Never copy a Zod message, unknown property name, input, union details or arbitrary issue params.
export function candidateDiagnostic(issue: z.core.$ZodIssue): Diagnostic {
  let path = "";
  for (const part of issue.path) {
    if (typeof part === "number" && Number.isSafeInteger(part) && part >= 0) path += "[" + part + "]";
    else if (typeof part === "string" && keys.has(part)) path += (path ? "." : "") + part;
    else break;
  }
  path ||= "$";
  if (issue.code === "custom") {
    const params = issue.params;
    const rule = relations.find(id => id === params?.rule);
    if (rule) {
      const result: Diagnostic = { stage: "candidate_relationship", rule, path };
      for (const key of ["visitCount", "expectedJourneyCount", "actualJourneyCount"] as const) {
        const count = params?.[key];
        if (typeof count === "number" && Number.isSafeInteger(count) && count >= 0) result[key] = count;
      }
      return result;
    }
  }
  const rule = {
    unrecognized_keys: "UNKNOWN_PROPERTY", invalid_type: "INVALID_TYPE_OR_MISSING", invalid_format: "INVALID_FORMAT",
    invalid_value: "INVALID_CHOICE", invalid_union: "INVALID_CHOICE", too_small: "TOO_SMALL", too_big: "TOO_LARGE",
  } as const;
  return { stage: "candidate_structure", path,
    rule: Object.hasOwn(rule, issue.code) ? rule[issue.code as keyof typeof rule] : "INVALID_FIELD" };
}
