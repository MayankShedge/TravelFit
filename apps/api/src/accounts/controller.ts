import express, { type RequestHandler } from "express";
import { authCredentials, authenticatedSession, logoutRequest, logoutResponse,
  registrationResponse, sessionResponse } from "@travelfit/contracts";
import { fail } from "../errors.js";
import { rollingLimiter } from "../rate-limit.js";
import { browserSecurity } from "./csrf.js";
import { loginFailures } from "./failures.js";
import { HashBusy } from "./password.js";
import type { sessionService } from "./sessions.js";

type Sessions = ReturnType<typeof sessionService>;
const minute = 60_000;
const bodyLimit = 2048;

export function authHandler(origin: string, service: Sessions, now?: () => number): RequestHandler {
  const security = browserSecurity(origin);
  const byIP = {
    "/session": rollingLimiter(now, 60),
    "/register": rollingLimiter(now, 3, 60 * minute),
    "/login": rollingLimiter(now, 5),
    "/logout": rollingLimiter(now, 10),
  };
  const registration = rollingLimiter(now, 3, 60 * minute);
  const reserveLogin = loginFailures(now);
  // Only a server-signed session proof can use the revocation exception. Suppress
  // repeated successful deletes without retaining bearer values or skipping failed deletes.
  const revoked = new Set<string>();
  const parse = express.json({ limit: bodyLimit, inflate: false });
  const router = express.Router();
  router.use((req, res, next) => {
    res.locals.operation = "auth";
    const path = req.path;
    if (!Object.hasOwn(byIP, path) || req.url !== path ||
        req.method !== (path === "/session" ? "GET" : "POST")) return fail(res, "NOT_FOUND");
    const delay = byIP[path as keyof typeof byIP](res.locals.client ?? req.socket.remoteAddress ?? "unknown");
    if (delay && path !== "/logout") {
      res.set("Retry-After", String(delay));
      return fail(res, "RATE_LIMITED");
    }
    // Same-origin GET fetches can omit Origin. Never allow a foreign site or an
    // Origin-less mutation. No credentialed CORS or guest preflight on this router.
    const site = req.get("Sec-Fetch-Site");
    const browserRead = req.method === "GET" && site === "same-origin" && req.get("Origin") === undefined;
    if (req.get("Host") !== security.host || (site !== undefined && site !== "same-origin") ||
        (!browserRead && req.get("Origin") !== origin)) return fail(res, "AUTH_FORBIDDEN");
    const cookies = security.read(req.get("Cookie"));
    if (!cookies) return fail(res, "AUTH_FORBIDDEN");
    res.locals.sessionToken = cookies.token;
    const length = Number(req.get("Content-Length") ?? 0);
    if (req.method === "GET") {
      if (length || req.get("Transfer-Encoding")) return fail(res, "MALFORMED_REQUEST");
      return next();
    }
    const noop = path === "/logout" && !cookies.token;
    const authorized = security.accepts(req.get("X-CSRF-Token"), cookies.token, cookies.nonce);
    if (delay && (!cookies.token || !authorized || revoked.has(security.privateKey(cookies.token)))) {
      res.set("Retry-After", String(delay));
      return fail(res, "RATE_LIMITED");
    }
    if (!noop && !authorized) return fail(res, "AUTH_FORBIDDEN");
    if (length > bodyLimit) {
      res.set("Connection", "close");
      return fail(res, "BODY_TOO_LARGE");
    }
    if (!req.is("application/json")) return fail(res, "UNSUPPORTED_MEDIA");
    parse(req, res, error => {
      if (res.locals.expired()) return;
      if (!error) return next();
      if (error.status === 413) return fail(res, "BODY_TOO_LARGE");
      fail(res, error.status === 415 ? "UNSUPPORTED_MEDIA" : "MALFORMED_REQUEST");
    });
  });

  router.use(async (req, res) => {
    const previous: string | undefined = res.locals.sessionToken;
    const { signal, expired } = res.locals;
    try {
      if (expired()) return;
      if (req.path === "/session") {
        const user = previous ? await service.current(previous) : undefined;
        if (expired()) return;
        const data = user && previous
          ? { authenticated: true, ...user, csrfToken: security.proof(previous) }
          : { authenticated: false, csrfToken: security.anonymous(res, !!previous) };
        res.json(sessionResponse.parse(data));
        return;
      }
      if (req.path === "/logout") {
        if (!logoutRequest.safeParse(req.body).success) return fail(res, "MALFORMED_REQUEST");
        if (previous) {
          const key = security.privateKey(previous);
          if (!revoked.has(key)) {
            await service.logout(previous);
            if (revoked.size >= 1024) revoked.delete(revoked.values().next().value!);
            revoked.add(key);
          }
        }
        if (expired()) return;
        security.clear(res);
        res.json(logoutResponse.parse({ authenticated: false }));
        return;
      }
      const input = authCredentials.safeParse(req.body);
      if (!input.success) return fail(res, "MALFORMED_REQUEST");
      const { email, password } = input.data;
      const key = security.privateKey(email);
      const admission = req.path === "/register" ? registration(key) : reserveLogin(key);
      if (typeof admission === "number" && admission > 0) {
        res.set("Retry-After", String(admission));
        return fail(res, "RATE_LIMITED");
      }
      if (typeof admission === "number") {
        await service.register(email, password, signal);
        if (!expired()) res.status(202).json(registrationResponse.parse({ accepted: true }));
        return;
      }
      let result;
      let failed = false;
      try {
        result = await service.login(email, password, previous, signal);
        failed = !result;
      } finally {
        admission(failed);
      }
      if (expired()) return;
      if (!result) return fail(res, "INVALID_CREDENTIALS");
      const response = authenticatedSession.parse({ authenticated: true, ...result.user,
        csrfToken: security.proof(result.token) });
      security.rotate(res, result.token);
      res.json(response);
    } catch (error) {
      if (expired()) return;
      if (error instanceof HashBusy) {
        res.set("Retry-After", "1");
        return fail(res, "AUTH_BUSY");
      }
      fail(res, "DATABASE_UNAVAILABLE");
    }
  });
  return router;
}
