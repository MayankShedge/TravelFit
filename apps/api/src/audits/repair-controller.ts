import { guestRepairRequest } from "@travelfit/contracts";
import { previewHandler } from "./preview-handler.js";
import { previewValidatedGuestRepair } from "./repair.js";

export function repairHandler(clock?: () => string, now?: () => number) {
  return previewHandler(guestRepairRequest, (input, asOf) => previewValidatedGuestRepair(input, asOf), clock, now);
}
