import type { AuditRequest, AuditResponse, GuestAuditRequest, GuestAuditResponse } from "@travelfit/contracts";
import type { ApiFailure } from "./client";
import type { Draft } from "./draft";

type Audit =
  | { phase: "idle" | "edited" }
  | { phase: "pending"; token: number }
  | { phase: "success"; mode: "guest"; illustrative: boolean; result: GuestAuditResponse; request: GuestAuditRequest }
  | { phase: "success"; mode: "catalogue"; result: AuditResponse; request: AuditRequest }
  | { phase: "failed"; error: ApiFailure };

export type EditorState = { draft: Draft; revision: number; checked: boolean; audit: Audit };
type Action =
  | { type: "edit"; draft: Draft }
  | { type: "optimized"; revision: number; draft: Draft; audit: Extract<Audit,{mode:"guest"}> }
  | { type: "validate" }
  | { type: "submit"; token: number }
  | { type: "cancel" }
  | { type: "finish"; revision: number; token: number;
      audit: Extract<Audit, { phase: "success" | "failed" }> };

export function start(draft: Draft): EditorState {
  return { draft, revision: 0, checked: false, audit: { phase: "idle" } };
}

export function editorReducer(state: EditorState, action: Action): EditorState {
  switch (action.type) {
    case "edit":
      return { ...state, draft: action.draft, revision: state.revision + 1,
        audit: { phase: state.audit.phase === "idle" ? "idle" : "edited" } };
    case "optimized":
      if (state.revision !== action.revision || state.audit.phase !== "success" || state.audit.mode !== "guest") return state;
      return { draft: action.draft, revision: state.revision+1, checked:false, audit:action.audit };
    case "validate":
      return { ...state, checked: true };
    case "cancel":
      return { ...state, audit: { phase: "idle" } };
    case "submit":
      if (state.audit.phase === "pending") return state;
      return { ...state, checked: false, audit: { phase: "pending", token: action.token } };
    case "finish":
      if (action.revision !== state.revision || state.audit.phase !== "pending" ||
          state.audit.token !== action.token) return state;
      return { ...state, audit: action.audit };
  }
}
