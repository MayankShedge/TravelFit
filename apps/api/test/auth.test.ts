import { expect, it, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { ingressGuard } from "../src/production.js";
import { authHandler } from "../src/accounts/controller.js";
import { sessionService } from "../src/accounts/sessions.js";
import { HashBusy, hashPassword, verifyPassword } from "../src/accounts/password.js";
import { browserSecurity } from "../src/accounts/csrf.js";
import { loginFailures } from "../src/accounts/failures.js";
import { example } from "./repair.fixture.js";
import { mockLimits, base, credentials, headers, origin, proof, setup } from "./auth.fixture.js";

const fake = () => ({
  limits:mockLimits, trips: vi.fn(async () => ({ error: "SESSION_REQUIRED" as const })),
  requestLink: vi.fn(async () => {}), consume: vi.fn(async () => false), confirm: vi.fn(async () => false),
  login: vi.fn(async () => undefined), current: vi.fn(async () => undefined),
  register: vi.fn(async () => {}), logout: vi.fn(async () => {}),
});
const { password } = credentials;

it("encodes native Argon2id v19 with unique 16-byte salts and 32-byte outputs", async () => {
  const hash = await hashPassword(password);
  expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
  expect(await hashPassword(password)).not.toBe(hash);
  expect(await verifyPassword(password, hash)).toBe(true);
  expect(await verifyPassword(password + " ", hash)).toBe(false);
  expect(await verifyPassword(password, hash.replace("19456", "999999999"))).toBe(false);
});

it("missing account reserves the same single native slot with zero queue and releases it", async () => {
  const work = verifyPassword(password);
  await expect(hashPassword(password)).rejects.toBeInstanceOf(HashBusy);
  expect(await work).toBe(false);
  await expect(hashPassword(password)).resolves.toBeTypeOf("string");
});

it("keeps authentication disabled by default and behind Basic when injected", async () => {
  const common = { ready: async () => true, log: () => {} };
  await request(createApp(common)).get(base + "session").set(headers).expect(404);
  const app = createApp({ ...common, auth: authHandler(origin, fake()),
    ingress: ingressGuard({ origin, password: "x".repeat(32) }) });
  const res = await request(app).get(base + "session").set({ ...headers,
    "X-Forwarded-Proto":"https", "X-Forwarded-For":"192.0.2.2", "CF-Connecting-IP":"192.0.2.2" }).expect(401);
  expect(res.headers["set-cookie"]).toBeUndefined();
});

it("rejects hostile origins, host confusion, cross-site reads and cross-origin preflight", async () => {
  const { http } = setup(fake());
  for (const extra of [{ Host:"foreign.example" }, { Origin:origin+".invalid" }, { Origin:"null" },
    { "Sec-Fetch-Site":"same-site" }]) {
    await http.get(base+"session").set(headers).set(extra).expect(403);
  }
  await http.get(base+"session").set("Host",headers.Host).expect(403);
  await http.get(base+"session").set("Host",headers.Host).set("Sec-Fetch-Site","same-origin").expect(200);
  const res = await http.options(base+"login").set(headers).expect(404);
  expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  expect(() => browserSecurity("http://accounts.example")).toThrow();
});

it("binds pre-auth CSRF to a browser and rejects missing Origin even with a proof", async () => {
  const service = fake();
  const { start,http } = setup(service);
  const one = proof(await start()), two = proof(await start());
  for (const operation of ["register","login"]) {
    const post = () => http.post(base+operation).send(credentials);
    await post().set(headers).expect(403);
    await post().set(one).set("Cookie",two.Cookie).expect(403);
    await post().set(one).unset("Origin").expect(403);
  }
  await http.post(base+"login").set(one).set("Cookie",one.Cookie+"; "+one.Cookie).send(credentials).expect(403);
  await http.post(base+"logout").set(one).send({}).expect(200);
  expect(service.logout).not.toHaveBeenCalled();
  expect(service.login).not.toHaveBeenCalled();
  expect(service.register).not.toHaveBeenCalled();
});

it("expires CSRF proofs, separates session bindings and rotates the key across restarts", () => {
  let time = 100;
  const security = browserSecurity(origin, () => time);
  const token = "x".repeat(43), signed = security.proof(token);
  expect(security.accepts(signed, token)).toBe(true);
  expect(security.accepts(signed, undefined, token)).toBe(false);
  expect(security.accepts(signed, "y".repeat(43))).toBe(false);
  expect(browserSecurity(origin, () => time).accepts(signed, token)).toBe(false);
  time += 900000;
  expect(security.accepts(signed, token)).toBe(false);
});

it("bounds body bytes and rejects queries, malformed JSON, forged privileges and short passwords", async () => {
  const service = fake();
  const { start,http } = setup(service);
  const h = proof(await start());
  const post = () => http.post(base+"login").set(h);
  await post().send({ ...credentials, verified:true }).expect(400);
  await post().send({ ...credentials, password:"short" }).expect(400);
  await post().type("json").send("{").expect(400);
  await post().send({ ...credentials, password:"a".repeat(2048) }).expect(413);
  await post().type("text").send("no").expect(415);
  await http.post(base+"login?unexpected").set(h).send(credentials).expect(404);
  expect(service.login).not.toHaveBeenCalled();
});

it("limits login IPs independently from normalized email failures and recovers", async () => {
  let now=0;
  let ip=1;
  const { http,start }=setup(fake(), () => now, () => "192.0.2."+ip);
  const h=proof(await start());
  const attempt=(email:string) => http.post(base+"login").set(h).send({ ...credentials,email });
  for (let i=0;i<5;i++) await attempt(credentials.email).expect(401);
  await attempt("other"+credentials.email).set("X-Forwarded-For","192.0.2.15").expect(429).expect("Retry-After","60");
  ip++;
  for (let i=0;i<5;i++) await attempt(credentials.email).expect(401);
  ip++;
  await attempt(credentials.email.toUpperCase()).expect(429).expect("Retry-After","900");
  await attempt("other"+credentials.email).expect(401);
  now+=900000;
  await attempt(credentials.email).expect(401);
  for (let i=0;i<3;i++) await http.post(base+"register").set(h).send(credentials).expect(202);
  await http.post(base+"register").set(h).send({...credentials,email:"other"+credentials.email}).expect(429);
  ip++;
  await http.post(base+"register").set(h).send({...credentials,email:credentials.email.toUpperCase()})
    .expect(429).expect("Retry-After","3600");
});

it("bounds failed account storage, releases non-failures and reserves the last pending slot", () => {
  let now=0;
  const reserve=loginFailures(() => now);
  function admit(key:string) {
    const slot=reserve(key);
    if (typeof slot==="number") throw Error("Unexpected throttle");
    return slot;
  }
  for (let i=0;i<15;i++) admit("account")(false);
  for (let i=0;i<9;i++) admit("account")(true);
  const last=admit("account");
  expect(reserve("account")).toBe(1);
  last(true);
  expect(reserve("account")).toBe(900);
  for (let i=1;i<1024;i++) admit(String(i))(true);
  expect(reserve("overflow")).toBe(900);
  now+=900000;
  admit("overflow")(false);
});

it("limits status reads to 60 per minute without consuming the guest allowance", async () => {
  const {http,start}=setup(fake());
  for (let i=0;i<60;i++) await start();
  await http.get(base+"session").set(headers).expect(429).expect("Retry-After","60");
  await http.post("/api/v1/guest-audits").send(example().itinerary).expect(200);
});

it("returns sanitized backpressure without queueing or disclosing credentials", async () => {
  const service=fake();
  service.login.mockRejectedValueOnce(new HashBusy());
  const { start,http,logs }=setup(service);
  const h=proof(await start());
  const res=await http.post(base+"login").set(h).send(credentials).expect(503).expect("Retry-After","1");
  expect(res.body.code).toBe("AUTH_BUSY");
  const visible=JSON.stringify([logs,res.body]);
  for (const secret of [password,credentials.email,h.Cookie,h["X-CSRF-Token"]]) expect(visible).not.toContain(secret);
});

it("isolates unavailable account storage from guest audits and masks driver details", async () => {
  const broken = sessionService({ transaction: async () => { throw Error("private-database-detail"); } });
  const { start,http,logs }=setup(broken);
  const res=await http.post(base+"login").set(proof(await start())).send(credentials).expect(503);
  expect(res.body.code).toBe("DATABASE_UNAVAILABLE");
  expect(JSON.stringify([logs,res.body])).not.toContain("private-database-detail");
  await http.post("/api/v1/guest-audits").send(example().itinerary).expect(200);
});
