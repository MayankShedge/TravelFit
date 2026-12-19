import { checkServerIdentity } from "node:tls";
import { Pool, type PoolConfig } from "pg";
import { StartupFailure } from "../production.js";
import { catalogueReader } from "./repository.js";

// Check effective privileges, including PUBLIC, before pg can lease a connection.
export const sessionCheck = `
  SELECT current_database() = $1 AND current_user = $2 AND session_user = $2
    AND (SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid())
    AND current_setting('transaction_read_only') = 'on'
    AND NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication)
    AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid)
    AND NOT has_database_privilege(current_database(),'CREATE,TEMP')
    AND NOT has_schema_privilege('public','CREATE')
    AND NOT has_schema_privilege('travelfit','CREATE')
    AND has_schema_privilege('travelfit','USAGE')
    AND (SELECT nspowner = ($1 || '_migrator')::regrole FROM pg_namespace WHERE nspname='travelfit')
    AND EXISTS (SELECT FROM pg_extension WHERE extname='postgis' AND extnamespace='public'::regnamespace)
    AND public.ST_Distance(public.ST_SetSRID(public.ST_MakePoint(0,0),4326)::public.geography,
                           public.ST_SetSRID(public.ST_MakePoint(0,0),4326)::public.geography) = 0
    AND (SELECT count(*) = 8 AND bool_and(
        relowner = ($1 || '_migrator')::regrole
        AND NOT has_table_privilege(c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        AND NOT has_any_column_privilege(c.oid,'INSERT,UPDATE,REFERENCES')
        AND CASE WHEN relname='schema_migration' THEN NOT has_any_column_privilege(c.oid,'SELECT')
          ELSE relname IN ('destination','attraction','access_point','source','release','entry','claim')
            AND has_table_privilege(c.oid,'SELECT')
            AND (relname NOT IN ('source','release','entry','claim') OR row_security_active(c.oid))
          END)
      FROM pg_class c WHERE relnamespace='travelfit'::regnamespace AND relkind='r') AS allowed
  FROM pg_roles r WHERE rolname=current_user`;

export function poolSettings({host,password}: {host:string; password:string}): PoolConfig {
  const database = "travelfit_preview";
  const user = "travelfit_preview_app";
  return {
    host, password, database, user, port: 5432,
    ssl: { rejectUnauthorized: true, servername: host, minVersion: "TLSv1.2",
      checkServerIdentity: (_, cert) => checkServerIdentity(host,cert) },
    max: 4, idleTimeoutMillis: 10000, connectionTimeoutMillis: 1800,
    statement_timeout: 1000, query_timeout: 1500,
    async onConnect(client) {
      const result = await client.query(sessionCheck,[database,user]);
      if (result.rows[0]?.allowed !== true) throw new StartupFailure("Database session policy failed.");
    },
  };
}

export async function preflight(pool: Pool) {
  try {
    const client = await pool.connect();
    client.release();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code ?? "";
    if (["ECONNREFUSED","ECONNRESET","ETIMEDOUT","EAI_AGAIN","57P03","53000","53300"].includes(code) ||
        (error instanceof Error && error.message === "Connection terminated due to connection timeout")) {
      console.warn("Database temporarily unavailable. Guest tools only.");
      return;
    }
    await pool.end();
    throw new StartupFailure("Database startup rejected. Check TLS, identity, grants and schema.");
  }
}

export async function hostedCatalogue(settings: Parameters<typeof poolSettings>[0]) {
  const pool = new Pool(poolSettings(settings));
  pool.on("error", () => console.error("Catalogue idle connection lost"));
  await preflight(pool);
  return catalogueReader(pool,"real");
}
