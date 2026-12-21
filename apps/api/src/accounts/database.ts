import { verifiedTLS, verifyTransport } from "../catalogue/hosted.js";
import { accountPolicy } from "./policy.mjs";
import { Pool, type PoolClient, type PoolConfig } from "pg";
import { localConfig } from "../../../../db/local/connection.mjs";

const unavailable = () => new Error("ACCOUNT_DATABASE_UNAVAILABLE");
export type Transaction = Pick<PoolClient, "query">;
export type AccountDatabase = Pick<ReturnType<typeof openAccountDatabase>, "transaction">;

export async function bindOwner(db: Transaction, id: string | null) {
  await db.query("SELECT set_config('travelfit.user_id', COALESCE($1::uuid::text, ''), true)", [id]);
}

// Local only. No pool, credential lookup or route registration at module load.
export function openAccountDatabase(target: "test" | "dev") {
  let config;
  try {
    config = localConfig(target, "accounts");
  } catch {
    throw unavailable();
  }
  return accountPool(config);
}

export function hostedAccountSettings(host:string, password:string): PoolConfig {
  return {
    host, password, port:5432, database:"travelfit_preview", user:"travelfit_preview_accounts",
    ssl:verifiedTLS(host), query_timeout:3000,
    async onConnect(client) {
      verifyTransport(client,host);
      const result = await client.query(`SELECT current_database()='travelfit_preview'
        AND session_user=current_user AND current_setting('server_version_num')::int/10000=18
        AND p.allowed AS verified FROM (${accountPolicy}) p`);
      if (result.rows.length !== 1 || result.rows[0]?.verified !== true) throw unavailable();
    },
  };
}

export function openHostedAccounts(host:string,password:string) {
  return accountPool(hostedAccountSettings(host,password));
}

function accountPool(config:PoolConfig) {
  const { database, user } = config;
  const pool = new Pool({
    ...config, max: 2, connectionTimeoutMillis: 2000, idleTimeoutMillis: 10000,
    statement_timeout: 2000, idle_in_transaction_session_timeout: 5000,
    async onConnect(client) {
      if (config.onConnect) return config.onConnect(client);
      const { rows: [row] } = await client.query(`
        SELECT current_database() = $1 AND session_user = $2 AND current_user = $2
          AND inet_server_addr() IS NULL AND NOT rolsuper AND NOT rolbypassrls
          AND NOT rolinherit AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication
          AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid)
          AND NOT has_database_privilege(current_database(), 'CREATE,TEMP')
          AND NOT has_schema_privilege('travelfit', 'USAGE,CREATE')
          AND NOT has_schema_privilege('public', 'CREATE')
          AND NOT has_schema_privilege('accounts', 'CREATE')
          AND has_schema_privilege('accounts', 'USAGE')
          AND row_security_active('accounts.saved_trips')
          AND t.relforcerowsecurity AND pg_get_userbyid(t.relowner) = $3 AS allowed
        FROM pg_catalog.pg_roles r, pg_catalog.pg_class t
        WHERE rolname = current_user AND t.oid = 'accounts.saved_trips'::regclass
      `, [database, user, database + "_migrator"]);
      if (!row?.allowed) throw unavailable();
    },
  });
  pool.on("error", () => console.error("Account idle connection lost"));

  // Only the server's authenticated principal belongs here. Null denies trip access.
  async function transaction<T>(userId: string | null, run: (db: Transaction) => Promise<T>) {
    if (pool.ending || pool.waitingCount >= 4) throw unavailable();
    const client = await pool.connect().catch(() => { throw unavailable(); });
    let discard = false;
    const lost = () => { discard = true; };
    client.on("error", lost);
    try {
      await client.query("BEGIN");
      await bindOwner(client, userId);
      const result = await run(client);
      const end = await client.query("COMMIT");
      if (end.command !== "COMMIT") throw unavailable();
      return result;
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch { discard = true; }
      // Keep constraint codes for repository decisions, never rows or driver details.
      const code = (error as { code?: unknown } | null)?.code;
      if (typeof code === "string" && /^23[A-Z0-9]{3}$/.test(code)) {
        throw Object.assign(new Error("ACCOUNT_CONSTRAINT"), { code });
      }
      throw unavailable();
    } finally {
      client.removeListener("error", lost);
      client.release(discard);
    }
  }
  return { transaction, close: () => pool.end() };
}
