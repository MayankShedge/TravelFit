import { MAX_OCCURRENCES } from "./shortlist.js";

// At least one mandatory occurrence leaves at most n-1 binary decisions.
const MAX_NODES = 2 ** MAX_OCCURRENCES - 1;

export interface NodeBudget {
  readonly nodeLimit: number;
}

export interface TreeStats extends NodeBudget {
  readonly theoreticalNodes: number;
  readonly visited: number;
  readonly internal: number;
  readonly leaves: number;
  readonly prunedRoots: number;
  readonly prunedSubsets: number;
  readonly unvisitedSubsets: number;
  readonly exhausted: boolean;
  readonly improvements: number;
}

// Bit positions always refer to original optional order. Only traversal is priority sorted.
export function backtrack(order: readonly { bit: number; priority: number }[], budget: NodeBudget,
  attempt: (mask: number) => void, incumbent: () => number | undefined): Omit<TreeStats,"improvements"> {
  const limit = budget?.nodeLimit;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_NODES ||
      Array.isArray(budget) || Object.keys(budget).some(key => key !== "nodeLimit")) {
    throw new RangeError(`Expected a node limit from 1 to ${MAX_NODES}`);
  }
  let visited = 0, internal = 0, leaves = 0, prunedRoots = 0, prunedSubsets = 0;
  const theoretical = 2 ** order.length;

  function visit(depth: number, mask: number, retained: number, remaining: number): void {
    if (visited === limit) return;
    visited++;
    const best = incumbent();
    // Including every remaining positive priority is an optimistic ceiling.
    // Equality still permits a better cost, return time or ordinal sequence.
    if (best !== undefined && retained + remaining < best) {
      prunedRoots++;
      prunedSubsets += 2 ** (order.length - depth);
      return;
    }
    const next = order[depth];
    if (!next) {
      leaves++;
      attempt(mask);
      return;
    }
    internal++;
    const rest = remaining - next.priority;
    visit(depth+1, mask | (1 << next.bit), retained + next.priority, rest);
    if (visited < limit) visit(depth+1, mask, retained, rest);
  }

  visit(0,0,0,order.reduce((total,item) => total + item.priority,0));
  // Only entered roots can certify pruning. All other omitted leaves remain unsearched.
  const unvisitedSubsets = theoretical - leaves - prunedSubsets;
  return { nodeLimit:limit, theoreticalNodes:2*theoretical-1, visited, internal, leaves,
    prunedRoots, prunedSubsets, unvisitedSubsets, exhausted:unvisitedSubsets > 0 };
}
