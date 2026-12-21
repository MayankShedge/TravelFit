import { checkServerIdentity, TLSSocket } from "node:tls";
import { Pool, type Client, type PoolConfig } from "pg";
import { StartupFailure } from "../production.js";
import { catalogueReader } from "./repository.js";

// Check effective privileges, including PUBLIC, before pg can lease a connection.
export const sessionCheck = `
  SELECT current_database() = $1 AND current_user = $2 AND session_user = $2 AS identity,
    current_setting('transaction_read_only') = 'on' AS read_only,
    NOT (rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication)
    AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid) AS role_policy,
    NOT has_database_privilege(current_database(),'CREATE,TEMP')
    AND NOT has_schema_privilege('public','CREATE')
    AND NOT has_schema_privilege('travelfit','CREATE')
    AND has_schema_privilege('travelfit','USAGE') AS grants_ok,
    (SELECT nspowner = ($1 || '_migrator')::regrole FROM pg_namespace WHERE nspname='travelfit') AS schema_owner,
    EXISTS (SELECT FROM pg_extension WHERE extname='postgis' AND extnamespace='public'::regnamespace)
    AND public.ST_Distance(public.ST_SetSRID(public.ST_MakePoint(0,0),4326)::public.geography,
                           public.ST_SetSRID(public.ST_MakePoint(0,0),4326)::public.geography) = 0 AS postgis,
    tables.*
  FROM pg_roles r CROSS JOIN (
      SELECT count(*) = 8 AND bool_and(relname IN
        ('schema_migration','destination','attraction','access_point','source','release','entry','claim')) AS table_set,
        bool_and(relowner = ($1 || '_migrator')::regrole) AS table_owner,
        bool_and(relname NOT IN ('source','release','entry','claim') OR row_security_active(c.oid)) AS rls,
        bool_and(
        NOT has_table_privilege(c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        AND NOT has_any_column_privilege(c.oid,'INSERT,UPDATE,REFERENCES')
        AND CASE WHEN relname='schema_migration' THEN NOT has_any_column_privilege(c.oid,'SELECT')
          ELSE has_table_privilege(c.oid,'SELECT')
          END) AS table_grants
      FROM pg_class c WHERE relnamespace='travelfit'::regnamespace AND relkind='r') AS tables
  WHERE r.rolname=current_user`;

const checks = ["identity","read_only","role_policy","grants_ok","schema_owner",
  "postgis","table_set","table_owner","rls","table_grants"] as const;
class SessionFailure extends Error {
  constructor(readonly check: typeof checks[number] | "client_tls" | "client_hostname") { super(check); }
}

// Never interpolate driver messages, arbitrary codes, SQL or connection details.
function reason(error: unknown, code: string) {
  if (error instanceof SessionFailure) return "session/" + error.check;
  if (["28P01","28000"].includes(code)) return "authentication";
  if (code === "3D000") return "identity/database";
  if (code === "42501") return "permissions";
  if (code === "ENOTFOUND" || code === "ENETUNREACH" || code === "EHOSTUNREACH") return "connectivity";
  if (code === "ERR_TLS_CERT_ALTNAME_INVALID") return "tls/hostname";
  if (/^(ERR_TLS_|ERR_SSL_|CERT_|DEPTH_|SELF_SIGNED_|UNABLE_TO_)/.test(code) ||
      (error instanceof Error && error.message === "The server does not support SSL connections")) return "tls/certificate-or-handshake";
  if (["3F000","42P01","42704","42883","42703"].includes(code)) return "schema/missing-object";
  if (code === "57014" || (error instanceof Error && error.message === "Query read timeout")) return "session/timeout";
  if (code === "0A000" || code === "08P01") return "connection/protocol-or-option";
  if (code.startsWith("08")) return "connectivity";
  if (code.startsWith("42")) return "session/sql";
  return "unclassified";
}

export function verifiedTLS(host: string): PoolConfig["ssl"] {
  return { rejectUnauthorized: true, servername: host, minVersion: "TLSv1.2",
      checkServerIdentity: (_, cert) => checkServerIdentity(host,cert) };
}

export function verifyTransport(client: Parameters<NonNullable<PoolConfig["onConnect"]>>[0], host: string) {
  // pg exposes the live Node transport on Client, while onConnect is typed
  // as ClientBase. pg_stat_ssl only describes the backend side of a proxy.
  const socket = (client as Client).connection?.stream;
  if (!(socket instanceof TLSSocket) || socket.destroyed || socket.encrypted !== true ||
      socket.authorized !== true || !["TLSv1.2","TLSv1.3"].includes(socket.getProtocol() ?? "")) {
    throw new SessionFailure("client_tls");
  }
  const cert = socket.getPeerCertificate();
  if (!cert || checkServerIdentity(host,cert)) throw new SessionFailure("client_hostname");
}

export function poolSettings({host,password}: {host:string; password:string}): PoolConfig {
  const database = "travelfit_preview";
  const user = "travelfit_preview_app";
  return {
    host, password, database, user, port: 5432,
    ssl: verifiedTLS(host),
    max: 4, idleTimeoutMillis: 10000, connectionTimeoutMillis: 1800,
    statement_timeout: 1000, query_timeout: 1500,
    async onConnect(client) {
      verifyTransport(client,host);
      const result = await client.query(sessionCheck,[database,user]);
      if (result.rows.length !== 1) throw new SessionFailure("identity");
      for (const check of checks) {
        if (result.rows[0]?.[check] !== true) throw new SessionFailure(check);
      }
    },
  };
}

export async function preflight(pool: Pool) {
  try {
    const client = await pool.connect();
    client.release();
  } catch (error) {
    const raw = (error as NodeJS.ErrnoException)?.code;
    const code = typeof raw === "string" ? raw : "";
    if (["ECONNREFUSED","ECONNRESET","ETIMEDOUT","EAI_AGAIN","57P03","53000","53300"].includes(code) ||
        (error instanceof Error && error.message === "Connection terminated due to connection timeout")) {
      const category = code === "53000" || code === "53300" ? "capacity" : "connectivity";
      console.warn("Database temporarily unavailable [" + category + "]. Guest tools only.");
      return;
    }
    await pool.end();
    throw new StartupFailure("Database startup rejected [" + reason(error,code) + "].");
  }
}

export async function hostedCatalogue(settings: Parameters<typeof poolSettings>[0]) {
  const pool = new Pool(poolSettings(settings));
  pool.on("error", () => console.error("Catalogue idle connection lost"));
  await preflight(pool);
  return catalogueReader(pool,"real");
}
