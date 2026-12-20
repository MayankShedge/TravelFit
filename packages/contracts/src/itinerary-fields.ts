import { z } from "zod";

export const catalogueId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

export const money = z.int().min(0).max(100_000_000);
export const minutes = z.int().min(0).max(1440);
export const range = (unit: z.ZodNumber) => z.tuple([unit, unit]).refine(([a, b]) => a <= b);
export const localTime = z.iso.datetime({ offset: true, precision: -1 })
  .refine(value => value.endsWith("+05:30") && Date.parse(value) >= 0);
export const stop = z.strictObject({
  id: catalogueId, start: localTime, breakAfter: minutes,
  duration: z.union([minutes.min(1), z.literal("catalogue")]),
});
export const leg = z.strictObject({
  duration: range(minutes).nullable(), costPaise: range(money).nullable(),
});

export const times = z.tuple([localTime, localTime]).refine(([a, b]) => a <= b).nullable();

// Guest fields are explicit. "none" asserts no limit, null leaves that check unresolved.
const limit = z.union([localTime, z.literal("none")]).nullable();
const guestHours = z.union([
  z.strictObject({ closed: z.literal(true) }),
  z.strictObject({
    closed: z.literal(false).nullable(), open: limit, close: limit, ticketCutoff: limit, lastEntry: limit,
  }),
]).nullable();
export const guestStop = stop.extend({
  name: z.string().max(100).regex(/^[^\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]+$/u).trim().min(1),
  duration: minutes.min(1).nullable(),
  feePaise: range(money).nullable(),
  hours: guestHours,
});

export const connection = z.strictObject({
  from: z.union([z.literal("@origin"), catalogueId]),
  to: z.union([z.literal("@return"), catalogueId]),
});
