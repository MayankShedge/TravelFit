import { purgeAttempts } from "./attempts.js";
import type { AccountDatabase } from "./database.js";

// Page by the existing UUID primary key. No full age scan or new index is needed.
// Run one bounded batch per tick, progressing only after commit.
export function accountCleanup(database: AccountDatabase) {
  let after = "00000000-0000-0000-0000-000000000000";
  let running = false;
  return async () => {
    if (running) return;
    running = true;
    try {
      after = await database.transaction(null, async db => {
        await purgeAttempts(db);
        const page = await db.query<{ id: string }>(
          "SELECT id FROM accounts.users WHERE id>$1 ORDER BY id LIMIT 64", [after]);
        const ids = page.rows.map(row => row.id);
        await db.query(`WITH stale AS MATERIALIZED (
          SELECT id FROM accounts.users WHERE id=ANY($1::uuid[]) AND verified_at IS NULL
          AND created_at<=statement_timestamp()-interval '168 hours' ORDER BY id LIMIT 8 FOR UPDATE SKIP LOCKED
        ) DELETE FROM accounts.users u USING stale s WHERE u.id=s.id AND u.verified_at IS NULL`, [ids]);
        await db.query(`WITH stale AS MATERIALIZED (
          SELECT session_digest FROM accounts.sessions WHERE user_id=ANY($1::uuid[])
          AND (expires_at<=statement_timestamp() OR last_seen_at<=statement_timestamp()-interval '168 hours')
          ORDER BY last_seen_at LIMIT 16 FOR UPDATE SKIP LOCKED
        ) DELETE FROM accounts.sessions s USING stale t WHERE s.session_digest=t.session_digest`, [ids]);
        await db.query(`WITH stale AS MATERIALIZED (
          SELECT token_digest FROM accounts.account_tokens WHERE expires_at<=statement_timestamp()
          ORDER BY expires_at LIMIT 16 FOR UPDATE SKIP LOCKED
        ) DELETE FROM accounts.account_tokens t USING stale s WHERE t.token_digest=s.token_digest`);
        return ids.length === 64 ? ids[63]! : "00000000-0000-0000-0000-000000000000";
      });
    } finally {
      running = false;
    }
  };
}
