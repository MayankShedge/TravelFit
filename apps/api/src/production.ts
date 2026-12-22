import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { RequestHandler } from "express";
import { z } from "zod";
import { fail } from "./errors.js";

export class StartupFailure extends Error {}

// Collapse alternate IPv6 spellings and mapped IPv4 into a single quota key.
export function address(raw: string | undefined) {
  if (!raw || raw.includes("%")) return;
  if (isIP(raw) === 4) return raw;
  if (isIP(raw) !== 6) return;
  const ip = new URL("http://[" + raw + "]").hostname.slice(1,-1);
  if (!ip.startsWith("::ffff:")) return ip;
  return ip.slice(7).split(":").flatMap(part => {
    const n = parseInt(part,16);
    return [n >> 8, n & 255];
  }).join(".");
}

const hostedAuth = z.object({
  TRAVELFIT_HOSTED_AUTH: z.literal("enabled"),
  TRAVELFIT_ACCOUNTS_PASSWORD: z.string().min(16).max(1024).regex(/^[!-~]+$/),
  TRAVELFIT_BREVO_API_KEY: z.string().min(20).max(1024).regex(/^[!-~]+$/),
  TRAVELFIT_BREVO_SENDER: z.email().max(254),
  TRAVELFIT_BREVO_POLICY_ACK: z.literal("manual-codes-tracking-and-content-access"),
});

const gatePassword = z.string().regex(/^[a-zA-Z0-9_-]{32,128}$/);
const production = z.object({
  NODE_ENV: z.literal("production"),
  PORT: z.string().regex(/^[1-9]\d{0,4}$/).transform(Number).pipe(z.int().max(65535)),
  RENDER: z.literal("true"),
  TRAVELFIT_ACCESS_MODE: z.enum(["restricted","public"]).default("restricted"),
  TRAVELFIT_LOCAL_AUTH: z.never().optional(),
  TRAVELFIT_LOCAL_WEB: z.never().optional(),
  RENDER_EXTERNAL_URL: z.string().max(261).regex(/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/)
    .refine(s => URL.canParse(s) && new URL(s).origin === s && !s.endsWith(".localhost")),
  TRAVELFIT_PREVIEW_PASSWORD: gatePassword.optional(),
  TRAVELFIT_READINESS_PASSWORD: gatePassword.optional(),
  TRAVELFIT_DB_HOST: z.string().max(253).regex(/^ep-[a-z0-9-]+(?:\.[a-z0-9-]+)+\.neon\.tech$/)
    .refine(s => !s.includes("-pooler.")),
  TRAVELFIT_DB_PASSWORD: z.string().min(1).max(1024).regex(/^[^\s\x00]+$/),
});

export function productionConfig(env: NodeJS.ProcessEnv) {
  const result = production.safeParse(env);
  if (!result.success || Object.keys(env).some(k => /^(PG|DATABASE_URL$|VITEST|NODE_TEST_CONTEXT|TRAVELFIT_(PROXY_IP|ORIGIN|HOST|PORT|CORS_ORIGIN|API_ORIGIN)$)/.test(k)) ||
      env.DEBUG || env.NODE_DEBUG || env.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    throw new StartupFailure("Invalid production settings. Check PORT, Render origin, preview access and direct database settings.");
  }
  const cfg = result.data;
  const requested = Object.keys(env).some(k => Object.hasOwn(hostedAuth.shape,k));
  const auth = requested ? hostedAuth.safeParse(env) : undefined;
  const beta = cfg.TRAVELFIT_ACCESS_MODE === "public";
  const password = beta ? cfg.TRAVELFIT_READINESS_PASSWORD : cfg.TRAVELFIT_PREVIEW_PASSWORD;
  if (!password || (beta ? !auth || cfg.TRAVELFIT_PREVIEW_PASSWORD : cfg.TRAVELFIT_READINESS_PASSWORD) ||
      env.TRAVELFIT_BREVO_TRACKING_DISABLED !== undefined || (auth && (!auth.success || new Set([cfg.TRAVELFIT_DB_PASSWORD,password,
      auth.data.TRAVELFIT_ACCOUNTS_PASSWORD,auth.data.TRAVELFIT_BREVO_API_KEY]).size !== 4))) {
    throw new StartupFailure("Invalid production settings. Check restricted account and mail configuration.");
  }
  return {
    ...(auth ? { accounts: {
      host:cfg.TRAVELFIT_DB_HOST, password:auth.data.TRAVELFIT_ACCOUNTS_PASSWORD,
      sender:auth.data.TRAVELFIT_BREVO_SENDER, apiKey:auth.data.TRAVELFIT_BREVO_API_KEY,
      policyAcknowledged:true as const,
    }} : {}),
    host: "0.0.0.0", port: cfg.PORT,
    ingress: { origin: cfg.RENDER_EXTERNAL_URL, password, ...(beta ? {mode:"public" as const} : {}) },
    database: { host: cfg.TRAVELFIT_DB_HOST, password: cfg.TRAVELFIT_DB_PASSWORD },
  } as const;
}

const tripPath = /^\/trips\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
function pagePath(path:string) {
  return ["/audit","/account","/dashboard"].includes(path) || tripPath.test(path);
}

// Default deny. Readiness and future internal routes never fall through to guest access.
function betaPath(path:string) {
  return path==="/" || path==="/index.html" || pagePath(path) ||
    /^\/assets\/index-[\w-]{8,}\.(js|css)$/.test(path) ||
    /^\/api\/v1\/(catalogue|references|audits|guest-(audits|multi-day-audits|repairs|optimizations|sequences|multi-day-sequences)|account)$/.test(path) ||
    /^\/api\/v1\/auth\/(session|login|logout|register|verify|resend-verification|forgot-password|reset-password|change-password)$/.test(path) ||
    path==="/api/v1/trips" || (path.startsWith("/api/v1/") && tripPath.test(path.slice(7)));
}

function basicGate(username:string,password:string): RequestHandler {
  const hash = (value:string) => createHash("sha256").update(value).digest();
  const expected = hash("Basic " + Buffer.from(username+":"+password).toString("base64"));
  return (req,res,next) => {
    if (!timingSafeEqual(expected,hash(req.get("Authorization") ?? ""))) {
      res.set("WWW-Authenticate",'Basic realm="TravelFit '+username+'"');
      res.status(401).end();
      return;
    }
    next();
  };
}

// Render Free only. No direct/private ingress and no additional proxy in front.
export function ingressGuard({origin,password,mode="restricted"}: {
  origin:string; password:string; mode?:"restricted"|"public"
}): RequestHandler {
  const host = new URL(origin).host;
  const gate = basicGate(mode==="public" ? "readiness" : "preview", password);
  return (req,res,next) => {
    if (req.get("Host") !== host || (req.get("Origin") !== undefined && req.get("Origin") !== origin)) {
      return fail(res,"MALFORMED_REQUEST");
    }
    if (req.originalUrl === "/api/v1/health/live" && ["GET","HEAD"].includes(req.method)) return next();

    // Never select a user-controlled prefix or assume a fixed hop count.
    const client = address(req.get("CF-Connecting-IP"));
    const chain = (req.get("X-Forwarded-For") ?? "").split(",").map(ip => address(ip.trim()));
    if (req.get("X-Forwarded-Proto") !== "https" || !client || chain.length > 8 ||
        chain.includes(undefined) || !chain.includes(client)) {
      return fail(res,"MALFORMED_REQUEST");
    }
    res.set("Strict-Transport-Security","max-age=86400");
    res.set("Cache-Control","private, no-store");
    res.locals.client = client;
    if (mode!=="public" || req.path==="/api/v1/health/ready") { gate(req,res,next); return; }
    if (!betaPath(req.path)) return fail(res,"NOT_FOUND");
    next();
  };
}

// Snapshot the two Vite entry assets at boot. No request path reaches the filesystem.
export function webAssets(root: string): RequestHandler {
  const invalid = new StartupFailure("Missing or invalid React build. Run the preview build.");
  function read(name: string) {
    const path = join(root,name);
    const info = lstatSync(path);
    if (!info.isFile() || !info.size || info.size > 2_000_000) throw invalid;
    return readFileSync(path);
  }
  const files = new Map<string,Buffer>();
  let html: Buffer;
  try {
    if (!lstatSync(root).isDirectory() || !lstatSync(join(root,"assets")).isDirectory()) throw invalid;
    html = read("index.html");
    const entries = [...html.toString().matchAll(/(?:src|href)="(\/assets\/index-[\w-]{8,}\.(js|css))"/g)];
    if (entries.length !== 2 || new Set(entries.map(m => m[2])).size !== 2) throw invalid;
    for (const [,path] of entries) files.set(path!,read(path!));
  } catch { throw invalid; }

  return (req,res,next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    const file = files.get(req.path);
    if (file) {
      res.set("Cache-Control","private, max-age=31536000, immutable");
      return res.type(req.path.endsWith(".js") ? "js" : "css").send(file);
    }
    if (req.path !== "/" && req.path !== "/index.html" &&
        !(pagePath(req.path) && req.accepts("html"))) return next();
    res.set({
      "Cache-Control":"private, no-cache",
      "Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    });
    res.type("html").send(html);
  };
}
