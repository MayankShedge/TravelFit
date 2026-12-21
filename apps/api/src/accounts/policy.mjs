// Used as the writer both in the offline upgrade script and on each hosted connection.
// Reject broader column permissions as well as missing grants.
export const accountPolicy = `
WITH expected(tbl, ins, upd) AS (VALUES
 ('users','email,password_hash','password_hash,verified_at'),
 ('sessions','session_digest,user_id,expires_at','last_seen_at'),
 ('account_tokens','token_digest,user_id,purpose,expires_at','consumed_at'),
 ('saved_trips','owner_id,title,kind,schema_version,inputs','title,schema_version,inputs'),
 ('auth_attempts','bucket,expires_at',''),
 ('limit_key','','')
)
SELECT current_user = current_database() || '_accounts'
 AND current_setting('transaction_read_only')='off'
 AND current_setting('transaction_isolation')='read committed'
 AND NOT (rolsuper OR rolbypassrls OR rolinherit OR rolcreatedb OR rolcreaterole OR rolreplication)
 AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member=r.oid)
 AND NOT has_database_privilege(current_database(),'CREATE,TEMP')
 AND NOT has_schema_privilege('public','CREATE')
 AND NOT has_schema_privilege('travelfit','USAGE,CREATE')
 AND has_schema_privilege('accounts','USAGE') AND NOT has_schema_privilege('accounts','CREATE')
 AND NOT has_schema_privilege(current_database() || '_app','accounts','USAGE,CREATE')
 AND (SELECT nspowner = (current_database() || '_migrator')::regrole FROM pg_namespace WHERE nspname='accounts')
 AND row_security_active('accounts.saved_trips')
 AND (SELECT count(*)=1 AND bool_and(polname='verified_owner' AND polcmd='*')
      FROM pg_policy WHERE polrelid='accounts.saved_trips'::regclass)
 AND EXISTS (SELECT FROM pg_trigger WHERE tgrelid='accounts.saved_trips'::regclass
             AND tgname='advance_revision' AND tgenabled='O')
 AND EXISTS (SELECT FROM accounts.limit_key WHERE singleton AND octet_length(secret)=32)
 AND (SELECT count(*)=6 AND bool_and(e.tbl IS NOT NULL
      AND c.relowner=(current_database() || '_migrator')::regrole
      AND (c.relname <> 'saved_trips' OR c.relforcerowsecurity)
      AND has_table_privilege(c.oid,'SELECT')
      AND has_table_privilege(c.oid,'DELETE')=(e.tbl <> 'limit_key')
      AND NOT has_table_privilege(c.oid,'TRUNCATE,REFERENCES,TRIGGER')
      AND NOT has_any_column_privilege(c.oid,'REFERENCES')
      AND NOT EXISTS (SELECT FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0
          AND NOT a.attisdropped AND (
            has_column_privilege(c.oid,a.attnum,'INSERT') <> (a.attname::text=ANY(string_to_array(ins,',')))
            OR has_column_privilege(c.oid,a.attnum,'UPDATE') <> (a.attname::text=ANY(string_to_array(upd,','))))))
      FROM pg_class c LEFT JOIN expected e ON c.relname=e.tbl
      WHERE c.relnamespace='accounts'::regnamespace AND c.relkind IN ('r','p'))
 AS allowed FROM pg_roles r WHERE rolname=current_user`;
