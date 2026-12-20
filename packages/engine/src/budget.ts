import type { Fact } from "./domain/fact.js";
import { paise, type Paise } from "./domain/money.js";
import { span, type Span } from "./domain/span.js";

type Cost = Fact<Span<Paise>>;

export interface Expense {
  readonly path: string;
  readonly cost: Cost;
}

export interface BudgetInput {
  readonly capPaise: Paise;
  readonly expenses: readonly Expense[];
  /** All expected items are listed, even if some prices are unresolved. */
  readonly collectionComplete: boolean;
}

export interface BudgetFinding {
  readonly code: "COST_UNRESOLVED" | "COST_ASSUMPTION" | "INCOMPLETE_EXPENSES" | "OVER_CAP" | "COST_RANGE";
  readonly status: "conflict" | "unknown" | "advisory";
  readonly path: string;
  readonly refs: readonly string[];
  readonly evidenceKind?: Cost["kind"];
  readonly overrunPaise?: Paise;
  readonly reason: string;
  readonly action: string;
}

export interface BudgetResult {
  readonly verdict: "conflict" | "needs_confirmation" | "meets_checked";
  readonly capPaise: Paise;
  readonly knownCostPaise: Span<Paise>;
  readonly knownCostRefs: readonly string[];
  readonly knownExpenseCount: number;
  readonly costComplete: boolean;
  readonly findings: readonly BudgetFinding[];
}

export function readBounds({ path, cost }: Expense): Span<Paise> | undefined {
  if (typeof path !== "string" || !path.trim() || !Array.isArray(cost.refs)) {
    throw new TypeError("Expected an expense path and evidence references");
  }
  for (const ref of cost.refs) {
    if (typeof ref !== "string" || !ref.trim()) throw new TypeError("Invalid evidence reference");
  }

  switch (cost.kind) {
    case "verified":
    case "estimate":
    case "traveller":
      if (!Array.isArray(cost.value) || cost.value.length !== 2) {
        throw new TypeError("Expected two cost bounds");
      }
      return span(cost.value[0], cost.value[1]);
    case "unknown":
    case "expired":
    case "conflict":
    case "reported":
      if ("value" in cost) throw new TypeError("Unresolved evidence cannot carry a cost");
      return undefined;
    default:
      throw new TypeError("Invalid cost evidence kind");
  }
}

export function evaluateBudget(input: BudgetInput): BudgetResult {
  return evaluateScope(input,paise(input.capPaise));
}

// The single-day entry point still requires a cap. Multi-day ledgers can lack one.
export function evaluateScope<T extends Paise | null>(input: Omit<BudgetInput,"capPaise">, capPaise:T) {
  const { expenses, collectionComplete } = input;
  if (!Array.isArray(expenses) || typeof collectionComplete !== "boolean") {
    throw new TypeError("Expected an expense array and explicit collection completeness");
  }

  const findings: BudgetFinding[] = [];
  function record(finding: BudgetFinding): void {
    findings.push(Object.freeze({ ...finding, refs: Object.freeze([...finding.refs]) }));
  }

  // These bounds describe only the supported subtotal. A gap contributes no price.
  let min = paise(0);
  let max = paise(0);
  let knownExpenseCount = 0;
  const sources = new Set<string>();
  for (const expense of input.expenses) {
    const bounds = readBounds(expense);
    const { path, cost } = expense;
    const { kind, refs } = cost;
    if (bounds !== undefined) {
      min = paise(min + bounds[0]);
      max = paise(max + bounds[1]);
      knownExpenseCount++;
      for (const ref of refs.length ? refs : [path]) sources.add(ref);
      if (kind !== "verified") {
        record({
          code: "COST_ASSUMPTION", status: "advisory", path, refs, evidenceKind: kind,
          reason: kind === "estimate" ? "Subtotal includes an estimate" : "Subtotal includes a traveller-supplied cost",
          action: "Check the assumed cost before relying on the total",
        });
      }
    } else {
      record({
        code: "COST_UNRESOLVED", status: "unknown", path, refs, evidenceKind: kind,
        reason: `Cost excluded from subtotal (evidence: ${kind})`,
        action: "Confirm the cost or supply a supported range",
      });
    }
  }

  const listed = collectionComplete && expenses.length > 0;
  if (!listed) {
    record({
      code: "INCOMPLETE_EXPENSES", status: "unknown", path: "expenses", refs: [],
      reason: expenses.length ? "Some expenses are missing" : "No expenses supplied",
      action: "List all expected expenses, including confirmed zero costs",
    });
  }

  const knownCostRefs = Object.freeze([...sources]);
  const costComplete = listed && knownExpenseCount === expenses.length;
  let verdict: BudgetResult["verdict"] = costComplete ? "meets_checked" : "needs_confirmation";
  // All expenses are non-negative, so missing prices cannot undo an overrun.
  if (capPaise === null) {
    verdict = "needs_confirmation";
  } else if (min > capPaise) {
    verdict = "conflict";
    const overrunPaise = paise(min - capPaise);
    record({
      overrunPaise, code: "OVER_CAP", status: "conflict", path: "capPaise", refs: knownCostRefs,
      reason: `Known minimum exceeds cap by ${overrunPaise} paise`,
      action: "Review expenses or cap",
    });
  } else if (max > capPaise) {
    verdict = "needs_confirmation";
    const overrunPaise = paise(max - capPaise);
    record({
      overrunPaise, code: "COST_RANGE", status: "unknown", path: "capPaise", refs: knownCostRefs,
      reason: `Known maximum exceeds cap by ${overrunPaise} paise`,
      action: "Confirm the costs that vary or revise the budget",
    });
  }

  return Object.freeze({
    verdict, capPaise, knownCostPaise: span(min, max), knownCostRefs, knownExpenseCount, costComplete,
    findings: Object.freeze(findings),
  });
}
