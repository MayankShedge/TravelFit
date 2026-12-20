import { useId } from "react";
import { VisitorGuide } from "./Assistance";
import { Source } from "./References";
import { singleValue, limits, type Draft, type Estimate, type GuestDetails, type Limit, type Visit } from "./draft";
import type { Errors } from "./validate";

type FieldProps = {
  optional?: boolean; field?: string;
  label: string; value: string; onChange: (value: string) => void;
  type?: "time" | "date" | "text"; unit?: "₹" | "min"; error: string | undefined;
};

export function Field({ optional, field, label, value, onChange, type = "text", unit, error }: FieldProps) {
  const id = useId();
  return <div className="control">
    <label htmlFor={id}>{label}{unit && <span> ({unit})</span>}</label>
    <input data-field={field} id={id} value={value} type={type} required={!optional} placeholder={optional ? "Unknown" : undefined}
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
  const range = value.mode === "range";
  const action = range ? "Use single" : value.high ? "Restore range" : "Add range";
  return <div className="estimate">
    <Field optional field={prefix} label={range ? label + " · Minimum" : label} unit={unit}
      value={value.low} error={errors[prefix + ".low"]}
      onChange={low => onChange(range ? { ...value, low } : singleValue(value, low))} />
    {range && <Field optional field={prefix + ".high"} label={label + " · Maximum"} unit={unit}
      value={value.high} error={errors[prefix + ".high"]}
      onChange={high => onChange({ ...value, high })} />}
    <button type="button" className="range-action" aria-expanded={range}
      aria-label={action + " for " + label}
      onClick={() => onChange(range ? singleValue(value, value.low) : { ...value, mode: "range" })}>
      {action}
    </button>
    {!range && value.high && <p className="hint">Previous maximum {value.high} is excluded.</p>}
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
  const guest = visit.guest;
  const item = draft.release?.items.find(item => item.id === visit.id);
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
      {guest ? <Field field={key + "name"} label="Attraction name" value={guest.name} error={errors[key + "name"]}
        onChange={name => change({ guest: { ...guest, name, reference: undefined } })} /> : <div className="control">
        <label htmlFor={id}>Attraction</label>
        <select data-field={key + "id"} id={id} required value={visit.id} onChange={event => change({ id: event.target.value })}
          aria-invalid={!!error} aria-describedby={error ? id + "-error" : undefined}>
          <option value="">Choose a place</option>
          {visit.id && !item && <option disabled value={visit.id}>Unavailable · {visit.id}</option>}
          {draft.release?.items.map(place => <option value={place.id} key={place.id}>
            {place.name} · {place.destination.name}
          </option>)}
        </select>
        {error && <small id={id + "-error"}>{error}</small>}
      </div>}
      <Field field={key + "start"} label="Planned start" type="time" value={visit.start} onChange={start => change({ start })}
        error={errors[key + "start"]} />
      {guest ? <Field optional field={key + "duration"} label="Visit duration" unit="min"
        value={visit.minutes} error={errors[key + "minutes"]}
        onChange={minutes => change({ minutes, guest: { ...guest, durationKnown: minutes !== "" } })} />
        : <label>Visit duration
        <select data-field={key + "duration"} value={visit.catalogue ? "catalogue" : "custom"}
          onChange={event => change({ catalogue: event.target.value === "catalogue" })}>
          <option value="custom">My estimate</option>
          <option value="catalogue">Catalogue</option>
        </select>
      </label>}
      {!guest && !visit.catalogue && <Field label="Stay" unit="min" value={visit.minutes} error={errors[key + "minutes"]}
        onChange={minutes => change({ minutes })} />}
      <Field field={key + "breakAfter"} label="Break after" unit="min" value={visit.rest} error={errors[key + "rest"]}
        onChange={rest => change({ rest })} />
    </div>
    {guest?.reference && <><p><Source place={guest.reference}/> · Entrance unverified</p>
      <VisitorGuide place={guest.reference}/></>}
    {guest && <GuestFields guest={guest} prefix={key} errors={errors} change={next => change({ guest: next })} />}
    {item && <p className="hint">{item.destination.name} · {item.entrance} · Fee {item.evidence.fee} · Hours {item.evidence.hours}
      {" · "}Duration {item.evidence.visitDuration}</p>}
  </fieldset>;
}

const limitNames = { open: "Opening", close: "Closing", ticketCutoff: "Ticket sales cutoff", lastEntry: "Last admission" };

export function GuestFields({ guest, prefix, change, errors, rollover }: {
  rollover?: { next: string[]; toggle: (key: string) => void } | undefined;
  guest: GuestDetails; prefix: string; change: (next: GuestDetails) => void; errors: Errors;
}) {
  const { closure, admission } = guest;
  const missing = limits.filter(key => guest.limits[key].mode === "unknown");
  const incomplete = limits.some(key => guest.limits[key].mode === "time" && !guest.limits[key].time);
  const status = closure === "closed" ? "Closed" : incomplete ? "Time needed"
    : closure === "unknown" && missing.length === limits.length ? "Unknown"
    : closure === "unknown" || missing.length ? "Partly supplied" : "Supplied";
  return <>
    <div className="admission">
      <EstimateFields prefix={prefix + "fee"} label="Admission" unit="₹" value={admission}
        onChange={next => change({ ...guest, admission: next })} errors={errors} />
      <p className="hint">Leave blank if unknown. Enter ₹0 for free entry.</p>
    </div>
    <details className="operating">
      <summary>Opening hours & entry <span>{status}</span></summary>
      <p className="hint">Your assumptions for this date. Ticket sales can end before the last time you can enter.</p>
      <label>Open on this date?
        <select data-field={prefix + "closed"} value={closure} onChange={e => change({ ...guest, closure: e.target.value as GuestDetails["closure"] })}>
          <option value="unknown">I don’t know</option>
          <option value="open">Yes, I assume it’s open</option>
          <option value="closed">No, I assume it’s closed</option>
        </select>
      </label>
      {closure !== "closed" && <div className="limits">{limits.map(key => {
        const value = guest.limits[key];
        const update = (patch: Partial<Limit>) => change({ ...guest,
          limits: { ...guest.limits, [key]: { ...value, ...patch } } });
        return <div key={key}>
          <label>{limitNames[key]}
            <select data-field={prefix + key} value={value.mode} onChange={e => update({ mode: e.target.value as Limit["mode"] })}>
              <option value="unknown">I don’t know</option>
              <option value="none">No restriction</option>
              <option value="time">Enter time</option>
            </select>
          </label>
          {value.mode === "time" && <Field field={prefix + key + ".time"} type="time" label={limitNames[key] + " time"} value={value.time}
            onChange={time => update({ time })} error={errors[prefix + key]} />}
          {rollover && key !== "open" && value.mode === "time" &&
            <label className="roll"><input type="checkbox" checked={rollover.next.includes(key)}
              onChange={() => rollover.toggle(key)} />{limitNames[key]} next day</label>}
        </div>;
      })}</div>}
    </details>
  </>;
}
