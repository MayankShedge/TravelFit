import { useId } from "react";
import type { Draft, Estimate, Visit } from "./draft";
import type { Errors } from "./validate";

type FieldProps = {
  field?: string;
  label: string; value: string; onChange: (value: string) => void;
  type?: "time" | "date" | "text"; unit?: "₹" | "min"; error: string | undefined;
};

export function Field({ field, label, value, onChange, type = "text", unit, error }: FieldProps) {
  const id = useId();
  return <div className="control">
    <label htmlFor={id}>{label}{unit && <span> ({unit})</span>}</label>
    <input data-field={field} id={id} value={value} type={type} required
      inputMode={unit === "₹" ? "decimal" : unit ? "numeric" : undefined}
      aria-invalid={!!error} aria-describedby={error ? id + "-error" : undefined}
      onChange={event => onChange(event.target.value)} />
    {error && <small id={id + "-error"}>{error}</small>}
  </div>;
}

type EstimateProps = {
  label: string; prefix: string; value: Estimate; unit: "₹" | "min";
  onChange: (next: Estimate) => void; errors: Errors;
};

export function EstimateFields({ label, prefix, value, unit, onChange, errors }: EstimateProps) {
  return <div className="estimate">
    <label>{label}
      <select data-field={prefix} value={value.mode} onChange={event =>
        onChange({ ...value, mode: event.target.value as Estimate["mode"] })}>
        <option value="unknown">Unknown</option>
        <option value="exact">Exact</option>
        <option value="range">Range</option>
      </select>
    </label>
    {value.mode !== "unknown" && <Field
      label={value.mode === "exact" ? (unit === "min" ? "Duration" : "Amount") : "Minimum"} unit={unit}
      value={value.low} error={errors[prefix + ".low"]} onChange={low => onChange({ ...value, low })} />}
    {value.mode === "range" && <Field label="Maximum" unit={unit} value={value.high}
      error={errors[prefix + ".high"]} onChange={high => onChange({ ...value, high })} />}
  </div>;
}

type VisitProps = {
  draft: Draft; visit: Visit; index: number; errors: Errors;
  change: (patch: Partial<Visit>) => void;
  shift: (offset: -1 | 1) => void; remove: () => void;
};

export function VisitFields({ draft, visit, index, errors, change, shift, remove }: VisitProps) {
  const number = index + 1;
  const key = "v" + index + ".";
  const item = draft.release.items.find(item => item.id === visit.id);
  const error = errors[key + "id"];
  const id = useId();
  return <fieldset className="visit">
    <legend className="sr-only">Visit {number}</legend>
    <div className="row-title">
      <h3><span className="marker" aria-hidden="true">{number}</span>Visit {number}</h3>
      <div className="tools">
        <button type="button" disabled={!index} aria-label={`Move visit ${number} up`} onClick={() => shift(-1)}>↑</button>
        <button type="button" disabled={number === draft.visits.length} aria-label={`Move visit ${number} down`}
          onClick={() => shift(1)}>↓</button>
        <button type="button" aria-label={`Remove visit ${number}`} onClick={remove}>Remove</button>
      </div>
    </div>
    <div className="visit-fields">
      <div className="control">
        <label htmlFor={id}>Attraction</label>
        <select data-field={key + "id"} id={id} required value={visit.id} onChange={event => change({ id: event.target.value })}
          aria-invalid={!!error} aria-describedby={error ? id + "-error" : undefined}>
          <option value="">Choose a place</option>
          {visit.id && !item && <option disabled value={visit.id}>Unavailable · {visit.id}</option>}
          {draft.release.items.map(place => <option value={place.id} key={place.id}>
            {place.name} · {place.destination.name}
          </option>)}
        </select>
        {error && <small id={id + "-error"}>{error}</small>}
      </div>
      <Field field={key + "start"} label="Planned start" type="time" value={visit.start} onChange={start => change({ start })}
        error={errors[key + "start"]} />
      <label>Visit duration
        <select data-field={key + "duration"} value={visit.catalogue ? "catalogue" : "custom"}
          onChange={event => change({ catalogue: event.target.value === "catalogue" })}>
          <option value="custom">My estimate</option>
          <option value="catalogue">Use catalogue</option>
        </select>
      </label>
      {!visit.catalogue && <Field label="Stay" unit="min" value={visit.minutes} error={errors[key + "minutes"]}
        onChange={minutes => change({ minutes })} />}
      <Field field={key + "breakAfter"} label="Break after" unit="min" value={visit.rest} error={errors[key + "rest"]}
        onChange={rest => change({ rest })} />
    </div>
    {item && <p className="hint">{item.destination.name} · {item.entrance} · Fee {item.evidence.fee} · Hours {item.evidence.hours}
      {" · "}Duration {item.evidence.visitDuration}</p>}
  </fieldset>;
}
