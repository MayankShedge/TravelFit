import { minutes } from "./duration.js";
import { span } from "./span.js";
import { epochMinute, type EpochMinute } from "./time.js";

const dayMinutes = 1440;
const offsetMinutes = 330;
const zoneName = "Asia/Kolkata";
export type DayOffset = 0 | 1 | 2;

// UTC midnight here is a calendar index, not the instant of local midnight.
function dayIndex(date: string) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new TypeError("Expected YYYY-MM-DD");
  const ms = Date.parse(date + "T00:00:00Z");
  if (!Number.isFinite(ms) || ms < 0 || new Date(ms).toISOString().slice(0,10) !== date) {
    throw new RangeError("Invalid or unsupported calendar date");
  }
  return ms / 86400000;
}

export function tripCalendar(firstDate: string, count: number, zone: string) {
  if (zone !== zoneName) throw new RangeError("Expected Asia/Kolkata");
  if (count !== 2 && count !== 3) throw new RangeError("Expected two or three calendar days");
  const first = dayIndex(firstDate);
  const days = Object.freeze(Array.from({length:count}, (_,i) => {
    const iso = new Date((first+i)*86400000).toISOString();
    if (iso.startsWith("+")) throw new RangeError("Trip exceeds year 9999");
    return Object.freeze({date:iso.slice(0,10), offset:i as DayOffset});
  }));

  function locate(at: EpochMinute) {
    const local = epochMinute(at) + offsetMinutes;
    const day = days[Math.floor(local/dayMinutes)-first];
    if (!day) throw new RangeError("Instant outside trip calendar");
    return Object.freeze({...day, minuteOfDay:minutes(local % dayMinutes)});
  }

  function instant(value: string) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d\+05:30$/.test(value)) {
      throw new TypeError("Expected a dated Kolkata timestamp to minute precision");
    }
    const date = dayIndex(value.slice(0,10));
    const at = epochMinute(date*dayMinutes + Number(value.slice(11,13))*60 + Number(value.slice(14,16)) - offsetMinutes);
    locate(at);
    return at;
  }

  // Point windows are valid. Rules requiring a positive stay or opening use stricter bounds.
  function interval(from: string, to: string) {
    const bounds = span(instant(from),instant(to));
    return Object.freeze({bounds, elapsed:minutes(bounds[1]-bounds[0])});
  }

  return Object.freeze({zone:zoneName, days, instant, locate, interval});
}
