-- One-time local administrator step, once per database. No password or LOGIN.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL search_path = pg_catalog;
DO $provision$
DECLARE
  db text := current_database();
  writer text := db || '_accounts';
  migrator text := db || '_migrator';
BEGIN
  IF db NOT IN ('travelfit_test', 'travelfit_dev') OR inet_server_addr() IS NOT NULL
     OR current_setting('port') <> '5432'
     OR NOT EXISTS (SELECT FROM pg_namespace WHERE nspname = 'travelfit'
                    AND pg_get_userbyid(nspowner) = migrator) THEN
    RAISE EXCEPTION 'Expected an existing local TravelFit database';
  END IF;
  EXECUTE format('CREATE ROLE %I NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE
                  NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 4', writer);
  EXECUTE format('ALTER ROLE %I SET search_path = pg_catalog, accounts', writer);
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', db, writer);
  -- No database CREATE grant to either application role or to the migrator.
  EXECUTE format('CREATE SCHEMA accounts AUTHORIZATION %I', migrator);
  REVOKE ALL ON SCHEMA accounts FROM PUBLIC;
END $provision$;
COMMIT;
