import type { AuditRequest, AuditResponse, CatalogueResponse } from "@travelfit/contracts";
import { bounds, classifications, clock, costLabel, explain, labels, money, supplied, target, verdicts,
  type Claim, type Finding } from "./presentation";
import "./report.css";

type Props = {
  result: AuditResponse;
  request: AuditRequest;
  release: CatalogueResponse;
  review: (field: string) => void;
};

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

function Evidence({ result }: Pick<Props, "result">) {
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

function FindingRow({ finding, request, result, review }: Pick<Props, "request" | "result" | "review"> & { finding: Finding }) {
  const { field, label } = target(finding.path, request.stops.length);
  const value = supplied(finding.path, request);
  const status = {
    conflict: ["!", "Confirmed conflict"], unknown: ["?", "Check needed"], advisory: ["i", "Assumption"],
  }[finding.status];
  return <li className={"finding " + finding.status}>
    <span className="signal" aria-hidden="true">{status[0]}</span>
    <div>
      <p className="caption">{status[1]} · {label}{value && " · " + value}</p>
      <h4>{Object.hasOwn(labels, finding.code) ? labels[finding.code] : "Review this detail"}</h4>
      <p>{explain(finding, result.budget.evidence.find(entry => entry.path === finding.path))}. {finding.action}.</p>
      {finding.refs.length > 0 && <details className="references">
        <summary>Related inputs & evidence ({finding.refs.length})</summary>
        <p>{finding.refs.map(ref => {
          const input = target(ref, request.stops.length);
          return input.field === "date" ? ref : input.label;
        }).join(" · ")}</p>
      </details>}
    </div>
    <button type="button" onClick={() => review(field)}>Review {label.toLowerCase()} <span aria-hidden="true">↗</span></button>
  </li>;
}

function Budget({ result, request }: Pick<Props, "result" | "request">) {
  return <section className="report-block">
    <h3>Budget breakdown</h3>
    <p>{result.costComplete ? "All submitted costs are accounted for." :
      "Incomplete subtotal. Unresolved expenses are excluded and may increase your cost."}</p>
    <dl className="costs">
      {result.budget.evidence.map(entry => <div key={entry.path}>
        <dt>{target(entry.path, request.stops.length).label}
          {["traveller", "verified", "estimate"].includes(entry.kind) &&
            <span>{classifications[entry.kind]}</span>}</dt>
        <dd>{costLabel(entry, result, request)}</dd>
      </div>)}
    </dl>
  </section>;
}

function Timeline({ result, request, release }: Pick<Props, "result" | "request" | "release">) {
  const time = (value: string) => clock(value, result.date);
  return <section className="report-block">
    <h3>Day timeline</h3>
    <p>Times are projections in India Standard Time.</p>
    <ol className="timeline">
      <li><h4>Depart · {time(request.depart)}</h4></li>
      {result.schedule.stops.map((stop, index) => {
        const place = release.items.find(item => item.id === stop.id);
        const visit = request.stops[index];
        return <li key={index}>
          <h4>{index + 1}. {place?.name ?? stop.id}</h4>
          <dl>
            <div><dt>Planned start</dt><dd>{time(stop.plannedStart)}</dd></div>
            <div><dt>Arrival</dt><dd>{bounds(stop.arrival, time)}</dd></div>
            <div><dt>Projected start</dt><dd>{bounds(stop.start, time)}</dd></div>
            <div><dt>Finish</dt><dd>{bounds(stop.completion, time)}</dd></div>
          </dl>
          {visit && <p>Break after visit · {visit.breakAfter} min</p>}
        </li>;
      })}
      <li><h4>Return by {time(result.schedule.deadline)}</h4>
        <p>Projected arrival · {bounds(result.returnAt, time).replace(" – ", " to ")}</p>
        <p>Return journey · {supplied("legs[" + (request.legs.length - 1) + "].duration", request)}</p>
      </li>
    </ol>
  </section>;
}

export function Report({ result, request, release, review }: Props) {
  const overall = verdicts[result.verdict];
  const issues = result.findings.filter(f => f.status !== "advisory");
  const assumptions = result.findings.filter(f => f.status === "advisory");
  const rows = (group: Finding[]) => group.map((finding, i) =>
    <FindingRow key={i} finding={finding} result={result} request={request} review={review} />);
  return <article className="report">
    <div className="feedback overview">
      <div className="report-heading">
        <p className="caption">Trip report · {result.date} · IST</p>
        {result.dataset === "synthetic" && <span>Synthetic demo · Fictional trip</span>}
      </div>
      <h2 id="report-title" className={"status " + overall.tone}>
        <b className="signal" aria-hidden="true">{overall.icon}</b>{overall.title}
      </h2>
      <p>{overall.note} Your travel times and fares have not been independently verified.</p>
      <div className="metrics">
        <div>
          <p className="caption">Known costs · {verdicts[result.budget.verdict].short}</p>
          <strong>{bounds(result.knownCostPaise, money)}</strong>
          <p>Budget {money(result.budget.capPaise)} · {result.costComplete ? "All submitted costs included" : "Partial subtotal"}</p>
        </div>
        <div>
          <p className="caption">Projected return · {verdicts[result.schedule.verdict].short}</p>
          <strong>{bounds(result.returnAt, value => clock(value, result.date))}</strong>
          <p>Return by {clock(result.schedule.deadline, result.date)} IST</p>
        </div>
      </div>
    </div>
    {issues.length > 0 && <section className="report-block">
      <h3>What to review</h3>
      <ul>{rows(issues.filter(f => f.status === "conflict"))}{rows(issues.filter(f => f.status === "unknown"))}</ul>
    </section>}
    <div className="breakdown">
      <Budget result={result} request={request} />
      <Timeline result={result} request={request} release={release} />
    </div>
    {assumptions.length > 0 && <details className="report-block">
      <summary>Assumptions & estimates ({assumptions.length})</summary>
      <ul className="inside">{rows(assumptions)}</ul>
    </details>}
    <Evidence result={result} />
  </article>;
}
