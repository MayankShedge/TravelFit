import { randomUUID } from "node:crypto";
import express, { type ErrorRequestHandler, type Response } from "express";

export const REQUEST_MS = 3000;
const MAX_BODY = 16 * 1024;
const errors = {
  MALFORMED_REQUEST: [400, "Malformed request."],
  NOT_FOUND: [404, "Route not found."],
  BODY_TOO_LARGE: [413, "Request body exceeds 16 KiB."],
  UNSUPPORTED_MEDIA: [415, "Expected uncompressed application/json."],
  INTERNAL_ERROR: [500, "Internal server error."],
  NOT_READY: [503, "Service unavailable."],
  REQUEST_TIMEOUT: [503, "Request deadline exceeded."],
} as const;

type Code = keyof typeof errors;
interface RequestLog {
  requestId: string;
  operation: "live" | "ready" | "other";
  status: number;
  elapsedMs: number;
}
interface Services {
  ready: (signal: AbortSignal) => Promise<boolean>;
  log: (event: RequestLog) => void;
  origin?: string | undefined;
}

function fail(res: Response, code: Code) {
  if (res.destroyed || res.writableEnded) return;
  if (res.headersSent) { res.destroy(); return; }
  const [status, message] = errors[code];
  res.status(status).json({ code, message, requestId: res.locals.requestId });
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

export function createApp({ ready, log, origin }: Services) {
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
      "Referrer-Policy": "no-referrer",
    });
    const deadline = setTimeout(() => {
      controller.abort();
      if (!res.headersSent) res.set("Connection", "close");
      fail(res, "REQUEST_TIMEOUT");
    }, REQUEST_MS);
    res.once("close", () => {
      clearTimeout(deadline);
      if (!res.writableFinished) controller.abort();
      // Only fixed operation names. Paths, headers, bodies and thrown values are untrusted.
      log({ requestId, operation: res.locals.operation ?? "other",
        status: res.writableFinished ? res.statusCode : 499, elapsedMs: Math.round(performance.now() - start) });
    });
    next();
  });

  app.use("/api/v1", (req, res, next) => {
    res.vary("Origin");
    if (origin && req.get("Origin") === origin) {
      res.set("Access-Control-Allow-Origin", origin);
      res.set("Access-Control-Expose-Headers", "X-Request-Id");
    }
    next();
  });

  const json = express.json({ limit: MAX_BODY, inflate: false });
  app.use((req, res, next) => {
    const length = Number(req.get("Content-Length") ?? 0);
    if (length > MAX_BODY) {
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

  app.options("/api/v1/health/:probe", (req, res, next) => {
    if (!res.hasHeader("Access-Control-Allow-Origin") ||
        !["live", "ready"].includes(req.params.probe) ||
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

  app.use((_req, res) => fail(res, "NOT_FOUND"));
  const internalError: ErrorRequestHandler = (_error, _req, res, _next) => {
    fail(res, "INTERNAL_ERROR");
  };
  app.use(internalError);
  return app;
}
