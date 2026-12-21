import { referenceHandler, type Lookup } from "./references/controller.js";
import { extractionHandler } from "./extraction/controller.js";
import type { Provider } from "./extraction/extract.js";
import { optimizationHandler, sequenceHandler } from "./audits/optimization-controller.js";
import { repairHandler } from "./audits/repair-controller.js";
import { createAuditHandlers } from "./audits/controller.js";
import type { AuditService } from "./audits/service.js";
import { randomUUID } from "node:crypto";
import express, { type RequestHandler, type ErrorRequestHandler } from "express";
import { fail, type Code } from "./errors.js";
import { rateGuard } from "./rate-limit.js";
import { catalogueHandler } from "./catalogue/controller.js";
import type { CatalogueService } from "./catalogue/service.js";

export const REQUEST_MS = 3000;
const extractionPath = "/api/v1/extractions";
const MAX_BODY = 16 * 1024;
const SEQUENCE_BODY = 40 * 1024;
const OPTIMIZATION_BODY = 24 * 1024;

interface RequestLog {
  requestId: string;
  operation: "live" | "ready" | "catalogue" | "references" | "audit" | "repair" | "optimization" | "sequence" | "extraction" | "auth" | "trips" | "other";
  status: number;
  elapsedMs: number;
}
interface Services {
  auth?: RequestHandler;
  ingress?: RequestHandler;
  assets?: RequestHandler;
  references?: Lookup;
  extraction?: Provider;
  audit?: AuditService;
  catalogue?: CatalogueService;
  now?: () => number;
  guestClock?: () => string;
  ready: (signal: AbortSignal) => Promise<boolean>;
  log: (event: RequestLog) => void;
  origin?: string | undefined;
}

// Parser errors may contain raw input. Translate only at the parser boundary.
function parseFailure(error: { type?: string }): Code {
  switch (error.type) {
    case "entity.too.large": return "BODY_TOO_LARGE";
    case "encoding.unsupported":
    case "charset.unsupported": return "UNSUPPORTED_MEDIA";
    case "entity.parse.failed":
    case "request.size.invalid":
    case "request.aborted": return "MALFORMED_REQUEST";
    default: return "INTERNAL_ERROR";
  }
}

export function createApp({ ingress, auth, assets, references, ready, log, origin, catalogue, audit, now, guestClock, extraction }: Services) {
  const app = express();
  app.disable("x-powered-by");
  app.disable("etag");
  app.set("trust proxy", false);
  app.set("query parser", false);

  app.use((_req, res, next) => {
    const requestId = randomUUID();
    const start = performance.now();
    const controller = new AbortController();
    res.locals.requestId = requestId;
    res.locals.signal = controller.signal;
    res.set({
      "X-Request-Id": requestId, "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
      "Referrer-Policy": "no-referrer",
    });
    const timeout = () => {
      controller.abort();
      if (!res.headersSent) res.set("Connection", "close");
      fail(res, "REQUEST_TIMEOUT");
    };
    const budget = _req.method === "POST" && _req.path === extractionPath ? 18000 : REQUEST_MS;
    const deadline = setTimeout(timeout, budget);
    // A synchronous evaluation may finish before an overdue timer can run.
    res.locals.expired = () => {
      if (res.destroyed || controller.signal.aborted) return true;
      if (performance.now() - start < budget) return false;
      timeout();
      return true;
    };
    res.once("close", () => {
      clearTimeout(deadline);
      if (!res.writableFinished) controller.abort();
      // Only fixed operation names. Paths, headers, bodies and thrown values are untrusted.
      log({ requestId, operation: res.locals.operation ?? "other",
        status: res.writableFinished ? res.statusCode : 499, elapsedMs: Math.round(performance.now() - start) });
    });
    next();
  });

  if (ingress) app.use(ingress);
  if (auth) {
    app.use("/api/v1/auth", auth);
    app.use("/api/v1/trips", auth);
    app.delete("/api/v1/account", auth);
  }
  if (assets) app.get("/api/v1/health/ready", rateGuard("ready", now));

  app.use("/api/v1", (req, res, next) => {
    res.vary("Origin");
    if (origin && req.get("Origin") === origin) {
      res.set("Access-Control-Allow-Origin", origin);
      res.set("Access-Control-Expose-Headers", "X-Request-Id, Retry-After");
    }
    next();
  });

  const referencePath = "/api/v1/references";
  if (references) app.get(referencePath, rateGuard("references", now));
  const cataloguePath = "/api/v1/catalogue";
  if (catalogue) app.get(cataloguePath, rateGuard("catalogue", now));

  const auditPath = "/api/v1/audits";
  const weekendPath = "/api/v1/guest-multi-day-sequences";
  const sequencePath = "/api/v1/guest-sequences";
  const optimizationPath = "/api/v1/guest-optimizations";
  const repairPath = "/api/v1/guest-repairs";
  const guestPath = "/api/v1/guest-audits";
  const multiDayPath = "/api/v1/guest-multi-day-audits";
  const auditPaths = [guestPath, multiDayPath];
  if (audit) auditPaths.push(auditPath);
  app.post(auditPaths, rateGuard("audit", now));

  // Share the pre-parser client allowance across all optimization modes.
  app.post([optimizationPath,sequencePath,weekendPath], rateGuard("optimization", now));
  app.post(weekendPath, (_req,res,next)=>{res.locals.weekend=true; next();});
  app.post([sequencePath,weekendPath], (_req,res,next)=>{res.locals.operation="sequence"; next();});
  app.post(repairPath, rateGuard("repair", now));
  app.post(extractionPath, rateGuard("extraction", now));

  const standardJson = express.json({ limit: MAX_BODY, inflate: false });
  const sequenceJson = express.json({ limit: SEQUENCE_BODY, inflate: false });
  const optimizationJson = express.json({ limit: OPTIMIZATION_BODY, inflate: false });
  app.use((req, res, next) => {
    const length = Number(req.get("Content-Length") ?? 0);
    // Only the matched POST guard sets this server-owned operation.
    const optimization = res.locals.operation === "optimization";
    const sequencing = res.locals.operation === "sequence";
    const json = sequencing ? sequenceJson : optimization ? optimizationJson : standardJson;
    if (length > (sequencing ? SEQUENCE_BODY : optimization ? OPTIMIZATION_BODY : MAX_BODY)) {
      res.set("Connection", "close");
      return fail(res, "BODY_TOO_LARGE");
    }
    if ((length > 0 || req.get("Transfer-Encoding")) && !req.is("application/json")) {
      res.set("Connection", "close");
      return fail(res, "UNSUPPORTED_MEDIA");
    }
    json(req, res, error => {
      if (res.locals.signal.aborted) return;
      if (error) return fail(res, parseFailure(error));
      next();
    });
  });

  const readPaths = ["/api/v1/health/live", "/api/v1/health/ready"];
  if (references) readPaths.push(referencePath);
  if (catalogue) readPaths.push(cataloguePath);
  app.options([...auditPaths, repairPath, optimizationPath, sequencePath, weekendPath, extractionPath], (req, res, next) => {
    if (!res.hasHeader("Access-Control-Allow-Origin") || req.get("Access-Control-Request-Method") !== "POST") return next();
    res.set("Access-Control-Allow-Methods", "POST");
    res.set("Access-Control-Allow-Headers", "Content-Type");
    res.status(204).end();
  });
  app.options(readPaths, (req, res, next) => {
    if (!res.hasHeader("Access-Control-Allow-Origin") ||
        !["GET", "HEAD"].includes(req.get("Access-Control-Request-Method") ?? "")) return next();
    res.set("Access-Control-Allow-Methods", "GET, HEAD");
    res.set("Access-Control-Allow-Headers", "Content-Type");
    res.status(204).end();
  });

  app.get("/api/v1/health/live", (_req, res) => {
    res.locals.operation = "live";
    res.json({ status: "live" });
  });
  app.get("/api/v1/health/ready", async (_req, res) => {
    res.locals.operation = "ready";
    const signal: AbortSignal = res.locals.signal;
    const available = await ready(signal);
    if (signal.aborted) return;
    if (!available) return fail(res, "NOT_READY");
    res.json({ status: "ready" });
  });

  app.post(extractionPath, extractionHandler(extraction, now));
  const handlers = createAuditHandlers(audit, guestClock);
  if (handlers.catalogue) app.post(auditPath, handlers.catalogue);
  app.post(guestPath, handlers.guest);
  app.post(multiDayPath, handlers.multiDay);
  app.post([sequencePath,weekendPath], sequenceHandler(guestClock, now));
  app.post(optimizationPath, optimizationHandler(guestClock, now));
  app.post(repairPath, repairHandler(guestClock, now));
  if (references) app.get(referencePath, referenceHandler(references));
  if (catalogue) app.get(cataloguePath, catalogueHandler(catalogue));
  if (assets) app.use(assets);
  app.use((_req, res) => fail(res, "NOT_FOUND"));
  const internalError: ErrorRequestHandler = (_error, _req, res, _next) => {
    fail(res, "INTERNAL_ERROR");
  };
  app.use(internalError);
  return app;
}
