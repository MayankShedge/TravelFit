import { createHash } from "node:crypto";

// Tokens are server-generated base64url strings. Persist only these fixed-width digests.
export const digest = (token: string) => createHash("sha256").update(token, "ascii").digest();
export const liveSession = `s.session_digest=$1 AND s.expires_at > statement_timestamp()
  AND s.last_seen_at > statement_timestamp() - interval '168 hours'`;
