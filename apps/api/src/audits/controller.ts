import { auditRequest, auditResponse, guestAuditRequest, multiDayItinerary } from "@travelfit/contracts";
import type { ZodType } from "zod";
import { auditGuestMultiDay } from "./multi-day.js";
import { auditGuest } from "./guest.js";
import type { RequestHandler } from "express";
import { VisitDateError } from "../../../../packages/engine/src/index.js";
import { EvidenceError } from "../catalogue/evidence.js";
import { CatalogueError } from "../catalogue/repository.js";
import { fail } from "../errors.js";
import type { AuditService } from "./service.js";

// One closure per Express app. All audits charge the same unfinished-work budget.
export function createAuditHandlers(audit?: AuditService, clock = () => new Date().toISOString()) {
  let active = 0;

  function handler<T>(schema: ZodType<T>, evaluate: (input: T, signal: AbortSignal) => unknown): RequestHandler {
    return async (req, res) => {
      if (req.originalUrl.includes("?")) return fail(res, "MALFORMED_REQUEST");
      if (!req.is("application/json")) return fail(res, "UNSUPPORTED_MEDIA");
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        const path = parsed.error.issues[0]?.path.map(key =>
          typeof key === "number" ? "[" + key + "]" : "." + String(key)).join("").slice(1);
        return fail(res, "INVALID_ITINERARY", path);
      }
      if (res.locals.expired()) return;
      if (active >= 8) {
        res.set("Retry-After", "1");
        return fail(res, "AUDIT_BUSY");
      }
      const signal: AbortSignal = res.locals.signal;
      active++;
      try {
        const result = await evaluate(parsed.data, signal);
        if (!res.locals.expired()) res.json(result);
      } catch (error) {
        if (res.locals.expired()) return;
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

  return {
    catalogue: audit && handler(auditRequest, async (input, signal) => auditResponse.parse(await audit(input, signal))),
    // Guest adapters validate their public DTOs. Never serialize the private trip or snapshot.
    multiDay: handler(multiDayItinerary, auditGuestMultiDay),
    guest: handler(guestAuditRequest, input => auditGuest(input, clock()).response),
  };
}
