import type { Snapshot } from "./audit.js";
import type { NodeBudget } from "./bounded.js";
import { better, type Selection, type Trial } from "./optimize.js";
import { prepareSequence, type SlotPermission } from "./sequence.js";
import { MAX_OCCURRENCES, type Shortlist } from "./shortlist.js";

// Full prefix tree including the root: T(0)=1, T(n)=1+n*T(n-1).
let maxNodes = 1;
for (let n=1;n<=MAX_OCCURRENCES;n++) maxNodes=1+n*maxNodes;

export type BoundedSequenceResult = {
  readonly missingEdges: readonly string[];
  readonly applicabilityUncertain: number;
  readonly search: Readonly<NodeBudget & Record<Trial["status"],number> & {
    eligible: number; visited: number; prunedBranches: number; evaluated: number;
    audits: number; unvisited: number; complete: boolean; evidenceLimited: boolean;
  }>;
} & (
  | { readonly status: "proven_optimum" | "best_known"; readonly recommendation: Selection }
  | { readonly status: "proven_infeasible" | "none_found"; readonly recommendation: null }
);

export function boundedSequence(input: Shortlist, snapshot: Snapshot,
  permissions: readonly SlotPermission[], budget: NodeBudget): BoundedSequenceResult {
  const limit=budget?.nodeLimit;
  if (!Number.isInteger(limit) || limit<1 || limit>maxNodes || Array.isArray(budget) ||
      Object.keys(budget).some(k=>k!=="nodeLimit")) {
    throw new RangeError(`Expected a sequencing node limit from 1 to ${maxNodes}`);
  }
  const {n,mandatory,allowed,attempt}=prepareSequence(input,snapshot,permissions,MAX_OCCURRENCES);
  const candidates=mandatory.map(slot=>mandatory.map((_,i)=>i).filter(i=>allowed[i]!.has(slot)));

  const outcomes={missing:0,invalid:0,uncertain:0,infeasible:0,feasible:0};
  const missingEdges=new Set<string>();
  let applicabilityUncertain=0;
  const winner:{best:Selection|null}={best:null};
  const {eligible,visited,prunedBranches,evaluated}=walkSlots(candidates,limit,order=>{
    const trial=attempt(order);
    if (trial.status==="missing") for (const pair of trial.edges) missingEdges.add(pair);
    if (trial.status==="uncertain" && trial.reason==="applicability") applicabilityUncertain++;
    outcomes[trial.status]++;
    if (trial.status==="feasible" && (!winner.best || better(trial.choice,winner.best))) winner.best=trial.choice;
  });
  const {best}=winner;
  const complete=evaluated===eligible;
  const evidenceLimited=outcomes.missing+outcomes.uncertain>0;
  const proof=complete && !evidenceLimited && !outcomes.invalid;
  const search=Object.freeze({...outcomes,nodeLimit:limit,eligible,visited,prunedBranches,evaluated,
    audits:evaluated-outcomes.missing,unvisited:eligible-evaluated,complete,evidenceLimited});
  const summary={search,missingEdges:Object.freeze([...missingEdges]),applicabilityUncertain};
  if (best) return Object.freeze({...summary,status:proof?"proven_optimum":"best_known",recommendation:best});
  return Object.freeze({...summary,status:proof?"proven_infeasible":"none_found",recommendation:null});
}

// Shared bounded traversal. The callback must copy the working order if retained.
export function walkSlots(candidates:readonly number[][], limit:number, evaluate:(order:readonly number[])=>void) {
  const n=candidates.length;
  // Slot depth equals the number of set bits. Only permission feasibility is
  // independent of prefix order. Never cache route evidence or audits by mask.
  const counts=new Map<number,number>();
  function completions(mask:number,slot:number):number {
    if (slot===n) return 1;
    const cached=counts.get(mask);
    if (cached!==undefined) return cached;
    let total=0;
    for (const i of candidates[slot]!) {
      if (!(mask & (1<<i))) total+=completions(mask | (1<<i),slot+1);
    }
    counts.set(mask,total);
    return total;
  }

  const eligible=completions(0,0);
  const order:number[]=[];
  let visited=0, prunedBranches=0, evaluated=0;
  function visit(mask:number) {
    visited++;
    const slot=order.length;
    if (!completions(mask,slot)) {
      prunedBranches++;
      return;
    }
    if (slot===n) {
      evaluate(order);
      evaluated++;
      return;
    }
    for (const i of candidates[slot]!) {
      if (visited===limit) break;
      if (mask & (1<<i)) continue;
      order.push(i);
      visit(mask | (1<<i));
      order.pop();
    }
  }
  visit(0);
  return {eligible,visited,prunedBranches,evaluated};
}
