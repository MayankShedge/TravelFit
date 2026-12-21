import express, { type RequestHandler } from "express";
import { createTrip, updateTrip, removeTrip, tripId, tripPage, TRIP_BODY_BYTES, TRIP_BYTES } from "@travelfit/contracts";
import { fail } from "../errors.js";
import { rollingLimiter } from "../rate-limit.js";
import type { browserSecurity } from "./csrf.js";
import type { Command, tripService } from "./trips.js";

export function tripHandler(service:ReturnType<typeof tripService>, security:ReturnType<typeof browserSecurity>,
  now?:()=>number):RequestHandler {
  const reads=rollingLimiter(now,60);
  const writes=rollingLimiter(now,10);
  const json=express.json({limit:TRIP_BODY_BYTES,inflate:false});
  const router=express.Router();
  router.use((req,res,next)=>{
    res.locals.operation="trips";
    if (!security.sameOrigin(req)) return fail(res,"AUTH_FORBIDDEN");
    const cookies=security.read(req.get("Cookie"));
    if (!cookies?.token) return fail(res,"SESSION_REQUIRED");
    res.locals.sessionToken=cookies.token;
    if (req.method==="GET") {
      // Dashboard reads bind the displayed account to the cookie, even across tab switches.
      const proof=req.get("X-CSRF-Token");
      if (proof!==undefined && !security.accepts(proof,cookies.token)) return fail(res,"AUTH_FORBIDDEN");
      if (Number(req.get("Content-Length") ?? 0) || req.get("Transfer-Encoding")) return fail(res,"MALFORMED_REQUEST");
      return next();
    }
    if (!["POST","PUT","DELETE"].includes(req.method)) return fail(res,"NOT_FOUND");
    if (!security.accepts(req.get("X-CSRF-Token"),cookies.token)) return fail(res,"AUTH_FORBIDDEN");
    if (Number(req.get("Content-Length") ?? 0)>TRIP_BODY_BYTES) {
      res.set("Connection","close");
      return fail(res,"BODY_TOO_LARGE");
    }
    if (!req.is("application/json")) return fail(res,"UNSUPPORTED_MEDIA");
    json(req,res,error=>{
      if (res.locals.expired()) return;
      if (!error) return next();
      if (error.status===413) return fail(res,"BODY_TOO_LARGE");
      fail(res,error.status===415 ? "UNSUPPORTED_MEDIA" : "MALFORMED_REQUEST");
    });
  });
  router.use(async (req,res)=>{
    if (res.locals.expired()) return;
    const root=req.path==="/";
    const id=root ? undefined : tripId.safeParse(req.path.slice(1)).data;
    if (!root && !id) return fail(res,"NOT_FOUND");
    let command:Command;
    if (req.method==="GET" && root) {
      const params=new URLSearchParams(req.url.slice(1));
      const values=Object.fromEntries(params);
      const page=tripPage.safeParse(values);
      if (params.size!==Object.keys(values).length || !page.success) return fail(res,"MALFORMED_REQUEST");
      command={op:"list",page:page.data};
    } else {
      if (req.url!==req.path) return fail(res,"MALFORMED_REQUEST");
      if (req.method==="GET" && id) command={op:"read",id};
      else if (req.method==="DELETE" && id) {
        const parsed=removeTrip.safeParse(req.body);
        if (!parsed.success) return fail(res,"MALFORMED_REQUEST");
        command={op:"delete",id,...parsed.data};
      } else if ((req.method==="POST" && root) || (req.method==="PUT" && id)) {
        const inputs=req.body?.inputs;
        if (inputs!==undefined) {
          try {
            if (Buffer.byteLength(JSON.stringify(inputs))>TRIP_BYTES) return fail(res,"TRIP_TOO_LARGE");
          } catch { return fail(res,"MALFORMED_REQUEST"); }
          if (inputs?.schemaVersion!==undefined && inputs.schemaVersion!==1) return fail(res,"TRIP_VERSION");
        }
        if (id) {
          const parsed=updateTrip.safeParse(req.body);
          if (!parsed.success) return fail(res,"INVALID_ITINERARY");
          command={op:"update",id,expectedRevision:parsed.data.expectedRevision,data:parsed.data};
        } else {
          const parsed=createTrip.safeParse(req.body);
          if (!parsed.success) return fail(res,"INVALID_ITINERARY");
          command={op:"create",data:parsed.data};
        }
      } else return fail(res,"NOT_FOUND");
    }

    const limit=req.method==="GET" ? reads : writes;
    try {
      const result=await service(res.locals.sessionToken,command,id=>limit(security.privateKey(id)),res.locals.signal);
      if (res.locals.expired()) return;
      if ("error" in result) {
        if (result.retry) res.set("Retry-After",String(result.retry));
        return fail(res,result.error);
      }
      if (result.status===204) res.status(204).end();
      else res.status(result.status).json(result.data);
    } catch {
      if (!res.locals.expired()) fail(res,"DATABASE_UNAVAILABLE");
    }
  });
  return router;
}
