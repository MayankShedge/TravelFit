import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type FormEvent } from "react";
import type { CatalogueResponse, GuestAuditResponse } from "@travelfit/contracts";
import { ApiFailure, type createClient } from "./client";
import { add, blank, demo, guestExample, move, route, type Draft } from "./draft";
import { editorReducer, start } from "./editorState";
import { EstimateFields, Field, VisitFields } from "./Fields";
import { bounds, clock, explain, money, target, verdicts } from "./presentation";
import { Button } from "./ui";
import { Report } from "./Report";
import { validate } from "./validate";
import "./editor.css";

function problem(error: ApiFailure) {
  if (error.kind === "network") return "Check your connection and try again.";
  if (error.kind === "timeout") return "The check timed out. Try again when ready.";
  if (error.kind === "invalid") return "The response could not be verified. Please check your trip again.";
  if (error.detail?.code === "AUDIT_BUSY") return "All checks are busy. Try again in a moment.";
  if (error.detail?.code === "REQUEST_TIMEOUT") return "The service took too long. Try again when ready.";
  if (error.status === 409) return "This catalogue version is unavailable. Refresh and review your selections.";
  if (error.status === 422) return "Check that each attraction is available and each visit finishes on the travel date.";
  if (error.status === 429) return "Too many checks. Please wait before trying again.";
  if (error.status === 503) return "The audit service is temporarily unavailable. Please try again later.";
  return "We couldn’t confirm the result. Please try again.";
}

type Props = {
  api: ReturnType<typeof createClient>;
  initial: CatalogueResponse | null;
  visible: boolean;
  latest?: CatalogueResponse | undefined;
  refresh?: () => void;
};

export function Editor({ api, initial, latest, refresh, visible }: Props) {
  const [{ draft, revision, audit, checked }, dispatch] = useReducer(editorReducer, initial, data => start(blank(data)));
  const active = useRef<AbortController | null>(null);
  const serial = useRef(0);
  const form = useRef<HTMLFormElement>(null);
  const { visits, journeys, release } = draft;
  const errors = checked ? validate(draft).errors : {};
  const changed = release && latest && (latest.version !== release.version || latest.dataset !== release.dataset);
  const example = useMemo(() => !release ? guestExample() : latest && !changed ? demo(release) : undefined,
    [release, latest, changed]);
  const [confirmDemo, setConfirmDemo] = useState(false);
  const feedback = useRef<HTMLDivElement>(null);
  const versionNotice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (audit.phase === "success" || audit.phase === "failed") {
      feedback.current?.focus({ preventScroll: true });
      feedback.current?.scrollIntoView({ block: "start" });
    }
  }, [audit.phase]);
  useEffect(() => {
    if (changed) versionNotice.current?.focus();
  }, [changed]);
  useEffect(() => () => active.current?.abort(), []);

  useLayoutEffect(() => {
    if (!visible && active.current) {
      cancel();
      dispatch({ type: "cancel" });
    }
  }, [visible]);

  if (!visible) return null;

  function cancel() {
    active.current?.abort();
    active.current = null;
  }
  function edit(next: Draft) {
    cancel();
    setConfirmDemo(false);
    dispatch({ type: "edit", draft: next });
  }
  function focusVisit(index: number) {
    requestAnimationFrame(() => {
      const visit = form.current?.querySelectorAll(".visit")[index];
      if (visit) visit.querySelector<HTMLElement>("input, select")?.focus();
      else form.current?.querySelector<HTMLButtonElement>("#add-visit")?.focus();
    });
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (active.current) return;
    const { request } = validate(draft);
    if (!request) {
      dispatch({ type: "validate" });
      requestAnimationFrame(() => {
        const first = form.current?.querySelector<HTMLElement>('[aria-invalid="true"], #route-error');
        const section = first?.closest("details");
        if (section) section.open = true;
        first?.focus();
      });
      return;
    }
    const token = ++serial.current;
    const controller = new AbortController();
    active.current = controller;
    dispatch({ type: "submit", token });
    try {
      if ("mode" in request) {
        const { data } = await api.guest(request, controller.signal);
        if (!controller.signal.aborted) dispatch({ type: "finish", token, revision,
          audit: { phase: "success", mode: "guest", request, result: data } });
      } else {
        const { data } = await api.audit(request, controller.signal);
        if (data.dataset !== release?.dataset || data.date !== request.date) throw new ApiFailure("invalid");
        if (!controller.signal.aborted) dispatch({ type: "finish", token, revision,
          audit: { phase: "success", mode: "catalogue", request, result: data } });
      }
    } catch (cause) {
      const error = cause instanceof ApiFailure ? cause : new ApiFailure("invalid");
      if (!controller.signal.aborted) dispatch({ type: "finish", token, revision, audit: { phase: "failed", error } });
    } finally {
      if (active.current === controller) active.current = null;
    }
  }

  const names = visits.map((v, i) => {
    const name = v.guest?.name.trim() || release?.items.find(item => item.id === v.id)?.name;
    return name ? (i + 1) + ". " + name : "Visit " + (i + 1);
  });
  return <form ref={form} id="itinerary" className="wrap editor" autoComplete="off" noValidate onSubmit={submit}>
    <div className="row-title">
      <h2>Your itinerary</h2>
      {example && <button type="button" className="outline-action"
        onClick={() => revision === 0 ? edit(example) : setConfirmDemo(true)}>{release ? "Load four-stop demo" : "Load illustrative example"}</button>}
    </div>
    {confirmDemo && example && <div className="feedback">
      <p>Replace your current entries with the four-stop example?</p>
      <div className="actions">
        <Button onClick={() => edit(example)}>Replace draft</Button>
        <button type="button" className="outline-action" onClick={() => setConfirmDemo(false)}>Keep my entries</button>
      </div>
    </div>}
    {release ? <p className="hint">One day · India time (IST) · Catalogue {release.version} · <a href="#catalogue">Browse places</a></p>
      : <p className="hint">One day · India time (IST) · Your estimates only. No catalogue check.</p>}
    {draft.illustrative && <p className="example-note">Illustrative trip · The example places, times and costs are fictional. Edit any assumption before checking.</p>}
    {changed && release && latest && <div ref={versionNotice} tabIndex={-1} className="feedback" role="alert">
      {latest.version && latest.items.length && latest.dataset === release.dataset ? <>
        <p>Catalogue {latest.version} is available. Switching keeps matching places. Review each entrance and
          choose replacements for unavailable places. Changed journeys reset to unknown.</p>
        <Button onClick={() => edit(route(draft, visits, latest))}>Use version {latest.version}</Button>
      </> : <p>No compatible release available. Your draft still uses {release.version}.</p>}
    </div>}
    <section className="panel">
      <h3>Trip details</h3>
      <p className="hint">{release ? "Enter your trip details, then add visits from the catalogue. Choose Unknown for estimates you don’t have. Reloading clears this draft." : "All four fields are required. Use Unknown for any costs or times you can’t confirm below."}</p>
      <div className="trip-fields">
        <Field field="date" label="Travel date" type="date" value={draft.date} onChange={date => edit({ ...draft, date })} error={errors.date} />
        <Field field="depart" label="Departure" type="time" value={draft.depart} onChange={depart => edit({ ...draft, depart })} error={errors.depart} />
        <Field field="deadline" label="Return by" type="time" value={draft.deadline} onChange={deadline => edit({ ...draft, deadline })} error={errors.deadline} />
        <Field field="budget" label="Budget" unit="₹" value={draft.budget} onChange={budget => edit({ ...draft, budget })} error={errors.budget} />
      </div>
    </section>

    <div className="row-title"><h2>Visits</h2><span className="hint">{visits.length} of 10</span></div>
    <p className="hint">{release ? "Recorded details still need verification. Changing a route resets affected journeys to unknown." : "Enter each place and planned start. Renaming a place resets travel times and fares to and from it."}</p>
    {!visits.length && <p className="empty-route">Add your first visit to start building the route.</p>}
    {visits.map((visit, i) => <VisitFields key={visit.key} draft={draft} visit={visit} index={i} errors={errors}
      change={patch => edit(route(draft, visits.with(i, { ...visit, ...patch })))}
      shift={offset => { edit(move(draft, i, offset)); focusVisit(i + offset); }}
      remove={() => {
        edit(route(draft, visits.toSpliced(i, 1)));
        focusVisit(Math.min(i, visits.length - 2));
      }} />)}
    {errors.route && <p id="route-error" tabIndex={-1} role="alert">{errors.route}</p>}
    <button type="button" className="outline-action" id="add-visit" disabled={visits.length >= 10}
      onClick={() => { edit(add(draft)); focusVisit(visits.length); }}>+ Add visit</button>

    {!!visits.length && <>
      <h2>Journeys & expenses</h2>
      <p className="hint">Use your own estimates. Choose Exact and enter ₹0 for free travel. Leave uncertain values unknown.</p>
      <section className="panel travel">
        {journeys.map((leg, i) => {
          const update = (patch: Partial<typeof leg>) =>
            edit({ ...draft, journeys: journeys.with(i, { ...leg, ...patch }) });
          const label = i === 0 ? "Outbound" : i === visits.length ? "Return" : "Journey " + (i + 1);
          return <fieldset key={leg.key}>
            <legend>{label} · {names[i - 1] ?? "Origin"} → {names[i] ?? "Origin"}</legend>
            <div className="journey-fields">
              <EstimateFields prefix={"j" + i + ".minutes"} label="Travel time" unit="min" value={leg.minutes}
                onChange={minutes => update({ minutes })} errors={errors} />
              <EstimateFields prefix={"j" + i + ".fare"} label="Fare" unit="₹" value={leg.fare}
                onChange={fare => update({ fare })} errors={errors} />
            </div>
          </fieldset>;
        })}
        <fieldset>
          <legend>Additional expenses</legend>
          <p className="hint">Include meals and other costs outside entry fees and travel. Enter ₹0 if none.</p>
          <EstimateFields prefix="extras" label="Other costs" unit="₹" value={draft.extras}
            onChange={extras => edit({ ...draft, extras })} errors={errors} />
        </fieldset>
      </section>
    </>}
    <p className="sr-only" aria-live="polite" aria-atomic="true">
      {audit.phase === "pending" && "Checking your itinerary. You can cancel this check."}
      {audit.phase === "success" && "Trip report ready."}
    </p>
    <div className="actions">
      <Button type="submit" disabled={audit.phase === "pending"}>
        {audit.phase === "pending" ? "Checking trip…" : "Check my trip"}
      </Button>
      {audit.phase === "pending" && <button type="button" className="outline-action"
        onClick={() => { cancel(); dispatch({ type: "cancel" }); }}>Cancel check</button>}
      {checked && Object.keys(errors).length > 0 && <p role="alert">Review the highlighted fields.</p>}
    </div>
    {audit.phase === "edited" && <p aria-live="polite" className="hint">Itinerary changed. Check your trip again for a new report.</p>}
    {audit.phase === "success" && <div ref={feedback} tabIndex={-1} role="region" aria-labelledby="report-title">
      {audit.mode === "guest" ? <GuestSummary result={audit.result} /> : release && <Report result={audit.result} request={audit.request} release={release} review={field => {
        const control = form.current?.querySelector<HTMLElement>(`[data-field="${field}"]`);
        control?.focus({ preventScroll: true });
        control?.scrollIntoView({ block: "center" });
      }} />}
    </div>}
    {audit.phase === "failed" && <div ref={feedback} tabIndex={-1} role="alert" className="feedback">
      <p>{!release && audit.error.status === 422 ? "Check the times and make sure visits finish on the trip date." : problem(audit.error)} Your draft is still here.</p>
      {refresh && audit.error.status === 409 && <Button onClick={refresh}>Refresh available versions</Button>}
      {audit.error.requestId && <p className="hint">Request ID · {audit.error.requestId}</p>}
    </div>}
  </form>;
}

function GuestSummary({ result }: { result: GuestAuditResponse }) {
  const verdict = verdicts[result.verdict];
  const issues = result.findings.filter(f => f.status !== "advisory")
    .sort((a, b) => Number(b.status === "conflict") - Number(a.status === "conflict"));
  return <section className="feedback guest-summary">
    <h2 id="report-title" className={verdict.tone}>{verdict.title}</h2>
    <p>Based on your assumptions only. Places and travel times haven’t been independently checked.</p>
    <p>Known costs <strong>{bounds(result.knownCostPaise, money)}</strong>{!result.costComplete && " · Some costs unknown"}</p>
    <p>Projected return <strong>{bounds(result.returnAt, value => clock(value, result.date))}</strong></p>
    {issues.slice(0, 3).map((finding, i) => {
      const field = target(finding.path, result.schedule.stops.length);
      const limit = /^stops\[(\d+)\]\.hours\.(\w+)$/.exec(finding.path);
      if (limit) {
        const labels: Record<string, string> = { open: "Opening time", close: "Closing time",
          closed: "Closure", ticketCutoff: "Ticket sales cutoff", lastEntry: "Last admission" };
        return <p key={i}>Visit {Number(limit[1]) + 1} · {labels[limit[2]!] ?? "Restriction"} unknown</p>;
      }
      const evidence = result.budget.evidence.find(e => e.path === finding.path);
      return <p key={i}>{field.label} · {explain(finding, evidence)}</p>;
    })}
    {issues.length > 3 && <p className="hint">Showing 3 of {issues.length} findings.</p>}
  </section>;
}
