import { apiError, type ApiError } from "@travelfit/contracts";
import type { Response } from "express";

const errors = {
  MALFORMED_REQUEST: [400, "Malformed request."],
  NOT_FOUND: [404, "Route not found."],
  BODY_TOO_LARGE: [413, "Request body exceeds 16 KiB."],
  UNSUPPORTED_MEDIA: [415, "Expected uncompressed application/json."],
  INTERNAL_ERROR: [500, "Internal server error."],
  NOT_READY: [503, "Service unavailable."],
  REQUEST_TIMEOUT: [503, "Request deadline exceeded."],
  INVALID_ITINERARY: [422, "Invalid itinerary."],
  INVALID_EXTRACTION: [422, "Provide itinerary text and explicit external processing consent."],
  EXTRACTION_DISABLED: [503, "External extraction is disabled. Enter your itinerary manually."],
  EXTRACTION_BUSY: [503, "Extraction capacity reached."],
  EXTRACTION_FAILED: [502, "Extraction could not be validated. Enter your itinerary manually."],
  AUDIT_BUSY: [503, "Audit capacity reached. Try again later."],
  INVALID_VERSION: [422, "Invalid catalogue version."],
  RELEASE_UNAVAILABLE: [409, "Catalogue version unavailable. Refresh the catalogue."],
  RATE_LIMITED: [429, "Too many requests. Try again later."],
  DATABASE_UNAVAILABLE: [503, "Service unavailable."],
  INVALID_CREDENTIALS: [401, "Invalid email or password."],
  AUTH_FORBIDDEN: [403, "Request could not be authorized."],
  AUTH_BUSY: [503, "Authentication temporarily unavailable."],
  SESSION_REQUIRED: [401, "Sign in to access saved trips."],
  TRIP_LIMIT: [409, "Maximum of 20 saved trips reached."],
  TRIP_CONFLICT: [409, "Trip changed. Reload before editing."],
  TRIP_VERSION: [409, "Unsupported saved itinerary version."],
  TRIP_TOO_LARGE: [413, "Saved itinerary exceeds 64 KiB."],
} as const satisfies Record<ApiError["code"], readonly [number, string]>;

export type Code = keyof typeof errors;

export function fail(res: Response, code: Code, field?: string) {
  if (res.destroyed || res.writableEnded) return;
  if (res.headersSent) { res.destroy(); return; }
  const [status, defaultMessage] = errors[code];
  const message = code === "BODY_TOO_LARGE" && res.locals.operation === "trips"
    ? "Request body exceeds 66 KiB." : code === "BODY_TOO_LARGE" && res.locals.operation === "auth"
    ? "Request body exceeds 2 KiB." : code === "BODY_TOO_LARGE" && res.locals.operation === "sequence"
    ? "Request body exceeds 40 KiB." : code === "BODY_TOO_LARGE" && res.locals.operation === "optimization"
    ? "Request body exceeds 24 KiB." : defaultMessage;
  const path = field ? { path: field } : code === "INVALID_VERSION" ? { path: "version" } : {};
  res.status(status).json(apiError.parse({ code, message, requestId: res.locals.requestId, ...path }));
}
