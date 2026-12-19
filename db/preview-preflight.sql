-- Console migration policy, evaluated after SET LOCAL ROLE.
-- Independently confirm the exact endpoint and project before connecting.
-- Require a single true result AND review the version output before migration.
BEGIN READ ONLY;
SELECT current_setting('server_version') AS postgres,
       public.postgis_full_version() AS spatial,
       current_database() = 'travelfit_preview'
       AND current_setting('server_version_num')::int / 10000 = 18
       AND (SELECT datdba='neondb_owner'::regrole FROM pg_database WHERE datname=current_database())
       AND session_user = 'neondb_owner' AND current_user = 'travelfit_preview_migrator'
       AND EXISTS (SELECT FROM pg_extension WHERE extname='postgis'
                   AND extnamespace='public'::regnamespace)
       AND (SELECT nspowner = current_user::regrole FROM pg_namespace WHERE nspname='travelfit')
       AND (SELECT count(*) = 2 AND bool_and(
         rolcanlogin = (rolname = 'travelfit_preview_app') AND NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls)
         AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid)
         AND NOT rolinherit
         AND NOT has_database_privilege(r.oid,current_database(),'CREATE,TEMP')
         AND NOT has_schema_privilege(r.oid,'public','CREATE')
         AND has_schema_privilege(r.oid,'travelfit','USAGE')
         AND has_schema_privilege(r.oid,'travelfit','CREATE') = (rolname = current_user)
       ) FROM pg_roles r WHERE rolname IN ('travelfit_preview_app','travelfit_preview_migrator'))
       AS eligible;
ROLLBACK;
