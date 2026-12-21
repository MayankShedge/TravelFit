import { createHash, randomBytes } from "node:crypto";
import type { openAccountDatabase } from "./database.js";
import { hashPassword, verifyPassword } from "./password.js";

type Database = Pick<ReturnType<typeof openAccountDatabase>, "transaction">;
type User = { email: string; verified: boolean };
const digest = (token: string) => createHash("sha256").update(token, "ascii").digest();

// Keep native hashing outside the pool and outside all row locks.
export function sessionService(database: Database) {
  async function register(email: string, password: string, signal: AbortSignal) {
    const encoded = await hashPassword(password);
    signal.throwIfAborted();
    await database.transaction(null, async db => {
      signal.throwIfAborted();
      await db.query(`INSERT INTO accounts.users(email,password_hash) VALUES ($1,$2)
        ON CONFLICT (email) DO NOTHING`, [email, encoded]);
      signal.throwIfAborted();
    });
  }

  async function login(email: string, password: string, previous: string | undefined, signal: AbortSignal) {
    const record = await database.transaction(null, async db => {
      const result = await db.query<{ id: string; password_hash: string }>(
        "SELECT id,password_hash FROM accounts.users WHERE email=$1", [email]);
      return result.rows[0];
    });
    signal.throwIfAborted();
    const valid = await verifyPassword(password, record?.password_hash);
    if (!valid || !record) return;
    signal.throwIfAborted();
    const token = randomBytes(32).toString("base64url");
    const user = await database.transaction(null, async db => {
      // Serialize issuance across processes. Recheck the hash in case it changed during verification.
      const { rows: [owner] } = await db.query<User>(`
        SELECT email, verified_at IS NOT NULL AS verified FROM accounts.users
        WHERE id=$1 AND password_hash=$2 FOR UPDATE`, [record.id, record.password_hash]);
      if (!owner) return;
      signal.throwIfAborted();
      if (previous) await db.query("DELETE FROM accounts.sessions WHERE session_digest=$1", [digest(previous)]);
      await db.query(`DELETE FROM accounts.sessions WHERE user_id=$1
        AND (expires_at <= statement_timestamp() OR last_seen_at <= statement_timestamp() - interval '168 hours')`,
      [record.id]);
      // Keep four most recently active sessions before inserting the fifth.
      await db.query(`DELETE FROM accounts.sessions WHERE session_digest IN (
        SELECT session_digest FROM accounts.sessions WHERE user_id=$1
        ORDER BY last_seen_at DESC, created_at DESC, session_digest OFFSET 4)`, [record.id]);
      await db.query("INSERT INTO accounts.sessions(session_digest,user_id) VALUES ($1,$2)",
        [digest(token), record.id]);
      // Opportunistic, indexed and bounded. Never wait on another session's cleanup lock.
      await db.query(`WITH expired AS MATERIALIZED (
        SELECT session_digest FROM accounts.sessions WHERE expires_at <= statement_timestamp()
        ORDER BY expires_at, session_digest LIMIT 16 FOR UPDATE SKIP LOCKED
      ) DELETE FROM accounts.sessions s USING expired e WHERE s.session_digest=e.session_digest`);
      signal.throwIfAborted();
      return owner;
    });
    return user ? { user, token } : undefined;
  }

  async function current(token: string) {
    const key = digest(token);
    return database.transaction(null, async db => {
      const { rows: [user] } = await db.query<User>(`
        SELECT u.email, u.verified_at IS NOT NULL AS verified
        FROM accounts.sessions s JOIN accounts.users u ON u.id=s.user_id
        WHERE s.session_digest=$1 AND s.expires_at > statement_timestamp()
          AND s.last_seen_at > statement_timestamp() - interval '168 hours'
        FOR UPDATE OF s`, [key]);
      if (user) await db.query(`UPDATE accounts.sessions SET last_seen_at=statement_timestamp()
        WHERE session_digest=$1 AND last_seen_at <= statement_timestamp() - interval '5 minutes'
          AND expires_at > statement_timestamp()`, [key]);
      return user;
    });
  }

  async function logout(token: string) {
    await database.transaction(null, async db => {
      await db.query("DELETE FROM accounts.sessions WHERE session_digest=$1", [digest(token)]);
    });
  }
  return { register, login, logout, current };
}
