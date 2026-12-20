import type { RequestHandler } from "express";
import { setImmediate as yieldTurn } from "node:timers/promises";
import { fail } from "../errors.js";
import { previewWeekend } from "./weekend.js";
import { guestOptimizationRequest, weekendSequenceRequest, guestSequenceRequest } from "@travelfit/contracts";
import { previewHandler } from "./preview-handler.js";
import { previewValidatedGuestOptimization, previewValidatedSequence } from "./optimization.js";

export function optimizationHandler(clock?: () => string, now?: () => number) {
  return previewHandler(guestOptimizationRequest,
    (input, asOf) => previewValidatedGuestOptimization(input, asOf), clock, now);
}

// One reservation per app, no CPU queue. Yield before synchronous search so a
// pending close can cancel dispatch. The node budget bounds work after dispatch.
export function sequenceHandler(clock?:()=>string,now?:()=>number):RequestHandler {
  const run=previewHandler(guestSequenceRequest,previewValidatedSequence,clock,now,10);
  const weekend=previewHandler(weekendSequenceRequest,previewWeekend,clock,now,10);
  let busy=false;
  return async (req,res,next)=>{
    if (busy) {
      res.set("Retry-After","1");
      return fail(res,"RATE_LIMITED");
    }
    busy=true;
    try {
      await yieldTurn();
      if (!res.locals.expired()) await (res.locals.weekend ? weekend : run)(req,res,next);
    } finally {
      busy=false;
    }
  };
}
