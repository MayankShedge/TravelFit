-- Independent of token replacement, user deletion and process lifetime.
SET LOCAL search_path = pg_catalog;
DO $guard$
BEGIN
  IF current_user <> current_database() || '_migrator' OR NOT EXISTS (
    SELECT FROM pg_namespace WHERE nspname='accounts' AND nspowner=current_user::regrole
  ) THEN RAISE EXCEPTION 'Unexpected account migration identity'; END IF;
END $guard$;

CREATE TABLE accounts.limit_key (
  singleton boolean PRIMARY KEY CHECK (singleton),
  secret bytea NOT NULL CHECK (octet_length(secret)=32)
);
INSERT INTO accounts.limit_key VALUES (true,uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()));

CREATE TABLE accounts.auth_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket bytea NOT NULL CHECK (octet_length(bucket)=32),
  attempted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL,
  CHECK (isfinite(attempted_at) AND expires_at > attempted_at
    AND expires_at <= attempted_at + interval '24 hours')
);
CREATE INDEX auth_attempts_bucket ON accounts.auth_attempts(bucket,attempted_at);
CREATE INDEX auth_attempts_expiry ON accounts.auth_attempts(expires_at);
REVOKE ALL ON accounts.auth_attempts, accounts.limit_key FROM PUBLIC;
DO $grant$
DECLARE writer text := current_database() || '_accounts';
BEGIN
  EXECUTE format('GRANT SELECT ON accounts.limit_key TO %I',writer);
  EXECUTE format('GRANT SELECT, INSERT(bucket,expires_at), DELETE ON accounts.auth_attempts TO %I',writer);
END $grant$;
