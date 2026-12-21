import { createHash } from "node:crypto";
import type { Transaction } from "./database.js";

// Tokens are server-generated base64url strings. Persist only these fixed-width digests.
export const digest = (token: string) => createHash("sha256").update(token, "ascii").digest();
export const liveSession = `s.session_digest=$1 AND s.expires_at > statement_timestamp()
  AND s.last_seen_at > statement_timestamp() - interval '168 hours'`;

export async function touchSession(db: Transaction, key: Buffer) {
  await db.query(`UPDATE accounts.sessions SET last_seen_at=statement_timestamp()
    WHERE session_digest=$1 AND last_seen_at <= statement_timestamp() - interval '5 minutes'
      AND expires_at > statement_timestamp()`, [key]);
}
