import type { Snapshot } from "./audit.js";
import { better, evaluate, type Selection, type Trial } from "./optimize.js";
import { indexShortlist, type Shortlist } from "./shortlist.js";

// A slot is named by its original occupant, never by the shared catalogue ID.
export type SlotPermission = readonly [occurrence: string, targetSlot: string];

export type SequenceResult = {
  readonly trials: readonly Trial[];
  readonly evidenceLimited: boolean;
} & (
  | { readonly status: "feasible"; readonly recommendation: Selection }
  | { readonly status: "none_found" | "proven_infeasible"; readonly recommendation: null }
);

// Small exhaustive reference for comparing future search results. No optional selection.
export function sequence(input: Shortlist, snapshot: Snapshot,
  permissions: readonly SlotPermission[] = []): SequenceResult {
  const {mandatory,optional,edges} = indexShortlist(input,snapshot);
  const n = input.visits.length;
  if (optional.length || n>4) throw new RangeError("Sequencing requires 1–4 mandatory occurrences");
  if (!Array.isArray(permissions) || permissions.length>n*(n-1)) throw new RangeError("Invalid slot permissions");
  const allowed = mandatory.map(key=>new Set([key]));
  for (const pair of permissions) {
    if (!Array.isArray(pair) || pair.length!==2) throw new TypeError("Expected occurrence and target slot");
    const [key,slot] = pair;
    const targets = allowed[mandatory.indexOf(key)];
    if (!targets || !mandatory.includes(slot) || targets.has(slot)) throw new TypeError("Invalid or duplicate slot permission");
    targets.add(slot);
  }

  const trials: Trial[] = [];
  const order: number[] = [];
  function enumerate() {
    const slot = order.length;
    if (slot===n) {
      // Keep the original ordinal space for ties. Only planned starts belong to slots.
      const visits = input.visits.slice();
      order.forEach((ordinal,i)=>{
        const row = input.visits[ordinal]!;
        visits[ordinal] = {...row,visit:{...row.visit,start:input.visits[i]!.visit.start}};
      });
      trials.push(Object.freeze(evaluate({...input,visits},snapshot,edges,order.slice())));
      return;
    }
    for (let i=0;i<n;i++) {
      if (order.includes(i) || !allowed[i]!.has(mandatory[slot]!)) continue;
      order.push(i);
      enumerate();
      order.pop();
    }
  }
  enumerate();

  let best: Selection | null = null;
  for (const trial of trials) {
    if (trial.status==="feasible" && (!best || better(trial.choice,best))) best=trial.choice;
  }
  const summary = {
    trials:Object.freeze(trials),
    evidenceLimited:trials.some(t=>t.status==="missing" || t.status==="uncertain"),
  };
  if (best) return Object.freeze({...summary,status:"feasible",recommendation:best});
  const status = trials.every(t=>t.status==="infeasible") ? "proven_infeasible" : "none_found";
  return Object.freeze({...summary,status,recommendation:null});
}
