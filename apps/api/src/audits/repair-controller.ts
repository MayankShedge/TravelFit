import { VisitDateError } from "../../../../packages/engine/src/index.js";
import type { RequestHandler } from "express";
import { guestRepairRequest } from "@travelfit/contracts";
import { fail } from "../errors.js";
import { rollingLimiter } from "../rate-limit.js";
import { previewValidatedGuestRepair } from "./repair.js";

export function repairHandler(clock = () => new Date().toISOString(), now?: () => number): RequestHandler {
  // One rolling bucket per app, independent of the pre-parser socket address guard.
  const retryAfter = rollingLimiter(now, 30);
  return (req, res) => {
    if (req.originalUrl.includes("?")) return fail(res, "MALFORMED_REQUEST");
    if (!req.is("application/json")) return fail(res, "UNSUPPORTED_MEDIA");
    const input = guestRepairRequest.safeParse(req.body);
    if (!input.success) return fail(res, "INVALID_ITINERARY");
    if (res.locals.expired()) return;
    const delay = retryAfter("global");
    if (delay) {
      res.set("Retry-After", String(delay));
      return fail(res, "RATE_LIMITED");
    }

    // Synchronous CPU work cannot be preempted by the request timer.
    const asOf = clock();
    if (res.locals.expired()) return;
    try {
      const preview = previewValidatedGuestRepair(input.data, asOf);
      if (!res.locals.expired()) res.json(preview);
    } catch (error) {
      if (res.locals.expired()) return;
      if (error instanceof VisitDateError) return fail(res, "INVALID_ITINERARY", "itinerary.stops");
      throw error;
    }
  };
}
