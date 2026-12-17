import type { RequestHandler } from "express";
import { extractionRequest } from "@travelfit/contracts";
import { fail } from "../errors.js";
import { extract, ProviderFailure, type Provider } from "./extract.js";
import { groqSettings, MAX_TEXT_BYTES, TOKEN_RESERVATION } from "./groq.js";

const DAY = 86_400_000;
const DAILY = 182000;

// One instance per application. A failed attempt still spends its reservation.
export function admitted(provider: Provider, now = () => performance.now()): Provider {
  const starts: number[] = [];
  let next = 0;
  let running = false;
  return {
    id: provider.id, facts: !!provider.facts, namedBounds: !!provider.namedBounds,
    async generate(request, signal) {
      if (running) throw new ProviderFailure("busy");
      const time = now();
      while (starts.length && starts[0]! <= time - DAY) starts.shift();
      if ((starts.length + 1) * TOKEN_RESERVATION > DAILY) next = Math.max(next, starts[0]! + DAY);
      if (time < next) throw new ProviderFailure("rate_limited", Math.ceil((next - time) / 1000));
      signal.throwIfAborted();
      running = true;
      starts.push(time);
      next = time + 60000;
      try {
        return await provider.generate(request, signal);
      } catch (error) {
        if (error instanceof ProviderFailure && error.kind === "rate_limited") {
          next = Math.max(next, now() + (error.retryAfter ?? 60) * 1000);
          throw new ProviderFailure("rate_limited", Math.ceil((next - now()) / 1000));
        }
        throw error;
      } finally {
        // Hold capacity through actual provider settlement, even after HTTP cancellation.
        running = false;
      }
    },
  };
}

export function extractionHandler(provider?: Provider, now?: () => number): RequestHandler {
  const adapter = provider && admitted(provider, now);
  return async (req, res) => {
    if (req.originalUrl.includes("?")) return fail(res, "MALFORMED_REQUEST");
    const input = extractionRequest.safeParse(req.body);
    if (!input.success || Buffer.byteLength(input.data.text) > MAX_TEXT_BYTES) return fail(res, "INVALID_EXTRACTION");
    if (!adapter) return fail(res, "EXTRACTION_DISABLED");
    if (res.locals.expired()) return;
    const outcome = await extract({ text: input.data.text }, groqSettings, adapter, res.locals.signal);
    if (res.locals.expired()) return;
    if (outcome.ok) {
      res.json(outcome.candidate);
      return;
    }
    switch (outcome.code) {
      case "busy": return fail(res, "EXTRACTION_BUSY");
      case "rate_limited":
        res.set("Retry-After", String(outcome.retryAfter ?? 60));
        return fail(res, "RATE_LIMITED");
      case "timeout":
      case "cancelled": return fail(res, "REQUEST_TIMEOUT");
      case "configuration":
      case "unauthorized": return fail(res, "EXTRACTION_DISABLED");
      default: return fail(res, "EXTRACTION_FAILED");
    }
  };
}
