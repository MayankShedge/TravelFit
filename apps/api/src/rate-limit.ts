import type { RequestHandler } from "express";
import { fail } from "./errors.js";

const WINDOW_MS = 60_000;
const MAX_CLIENTS = 1024;

// Each key holds at most 60 accepted timestamps. Map order follows the last
// accepted read, so expired clients can be reclaimed from the front on demand.
export function rollingLimiter(now: () => number = () => performance.now(), limit = 60, windowMs = WINDOW_MS) {
  const clients = new Map<string, number[]>();
  return function retryAfter(client: string): number {
    const time = now();
    const cutoff = time - windowMs;
    const seconds = (stamp: number) => Math.ceil((stamp - cutoff) / 1000);

    for (const [key, reads] of clients) {
      const last = reads[reads.length - 1]!;
      if (last > cutoff) {
        // Never evict a live counter just to admit a new address.
        if (clients.size >= MAX_CLIENTS && !clients.has(client)) return seconds(last);
        break;
      }
      clients.delete(key);
    }
    const reads = clients.get(client) ?? [];
    while (reads.length && reads[0]! <= cutoff) reads.shift();
    if (reads.length >= limit) return seconds(reads[0]!);
    reads.push(time);
    clients.delete(client);
    clients.set(client, reads);
    return 0;
  };
}

export function rateGuard(operation: "ready" | "catalogue" | "references" | "audit" | "repair" | "optimization" | "extraction", now?: () => number): RequestHandler {
  const retryAfter = rollingLimiter(now, { ready: 6, optimization: 5, repair: 5, extraction: 4, audit: 30, catalogue: 60, references: 60 }[operation]);
  const globalReady = rollingLimiter(now, 12);
  return (req, res, next) => {
    res.locals.operation = operation;
    const delay = retryAfter(res.locals.client ?? req.socket.remoteAddress ?? "unknown") ||
      (operation === "ready" ? globalReady("process") : 0);
    if (delay) {
      res.set("Retry-After", String(delay));
      return fail(res, "RATE_LIMITED");
    }
    next();
  };
}
