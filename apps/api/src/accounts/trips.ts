import { TRIP_BYTES, TRIP_LIMIT, savedTrip, tripList, type TripInputs, type tripPage } from "@travelfit/contracts";
import type { z } from "zod";
import type { Code } from "../errors.js";
import { bindOwner, type AccountDatabase, type Transaction } from "./database.js";
import { digest, liveSession, touchSession } from "./opaque.js";

type Draft = { title:string; inputs:TripInputs };
export type Command =
  | { op:"list"; page:z.infer<typeof tripPage> }
  | { op:"read"; id:string }
  | { op:"create"; data:Draft }
  | { op:"update"; id:string; expectedRevision:number; data:Draft }
  | { op:"delete"; id:string; expectedRevision:number };
type Result = { error:Code; retry?:number } | { status:200|201; data:z.infer<typeof savedTrip>|z.infer<typeof tripList> }
  | { status:204 };

// Never replace a newer document even if its storage metadata is inconsistent.
const version = `CASE WHEN inputs->'schemaVersion'=to_jsonb(schema_version)
  THEN schema_version END AS "schemaVersion"`;
// Preserve microseconds for the immutable (created_at, id) keyset. No editor JSON in list results.
const summary = `id,title,kind,revision,${version},
  to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
  to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "updatedAt",
  CASE WHEN kind='multi_day' THEN inputs->'synthetic'
    ELSE to_jsonb(inputs->>'illustrative'='true' OR COALESCE(inputs#>>'{release,dataset}'='synthetic',false)) END AS synthetic`;
const detail = summary + ',inputs,true AS "requiresAudit"';

async function execute(db: Transaction, owner: string, cmd: Command): Promise<Result> {
  if (cmd.op==="list") {
    const {limit,cursor}=cmd.page;
    const {rows}=await db.query(`SELECT ${summary},inputs->>'date' AS date,
      CASE WHEN kind='single_day' THEN 1 ELSE jsonb_array_length(inputs->'days') END AS "dayCount"
      FROM accounts.saved_trips
      WHERE owner_id=$1 AND ($2::timestamptz IS NULL OR (created_at,id)<($2::timestamptz,$3::uuid))
      ORDER BY created_at DESC,id DESC LIMIT $4`,[owner,cursor?.createdAt ?? null,cursor?.id ?? null,limit+1]);
    if (rows.some(row=>row.schemaVersion!==1)) return {error:"TRIP_VERSION"};
    const items=rows.slice(0,limit);
    const last=items.at(-1);
    const nextCursor=rows.length>limit ? last.createdAt+"~"+last.id : null;
    const {rows:[count]}=await db.query("SELECT count(*)::int AS n FROM accounts.saved_trips WHERE owner_id=$1",[owner]);
    return {status:200,data:tripList.parse({items,nextCursor,total:count.n})};
  }

  if (cmd.op!=="create") {
    const fields=cmd.op==="read" ? detail : "revision,kind,"+version;
    const {rows:[row]}=await db.query(`SELECT ${fields} FROM accounts.saved_trips
      WHERE id=$1 AND owner_id=$2`,[cmd.id,owner]);
    if (!row) return {error:"NOT_FOUND"};
    if (row.schemaVersion!==1) return {error:"TRIP_VERSION"};
    if (cmd.op==="read") return {status:200,data:savedTrip.parse(row)};
    if (row.revision!==cmd.expectedRevision) return {error:"TRIP_CONFLICT"};
    if (cmd.op==="delete") {
      const deleted=await db.query(`DELETE FROM accounts.saved_trips
        WHERE id=$1 AND owner_id=$2 AND revision=$3`,[cmd.id,owner,cmd.expectedRevision]);
      return deleted.rowCount===1 ? {status:204} : {error:"TRIP_CONFLICT"};
    }
    if (row.kind!==cmd.data.inputs.kind) return {error:"INVALID_ITINERARY"};
  }

  const {title,inputs}=cmd.data;
  // Migration 004 measures PostgreSQL's rendered JSONB (including whitespace).
  const json=JSON.stringify(inputs);
  const size=await db.query("SELECT octet_length($1::jsonb::text) AS bytes",[json]);
  if (size.rows[0].bytes>TRIP_BYTES) return {error:"TRIP_TOO_LARGE"};
  if (cmd.op==="create") {
    const {rows:[count]}=await db.query("SELECT count(*)::int AS n FROM accounts.saved_trips WHERE owner_id=$1",[owner]);
    if (count.n>=TRIP_LIMIT) return {error:"TRIP_LIMIT"};
    const {rows:[row]}=await db.query(`INSERT INTO accounts.saved_trips(owner_id,title,kind,schema_version,inputs)
      VALUES ($1,$2,$3,$4,$5::jsonb) RETURNING ${detail}`,[owner,title,inputs.kind,inputs.schemaVersion,json]);
    return {status:201,data:savedTrip.parse(row)};
  }
  const {rows:[row]}=await db.query(`UPDATE accounts.saved_trips SET title=$1,inputs=$2::jsonb
    WHERE id=$3 AND owner_id=$4 AND revision=$5 RETURNING ${detail}`,
    [title,json,cmd.id,owner,cmd.expectedRevision]);
  return row ? {status:200,data:savedTrip.parse(row)} : {error:"TRIP_CONFLICT"};
}

export function tripService(database:AccountDatabase) {
  return async (session:string,command:Command,admit:(id:string)=>number,signal:AbortSignal):Promise<Result> => {
    return database.transaction(null,async (db):Promise<Result>=>{
      signal.throwIfAborted();
      const key=digest(session);
      // Same lock order as password changes. Every writer for one owner shares this
      // lock, so the following count sees any previously committed insert.
      const {rows:[user]}=await db.query<{id:string;verified:boolean}>(`
        SELECT u.id,u.verified_at IS NOT NULL AS verified
        FROM accounts.users u JOIN accounts.sessions s ON s.user_id=u.id
        WHERE ${liveSession} FOR UPDATE OF u`,[key]);
      if (!user) return {error:"SESSION_REQUIRED"};
      const live=await db.query(`SELECT 1 FROM accounts.sessions s WHERE ${liveSession}
        AND s.user_id=$2 FOR UPDATE`,[key,user.id]);
      if (!live.rowCount) return {error:"SESSION_REQUIRED"};
      if (!user.verified) return {error:"AUTH_FORBIDDEN"};
      const retry=admit(user.id);
      if (retry) return {error:"RATE_LIMITED",retry};
      signal.throwIfAborted();
      await bindOwner(db,user.id);
      await touchSession(db,key);
      const result=await execute(db,user.id,command);
      signal.throwIfAborted();
      return result;
    });
  };
}
