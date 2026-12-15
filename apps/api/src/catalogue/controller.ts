import { catalogueQuery, catalogueResponse } from "@travelfit/contracts";
import type { RequestHandler } from "express";
import { fail } from "../errors.js";
import { catalogueLimiter } from "./rate-limit.js";
import { CatalogueError } from "./repository.js";
import type { CatalogueService } from "./service.js";

export function catalogueGuard(now?: () => number): RequestHandler {
  const retryAfter = catalogueLimiter(now);
  return (req, res, next) => {
    res.locals.operation = "catalogue";
    const delay = retryAfter(req.socket.remoteAddress ?? "unknown");
    if (delay) {
      res.set("Retry-After", String(delay));
      return fail(res, "RATE_LIMITED");
    }
    next();
  };
}

// Express query parsing stays disabled. Only one key/value pair is supported.
// Decode strictly so bad escaping, duplicate keys and invalid IDs stay distinct.
function parseQuery(url: string) {
  const index = url.indexOf("?");
  if (index < 0 || index === url.length - 1) return catalogueQuery.safeParse({});
  const raw = url.slice(index + 1);
  const equals = raw.indexOf("=");
  if (equals < 1 || raw.includes("&") || raw.includes("#")) return null;
  try {
    if (decodeURIComponent(raw.slice(0, equals)) !== "version") return null;
    return catalogueQuery.safeParse({ version: decodeURIComponent(raw.slice(equals + 1)) });
  } catch (error) {
    if (error instanceof URIError) return null;
    throw error;
  }
}

export function catalogueHandler(getCatalogue: CatalogueService): RequestHandler {
  return async (req, res) => {
    const query = parseQuery(req.originalUrl);
    if (!query || req.get("Transfer-Encoding") || Number(req.get("Content-Length")) > 0) {
      return fail(res, "MALFORMED_REQUEST");
    }
    if (!query.success) return fail(res, "INVALID_VERSION");

    const signal: AbortSignal = res.locals.signal;
    try {
      const result = await getCatalogue(query.data, signal);
      if (!signal.aborted) res.json(catalogueResponse.parse(result));
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof CatalogueError) {
        if (error.code === "RELEASE_UNAVAILABLE") return fail(res, "RELEASE_UNAVAILABLE");
        if (error.code === "DATABASE_UNAVAILABLE" || error.code === "CLOSED") {
          return fail(res, "DATABASE_UNAVAILABLE");
        }
      }
      throw error;
    }
  };
}
