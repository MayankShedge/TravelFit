-- One-time local setup only. Run as the cluster administrator from postgres.
\set ON_ERROR_STOP on
CREATE ROLE travelfit_dev_migrator NOLOGIN;
CREATE ROLE travelfit_dev_app NOLOGIN;
CREATE ROLE travelfit_test_migrator NOLOGIN;
CREATE ROLE travelfit_test_app NOLOGIN;

-- CREATE DATABASE runs outside transactions. Block connections until ACLs are ready.
CREATE DATABASE travelfit_dev WITH TEMPLATE template0 ALLOW_CONNECTIONS false;
REVOKE ALL ON DATABASE travelfit_dev FROM PUBLIC;
GRANT CONNECT ON DATABASE travelfit_dev TO travelfit_dev_migrator, travelfit_dev_app;
ALTER DATABASE travelfit_dev ALLOW_CONNECTIONS true;

CREATE DATABASE travelfit_test WITH TEMPLATE template0 ALLOW_CONNECTIONS false;
REVOKE ALL ON DATABASE travelfit_test FROM PUBLIC;
GRANT CONNECT ON DATABASE travelfit_test TO travelfit_test_migrator, travelfit_test_app;
ALTER DATABASE travelfit_test ALLOW_CONNECTIONS true;

\connect travelfit_dev
\set migrator travelfit_dev_migrator
\set runtime travelfit_dev_app
\ir permissions.sql

\connect travelfit_test
\set migrator travelfit_test_migrator
\set runtime travelfit_test_app
\ir permissions.sql
