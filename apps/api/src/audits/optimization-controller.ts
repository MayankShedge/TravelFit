import { guestOptimizationRequest } from "@travelfit/contracts";
import { previewHandler } from "./preview-handler.js";
import { previewValidatedGuestOptimization } from "./optimization.js";

export function optimizationHandler(clock?: () => string, now?: () => number) {
  return previewHandler(guestOptimizationRequest,
    (input, asOf) => previewValidatedGuestOptimization(input, asOf), clock, now);
}
