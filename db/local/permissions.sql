-- Included by provision.sql for each new database, before the roles can log in.
BEGIN;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE EXTENSION postgis WITH SCHEMA public;
CREATE SCHEMA travelfit AUTHORIZATION :"migrator";
GRANT USAGE ON SCHEMA travelfit TO :"runtime";
-- Future migrations must grant SELECT on approved tables explicitly.
ALTER DEFAULT PRIVILEGES FOR ROLE :"migrator" REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER ROLE :"runtime" SET default_transaction_read_only = on;
ALTER ROLE :"runtime" SET search_path = travelfit, public;
ALTER ROLE :"migrator" SET search_path = travelfit, public;
COMMIT;
