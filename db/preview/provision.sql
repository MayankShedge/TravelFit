-- Neon SQL Editor, existing preview only. Run entire selection as neondb_owner.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog;
DO $guard$
BEGIN
  IF (current_database()='travelfit_preview' AND current_user='neondb_owner'
      AND session_user=current_user AND current_setting('server_version_num')::int / 10000 = 18
      AND (SELECT datdba=current_user::regrole FROM pg_database WHERE datname=current_database())
      AND to_regnamespace('travelfit') IS NULL
      AND EXISTS (SELECT FROM pg_available_extensions WHERE name='postgis' AND installed_version IS NULL)
      AND NOT EXISTS (SELECT FROM pg_tables WHERE schemaname='public')) IS NOT TRUE THEN
    RAISE EXCEPTION 'Unexpected preview target or existing objects';
  END IF;
END $guard$;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE EXTENSION postgis WITH SCHEMA public;
SET LOCAL search_path = pg_catalog, public;
SELECT public.postgis_full_version();
CREATE ROLE travelfit_preview_migrator NOLOGIN NOINHERIT;
CREATE ROLE travelfit_preview_app NOLOGIN NOINHERIT;
REVOKE ALL ON DATABASE travelfit_preview FROM PUBLIC;
GRANT CONNECT ON DATABASE travelfit_preview TO travelfit_preview_app;
GRANT USAGE ON SCHEMA public TO travelfit_preview_migrator, travelfit_preview_app;

-- Temporary owner-to-migrator SET capability, never the reverse.
GRANT travelfit_preview_migrator TO neondb_owner WITH INHERIT FALSE;
GRANT travelfit_preview_migrator TO neondb_owner WITH SET TRUE;
CREATE SCHEMA travelfit AUTHORIZATION travelfit_preview_migrator;
SET LOCAL ROLE travelfit_preview_migrator;
REVOKE ALL ON SCHEMA travelfit FROM PUBLIC;
GRANT USAGE ON SCHEMA travelfit TO travelfit_preview_app;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
RESET ROLE;
REVOKE SET OPTION FOR travelfit_preview_migrator FROM neondb_owner;

ALTER ROLE travelfit_preview_app SET default_transaction_read_only = on;
ALTER ROLE travelfit_preview_app SET search_path = travelfit, public;
ALTER ROLE travelfit_preview_migrator SET search_path = travelfit, public;
-- Passwordless until the separate Console reset. No secrets in SQL history.
ALTER ROLE travelfit_preview_app LOGIN;
COMMIT;
