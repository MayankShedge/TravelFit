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

const production = z.object({
  NODE_ENV: z.literal("production"),
  PORT: z.string().regex(/^[1-9]\d{0,4}$/).transform(Number).pipe(z.int().max(65535)),
  TRAVELFIT_ORIGIN: z.string().max(261).regex(/^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/)
    .refine(s => URL.canParse(s) && new URL(s).origin === s && !s.endsWith(".localhost")),
  TRAVELFIT_PROXY_IP: z.string().transform(address).pipe(z.string()),
  TRAVELFIT_DB_HOST: z.string().max(253).regex(/^ep-[a-z0-9-]+(?:\.[a-z0-9-]+)+\.neon\.tech$/)
    .refine(s => !s.includes("-pooler.")),
  TRAVELFIT_DB_PASSWORD: z.string().min(1).max(1024).regex(/^[^\s\x00]+$/),
});

export function productionConfig(env: NodeJS.ProcessEnv) {
  const result = production.safeParse(env);
  if (!result.success || Object.keys(env).some(k => /^(PG|DATABASE_URL$|VITEST|NODE_TEST_CONTEXT|TRAVELFIT_(HOST|PORT|CORS_ORIGIN|API_ORIGIN)$)/.test(k)) ||
      env.DEBUG || env.NODE_DEBUG || env.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    throw new StartupFailure("Invalid production settings. Check PORT, HTTPS origin, ingress IP and direct database settings.");
  }
  const cfg = result.data;
  return {
    host: "0.0.0.0", port: cfg.PORT,
    ingress: { origin: cfg.TRAVELFIT_ORIGIN, peer: cfg.TRAVELFIT_PROXY_IP },
    database: { host: cfg.TRAVELFIT_DB_HOST, password: cfg.TRAVELFIT_DB_PASSWORD },
  } as const;
}

export function ingressGuard({origin,peer}: {origin:string; peer:string}): RequestHandler {
  const host = new URL(origin).host;
  return (req,res,next) => {
    const client = address(req.get("X-Forwarded-For"));
    if (address(req.socket.remoteAddress) !== peer || !client ||
        req.get("X-Forwarded-Proto") !== "https" || req.get("Host") !== host ||
        (req.get("Origin") !== undefined && req.get("Origin") !== origin)) {
      return fail(res,"MALFORMED_REQUEST");
    }
    res.locals.client = client;
    res.set("Strict-Transport-Security","max-age=86400");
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
      res.set("Cache-Control","public, max-age=31536000, immutable");
      return res.type(req.path.endsWith(".js") ? "js" : "css").send(file);
    }
    if (req.path !== "/" && req.path !== "/index.html" &&
        !(req.path === "/audit" && req.accepts("html"))) return next();
    res.set({
      "Cache-Control":"no-cache",
      "Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    });
    res.type("html").send(html);
  };
}
