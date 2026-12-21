import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";

const lifetime = 15 * 60_000;
const opaque = /^[A-Za-z0-9_-]{43}$/;

// A process-local signing key invalidates CSRF proofs on restart, not database sessions.
export function browserSecurity(origin: string, clock = Date.now) {
  const url = new URL(origin);
  const secure = url.protocol === "https:";
  if (origin !== url.origin || (!secure && (url.protocol !== "http:" ||
      !["127.0.0.1", "[::1]"].includes(url.hostname)))) throw Error("Invalid auth origin");
  const key = randomBytes(32);
  const prefix = secure ? "__Host-travelfit_" : "travelfit_local_";
  const session = prefix + "session", pre = prefix + "pre";
  const options = { secure, httpOnly: true, sameSite: "lax", path: "/" } as const;

  function read(header: string | undefined) {
    const cookies = new Map<string, string>();
    for (const part of header?.split(";") ?? []) {
      const pair = part.trim();
      const index = pair.indexOf("=");
      const name = (index < 0 ? pair : pair.slice(0, index)).trim();
      if (name !== session && name !== pre) continue;
      if (index !== name.length) return;
      const value = pair.slice(index + 1);
      // Reject ambiguous cookies instead of choosing an attacker-controlled duplicate.
      if (cookies.has(name) || !opaque.test(value)) return;
      cookies.set(name, value);
    }
    return { token: cookies.get(session), nonce: cookies.get(pre) };
  }

  function sign(binding: string, issued: number) {
    return issued + "." + createHmac("sha256", key).update(binding + ":" + issued).digest("base64url");
  }
  function accepts(proof: string | undefined, token?: string, nonce?: string) {
    if (!proof || !/^\d{1,16}\.[\w-]{43}$/.test(proof) || (!token && !nonce)) return false;
    const issued = Number(proof.split(".")[0]);
    const age = clock() - issued;
    if (age < 0 || age >= lifetime) return false;
    const expected = sign(token ? "session:" + token : "pre:" + nonce, issued);
    return proof.length === expected.length && timingSafeEqual(Buffer.from(expected), Buffer.from(proof));
  }
  function anonymous(res: Response, stale: boolean) {
    const nonce = randomBytes(32).toString("base64url");
    if (stale) res.clearCookie(session, options);
    res.cookie(pre, nonce, { ...options, maxAge: lifetime });
    return sign("pre:" + nonce, clock());
  }
  function rotate(res: Response, token: string) {
    res.clearCookie(pre, options);
    res.cookie(session, token, { ...options, maxAge: 30 * 86400_000 });
  }
  return {
    sameOrigin(req: Request) {
      const site = req.get("Sec-Fetch-Site");
      const browserRead = req.method === "GET" && site === "same-origin" && req.get("Origin") === undefined;
      return req.get("Host") === url.host && (site === undefined || site === "same-origin") &&
        (browserRead || req.get("Origin") === origin);
    },
    read, accepts, anonymous, rotate,
    proof: (token: string) => sign("session:" + token, clock()),
    clear: (res: Response) => res.clearCookie(session, options),
    privateKey: (value: string) => createHmac("sha256", key).update("limit:" + value).digest("hex"),
  };
}
