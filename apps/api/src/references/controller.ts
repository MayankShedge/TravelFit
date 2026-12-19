import { referenceQuery, referenceResponse } from "@travelfit/contracts";
import type { RequestHandler } from "express";
import { fail } from "../errors.js";
import type { references } from "./repository.js";

export type Lookup = ReturnType<typeof references>;
export function referenceHandler(lookup: Lookup): RequestHandler {
  return async (req,res) => {
    const raw = req.originalUrl.slice(req.path.length);
    if (raw.length > 512 || req.get("Transfer-Encoding") || Number(req.get("Content-Length")) > 0 ||
        (raw && !/^\?(id|q)=[^&#]+$/.test(raw))) return fail(res,"MALFORMED_REQUEST");
    const query = referenceQuery.safeParse(Object.fromEntries(new URLSearchParams(raw)));
    if (!query.success) return fail(res,"MALFORMED_REQUEST");
    try {
      const result = await lookup(query.data,res.locals.signal);
      if (!res.locals.expired()) res.json(referenceResponse.parse(result));
    } catch {
      if (!res.locals.expired()) fail(res,"DATABASE_UNAVAILABLE");
    }
  };
}
