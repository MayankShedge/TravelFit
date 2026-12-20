import { multiDayAuditResponse, type MultiDayItinerary } from "@travelfit/contracts";
import { auditMultiDay } from "../../../../packages/engine/src/index.js";

// The controller has parsed and frozen the itinerary. Only public projections
// leave this boundary. A quoted fare can survive loss of window applicability.
export function auditGuestMultiDay(input: MultiDayItinerary) {
  const { version, verdict, findings, schedule, budget } = auditMultiDay(input);
  function scope(row: typeof budget.cumulative) {
    const { date, verdict, capPaise, knownCostPaise, knownExpenseCount, costComplete, unassigned } = row;
    return { date, verdict, capPaise, knownCostPaise, knownExpenseCount, costComplete, unassigned };
  }
  return multiDayAuditResponse.parse({
    version, inputVersion: input.version, zone: input.zone, verdict, findings, overnights: input.overnights,
    schedule: { ...schedule, unit: "epoch-minute" },
    budget: {
      daily: budget.daily.map(scope), cumulative: scope(budget.cumulative),
      charges: budget.charges.map(({ path, date, possibleDates, quotedPaise, cost }) => ({
        path, date, possibleDates, quotedPaise, supportedPaise: cost.kind === "traveller" ? cost.value : null,
      })),
    },
  });
}
