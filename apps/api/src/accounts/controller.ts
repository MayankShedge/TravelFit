import express, { type RequestHandler } from "express";
import { setTimeout as wait } from "node:timers/promises";
import { accountEmail, authCredentials, authenticatedSession, changePassword,
  consumeAccountLink, deleteAccount, logoutRequest, logoutResponse,
  registrationResponse, sessionResponse } from "@travelfit/contracts";
import { fail } from "../errors.js";
import { rollingLimiter } from "../rate-limit.js";
import { browserSecurity } from "./csrf.js";
import { loginFailures } from "./failures.js";
import { tripHandler } from "./trip-controller.js";
import { HashBusy } from "./password.js";
import type { sessionService } from "./sessions.js";

type Sessions = ReturnType<typeof sessionService>;
const minute = 60_000;
const bodyLimit = 2048;

export function authHandler(origin: string, service: Sessions, now?: () => number): RequestHandler {
  const security = browserSecurity(origin);
  const requestIP = rollingLimiter(now, 5, 60 * minute);
  const requestEmail = rollingLimiter(now, 3, 60 * minute);
  const consumeIP = rollingLimiter(now, 5);
  const changeAccount = rollingLimiter(now, 5, 15 * minute);
  const deleteOwner = rollingLimiter(now, 3, 60 * minute);
  const byIP = {
    "/session": rollingLimiter(now, 60),
    "/register": rollingLimiter(now, 3, 60 * minute),
    "/login": rollingLimiter(now, 5),
    "/logout": rollingLimiter(now, 10),
    "/verify": consumeIP,
    "/reset-password": consumeIP,
    "/forgot-password": requestIP,
    "/resend-verification": requestIP,
    "/change-password": rollingLimiter(now, 5, 15 * minute),
    "/api/v1/account": rollingLimiter(now, 3, 60 * minute),
  };
  const registration = rollingLimiter(now, 3, 60 * minute);
  const reserveLogin = loginFailures(now);
  // Only a server-signed session proof can use the revocation exception. Suppress
  // repeated successful deletes without retaining bearer values or skipping failed deletes.
  const revoked = new Set<string>();
  const parse = express.json({ limit: bodyLimit, inflate: false });
  const router = express.Router();
  const trips = tripHandler(service.trips,security,now);
  router.use((req, res, next) => {
    if (req.baseUrl.toLowerCase() === "/api/v1/trips") {
      trips(req,res,next);
      return;
    }
    res.locals.operation = "auth";
    const path = req.path;
    const deleting = path === "/api/v1/account";
    const method = deleting ? "DELETE" : path === "/session" ? "GET" : "POST";
    if (!Object.hasOwn(byIP, path) || req.url !== path || req.method !== method ||
        (deleting && req.originalUrl !== path)) return fail(res, "NOT_FOUND");
    const delay = byIP[path as keyof typeof byIP](res.locals.client ?? req.socket.remoteAddress ?? "unknown");
    if (delay && path !== "/logout") {
      res.set("Retry-After", String(delay));
      return fail(res, "RATE_LIMITED");
    }
    // Same-origin GET fetches can omit Origin. Never allow a foreign site or an
    // Origin-less mutation. No credentialed CORS or guest preflight on this router.
    if (!security.sameOrigin(req)) return fail(res, "AUTH_FORBIDDEN");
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
    const start = performance.now();
    const ip=res.locals.client ?? req.socket.remoteAddress ?? "unknown";
    function reject(retry:number) {
      if(expired()) return;
      res.set("Retry-After",String(retry));
      fail(res,"RATE_LIMITED");
    }
    async function accepted() {
      // Provider latency never controls this response. Mask ordinary lookup/insert differences.
      await wait(Math.max(0, 100 - (performance.now() - start)), undefined, { signal });
      if (!expired()) res.status(202).json(registrationResponse.parse({ accepted: true }));
    }
    function signedOut() {
      if (expired()) return;
      security.clear(res);
      res.json(logoutResponse.parse({ authenticated: false }));
    }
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
        return signedOut();
      }
      if (req.path === "/forgot-password" || req.path === "/resend-verification") {
        const input = accountEmail.safeParse(req.body);
        if (!input.success) return fail(res, "MALFORMED_REQUEST");
        const delay = requestEmail(security.privateKey(input.data.email));
        if (delay) {
          res.set("Retry-After", String(delay));
          return fail(res, "RATE_LIMITED");
        }
        const retry=await service.limits.reserve("requestIP",ip) ||
          await service.limits.reserve("requestEmail",input.data.email);
        if(retry) return reject(retry);
        await service.requestLink(input.data.email,
          req.path === "/forgot-password" ? "reset_password" : "verify_email",signal);
        return await accepted();
      }
      if (req.path === "/verify" || req.path === "/reset-password") {
        const input = consumeAccountLink.safeParse(req.body);
        if (!input.success) return fail(res, "MALFORMED_REQUEST");
        const retry=await service.limits.reserve("consumeIP",ip);
        if(retry) return reject(retry);
        const ok = await service.consume(req.path === "/verify" ? "verify_email" : "reset_password",
          input.data.token, input.data.newPassword, signal);
        if (expired()) return;
        if (!ok) return fail(res, "AUTH_FORBIDDEN");
        return signedOut();
      }
      if (req.path === "/change-password" || req.path === "/api/v1/account") {
        if (!previous) return fail(res, "AUTH_FORBIDDEN");
        const input = (req.path === "/change-password" ? changePassword : deleteAccount).safeParse(req.body);
        if (!input.success) return fail(res, "MALFORMED_REQUEST");
        const action = "newPassword" in input.data
          ? { kind: "change" as const, password: input.data.newPassword } : { kind: "delete" as const };
        const limit = action.kind === "change" ? changeAccount : deleteOwner;
        const retry=await service.limits.reserve(action.kind==="change"?"changeIP":"deleteIP",ip);
        if(retry) return reject(retry);
        const ok = await service.confirm(previous, input.data.currentPassword, action,
          id => limit(security.privateKey(id)), signal);
        if (expired()) return;
        if (typeof ok === "number") {
          res.set("Retry-After", String(ok));
          return fail(res, "RATE_LIMITED");
        }
        if (!ok) return fail(res, "INVALID_CREDENTIALS");
        return signedOut();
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
        const retry=await service.limits.reserve("registerIP",ip) ||
          await service.limits.reserve("registerEmail",email);
        if(retry) return reject(retry);
        await service.register(email, password, signal);
        return await accepted();
      }
      let result;
      let failed = false;
      let refund:(()=>Promise<void>)|undefined;
      try {
        const retry=await service.limits.reserve("loginIP",ip) ||
          await service.limits.login(email);
        if(typeof retry==="number") return reject(retry);
        refund=retry;
        result = await service.login(email, password, previous, signal);
        failed = !result;
      } finally {
        admission(failed);
        if(!failed && refund) await refund().catch(()=>{});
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
