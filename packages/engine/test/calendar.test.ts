import { expect, it } from "vitest";
import { advance, epochMinute, minutes, span, tripCalendar } from "../src/index.js";

const zone="Asia/Kolkata";
const calendar=tripCalendar("2026-12-31",3,zone);
const depart="2026-12-31T23:40+05:30";
const arrive="2027-01-01T00:20+05:30";

it("measures a dated crossing without wrapping the clock or assuming the next date",()=>{
  const {bounds,elapsed}=calendar.interval(depart,arrive);
  expect(elapsed).toBe(40);
  expect(calendar.locate(bounds[0])).toEqual({date:"2026-12-31",offset:0,minuteOfDay:1420});
  expect(calendar.locate(bounds[1])).toEqual({date:"2027-01-01",offset:1,minuteOfDay:20});
  expect(()=>calendar.interval(depart,"2026-12-31T00:20+05:30")).toThrow();
  expect(calendar.interval(arrive,arrive).elapsed).toBe(0);
});

it("keeps both arrival bounds when only one crosses midnight",()=>{
  const t=calendar.instant(depart);
  const range=advance(span(t,t),span(minutes(0),minutes(40)));
  expect(range).toEqual([t,calendar.instant(arrive)]);
  expect(range.map(calendar.locate).map(x=>x.offset)).toEqual([0,1]);
  expect(Object.isFrozen(range)).toBe(true);
});

it("maps midnight and the last supported minute exactly and refuses day four",()=>{
  const midnight=calendar.instant("2027-01-02T00:00+05:30");
  expect(calendar.locate(midnight)).toMatchObject({offset:2,minuteOfDay:0});
  expect(calendar.locate(epochMinute(midnight-1))).toMatchObject({offset:1,minuteOfDay:1439});
  expect(calendar.locate(epochMinute(midnight+1439)).minuteOfDay).toBe(1439);
  expect(()=>calendar.locate(epochMinute(midnight+1440))).toThrow();
  expect(()=>calendar.instant("2026-12-30T23:59+05:30")).toThrow();
});

it("handles leap days and immutable local dates independently of the host zone",()=>{
  const leap=tripCalendar("2028-02-28",3,zone);
  expect(leap.days.map(d=>d.date)).toEqual(["2028-02-28","2028-02-29","2028-03-01"]);
  expect(leap.interval("2028-02-28T00:00+05:30","2028-03-01T00:00+05:30").elapsed).toBe(2880);
  expect(Object.isFrozen(leap.days)).toBe(true);
  expect(Object.isFrozen(leap.days[1])).toBe(true);
});

it("rejects nonexistent dates, unsupported horizons, offset ambiguity and sub-minute input",()=>{
  for (const date of ["2027-02-29","2026-04-31","2026-13-01","1969-12-31","9999-12-31","2026-2-03"]) {
    expect(()=>tripCalendar(date,2,zone)).toThrow();
  }
  for (const n of [0,1,2.5,4,NaN]) expect(()=>tripCalendar("2026-12-31",n,zone)).toThrow();
  expect(()=>tripCalendar("2026-12-31",2,"UTC")).toThrow();
  for (const time of ["00:00","24:00+05:30","23:60+05:30","12:20Z","12:20+05:00","12:20:00+05:30"]) {
    expect(()=>calendar.instant("2026-12-31T"+time)).toThrow();
  }
  expect(()=>tripCalendar("1970-01-01",2,zone).instant("1970-01-01T05:29+05:30")).toThrow();
});

it.each([
  ["2000-02-28","2000-02-29"],["2100-02-28","2100-03-01"],
  ["2026-04-30","2026-05-01"],["9999-12-30","9999-12-31"],
])("advances one minute across the calendar boundary at %s",(from,to)=>{
  const c=tripCalendar(from,2,zone);
  const interval=c.interval(from+"T23:59+05:30",to+"T00:00+05:30");
  expect(interval.elapsed).toBe(1);
  expect(c.locate(interval.bounds[1])).toEqual({offset:1,date:to,minuteOfDay:0});
});
