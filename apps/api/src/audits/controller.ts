import { auditRequest, auditResponse } from "@travelfit/contracts";
import type { RequestHandler } from "express";
import { VisitDateError } from "../../../../packages/engine/src/index.js";
import { EvidenceError } from "../catalogue/evidence.js";
import { CatalogueError } from "../catalogue/repository.js";
import { fail } from "../errors.js";
import type { AuditService } from "./service.js";

export function auditHandler(audit: AuditService): RequestHandler {
  let active = 0;
  return async (req, res) => {
    if (req.originalUrl.includes("?")) return fail(res, "MALFORMED_REQUEST");
    if (!req.is("application/json")) return fail(res, "UNSUPPORTED_MEDIA");
    const parsed = auditRequest.safeParse(req.body);
    if (!parsed.success) {
      const path = parsed.error.issues[0]?.path.map(key =>
        typeof key === "number" ? "[" + key + "]" : "." + String(key)).join("").slice(1);
      return fail(res, "INVALID_ITINERARY", path);
    }
    if (active >= 8) {
      res.set("Retry-After", "1");
      return fail(res, "AUDIT_BUSY");
    }
    const signal: AbortSignal = res.locals.signal;
    active++;
    try {
      const result = await audit(parsed.data, signal);
      if (!signal.aborted) res.json(auditResponse.parse(result));
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof CatalogueError) {
        if (error.code === "RELEASE_UNAVAILABLE") return fail(res, "RELEASE_UNAVAILABLE");
        if (error.code === "ATTRACTION_MISSING") return fail(res, "INVALID_ITINERARY", "stops");
        if (error.code === "DATABASE_UNAVAILABLE" || error.code === "CLOSED") return fail(res, "DATABASE_UNAVAILABLE");
      }
      if (error instanceof VisitDateError ||
          (error instanceof EvidenceError && error.code === "UNSUPPORTED_VISIT_DATE")) {
        return fail(res, "INVALID_ITINERARY", "stops");
      }
      if (error instanceof EvidenceError && error.code === "INCONSISTENT_RELEASE") {
        return fail(res, "RELEASE_UNAVAILABLE");
      }
      throw error;
    } finally {
      // The operation owns the permit, even after the response times out or closes.
      active--;
    }
  };
}
