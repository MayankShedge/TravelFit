import { z } from "zod";

const id = z.enum(["gateway-india", "csmvs"]);
export const referenceQuery = z.strictObject({
  id: id.optional(), q: z.string().trim().min(1).max(80).regex(/^[\p{L}\p{M} .'-]+$/u).optional(),
}).refine(input => !input.id || !input.q);
export type ReferenceQuery = z.infer<typeof referenceQuery>;

// Regional bounds also catch a latitude/longitude swap that passes global bounds.
export const landmarkPoint = z.strictObject({
  longitude: z.number().min(72.8).max(72.9),
  latitude: z.number().min(18.9).max(19),
});
const label = z.string().trim().min(1).max(80);
export const landmark = z.strictObject({
  id, name: label, aliases: z.array(label).max(3),
  category: z.enum(["museum","triumphal arch"]),
  kind: z.literal("landmark_reference"), point: landmarkPoint,
  wikidata: z.string().regex(/^Q[1-9]\d{0,10}$/),
  revision: z.string().regex(/^[1-9]\d{0,11}$/),
  retrieved: z.iso.date(), license: z.literal("CC0-1.0"),
});
export type Landmark = z.infer<typeof landmark>;
export const referenceResponse = z.strictObject({
  version: z.literal("south-mumbai-v1"),
  items: z.array(landmark.extend({
    nearby: z.strictObject({ id, name: label, straightLineMetres: z.int().min(0).max(20000) }),
  }).refine(item => item.id !== item.nearby.id)).max(2),
}).refine(({items}) => {
  const [a,b] = items;
  return !a || !b || (a.id < b.id && a.nearby.name === b.name && b.nearby.name === a.name &&
    a.nearby.straightLineMetres === b.nearby.straightLineMetres);
});
export type ReferenceResponse = z.infer<typeof referenceResponse>;
