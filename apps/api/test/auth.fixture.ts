import request, { type Response } from "supertest";
import { authHandler } from "../src/accounts/controller.js";
import type { sessionService } from "../src/accounts/sessions.js";
import { createApp } from "../src/app.js";
import { asOf } from "./repair.fixture.js";

// Clock-controlled controller tests isolate the in-memory layer. Real shared
// reservations run separately in attempts.db.test and the compiled browser app.
export const mockLimits = {
  reserve:async()=>0, login:async()=>async()=>{}, mail:async()=>true,
};
export const origin = "https://accounts.example";
export const headers = { Host: "accounts.example", Origin: origin };
export const base = "/api/v1/auth/";
export const credentials = { email: "example@example.invalid", password: "synthetic-only test phrase" };

export function cookie(response: Response, name: "pre" | "session") {
  const value = (response.headers["set-cookie"] as unknown as string[]).find(c => c.startsWith("__Host-travelfit_" + name + "="));
  if (!value) throw Error("Expected cookie");
  return value;
}

export function proof(res: Response, name: "pre" | "session" = "pre") {
  return { ...headers, Cookie: cookie(res, name).split(";")[0]!, "X-CSRF-Token": String(res.body.csrfToken) };
}

export function setup(service: ReturnType<typeof sessionService>, now = () => 0, client = () => "192.0.2.2") {
  const logs: unknown[] = [];
  const http = request(createApp({ auth: authHandler(origin, service, now), log: e => logs.push(e),
    ingress: (_req,res,next) => { res.locals.client=client(); next(); },
    guestClock: () => asOf, ready: async () => false, origin: "http://localhost:5173" }));
  return { logs, http, start: () => http.get(base + "session").set(headers).expect(200) };
}
