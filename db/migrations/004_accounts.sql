-- The runner owns BEGIN, the advisory lock, checksum ledger and COMMIT.
-- The administrator provisions the empty schema and independent role first.
SET LOCAL search_path = pg_catalog;
DO $guard$
DECLARE
  writer text := current_database() || '_accounts';
  reader text := current_database() || '_app';
BEGIN
  IF current_user <> current_database() || '_migrator'
     OR NOT EXISTS (SELECT FROM pg_namespace WHERE nspname = 'accounts'
                    AND nspowner = current_user::regrole)
     OR NOT EXISTS (SELECT FROM pg_roles WHERE rolname = writer AND NOT rolsuper
                    AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication
                    AND NOT rolbypassrls AND NOT rolinherit)
     OR EXISTS (SELECT FROM pg_auth_members WHERE member = writer::regrole)
     OR has_database_privilege(writer, current_database(), 'CREATE,TEMP')
     OR has_schema_privilege(writer, 'travelfit', 'USAGE,CREATE')
     OR has_schema_privilege(writer, 'public', 'CREATE')
     OR has_schema_privilege(writer, 'accounts', 'CREATE')
     OR has_schema_privilege(reader, 'accounts', 'USAGE,CREATE') THEN
    RAISE EXCEPTION 'Account isolation prerequisites failed';
  END IF;
END $guard$;

CREATE TABLE accounts.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(btrim(email))
    AND octet_length(email) BETWEEN 3 AND 254 AND email ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  password_hash text NOT NULL CHECK (password_hash LIKE '$argon2id$%'
    AND octet_length(password_hash) BETWEEN 32 AND 512),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  verified_at timestamptz CHECK (isfinite(verified_at) AND verified_at >= created_at)
);

CREATE TABLE accounts.sessions (
  session_digest bytea PRIMARY KEY CHECK (octet_length(session_digest) = 32),
  user_id uuid NOT NULL REFERENCES accounts.users ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  last_seen_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT statement_timestamp() + interval '720 hours',
  CHECK (created_at <= last_seen_at AND last_seen_at < expires_at
         AND expires_at <= created_at + interval '720 hours')
);
CREATE INDEX sessions_by_user ON accounts.sessions (user_id, last_seen_at);
CREATE INDEX sessions_expiry ON accounts.sessions (expires_at);

CREATE TABLE accounts.account_tokens (
  token_digest bytea PRIMARY KEY CHECK (octet_length(token_digest) = 32),
  user_id uuid NOT NULL REFERENCES accounts.users ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('verify_email','reset_password')),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz CHECK (created_at <= consumed_at AND consumed_at < expires_at),
  CHECK (created_at < expires_at AND expires_at <= created_at +
         CASE purpose WHEN 'verify_email' THEN interval '24 hours' ELSE interval '20 minutes' END)
);
-- Delete the previous unconsumed row (even when expired) before issuing a replacement.
CREATE UNIQUE INDEX one_pending_token ON accounts.account_tokens (user_id, purpose)
  WHERE consumed_at IS NULL;
CREATE INDEX tokens_by_user ON accounts.account_tokens (user_id);
CREATE INDEX tokens_expiry ON accounts.account_tokens (expires_at);

CREATE TABLE accounts.saved_trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES accounts.users ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  kind text NOT NULL CHECK (kind IN ('single_day','multi_day')),
  schema_version smallint NOT NULL CHECK (schema_version > 0),
  inputs jsonb NOT NULL CHECK (jsonb_typeof(inputs) = 'object' AND inputs <> '{}'::jsonb
                               AND octet_length(inputs::text) <= 65536),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX trips_by_owner ON accounts.saved_trips (owner_id, updated_at DESC, id);

-- The service must also match owner_id and the expected revision in its UPDATE.
CREATE FUNCTION accounts.advance_revision() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  NEW.revision := OLD.revision + 1;
  NEW.updated_at := statement_timestamp();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION accounts.advance_revision() FROM PUBLIC;
CREATE TRIGGER advance_revision BEFORE UPDATE ON accounts.saved_trips
  FOR EACH ROW EXECUTE FUNCTION accounts.advance_revision();

ALTER TABLE accounts.saved_trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts.saved_trips FORCE ROW LEVEL SECURITY;
-- Missing/cleared transaction context must match no rows. USING also supplies
-- WITH CHECK on INSERT and UPDATE for this ALL policy.
CREATE POLICY verified_owner ON accounts.saved_trips FOR ALL
  USING (owner_id = nullif(current_setting('travelfit.user_id', true), '')::uuid
         AND EXISTS (SELECT FROM accounts.users u
                     WHERE u.id = owner_id AND u.verified_at IS NOT NULL));

REVOKE ALL ON ALL TABLES IN SCHEMA accounts FROM PUBLIC;
DO $grants$
DECLARE
  writer text := current_database() || '_accounts';
BEGIN
  EXECUTE format('GRANT USAGE ON SCHEMA accounts TO %I', writer);
  EXECUTE format('GRANT SELECT, DELETE, INSERT (email, password_hash),
    UPDATE (password_hash, verified_at) ON accounts.users TO %I', writer);
  EXECUTE format('GRANT SELECT, DELETE, INSERT (session_digest, user_id, expires_at),
    UPDATE (last_seen_at) ON accounts.sessions TO %I', writer);
  EXECUTE format('GRANT SELECT, DELETE, INSERT (token_digest, user_id, purpose, expires_at),
    UPDATE (consumed_at) ON accounts.account_tokens TO %I', writer);
  EXECUTE format('GRANT SELECT, DELETE, INSERT (owner_id, title, kind, schema_version, inputs),
    UPDATE (title, schema_version, inputs) ON accounts.saved_trips TO %I', writer);
END $grants$;
