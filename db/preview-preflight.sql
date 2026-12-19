-- Future approved direct TLS migrator session only. No DDL or credentials.
-- Independently confirm the exact endpoint and project before connecting.
-- Require a single true result AND review the version output before migration.
BEGIN READ ONLY;
SELECT current_setting('server_version') AS postgres,
       public.postgis_full_version() AS spatial,
       current_database() = 'travelfit_preview'
       AND session_user = 'travelfit_preview_migrator' AND current_user = session_user
       AND (SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid())
       AND EXISTS (SELECT FROM pg_extension WHERE extname='postgis'
                   AND extnamespace='public'::regnamespace)
       AND (SELECT nspowner = current_user::regrole FROM pg_namespace WHERE nspname='travelfit')
       AND (SELECT count(*) = 2 AND bool_and(
         rolcanlogin AND NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls)
         AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid)
         AND NOT has_database_privilege(r.oid,current_database(),'CREATE,TEMP')
         AND NOT has_schema_privilege(r.oid,'public','CREATE')
         AND has_schema_privilege(r.oid,'travelfit','USAGE')
         AND has_schema_privilege(r.oid,'travelfit','CREATE') = (rolname = current_user)
       ) FROM pg_roles r WHERE rolname IN ('travelfit_preview_app','travelfit_preview_migrator'))
       AS eligible;
ROLLBACK;
