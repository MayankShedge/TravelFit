-- Review only after authorization. Use the confirmed direct branch host and verify-full.
BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '5s';
DO $guard$
BEGIN
  IF current_database() <> 'travelfit_preview' OR current_user <> 'neondb_owner'
     OR session_user <> current_user OR NOT current_setting('transaction_read_only')::boolean THEN
    RAISE EXCEPTION 'Unexpected inspection target';
  END IF;
END $guard$;
SELECT current_database(), session_user, current_user, current_setting('server_version'),
       pg_get_userbyid(datdba) AS owner, ssl, version AS tls_version
FROM pg_database CROSS JOIN pg_stat_ssl
WHERE datname=current_database() AND pid=pg_backend_pid();
SELECT default_version, installed_version FROM pg_available_extensions WHERE name='postgis';
SELECT to_regnamespace('travelfit'), to_regrole('travelfit_preview_app'),
       to_regrole('travelfit_preview_migrator');
SELECT datname, datacl FROM pg_database WHERE datallowconn AND NOT datistemplate;
SELECT nspname, nspacl FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema';
SELECT schemaname, tablename FROM pg_tables WHERE schemaname !~ '^pg_' AND schemaname <> 'information_schema';
SELECT rolname, rolcanlogin, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls,
       has_database_privilege(oid,current_database(),'CONNECT') AS can_connect,
       has_database_privilege(oid,current_database(),'CREATE') AS db_create,
       has_schema_privilege(oid,'public','CREATE') AS public_create
FROM pg_roles WHERE rolname !~ '^pg_' ORDER BY rolname;
SELECT member.rolname AS member, parent.rolname AS granted_role,
       m.admin_option, m.inherit_option, m.set_option
FROM pg_auth_members m JOIN pg_roles member ON member.oid=m.member
JOIN pg_roles parent ON parent.oid=m.roleid WHERE member.rolname !~ '^pg_';
SELECT extname, extversion, extnamespace::regnamespace FROM pg_extension;
ROLLBACK;
