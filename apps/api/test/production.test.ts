import { path as multiDayPath, trip } from "./multi-day.fixture.js";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TLSSocket, type PeerCertificate } from "node:tls";
import type { Pool, PoolClient } from "pg";
import request from "supertest";
import { it, expect, vi } from "vitest";
import { createApp } from "../src/app.js";
import { poolSettings, preflight } from "../src/catalogue/hosted.js";
import { address, ingressGuard, productionConfig, webAssets } from "../src/production.js";
import { asOf, example } from "./repair.fixture.js";
import { selection, sequencing } from "./optimization.fixture.js";

const env = {
  NODE_ENV:"production", PORT:"12345", RENDER_EXTERNAL_URL:"https://preview.example",
  RENDER:"true", TRAVELFIT_PREVIEW_PASSWORD:"x".repeat(32), TRAVELFIT_DB_HOST:"ep-example.region.aws.neon.tech",
  TRAVELFIT_DB_PASSWORD:"fixture", GROQ_API_KEY:"ignored", TRAVELFIT_GROQ_API_KEY:"ignored",
};
const config = productionConfig(env);
const edge = { "CF-Connecting-IP":"192.0.2.4",
  Authorization:"Basic " + Buffer.from("preview:" + env.TRAVELFIT_PREVIEW_PASSWORD).toString("base64"), Host:"preview.example", "X-Forwarded-Proto":"https", "X-Forwarded-For":"192.0.2.4" };
const ingress = ingressGuard(config.ingress);
const root = mkdtempSync(join(tmpdir(),"tf-assets-"));
mkdirSync(join(root,"assets"));
const js = "/assets/index-12345678.js";
const css = "/assets/index-abcdefgh.css";
writeFileSync(join(root,"index.html"), '<script src="'+js+'"></script><link href="'+css+'">');
writeFileSync(join(root,js),"script");
writeFileSync(join(root,css),"styles");
writeFileSync(join(root,"assets/index-private9.js"),"private");
const assets = webAssets(root);
const ready = async () => true;
const log = () => {};
const live = "/api/v1/health/live";
const probe = "/api/v1/health/ready";

it("selects only explicit production settings and ignores AI variables", () => {
  expect(config).toEqual({host:"0.0.0.0",port:12345,ingress:{origin:env.RENDER_EXTERNAL_URL,password:env.TRAVELFIT_PREVIEW_PASSWORD},
    database:{host:env.TRAVELFIT_DB_HOST,password:"fixture"}});
  for (const changes of [{NODE_ENV:"test"},{PORT:"65536"},{PORT:"0"},{PORT:""},{VITEST:"1"},
    {TRAVELFIT_HOST:"127.0.0.1"},{RENDER_EXTERNAL_URL:"http://example.org"},{RENDER_EXTERNAL_URL:"https://example.org/"},
    {RENDER_EXTERNAL_URL:"https://user@example.org"},{TRAVELFIT_PROXY_IP:"*"},{RENDER:"false"},{TRAVELFIT_PREVIEW_PASSWORD:""},{TRAVELFIT_DB_PASSWORD:""},
    {TRAVELFIT_DB_HOST:"ep-example-pooler.region.neon.tech"},{TRAVELFIT_DB_HOST:"localhost"},
    {DATABASE_URL:"private"},{PGUSER:"admin"},{NODE_TLS_REJECT_UNAUTHORIZED:"0"}]) {
    expect(() => productionConfig({...env,...changes})).toThrow(/^Invalid production settings/);
  }
});

it("fails closed on premature public or local auth settings and keeps readiness private",async()=>{
  expect(productionConfig({...env,TRAVELFIT_ACCESS_MODE:"restricted"})).toEqual(config);
  for(const flags of [{TRAVELFIT_ACCESS_MODE:"public"},{TRAVELFIT_ACCESS_MODE:""},
    {TRAVELFIT_LOCAL_AUTH:"1"},{TRAVELFIT_LOCAL_WEB:"1"}]){
    expect(()=>productionConfig({...env,...flags})).toThrow("Invalid production settings");
  }
  const http=request(createApp({ingress,assets,ready,log}));
  for(const path of [probe,"/dashboard","/api/v1/auth/session","/api/v1/trips",live+"?other=1"]){
    await http.get(path).set(edge).unset("Authorization").expect(401);
  }
  await http.get("/api/v1/auth/session").set(edge).expect(404);
  await http.get(live).set("Host",edge.Host).expect(200);
});

it("refuses incomplete builds and symlinked assets", () => {
  const dir = mkdtempSync(join(tmpdir(),"tf-incomplete-"));
  expect(() => webAssets(dir)).toThrow(/^Missing or invalid React build/);
  symlinkSync(root+"/assets",dir+"/assets");
  symlinkSync(root+"/index.html",dir+"/index.html");
  expect(() => webAssets(dir)).toThrow(/^Missing or invalid React build/);
});

it("isolates page policy, immutable assets, API errors and private paths", async () => {
  const http = request(createApp({ingress,assets,ready,log}));
  for (const path of ["/","/audit","/account","/dashboard","/trips/12345678-1234-4123-8123-123456789012","/index.html"]) {
    await http.get(path).set(edge).expect(200).expect("Content-Type",/html/).expect("Cache-Control","private, no-cache")
      .expect("Content-Security-Policy",/script-src 'self'/).expect("X-Frame-Options","DENY")
      .expect("Permissions-Policy",/geolocation=\(\)/).expect("Strict-Transport-Security",/max-age/)
      .expect("Referrer-Policy","no-referrer").expect("X-Content-Type-Options","nosniff");
  }
  for (const path of [js,css]) await http.get(path).set(edge).expect(200).expect("Cache-Control",/immutable/);
  for (const path of ["/trips/private","/dashboard/other","/trips/../private","/api","/api/v1/missing","/API/unknown","/.env","/.git/config","/package.json",
    "/assets/index-private9.js",js+".map","/assets/%2e%2e%2f.env","/docs/DATA_PILOT.md"]) {
    await http.get(path).set(edge).set("Accept","text/html").expect(404).expect("Content-Type",/json/)
      .expect("Cache-Control",/no-store/).expect("Content-Security-Policy",/^default-src 'none'; frame/);
  }
  await http.get("/account/private").set(edge).expect(404);
  await http.get("/account").set(edge).set("Accept","application/json").expect(404);
  await http.get("/account").set(edge).unset("Authorization").expect(401);
  await http.post("/account").set(edge).expect(404);
  await http.post("/audit").set(edge).expect(404);
});

it("rejects direct, untrusted, ambiguous and cross-origin hosted traffic", async () => {
  const http = request(createApp({ingress,ready,log}));
  await http.get(live).expect(400);
  for (const change of [{"X-Forwarded-For":"::1, 192.0.2.3"},{"X-Forwarded-For":"bad"},
    {"X-Forwarded-Proto":"http"},{Host:"evil.example"},{Origin:"https://evil.example"}]) {
    await http.get(probe).set({...edge,...change}).expect(400);
  }
  await http.get(live).set("Host",edge.Host).expect(200);
  await http.get(probe).set("Host",edge.Host).expect(400);
  await http.get(probe).set(edge).unset("CF-Connecting-IP").expect(400);
  await http.get(probe).set(edge).unset("Authorization").expect(401);
  await http.get(probe).set(edge).set("X-Forwarded-For","192.0.2.8, 192.0.2.4").expect(200);
  expect(address("2001:0db8:0:0::1")).toBe("2001:db8::1");
  expect(address("fe80::1%en0")).toBeUndefined();
});

it("shares mapped addresses, ignores alternate headers and preserves global admission", async () => {
  const http = request(createApp({ingress,ready,log,guestClock:()=>asOf}));
  const repair = (ip:string) => http.post("/api/v1/guest-repairs").set(edge)
    .set("CF-Connecting-IP",ip).set("X-Forwarded-For","203.0.113.2, "+ip).set("X-Real-IP","203.0.113.1").send(example());
  for (let i=1;i<=6;i++) {
    for (let n=0;n<5;n++) await repair("192.0.2."+i).expect(200);
    await repair("::ffff:192.0.2."+i).expect(429);
  }
  await repair("192.0.2.7").expect(429);
  await http.post("/api/v1/guest-optimizations").set(edge).send(selection()).expect(200);
});

it("keeps guest tools and liveness independent of SQL and caps readiness", async () => {
  const unavailable = vi.fn(async () => false);
  const http = request(createApp({assets,ingress,ready:unavailable,log,guestClock:()=>asOf,
    references:async()=>{throw new Error("private");}}));
  await http.get(live).set(edge).expect(200);
  expect(unavailable).not.toHaveBeenCalled();
  for (let i=0;i<6;i++) await http.get(probe).set(edge).expect(503);
  await http.get(probe).set(edge).expect(429);
  for (let i=0;i<6;i++) await http.get(probe).set(edge).set("CF-Connecting-IP","192.0.2.5").set("X-Forwarded-For","192.0.2.5").expect(503);
  await http.get(probe).set(edge).set("CF-Connecting-IP","192.0.2.6").set("X-Forwarded-For","192.0.2.6").expect(429);
  expect(unavailable).toHaveBeenCalledTimes(12);
  await http.get("/api/v1/references").set(edge).expect(503);
  await http.post("/api/v1/guest-audits").set(edge).send(example().itinerary).expect(200);
  await http.post("/api/v1/guest-repairs").set(edge).send(example()).expect(200);
  await http.post("/api/v1/guest-optimizations").set(edge).send(selection()).expect(200);
  const disabled = await http.post("/api/v1/extractions").set(edge).send({text:"Visit a pavilion.",consent:true}).expect(503);
  expect(disabled.body.code).toBe("EXTRACTION_DISABLED");
});

function socketDouble(overrides = {}) {
  return Object.create(TLSSocket.prototype, Object.getOwnPropertyDescriptors({
    encrypted:true, authorized:true, destroyed:false, getProtocol:()=>"TLSv1.3",
    getPeerCertificate:()=>({subjectaltname:"DNS:"+env.TRAVELFIT_DB_HOST}), ...overrides,
  }));
}

it("rejects absent, plaintext, unauthorized, stale and wrong-host transports before SQL", async () => {
  const query = vi.fn();
  const settings = poolSettings(config.database);
  const bad = [undefined, {encrypted:true,authorized:true}, socketDouble({encrypted:false}),
    socketDouble({authorized:false}), socketDouble({destroyed:true}),socketDouble({getProtocol:()=>"TLSv1.1"})];
  for (const stream of bad) {
    await expect(settings.onConnect!({connection:{stream},query} as unknown as PoolClient))
      .rejects.toThrow("client_tls");
  }
  const stream = socketDouble({getPeerCertificate:()=>({subjectaltname:"DNS:wrong.example"})});
  await expect(settings.onConnect!({connection:{stream},query} as unknown as PoolClient))
    .rejects.toThrow("client_hostname");
  expect(query).not.toHaveBeenCalled();
});

it("pins TLS hostname and rejects mismatched sessions before leasing", async () => {
  const settings = poolSettings(config.database);
  expect(settings).toMatchObject({database:"travelfit_preview", user:"travelfit_preview_app", max:4,
    statement_timeout:1000, connectionTimeoutMillis:1800, ssl:{rejectUnauthorized:true,servername:env.TRAVELFIT_DB_HOST}});
  const ssl = settings.ssl;
  if (!ssl || typeof ssl !== "object") throw new Error("TLS required");
  const cert = {subjectaltname:"DNS:other.example"} as PeerCertificate;
  expect(ssl.checkServerIdentity!("other.example",cert)?.message).toContain("does not match");
  const healthy = {identity:true,read_only:true,role_policy:true,grants_ok:true,
    schema_owner:true,postgis:true,table_set:true,table_owner:true,rls:true,table_grants:true};
  for (const field of ["",...Object.keys(healthy)]) {
    const row = field ? {...healthy,[field]:false} : healthy;
    const query = vi.fn(async()=>({rows:[row]}));
    const connect = () => settings.onConnect!({connection:{stream:socketDouble()},query} as unknown as PoolClient);
    if (!field) await connect();
    else await expect(preflight({connect,end:vi.fn()} as unknown as Pool))
      .rejects.toThrow(new Error("Database startup rejected [session/" + field + "]."));
    expect(query).toHaveBeenCalledWith(expect.not.stringContaining("pg_stat_ssl"),[settings.database,settings.user]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("row_security_active"),[settings.database,settings.user]);
  }
});

it("allows transient failure only, never retries or logs driver details", async () => {
  const warning = vi.spyOn(console,"warn").mockImplementation(()=>{});
  try {
    for (const [code,category] of Object.entries({
      "28P01":"authentication","42501":"permissions","3D000":"identity/database","42883":"schema/missing-object",
      ERR_TLS_CERT_ALTNAME_INVALID:"tls/hostname",CERT_HAS_EXPIRED:"tls/certificate-or-handshake",
      ENOTFOUND:"connectivity","private-marker":"unclassified",ETIMEDOUT:"transient",
    })) {
      const connect = vi.fn().mockRejectedValue({code,message:"private"});
      const end = vi.fn();
      const pending = preflight({connect,end} as unknown as Pool);
      if (code === "ETIMEDOUT") await pending;
      else await expect(pending).rejects.toThrow(new Error("Database startup rejected [" + category + "]."));
      expect(connect).toHaveBeenCalledOnce();
      expect(end).toHaveBeenCalledTimes(code==="ETIMEDOUT" ? 0 : 1);
    }
    expect(warning).toHaveBeenCalledExactlyOnceWith("Database temporarily unavailable [connectivity]. Guest tools only.");
  } finally { warning.mockRestore(); }
});

it("keeps guest startup available on SQLSTATE 53000 without retrying or disclosing diagnostics", async () => {
  const connect = vi.fn().mockRejectedValue({code:"53000",message:"private"});
  const end = vi.fn();
  const warning = vi.spyOn(console,"warn").mockImplementation(()=>{});
  try {
    await preflight({connect,end} as unknown as Pool);
    expect(connect).toHaveBeenCalledOnce();
    expect(end).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalledExactlyOnceWith("Database temporarily unavailable [capacity]. Guest tools only.");
  } finally { warning.mockRestore(); }
});

it("protects sequencing behind the same ingress, authentication and global admission",async()=>{
  const http=request(createApp({ingress,ready,log,guestClock:()=>asOf}));
  const path="/api/v1/guest-sequences";
  const data=sequencing();
  await http.post(path).set(edge).unset("Authorization").send(data).expect(401);
  await http.post(path).set(edge).set("Origin","https://evil.example").send(data).expect(400);
  for (let i=0;i<=10;i++) {
    const ip="192.0.2."+(i+1);
    await http.post(path).set(edge).set("CF-Connecting-IP",ip).set("X-Forwarded-For",ip)
      .send(data).expect(i===10 ? 429 : 200);
  }
});

it("protects multi-day audits with the preview credentials, origin and proxy policy", async () => {
  const http = request(createApp({ingress,ready,log}));
  const post = () => http.post(multiDayPath).set(edge);
  await post().unset("Authorization").send(trip).expect(401);
  await post().set("Origin","https://evil.example").send(trip).expect(400);
  await post().unset("CF-Connecting-IP").send(trip).expect(400);
  await post().set("Origin",env.RENDER_EXTERNAL_URL).send(trip).expect(200).expect("Cache-Control","private, no-store");
});

it("protects the weekend sequence route before parsing",async()=>{
  const http=request(createApp({ingress,ready,log}));
  const path="/api/v1/guest-multi-day-sequences";
  await http.post(path).set(edge).unset("Authorization").send({}).expect(401);
  await http.post(path).set(edge).set("Origin","https://evil.example").send({}).expect(400);
  await http.post(path).set(edge).send({}).expect(422);
});

const enabled = {...env,TRAVELFIT_HOSTED_AUTH:"enabled",TRAVELFIT_ACCOUNTS_PASSWORD:"a".repeat(32),
  TRAVELFIT_BREVO_API_KEY:"b".repeat(32),TRAVELFIT_BREVO_SENDER:"mail@example.invalid",
  TRAVELFIT_BREVO_POLICY_ACK:"manual-codes-tracking-and-content-access"};

it("requires complete restricted opt-in, independent credentials and explicit provider policy acknowledgement",()=>{
  expect(productionConfig(env).accounts).toBeUndefined();
  for (const key of Object.keys(enabled).filter(k=>!(k in env))) {
    const incomplete:NodeJS.ProcessEnv={...enabled};
    delete incomplete[key];
    expect(()=>productionConfig(incomplete)).toThrow("Invalid production settings");
  }
  for(const patch of [{TRAVELFIT_ACCESS_MODE:"public"},{TRAVELFIT_BREVO_TRACKING_DISABLED:"true"},{TRAVELFIT_BREVO_POLICY_ACK:"true"},
    {TRAVELFIT_DB_PASSWORD:enabled.TRAVELFIT_ACCOUNTS_PASSWORD},{TRAVELFIT_BREVO_SENDER:"invalid"}]){
    expect(()=>productionConfig({...enabled,...patch})).toThrow("Invalid production settings");
  }
});

it("requires a verified writer TLS channel before checking account privileges",async()=>{
  const {hostedAccountSettings}=await import("../src/accounts/database.js");
  const settings=hostedAccountSettings(env.TRAVELFIT_DB_HOST,enabled.TRAVELFIT_ACCOUNTS_PASSWORD);
  expect(settings).toMatchObject({database:"travelfit_preview",user:"travelfit_preview_accounts",
    ssl:{rejectUnauthorized:true,servername:env.TRAVELFIT_DB_HOST,minVersion:"TLSv1.2"}});
  const query=vi.fn().mockResolvedValue({rows:[{verified:false}]});
  const check=(stream:unknown)=>settings.onConnect!({connection:{stream},query} as unknown as PoolClient);
  await expect(check(socketDouble({authorized:false}))).rejects.toThrow("client_tls");
  await expect(check(socketDouble({getPeerCertificate:()=>({subjectaltname:"DNS:other.example"})}))).rejects.toThrow("client_hostname");
  expect(query).not.toHaveBeenCalled();
  await expect(check(socketDouble())).rejects.toThrow("ACCOUNT_DATABASE_UNAVAILABLE");
  query.mockResolvedValue({rows:[{verified:true}]});
  await expect(check(socketDouble())).resolves.toBeUndefined();
});

it("keeps Basic and secure CSRF cookies, fails protected readiness during writer outage without sending mail",async()=>{
  const {hostedAccounts}=await import("../src/accounts/hosted.js");
  const transport=vi.fn();
  const database={transaction:vi.fn().mockRejectedValue(Error("offline")),close:vi.fn()};
  const accounts=hostedAccounts(config.ingress.origin,productionConfig(enabled).accounts!,transport,database);
  const http=request(createApp({auth:accounts.handler,ingress,assets,ready:accounts.ready,log}));
  try {
    await http.get(probe).set(edge).unset("Authorization").expect(401);
    await http.get("/api/v1/auth/session").set(edge).unset("Authorization").expect(401);
    await http.get(probe).set(edge).expect(503);
    await http.get(live).set("Host",edge.Host).expect(200);
    await http.get("/").set(edge).expect(200);
    const response=await http.get("/api/v1/auth/session").set(edge).set("Origin",env.RENDER_EXTERNAL_URL).expect(200);
    expect(String(response.headers["set-cookie"])).toMatch(/__Host-travelfit_.*HttpOnly; Secure; SameSite=Lax/);
    expect(transport).not.toHaveBeenCalled();
  } finally {await accounts.close();}
});

const betaEnv:NodeJS.ProcessEnv={...enabled,TRAVELFIT_ACCESS_MODE:"public",
  TRAVELFIT_READINESS_PASSWORD:"r".repeat(32)};
delete betaEnv.TRAVELFIT_PREVIEW_PASSWORD;
const beta=ingressGuard(productionConfig(betaEnv).ingress);
const {Authorization:previewAuth,...visitor}=edge;

it("requires explicit public mode, isolated diagnostics and all hosted account settings",()=>{
  for(const key of ["TRAVELFIT_ACCESS_MODE","TRAVELFIT_READINESS_PASSWORD",
    ...Object.keys(enabled).filter(k=>!(k in env))]){
    const incomplete={...betaEnv};
    delete incomplete[key];
    expect(()=>productionConfig(incomplete)).toThrow("Invalid production settings");
  }
  for(const patch of [{TRAVELFIT_PREVIEW_PASSWORD:env.TRAVELFIT_PREVIEW_PASSWORD},
    {TRAVELFIT_READINESS_PASSWORD:enabled.TRAVELFIT_ACCOUNTS_PASSWORD},{TRAVELFIT_ACCESS_MODE:"restricted"}]){
    expect(()=>productionConfig({...betaEnv,...patch})).toThrow("Invalid production settings");
  }
});

it("opens only reviewed public routes and keeps readiness independently gated",async()=>{
  const http=request(createApp({ingress:beta,assets,ready,log,guestClock:()=>asOf}));
  for(const path of ["/","/audit","/account","/dashboard","/trips/12345678-1234-4123-8123-123456789012",js,css]){
    await http.get(path).set(visitor).expect(200).expect("Strict-Transport-Security",/max-age/);
  }
  await http.get(live).set("Host",edge.Host).expect(200);
  await http.get(probe).set(visitor).expect(401);
  await http.get(probe).set(edge).expect(401);
  await http.get(probe).set(visitor).auth("readiness",betaEnv.TRAVELFIT_READINESS_PASSWORD!).expect(200);
  for(const path of [probe+"/",probe.toUpperCase(),"/api/v1/debug","/audit/other","/api/v1/extractions"])
    await http.get(path).set(visitor).expect(404);
  await http.post("/api/v1/guest-audits").set(visitor).send(example().itinerary).expect(200);
  await http.post("/api/v1/guest-optimizations").set(visitor).send(selection()).expect(200);
  await http.post("/api/v1/guest-sequences").set(visitor).send(sequencing()).expect(200);
  await http.post("/api/v1/guest-audits").set(visitor).send({x:"a".repeat(17000)}).expect(413);
});

it("validates public ingress before per-client limits",async()=>{
  const http=request(createApp({ingress:beta,ready,log,guestClock:()=>asOf}));
  for(const patch of [{Host:"invalid.example"},{Origin:"https://other.example"},
    {"X-Forwarded-For":"192.0.2.99"},{"X-Forwarded-Proto":"http"},{"CF-Connecting-IP":"invalid"}]){
    await http.get("/").set({...visitor,...patch}).expect(400);
  }
  const repair=()=>http.post("/api/v1/guest-repairs").set(visitor).send(example());
  for(let n=0;n<5;n++) await repair().expect(200);
  await repair().set("X-Forwarded-For","192.0.2.10, 192.0.2.4").expect(429);
  await repair().set("CF-Connecting-IP","192.0.2.5").set("X-Forwarded-For","192.0.2.5").expect(200);
});
