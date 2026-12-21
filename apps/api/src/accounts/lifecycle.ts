import type { Limits } from "./attempts.js";
import { randomBytes } from "node:crypto";
import type { AccountDatabase, Transaction } from "./database.js";
import type { emailDelivery, Purpose } from "./email.js";
import { hashPassword, verifyPassword } from "./password.js";
import { digest, liveSession } from "./opaque.js";

type RecordKey = { id: string; password_hash: string };
type Delivery = ReturnType<typeof emailDelivery>;

async function issue(db: Transaction, id: string, purpose: Purpose) {
  const token = randomBytes(32).toString("base64url");
  await db.query("DELETE FROM accounts.account_tokens WHERE user_id=$1 AND purpose=$2", [id, purpose]);
  await db.query(`INSERT INTO accounts.account_tokens(user_id,purpose,token_digest,expires_at)
    VALUES ($1,$2,$3,statement_timestamp() + $4::interval)`,
    [id, purpose, digest(token), purpose === "verify_email" ? "24 hours" : "20 minutes"]);
  return token;
}

// User row first, then dependent rows, in the same order as login. The caller holds
// the user lock and has revalidated the credential used before the expensive hash.
async function replacePassword(db: Transaction, id: string, encoded: string, verify: boolean) {
  await db.query(`UPDATE accounts.users SET password_hash=$2,
    verified_at=CASE WHEN $3 THEN statement_timestamp() ELSE verified_at END WHERE id=$1`,
    [id,encoded,verify]);
  await db.query("DELETE FROM accounts.sessions WHERE user_id=$1", [id]);
  await db.query("DELETE FROM accounts.account_tokens WHERE user_id=$1", [id]);
}

export function lifecycleService(database: AccountDatabase, limits: Limits, delivery?: Delivery) {
  // Initial registration and explicit resends share issuance. Duplicate registrations
  // must never replace the password or the outstanding link.
  async function prepareLink(email: string, purpose: Purpose, signal: AbortSignal, registrationHash?: string) {
    const finish = delivery?.reserve();
    try {
      const token = await database.transaction(null, async db => {
        signal.throwIfAborted();
        const { rows: [owner] } = registrationHash
          ? await db.query<{ id: string }>(`INSERT INTO accounts.users(email,password_hash) VALUES ($1,$2)
              ON CONFLICT (email) DO NOTHING RETURNING id`, [email, registrationHash])
          : await db.query<{ id: string }>(`SELECT id FROM accounts.users WHERE email=$1
              AND (verified_at IS NOT NULL)=$2
              AND (verified_at IS NOT NULL OR created_at > statement_timestamp()-interval '168 hours')
              FOR UPDATE`, [email, purpose === "reset_password"]);
        const result = owner && finish && await limits.mail(db) ? await issue(db,owner.id,purpose) : undefined;
        signal.throwIfAborted();
        return result;
      });
      if (token) finish?.({ to: email, purpose, token });
    } finally {
      finish?.();
    }
  }

  async function register(email: string, password: string, signal: AbortSignal) {
    const encoded = await hashPassword(password);
    signal.throwIfAborted();
    await prepareLink(email, "verify_email", signal, encoded);
  }

  async function requestLink(email: string, purpose: Purpose, signal: AbortSignal) {
    await prepareLink(email,purpose,signal);
  }

  async function consume(purpose: Purpose, token: string, password: string, signal: AbortSignal) {
    const key = digest(token);
    const verify = purpose === "verify_email";
    const record = await database.transaction(null, async db => (await db.query<RecordKey>(`
      SELECT u.id,u.password_hash FROM accounts.users u JOIN accounts.account_tokens t ON t.user_id=u.id
      WHERE t.token_digest=$1 AND t.purpose=$2 AND t.consumed_at IS NULL
        AND t.expires_at>statement_timestamp() AND (u.verified_at IS NULL)=$3`, [key,purpose,verify])).rows[0]);
    if (!record) return false;
    signal.throwIfAborted();
    // A mailbox owner must choose a different password. Never promote a pre-registered credential.
    if (await verifyPassword(password,record.password_hash)) return false;
    signal.throwIfAborted();
    const encoded = await hashPassword(password);
    signal.throwIfAborted();
    return database.transaction(null, async db => {
      const locked = await db.query(`SELECT id FROM accounts.users WHERE id=$1 AND password_hash=$2
        AND (verified_at IS NULL)=$3
        AND (verified_at IS NOT NULL OR created_at>statement_timestamp()-interval '168 hours')
        FOR UPDATE`, [record.id,record.password_hash,verify]);
      if (!locked.rowCount) return false;
      // Expiry and replacement are checked again after acquiring the lock.
      const used = await db.query(`DELETE FROM accounts.account_tokens WHERE user_id=$1 AND purpose=$2
        AND token_digest=$3 AND consumed_at IS NULL AND expires_at>statement_timestamp() RETURNING user_id`,
        [record.id,purpose,key]);
      if (!used.rowCount) return false;
      await replacePassword(db,record.id,encoded,verify);
      signal.throwIfAborted();
      return true;
    });
  }

  async function confirm(session: string, currentPassword: string,
    action: { kind: "change"; password: string } | { kind: "delete" },
    admit: (id: string) => number, signal: AbortSignal) {
    const key = digest(session);
    const record = await database.transaction(null, async db => (await db.query<RecordKey>(`
      SELECT u.id,u.password_hash FROM accounts.sessions s JOIN accounts.users u ON u.id=s.user_id
      WHERE ${liveSession}`, [key])).rows[0]);
    if (!record) return false;
    const delay = admit(record.id) || await limits.reserve(action.kind==="change"?"changeOwner":"deleteOwner",record.id);
    if (delay) return delay;
    signal.throwIfAborted();
    if (!await verifyPassword(currentPassword,record.password_hash)) return false;
    signal.throwIfAborted();
    const encoded = action.kind === "change" ? await hashPassword(action.password) : undefined;
    signal.throwIfAborted();
    return database.transaction(null, async db => {
      const user = await db.query("SELECT id FROM accounts.users WHERE id=$1 AND password_hash=$2 FOR UPDATE",
        [record.id,record.password_hash]);
      if (!user.rowCount) return false;
      const active = await db.query(`SELECT 1 FROM accounts.sessions s WHERE ${liveSession}
        AND s.user_id=$2 FOR UPDATE`, [key,record.id]);
      if (!active.rowCount) return false;
      if (action.kind === "delete") {
        await db.query("DELETE FROM accounts.users WHERE id=$1", [record.id]);
      } else {
        await replacePassword(db,record.id,encoded!,false);
      }
      signal.throwIfAborted();
      return true;
    });
  }

  return { register, requestLink, consume, confirm };
}
