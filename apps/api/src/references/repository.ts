import { landmarkPoint, referenceQuery, referenceResponse, type ReferenceQuery } from "@travelfit/contracts";
import { gateway, museum } from "./south-mumbai-v1.js";

type Read = (sql: string, params: unknown[], signal?: AbortSignal) => Promise<{ rows: unknown[] }>;
type Point = typeof gateway.point;

// Exactly one pair. The inverse direction has the same geodesic distance.
// This symmetry never applies to fares or journey durations.
export async function separation(read: Read, from: Point, to: Point, signal?: AbortSignal) {
  const a = landmarkPoint.parse(from);
  const b = landmarkPoint.parse(to);
  const { rows } = await read(`
    SELECT public.ST_Distance(
      public.ST_SetSRID(public.ST_MakePoint($1, $2), 4326)::public.geography,
      public.ST_SetSRID(public.ST_MakePoint($3, $4), 4326)::public.geography
    ) AS metres`, [a.longitude, a.latitude, b.longitude, b.latitude], signal);
  const [row] = rows;
  if (rows.length !== 1 || !row || typeof row !== "object" || !("metres" in row) ||
      typeof row.metres !== "number" || !Number.isFinite(row.metres) || row.metres < 0) {
    throw new Error("Invalid distance");
  }
  return row.metres;
}

const normalize = (s:string) => s.normalize("NFKC").trim().toLowerCase().replace(/ +/g," ");

export function references(read: Read) {
  return async (input: ReferenceQuery, signal: AbortSignal) => {
    const {id,q} = referenceQuery.parse(input);
    // Fixed ID order, one possible neighbour per place.
    const matches = [museum,gateway].filter(place => (!id || place.id === id) &&
      (!q || [place.name,...place.aliases].some(name => normalize(name) === normalize(q))));
    const metres = matches.length ? await separation(read, museum.point, gateway.point, signal) : 0;
    const items = matches.map(place => {
      const other = place === museum ? gateway : museum;
      return { ...place, nearby: {id: other.id, name: other.name, straightLineMetres: Math.round(metres)} };
    });
    return referenceResponse.parse({version:"south-mumbai-v1", items});
  };
}
