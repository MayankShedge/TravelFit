import { z } from "zod";
import { minutes, paise, span } from "../../../../packages/engine/src/index.js";

export const identifier = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const label = z.string().trim().min(1);
const zone = z.literal("Asia/Kolkata");
const timestamp = z.iso.datetime({ precision: 6 });

export const release = z.object({
  version: identifier, dataset: z.enum(["real", "synthetic"]), publishedAt: timestamp,
});
export type Release = z.infer<typeof release>;

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const hours = z.discriminatedUnion("closed", [
  z.strictObject({ closed: z.literal(true) }),
  z.strictObject({
    closed: z.literal(false), open: clock, close: clock,
    ticketCutoff: clock.nullable(), lastEntry: clock.nullable(),
  }),
]).refine(rule => rule.closed || (rule.open < rule.close &&
  [rule.ticketCutoff, rule.lastEntry].every(t => t === null || t <= rule.close)));

const amount = z.int().nonnegative();
const duration = z.int().positive();
const feeRange = z.tuple([amount, amount]).refine(([a, b]) => a <= b)
  .transform(([a, b]) => span(paise(a), paise(b)));
const durationRange = z.tuple([duration, duration]).refine(([a, b]) => a <= b)
  .transform(([a, b]) => span(minutes(a), minutes(b)));

// Raw claims may disagree. Preserve verification metadata without choosing a winner.
const metadata = {
  id: identifier, validFrom: z.iso.date(), validTo: z.iso.date(),
  checkedAt: timestamp, reviewBy: timestamp,
  source: z.object({ id: identifier, citation: label, reuseBasis: label, cleared: z.literal(true) }),
};
const known = z.enum(["verified", "estimate", "reported"]);
export const claim = z.union([
  z.object({ ...metadata, status: known, field: z.literal("fee"), value: feeRange }),
  z.object({ ...metadata, status: known, field: z.literal("visit_duration"), value: durationRange }),
  z.object({ ...metadata, status: known, field: z.literal("hours"), value: hours }),
  z.object({ ...metadata, status: z.literal("unknown"),
    field: z.enum(["fee", "hours", "visit_duration"]), value: z.null() }),
]).refine(c => c.validFrom <= c.validTo && c.checkedAt < c.reviewBy);
export type Claim = z.infer<typeof claim>;

const entrance = z.object({
  id: identifier, label,
  coordinates: z.object({
    longitude: z.number().min(-180).max(180), latitude: z.number().min(-90).max(90),
  }).nullable(),
});
export const summary = z.object({ id: identifier, name: label, zone, entrance });
const availability = z.object({
  fee: z.boolean().nullable(), hours: z.boolean().nullable(), visitDuration: z.boolean().nullable(),
});
export const destination = z.object({
  id: identifier, name: label, zone, attractions: z.array(summary.extend({ availability })),
});
export const attraction = summary.extend({
  destinationId: identifier, claims: z.array(claim).max(48),
});
export type Destination = z.infer<typeof destination>;
export type Attraction = z.infer<typeof attraction>;
