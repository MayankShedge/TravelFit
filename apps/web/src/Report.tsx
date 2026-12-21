import { Export, heading, hoursText, issue, spending } from "./Export";
import { useRef } from "react";
import type { AuditResponse, CatalogueResponse, GuestAuditResponse, GuestAuditRequest } from "@travelfit/contracts";
import { bounds, classifications, clock, costLabel, explain, labels, money, supplied, target, verdicts,
  operatingValues, restrictions, type Claim, type Finding } from "./presentation";
import "./report.css";

import type { EditorState } from "./editorState";

type Success = Extract<EditorState["audit"], { phase: "success" }>;
type Props = { review: (field: string) => void } & (
  | Extract<Success, { mode: "guest" }>
  | (Extract<Success, { mode: "catalogue" }> & { release: CatalogueResponse })
);

const reasons: Record<string, string> = {
  current: "Current for this check", disagreement: "Sources disagree", expired: "Expired",
  reported_only: "Reported only", explicit_unknown: "Recorded as unknown", outside_date: "Outside trip dates",
  future_check: "Checked after this evaluation", ordinary_hours: "Superseded by a dated closure",
  unconfirmed_closure: "Closure unconfirmed",
};

function ClaimDetails({ claim }: { claim: Claim }) {
  const field = { fee: "Entry fee", hours: "Opening hours", visit_duration: "Visit duration" }[claim.field];
  return <li>
    <strong>{field} · {claim.attractionId}</strong>
    <p>{classifications[claim.status]} · {reasons[claim.reason] ?? claim.reason}
      {claim.valuePaise && " · " + bounds(claim.valuePaise, money)}
      {claim.valueMinutes && " · " + bounds(claim.valueMinutes, n => n + " min")}</p>
    <p>Claim <code>{claim.id}</code> · Source <code>{claim.sourceId}</code></p>
    <p>Checked {claim.checkedAt} · Review by {claim.reviewBy}</p>
  </li>;
}

function Evidence({ result }: { result: AuditResponse }) {
  const entries = [...result.budget.evidence, ...result.schedule.evidence];
  return <details className="report-block provenance">
    <summary>Evidence & sources</summary>
    <div className="inside">
      <p>{result.dataset === "synthetic" && "Fictional demonstration records. "}
        The catalogue supplies identifiers, not public citation links. A recorded claim can be expired or disputed.
        The field assessment below shows how the audit treated it.</p>
      <dl className="metadata">
        <div><dt>Catalogue</dt><dd>{result.version}</dd></div>
        <div><dt>Published</dt><dd>{result.publishedAt}</dd></div>
        <div><dt>Evaluated {result.dataset === "synthetic" && "(fixed clock)"}</dt><dd>{result.asOf}</dd></div>
        <div><dt>Audit rules</dt><dd>{result.rulesVersion}</dd></div>
        <div><dt>Evidence rules</dt><dd>{result.resolverVersion}</dd></div>
      </dl>
      <p>Record timestamps are in UTC. Trip times are in India Standard Time.</p>
      <h4>Field assessments</h4>
      <ul>{entries.map(entry => <li key={entry.path}>
        <strong>{target(entry.path, result.schedule.stops.length).label}</strong> · {classifications[entry.kind]}
        {entry.refs.length > 0 ? <p>References · {entry.refs.join(", ")}</p> :
          entry.kind !== "traveller" && <p>No claim reference supplied</p>}
      </li>)}</ul>
      <h4>Catalogue claims</h4>
      {result.evidence.length ? <ul>{result.evidence.map(claim =>
        <ClaimDetails key={claim.id} claim={claim} />)}</ul> : <p>No public claims returned.</p>}
    </div>
  </details>;
}

function Assessment({ result }: { result: GuestAuditResponse }) {
  return <details className="report-block provenance">
    <summary>Assessment details</summary>
    <div className="inside">
      <p>Exact values and ranges come from you. ₹0 means you entered no cost. Unknown costs are excluded.
        An assumed unrestricted time means you explicitly chose no limit. Unknown restrictions could not be checked.</p>
      <dl className="metadata">
        <div><dt>Mode</dt><dd>Guest · Custom itinerary</dd></div>
        <div><dt>Evaluated (UTC)</dt><dd>{result.asOf}</dd></div>
        <div><dt>Input version</dt><dd>{result.inputVersion}</dd></div>
        <div><dt>Audit rules</dt><dd>{result.rulesVersion}</dd></div>
      </dl>
      <p>This timestamp records the assessment only. No trip history is saved.
        Reproducing this check requires the same inputs and rules.</p>
    </div>
  </details>;
}

function FindingRow({ finding, request, result, review }: Props & { finding: Finding }) {
  const guest = "mode" in request ? request : undefined;
  // Operating violations often point at start or duration and reference the actual limit.
  const limit = guest && ["AFTER_CLOSE", "BEFORE_OPEN", "TICKET_CUTOFF", "LAST_ENTRY", "CLOSED"].includes(finding.code) &&
    finding.refs.find(ref => /^stops\[\d+\]\.hours\./.test(ref));
  const destination = target(limit || finding.path, request.stops.length, guest);
  const { field, label } = destination;
  const value = "value" in destination ? destination.value : supplied(finding.path, request);
  const unresolved = finding.code === "UNRESOLVED" && "restriction" in destination;
  const stop = /^stops\[(\d+)\]/.exec(finding.path);
  const name = stop && guest?.stops[Number(stop[1])]?.name;
  const status = {
    conflict: ["!", "Confirmed conflict"], unknown: ["?", "Check needed"], advisory: ["i", "Assumption"],
  }[finding.status];
  return <li className={"finding " + finding.status}>
    <span className="signal" aria-hidden="true">{status[0]}</span>
    <div>
      <p className="caption">{status[1]} · {name && name + " · "}{label}{value && " · " + value}</p>
      <h4>{unresolved ? destination.restriction + " unknown" : Object.hasOwn(labels, finding.code) ? labels[finding.code] : "Review this detail"}</h4>
      <p>{unresolved ? "This restriction could not be checked" : explain(finding, result.budget.evidence.find(entry => entry.path === finding.path))}. {finding.action}.</p>
      {finding.refs.length > 0 && <details className="references">
        <summary>{guest ? "Related inputs" : "Related inputs & evidence"} ({finding.refs.length})</summary>
        <p>{finding.refs.map(ref => {
          const input = target(ref, request.stops.length, guest);
          return input.field === "date" ? ref : input.label;
        }).join(" · ")}</p>
      </details>}
    </div>
    <button type="button" onClick={() => review(field)}>Review {label.toLowerCase()} <span aria-hidden="true">↗</span></button>
  </li>;
}

function Budget({ result, request }: Props) {
  function expenseLabel(path: string) {
    const label = target(path, request.stops.length).label;
    const fee = /^stops\[(\d+)\]\.fee$/.exec(path);
    const visit = fee && "mode" in request && request.stops[Number(fee[1])];
    return visit ? label + " · " + visit.name : label;
  }
  return <section className="report-block">
    <h3>Budget breakdown</h3>
    <p>{result.costComplete ? "All submitted costs are accounted for." :
      "Incomplete subtotal. Unresolved expenses are excluded and may increase your cost."}</p>
    <dl className="costs">
      {result.budget.evidence.map(entry => <div key={entry.path}>
        <dt>{expenseLabel(entry.path)}
          {["traveller", "verified", "estimate"].includes(entry.kind) &&
            <span>{classifications[entry.kind]}</span>}</dt>
        <dd>{costLabel(entry, result, request)}</dd>
      </div>)}
    </dl>
  </section>;
}

function Operating({ visit, date }: { visit: GuestAuditRequest["stops"][number]; date: string }) {
  const values = operatingValues(visit.hours, date);
  return <details className="references">
    <summary>Hours & entry assumptions</summary>
    <dl>{Object.entries(values).map(([key, value]) => <div key={key}>
      <dt>{restrictions[key as keyof typeof restrictions]}</dt><dd>{value}</dd>
    </div>)}</dl>
  </details>;
}

function Timeline(props: Props) {
  const { result, request } = props;
  const time = (value: string) => clock(value, result.date);
  return <section className="report-block">
    <h3>Day timeline</h3>
    <p>Times are projections in India Standard Time.</p>
    <ol className="timeline">
      <li><h4>Depart · {time(request.depart)}</h4></li>
      {result.schedule.stops.map((stop, index) => {
        const guest = props.mode === "guest" ? props.request.stops.find(item => item.id === stop.id) : undefined;
        const place = props.mode === "catalogue" ? props.release.items.find(item => item.id === stop.id) : guest;
        const visit = request.stops[index];
        return <li key={index}>
          <h4>{index + 1}. {place?.name ?? stop.id}</h4>
          <dl>
            {guest && <div><dt>{index ? "Journey " + (index + 1) : "Outbound"}</dt>
              <dd>{supplied("legs[" + index + "].duration", request)}</dd></div>}
            <div><dt>Planned start</dt><dd>{time(stop.plannedStart)}</dd></div>
            <div><dt>Arrival</dt><dd>{bounds(stop.arrival, time)}</dd></div>
            <div><dt>Projected start</dt><dd>{bounds(stop.start, time)}</dd></div>
            {guest && <div><dt>Visit duration</dt><dd>{guest.duration === null ? "Unknown" : guest.duration + " min"}</dd></div>}
            <div><dt>Finish</dt><dd>{bounds(stop.completion, time)}</dd></div>
          </dl>
          {visit && <p>Break after visit · {(guest ?? visit).breakAfter} min</p>}
          {guest && <Operating visit={guest} date={result.date} />}
        </li>;
      })}
      <li><h4>Return by {time(result.schedule.deadline)}</h4>
        <p>Projected arrival · {bounds(result.returnAt, time).replace(" – ", " to ")}</p>
        <p>Return journey · {supplied("legs[" + (request.legs.length - 1) + "].duration", request)}</p>
      </li>
    </ol>
  </section>;
}

function reportLines(props:Props, gaps:number[]|undefined) {
  const {result:r,request:q}=props;
  const guest=props.mode==="guest"?props.request:undefined;
  const synthetic=props.mode==="guest"?props.illustrative:props.result.dataset==="synthetic";
  const at=(value:string)=>clock(value,r.date);
  const label=(path:string)=>target(path,q.stops.length,guest).label;
  const issues=r.findings.filter(f=>f.status!=="advisory");
  return [
    ...heading(r.date,synthetic,r.verdict),
    "\nBudget · "+verdicts[r.budget.verdict].title,
    spending({...r,capPaise:r.budget.capPaise}),
    ...r.budget.evidence.map(e=>label(e.path)+" · "+(costLabel(e,r,q) ?? "Unknown")),
    "\nSchedule · "+verdicts[r.schedule.verdict].title,
    "Depart "+at(q.depart)+" · Return by "+at(r.schedule.deadline),
    ...r.schedule.stops.flatMap((s,i)=>{
      const visit=guest?.stops[i];
      // Synthetic catalogue names can contain a fixture version suffix.
      const name=props.mode==="catalogue"
        ? props.release.items.find(v=>v.id===s.id)?.name.replace(" "+props.result.version,"").trim()
        : visit?.name;
      return [
        (i+1)+". "+(name || "Visit")+" · Planned "+at(s.plannedStart)+" · Travel "+bounds(q.legs[i]?.duration ?? null,n=>n+" min"),
        "Arrival "+bounds(s.arrival,at)+" · Start "+bounds(s.start,at)+" · Finish "+bounds(s.completion,at)+
          " · Break "+q.stops[i]?.breakAfter+" min",
        visit?hoursText(visit.hours,r.date):r.schedule.evidence
          .filter(e=>e.path==="stops["+i+"].hours" || e.path==="stops["+i+"].duration")
          .map(e=>label(e.path)+" · "+classifications[e.kind]).join(" / "),
      ];
    }),
    "Return travel "+bounds(q.legs.at(-1)?.duration ?? null,n=>n+" min")+" · Projected return "+bounds(r.returnAt,at),
    gaps?.length?"Unconfirmed departure windows · Journeys "+gaps.join(", ")+". Times and fares excluded.":"",
    "\nFindings",
    ...issues.map(f=>issue(f.code,f.status,label(f.path))+
      (f.overrunPaise!==undefined || f.lateMinutes!==undefined ? " · "+explain({...f,reason:"Review timing or cost"}) : "")),
    issues.length?"":"No unresolved checks or conflicts.",
  ];
}

export function Report(props: Props & { assistance?: React.ReactNode; children?: React.ReactNode; windows?:number[] | undefined; optimization?:string | undefined }) {
  const { result, request } = props;
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const overall = verdicts[result.verdict];
  const issues = result.findings.filter(f => f.status !== "advisory");
  const assumptions = result.findings.filter(f => f.status === "advisory");
  const rows = (group: Finding[]) => group.map((finding, i) =>
    <FindingRow key={i} finding={finding} {...props} />);
  return <article className={props.mode === "guest" ? "report guest-summary" : "report"}>
    <div className="feedback overview">
      <div className="report-heading">
        <p className="caption">Trip report · {result.date} · IST</p>
        {props.mode === "guest" && props.illustrative && <span>Illustrative example · Fictional places</span>}
        {"dataset" in result && result.dataset === "synthetic" && <span>Synthetic demo · Fictional trip</span>}
      </div>
      <h2 id="report-title" className={"status " + overall.tone}>
        <b className="signal" aria-hidden="true">{overall.icon}</b>{overall.title}
      </h2>
      {props.windows && (props.windows.length ? <p role="alert" className="uncertain">
        Reconfirm departure windows for {props.windows.map(n=>"journey "+n).join(", ")}.
        These fares and times are excluded. Review Journeys & expenses in order and check the trip again.
      </p> : <p className="checked"><strong>{props.optimization ? "Optimized itinerary · Fresh audit complete" : "Updated trip checked"}</strong> · All departure windows checked.</p>)}
      <p>{overall.note}{props.mode === "catalogue" && " Your travel times and fares have not been independently verified."}</p>
      {props.mode === "guest" && <p className="assumption-note"><strong>Based on your assumptions only.</strong>{" "}
        Places, operating restrictions, costs and travel times have not been independently verified.</p>}
      <div className="metrics">
        <div>
          <p className="caption">{props.mode === "guest" ? "Budget" : "Known costs"} · {verdicts[result.budget.verdict].short}</p>
          {props.mode === "guest" && <p>Known costs</p>}
          <strong>{bounds(result.knownCostPaise, money)}</strong>
          <p>Budget {money(result.budget.capPaise)} · {result.costComplete ? "All submitted costs included" : "Partial subtotal"}</p>
        </div>
        <div>
          <p className="caption">{props.mode === "guest" ? "Schedule" : "Projected return"} · {verdicts[result.schedule.verdict].short}</p>
          {props.mode === "guest" && <p>Projected return</p>}
          <strong>{bounds(result.returnAt, value => clock(value, result.date))}</strong>
          <p>Return by {clock(result.schedule.deadline, result.date)} IST</p>
        </div>
      </div>
      {props.mode === "guest" && issues.length > 0 && <>
        <button type="button" className="outline-action" onClick={() => reviewHeading.current?.focus()}>
          Jump to findings ({issues.length})
        </button>
        <p className="hint">If Adjust a visit is available, you can try delaying one start.
          {request.stops.length <= 8 && " To compare trips that skip optional stops, open Optimize my trip."}</p>
      </>}
      <p className="hint">{result.costComplete?"The estimate includes all submitted costs. Actual prices may vary.":
        "This subtotal excludes unknown costs. The trip could cost more."}</p>
      <Export lines={reportLines(props,props.windows)} search={props.optimization}/>
      {props.assistance}
    </div>
    {props.children}
    {issues.length > 0 && <section className="report-block">
      <h3 ref={reviewHeading} tabIndex={-1}>What to review</h3>
      <ul>{rows(issues.filter(f => f.status === "conflict"))}{rows(issues.filter(f => f.status === "unknown"))}</ul>
    </section>}
    <div className="breakdown">
      <Budget {...props} />
      <Timeline {...props} />
    </div>
    {assumptions.length > 0 && <details className="report-block">
      <summary>Assumptions & estimates ({assumptions.length})</summary>
      <ul className="inside">{rows(assumptions)}</ul>
    </details>}
    {props.mode === "guest" ? <Assessment result={props.result} /> : <Evidence result={props.result} />}
  </article>;
}
