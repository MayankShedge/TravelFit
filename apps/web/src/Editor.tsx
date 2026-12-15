import { useEffect, useReducer, useRef, useState, type FormEvent } from "react";
import type { CatalogueResponse } from "@travelfit/contracts";
import { ApiFailure, type createClient } from "./client";
import { add, blank, demo, move, route, type Draft } from "./draft";
import { editorReducer, start } from "./editorState";
import { EstimateFields, Field, VisitFields } from "./Fields";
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
  initial: CatalogueResponse;
  latest: CatalogueResponse | undefined;
  refresh: () => void;
};

export function Editor({ api, initial, latest, refresh }: Props) {
  const [{ draft, revision, audit, checked }, dispatch] = useReducer(editorReducer, initial, data => start(blank(data)));
  const active = useRef<AbortController | null>(null);
  const serial = useRef(0);
  const form = useRef<HTMLFormElement>(null);
  const { visits, journeys, release } = draft;
  const errors = checked ? validate(draft).errors : {};
  const changed = latest && (latest.version !== release.version || latest.dataset !== release.dataset);
  const example = latest && !changed ? demo(release) : undefined;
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
      if (visit) visit.querySelector("select")?.focus();
      else form.current?.querySelector<HTMLButtonElement>("#add-visit")?.focus();
    });
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (active.current) return;
    const { request } = validate(draft);
    if (!request) {
      dispatch({ type: "validate" });
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"], #route-error')?.focus());
      return;
    }
    const token = ++serial.current;
    const controller = new AbortController();
    active.current = controller;
    dispatch({ type: "submit", token });
    try {
      const { data } = await api.audit(request, controller.signal);
      if (data.dataset !== release.dataset || data.date !== request.date) throw new ApiFailure("invalid");
      if (!controller.signal.aborted) dispatch({ type: "finish", token, revision, audit: { phase: "success", request, result: data } });
    } catch (cause) {
      const error = cause instanceof ApiFailure ? cause : new ApiFailure("invalid");
      if (!controller.signal.aborted) dispatch({ type: "finish", token, revision, audit: { phase: "failed", error } });
    } finally {
      if (active.current === controller) active.current = null;
    }
  }

  const names = visits.map((v, i) => {
    const item = release.items.find(item => item.id === v.id);
    return item ? (i + 1) + ". " + item.name : "Visit " + (i + 1);
  });
  return <form ref={form} id="itinerary" className="wrap editor" autoComplete="off" noValidate onSubmit={submit}>
    <div className="row-title">
      <h2>Your itinerary</h2>
      {example && <button type="button" className="outline-action"
        onClick={() => revision === 0 ? edit(example) : setConfirmDemo(true)}>Load four-stop demo</button>}
    </div>
    {confirmDemo && example && <div className="feedback">
      <p>Replace your current entries with the four-stop example?</p>
      <div className="actions">
        <Button onClick={() => edit(example)}>Replace draft</Button>
        <button type="button" className="outline-action" onClick={() => setConfirmDemo(false)}>Keep my entries</button>
      </div>
    </div>}
    <p className="hint">One day · India time (IST) · Catalogue {release.version} · <a href="#catalogue">Browse places</a></p>
    {changed && <div ref={versionNotice} tabIndex={-1} className="feedback" role="alert">
      {latest.version && latest.items.length && latest.dataset === release.dataset ? <>
        <p>Catalogue {latest.version} is available. Switching keeps matching places. Review each entrance and
          choose replacements for unavailable places. Changed journeys reset to unknown.</p>
        <Button onClick={() => edit(route(draft, visits, latest))}>Use version {latest.version}</Button>
      </> : <p>No compatible release available. Your draft still uses {release.version}.</p>}
    </div>}
    <section className="panel">
      <h3>Trip details</h3>
      <p className="hint">Enter your trip details, then add visits from the catalogue. Choose Unknown for estimates you don’t have. Reloading clears this draft.</p>
      <div className="trip-fields">
        <Field field="date" label="Travel date" type="date" value={draft.date} onChange={date => edit({ ...draft, date })} error={errors.date} />
        <Field field="depart" label="Departure" type="time" value={draft.depart} onChange={depart => edit({ ...draft, depart })} error={errors.depart} />
        <Field field="deadline" label="Return by" type="time" value={draft.deadline} onChange={deadline => edit({ ...draft, deadline })} error={errors.deadline} />
        <Field field="budget" label="Budget" unit="₹" value={draft.budget} onChange={budget => edit({ ...draft, budget })} error={errors.budget} />
      </div>
    </section>

    <div className="row-title"><h2>Visits</h2><span className="hint">{visits.length} of 10</span></div>
    <p className="hint">Recorded details still need verification. Changing a route resets affected journeys to unknown.</p>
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
      <Report result={audit.result} request={audit.request} release={release} review={field => {
        const control = form.current?.querySelector<HTMLElement>(`[data-field="${field}"]`);
        control?.focus({ preventScroll: true });
        control?.scrollIntoView({ block: "center" });
      }} />
    </div>}
    {audit.phase === "failed" && <div ref={feedback} tabIndex={-1} role="alert" className="feedback">
      <p>{problem(audit.error)} Your draft is still here.</p>
      {audit.error.status === 409 && <Button onClick={refresh}>Refresh available versions</Button>}
      {audit.error.requestId && <p className="hint">Request ID · {audit.error.requestId}</p>}
    </div>}
  </form>;
}
