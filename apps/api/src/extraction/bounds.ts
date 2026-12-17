import { z } from "zod";
import { extractionShape } from "@travelfit/contracts";
import type { Trace } from "./normalize.js";

const { stops, legs, extrasPaise } = extractionShape.shape;
const money = extrasPaise.unwrap().shape.value.element;
const duration = legs.element.shape.duration.unwrap();
const minutes = duration.shape.value.element;
const price = extrasPaise.unwrap().extend({
  value: z.strictObject({ lowerPaise: money, upperPaise: money }),
}).nullable();
const travel = duration.extend({
  value: z.strictObject({ lowerMinutes: minutes, upperMinutes: minutes }),
}).nullable();

// Reuse the application validators, including excerpt, unit and list limits.
export const wireShape = extractionShape.extend({
  extrasPaise: price,
  stops: stops.element.extend({ feePaise: price }).array().max(10),
  legs: legs.element.extend({ duration: travel, costPaise: price }).array().max(11),
});

function amount(item: z.infer<typeof price>) {
  return item && { excerpt: item.excerpt, value: [item.value.lowerPaise, item.value.upperPaise] };
}
export function convert(c: z.infer<typeof wireShape>) {
  return { ...c, extrasPaise: amount(c.extrasPaise),
    stops: c.stops.map(s => ({ ...s, feePaise: amount(s.feePaise) })),
    legs: c.legs.map(l => ({ costPaise: amount(l.costPaise), duration: l.duration && {
      excerpt: l.duration.excerpt, value: [l.duration.value.lowerMinutes, l.duration.value.upperMinutes],
    } })),
  };
}

// Only fixed paths, counts and presence bits from size-limited parsed JSON.
function record(x: unknown): Record<string, unknown> {
  return x && typeof x === "object" && !Array.isArray(x) ? x as Record<string, unknown> : {};
}
export function inspect(raw: unknown, trace: Trace) {
  const data = record(raw);
  const bounds: NonNullable<Trace["bounds"]> = [];
  function add(path: string, item: unknown, unit = "Paise") {
    if (item == null) return;
    const value = record(item).value;
    bounds.push({ path, lower: Object.hasOwn(record(value), "lower" + unit),
      upper: Object.hasOwn(record(value), "upper" + unit),
      ...(Array.isArray(value) && { length: value.length }) });
  }
  add("extrasPaise", data.extrasPaise);
  if (Array.isArray(data.stops)) {
    trace.visits = data.stops.length;
    data.stops.slice(0,10).forEach((s,i) => add("stops["+i+"].feePaise", record(s).feePaise));
  }
  if (Array.isArray(data.legs)) {
    trace.rawLegs = data.legs.length;
    data.legs.slice(0,11).forEach((l,i) => {
      add("legs["+i+"].duration", record(l).duration, "Minutes");
      add("legs["+i+"].costPaise", record(l).costPaise);
    });
  }
  trace.bounds = bounds;
}
