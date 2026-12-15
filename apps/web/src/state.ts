import type { CatalogueResponse } from "@travelfit/contracts";
import type { ApiFailure } from "./client";

type Result =
  | { phase: "loading" }
  | { phase: "empty" | "populated"; catalogue: CatalogueResponse }
  | { phase: "failed"; error: ApiFailure };

export type State = { generation: number; synthetic: boolean } & Result;
export const initial: State = { phase: "loading", generation: 0, synthetic: false };

type Action = { type: "refresh" }
  | { type: "received"; generation: number; catalogue: CatalogueResponse }
  | { type: "failed"; generation: number; error: ApiFailure };

export function reducer(state: State, action: Action): State {
  if (action.type === "refresh") {
    return { phase: "loading", generation: state.generation + 1, synthetic: state.synthetic };
  }
  if (action.generation !== state.generation || state.phase !== "loading") return state;
  const generation = state.generation;
  if (action.type === "failed") {
    return { phase: "failed", generation, synthetic: state.synthetic, error: action.error };
  }
  const { catalogue } = action;
  return { phase: catalogue.items.length ? "populated" : "empty", generation, catalogue,
    synthetic: catalogue.dataset === "synthetic" };
}
