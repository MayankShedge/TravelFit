import { backtrack, type NodeBudget, type TreeStats } from "./bounded.js";
import { audit, type AuditResult, type Snapshot, type Trip } from "./audit.js";
import type { Paise } from "./domain/money.js";
import { addMinutes, type EpochMinute } from "./domain/time.js";
import { VisitDateError } from "./schedule.js";
import { indexShortlist, type Journey, type Shortlist } from "./shortlist.js";

type Reference = "greedy" | "exhaustive";
export type SelectionAlgorithm = Reference | "bounded";
export interface Selection {
  readonly selected: readonly string[];
  readonly omitted: readonly string[];
  readonly trip: Trip;
  readonly audit: AuditResult;
  readonly priority: number;
  readonly upperCost: Paise;
  readonly upperReturn: EpochMinute;
  readonly ordinals: readonly number[];
}

export type Trial = { readonly selected: readonly string[] } & (
  | { readonly status: "missing"; readonly edges: readonly string[] }
  | { readonly status: "uncertain"; readonly reason: "audit" | "applicability" | "objective" }
  | { readonly status: "invalid" | "infeasible" }
  | { readonly status: "feasible"; readonly choice: Selection }
);

type Decision =
  | { readonly status: "proven_optimum" | "best_known"; readonly recommendation: Selection }
  | { readonly status: "proven_infeasible" | "greedy_miss" | "none_found"; readonly recommendation: null };

export type OptimizationResult = Decision & {
  readonly version: "ordered-1";
  readonly objective: "max_priority_min_upper_cost_earliest_upper_return_original_order";
  readonly mandatory: readonly string[];
  readonly trials: readonly Trial[];
  readonly search: Readonly<Record<Trial["status"] | "theoretical" | "generated" | "constructed" | "audits", number>
    & { complete: boolean; evidenceLimited: boolean }>;
} & (
  | { readonly algorithm: Reference }
  | { readonly algorithm: "bounded"; readonly tree: TreeStats }
);

type Rank = Pick<Selection,"priority"|"upperCost"|"upperReturn"|"ordinals">;
export function better(a: Rank, b: Rank) {
  if (a.priority !== b.priority) return a.priority > b.priority;
  if (a.upperCost !== b.upperCost) return a.upperCost < b.upperCost;
  if (a.upperReturn !== b.upperReturn) return a.upperReturn < b.upperReturn;
  for (let i=0; i<Math.min(a.ordinals.length,b.ordinals.length); i++) {
    if (a.ordinals[i] !== b.ordinals[i]) return a.ordinals[i]! < b.ordinals[i]!;
  }
  return a.ordinals.length < b.ordinals.length;
}

// Check the actual projected departure interval, including the retained visit's break.
// An uncovered departure invalidates conclusions drawn from that leg, even a conflict.
function applicable(edge: Journey, i: number, trip: Trip, result: AuditResult) {
  const [lo,hi] = edge.departures;
  if (!i) return lo <= trip.depart && trip.depart <= hi;
  const end = result.schedule.stops[i-1]!.completion;
  const pause = trip.stops[i-1]!.breakAfter;
  return end !== null && lo <= addMinutes(end[0],pause) && addMinutes(end[1],pause) <= hi;
}

export function evaluate(input: Shortlist, snapshot: Snapshot, edges: ReadonlyMap<string,Journey>,
  ordinals: readonly number[]): Trial {
  const rows = ordinals.map(i => input.visits[i]!);
  const selected = Object.freeze(rows.map(row => row.key));
  const path = [input.origin,...selected,input.destination];
  const route: Journey[] = [], missing: string[] = [];
  for (let i=1; i<path.length; i++) {
    const pair = path[i-1] + ">" + path[i];
    const edge = edges.get(pair);
    if (edge) route.push(edge);
    else missing.push(pair);
  }
  if (missing.length) return { selected, status:"missing", edges:Object.freeze(missing) };

  const trip: Trip = Object.freeze({
    depart:input.depart, deadline:input.deadline, cap:input.cap,
    ...(input.extras !== undefined && { extras:input.extras }),
    stops:Object.freeze(rows.map(row => row.visit)),
    legs:Object.freeze(route.map(edge => edge.leg)),
  });
  let result: AuditResult;
  try {
    result = audit(trip,snapshot);
  } catch (error) {
    if (error instanceof VisitDateError) return { selected, status:"invalid" };
    throw error;
  }
  if (!route.every((edge,i) => applicable(edge,i,trip,result))) {
    return { selected, status:"uncertain", reason:"applicability" };
  }
  if (result.verdict === "conflict") return { selected, status:"infeasible" };
  if (result.verdict !== "meets_checked") return { selected, status:"uncertain", reason:"audit" };
  if (!result.costComplete || !result.returnAt) return { selected, status:"uncertain", reason:"objective" };

  const retained = new Set(selected);
  const choice: Selection = Object.freeze({
    selected, ordinals:Object.freeze(ordinals),
    omitted:Object.freeze(input.visits.filter(v => !retained.has(v.key)).map(v => v.key)),
    trip, audit:result, priority:rows.reduce((sum,row) => sum + (row.priority ?? 0),0),
    upperCost:result.knownCostPaise[1], upperReturn:result.returnAt[1],
  });
  return { selected, status:"feasible", choice };
}

export function optimize(input: Shortlist, snapshot: Snapshot, algorithm: Reference):
  Extract<OptimizationResult, {algorithm: Reference}>;
export function optimize(input: Shortlist, snapshot: Snapshot, algorithm: "bounded", budget: NodeBudget):
  Extract<OptimizationResult, {algorithm: "bounded"}>;
export function optimize(input: Shortlist, snapshot: Snapshot, algorithm: SelectionAlgorithm,
  budget?: NodeBudget): OptimizationResult {
  const { mandatory, optional, edges } = indexShortlist(input,snapshot);
  const theoretical = 2 ** optional.length;
  const trials: Trial[] = [];
  const counts = { missing:0, invalid:0, infeasible:0, uncertain:0, feasible:0 };
  let best: Selection | null = null;
  let improvements = 0;

  // Bit positions refer to optional occurrences in input order, never priority order.
  function attempt(mask: number) {
    const ordinals: number[] = [];
    let bit = 0;
    for (const [i,row] of input.visits.entries()) {
      if (row.kind !== "optional") ordinals.push(i);
      else {
        if (mask & (1 << bit)) ordinals.push(i);
        bit++;
      }
    }
    const trial = evaluate(input,snapshot,edges,ordinals);
    trials.push(Object.freeze(trial));
    counts[trial.status]++;
    if (trial.status !== "feasible") return false;
    if (!best || better(trial.choice,best)) {
      best = trial.choice;
      improvements++;
    }
    return true;
  }

  const priorityOrder = () => optional.map((i,bit) => ({ bit, priority:input.visits[i]!.priority! }))
    .sort((a,b) => b.priority-a.priority || a.bit-b.bit);

  let strategy: {algorithm:Reference} | {algorithm:"bounded"; tree:TreeStats};
  if (algorithm === "bounded") {
    if (!budget) throw new TypeError("Bounded search requires a node budget");
    const stats = backtrack(priorityOrder(),budget,attempt,() => best?.priority);
    strategy = { algorithm, tree:Object.freeze({ ...stats, improvements }) };
  } else if (algorithm === "exhaustive") {
    for (let mask=0; mask<theoretical; mask++) attempt(mask);
    strategy = { algorithm };
  } else if (algorithm === "greedy") {
    let retained = 0;
    attempt(retained);
    // Keep trying individual additions even if the mandatory route was blocked.
    for (const {bit} of priorityOrder()) {
      const next = retained | (1 << bit);
      if (attempt(next)) retained = next;
    }
    strategy = { algorithm };
  } else throw new TypeError("Unknown selection algorithm");

  const generated = trials.length, constructed = generated-counts.missing;
  const complete = strategy.algorithm === "bounded" ? !strategy.tree.exhausted : generated === theoretical;
  const evidenceLimited = counts.missing + counts.uncertain > 0;
  const proof = algorithm !== "greedy" && complete && !evidenceLimited && !counts.invalid;
  const decision: Decision = best
    ? { status:proof ? "proven_optimum" : "best_known", recommendation:best }
    : { status:proof ? "proven_infeasible" : algorithm === "greedy" ? "greedy_miss" : "none_found",
        recommendation:null };
  return Object.freeze({
    ...decision, ...strategy, version:"ordered-1", mandatory:Object.freeze(mandatory),
    objective:"max_priority_min_upper_cost_earliest_upper_return_original_order",
    trials:Object.freeze(trials),
    search:Object.freeze({ ...counts, theoretical, generated, constructed, audits:constructed, complete, evidenceLimited }),
  });
}
