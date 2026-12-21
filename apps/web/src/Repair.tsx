import { uncovered } from "./optimizationState";
import { useLayoutEffect, useRef, useState } from "react";
import type { GuestRepairResponse } from "@travelfit/contracts";
import type { EditorState } from "./editorState";
import { ApiFailure, type createClient } from "./client";
import { applyChange, current, eligible, submission, type Permissions, type Ticket } from "./repairState";
import { clock, explain, labels, target, type Finding } from "./presentation";
import { Button } from "./ui";
import "./repair.css";

type Props = Pick<EditorState, "draft" | "revision"> & {
  api: ReturnType<typeof createClient>;
  audit: Extract<EditorState["audit"], {mode:"guest"}>;
  accept: (next: EditorState["draft"]) => void;
};

type State = { phase:"idle" | "pending" } | { phase:"error"; message:string } |
  { phase:"ready"; ticket:Ticket; result:GuestRepairResponse };

const outcomes = {
  meets_checked: "All checks pass under your assumptions",
  partial_conflict: "Partial repair · Conflicts remain",
  partial_unknown: "Partial repair · Confirmation needed",
  no_target: "No supported scheduling conflict found.",
  locked: "The affected visits are locked. Choose a delay to allow a change.",
  exhausted: "No safe single-visit delay found within your limits. Other edits may still help.",
};

function failure(error: unknown) {
  if (error instanceof ApiFailure) {
    if (error.kind === "network") return "Check your connection and try again.";
    if (error.kind === "invalid") return "We couldn’t verify this suggestion. Check your trip again.";
    if (error.status === 422) return "Review your visit times and delay limits, then check the trip again.";
    if (error.status === 429) return "Too many requests. " + (error.retryAfter && /^\d+$/.test(error.retryAfter)
      ? "Wait " + error.retryAfter + " seconds before trying again." : "Please try again later.");
    if (error.status === 503 || error.kind === "timeout") return "Suggestions are temporarily unavailable. Try again later.";
  }
  return "Couldn’t check for a safe delay. Your draft is unchanged. Try again later.";
}

export function Repair({ api, audit, draft, revision, accept }: Props) {
  const [permissions, setPermissions] = useState<Permissions>({});
  const [state, setState] = useState<State>({phase:"idle"});
  const token = useRef(0);
  const active = useRef<AbortController | null>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  // The parent mounts this panel only for the visible, current guest audit.
  function invalidate() {
    token.current++;
    active.current?.abort();
    active.current = null;
  }
  useLayoutEffect(() => invalidate, []);
  useLayoutEffect(() => {
    if (state.phase === "ready" || state.phase === "error") feedback.current?.focus();
  }, [state.phase]);

  const { request, result } = audit;
  const targets = request.stops.flatMap((stop,i) => {
    const issues = eligible(result,i);
    return issues.length ? [{stop,i,issues}] : [];
  });
  if (!targets.length) return <p className="hint">No confirmed arrival, overlap or opening-time conflict to repair by delaying a visit.</p>;
  const allowed = targets.some(({stop}) => permissions[stop.id]);
  function dismiss() {
    invalidate();
    setState({phase:"idle"});
    requestAnimationFrame(() => trigger.current?.focus());
  }

  async function suggest() {
    if (active.current || !allowed) return;
    const input = submission(request,permissions);
    const ticket = Object.freeze({revision,token:++token.current,body:JSON.stringify(input)});
    const controller = new AbortController();
    active.current = controller;
    setState({phase:"pending"});
    try {
      const {data} = await api.repair(input,controller.signal);
      if (current(ticket,token.current,revision,draft,permissions)) setState({phase:"ready",ticket,result:data});
    } catch (error) {
      if (token.current === ticket.token) setState({phase:"error",message:failure(error)});
    } finally {
      if (active.current === controller) active.current = null;
    }
  }

  function apply() {
    if (state.phase !== "ready") return;
    const next = applyChange(state.ticket,token.current,revision,draft,permissions,state.result);
    invalidate();
    if (!next) return setState({phase:"error",message:"This suggestion is out of date. Request a new one."});
    accept(next);
  }

  // Repair checks scheduling only. Retained departure windows remain binding after a delay.
  const gaps = draft.checkWindows && state.phase==="ready" && state.result.proposal
    ? uncovered(draft,request,state.result.proposal.candidate) : [];

  return <section className="report-block repair" aria-label="Schedule repair">
    <h3>Adjust a visit</h3>
    <p>Choose how late each visit can start. We’ll suggest at most one change. Your trip stays unchanged until you accept.</p>
    {targets.map(({stop,i,issues}) => <div key={stop.id} className="allowance">
      <div><strong>Visit {i+1} · {stop.name}</strong>
        {issues.map(f => <p key={f.code}>{labels[f.code]} · {explain(f)}</p>)}
      </div>
      <label>Maximum delay
        <select aria-label={"Maximum delay for visit " + (i+1)} value={permissions[stop.id] ?? 0}
          onChange={event => {
            invalidate();
            setState({phase:"idle"});
            setPermissions({...permissions,[stop.id]:Number(event.target.value)});
          }}>
          <option value={0}>Locked · 0 min</option>
          {Array.from({length:30},(_,n) => <option key={n} value={n+1}>Up to {n+1} min</option>)}
        </select>
      </label>
    </div>)}
    {!allowed && <p className="hint">Visits are locked. Allow a delay above to request a suggestion.</p>}
    {state.phase !== "ready" && <div className="actions">
      <button className="button" type="button" ref={trigger} disabled={!allowed || state.phase === "pending"}
        onClick={suggest}>Suggest repair</button>
      {state.phase === "pending" && <><span role="status">Checking permitted delays…</span>
        <button className="outline-action" type="button" onClick={dismiss}>Cancel search</button></>}
    </div>}
    {state.phase === "error" && <div ref={feedback} tabIndex={-1} role="alert">{state.message}</div>}
    {state.phase === "ready" && <div className="suggestion" ref={feedback} tabIndex={-1}>
      <h3 role="status">{gaps.length ? "Delay needs journey confirmation" : outcomes[state.result.outcome]}</h3>
      {gaps.length>0 && <p className="uncertain">This delay cannot be confirmed for journey {gaps.join(", ")}.
        Accepting changes the start only. Reconfirm departure windows in Journeys & expenses before relying on this schedule.</p>}
      <Preview request={request} result={state.result} permissions={permissions} />
      <div className="actions">
        {state.result.proposal && <Button onClick={apply}>Accept suggestion</Button>}
        <button className="outline-action" type="button" onClick={dismiss}>Dismiss</button>
      </div>
    </div>}
  </section>;
}

function Preview({request,result,permissions}: {
  request:Props["audit"]["request"]; result:GuestRepairResponse; permissions:Permissions;
}) {
  const {proposal:p,search} = result;
  const index = request.stops.findIndex(s => s.id === p?.change.id);
  const remaining = p?.candidate.findings ?? [];
  function group(title:string, items:Finding[], resolved = false) {
    return items.length > 0 && <div className="repair-group"><h4>{title}</h4>
      {items.map((f,i) => <p key={i}>{target(f.path,request.stops.length,request).label} · {resolved ? labels[f.code] ?? f.reason : explain(f)}</p>)}
    </div>;
  }
  return <>
    {p && <>
      <p>Preview · Visit {index+1} · {request.stops[index]?.name} · IST</p>
      <div className="metrics">
        <div>Original start<strong>{clock(p.change.from,request.date)}</strong></div>
        <div>Proposed start<strong>{clock(p.change.to,request.date)}</strong></div>
      </div>
      <p>Delay of {p.change.delayMinutes} min · You allowed up to {permissions[p.change.id]} min.</p>
      <p>Targeted conflict · {p.targets.map(f => labels[f.code]).join(", ")}</p>
      {group("Resolved by this change",result.original.findings.filter(f =>
        p.resolved.some(r => r.code === f.code && r.path === f.path)),true)}
      {group("Remaining conflicts",remaining.filter(f => f.status === "conflict"))}
      {group("Still unknown",remaining.filter(f => f.status === "unknown"))}
      <p className="hint">Based on your assumptions. Accept to update just this start and check the trip again.</p>
    </>}
    <details><summary>Search details</summary>
      <p>{search.audited} delays checked · {search.accepted} acceptable · {search.eligibleVisits} eligible visits.
        Search limit {search.bounds.candidateAudits} checks, up to {search.bounds.delayMinutes} minutes per visit.</p>
    </details>
  </>;
}
