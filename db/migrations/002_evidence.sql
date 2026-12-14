-- Each source ID denotes one immutable citation and permission revision.
CREATE TABLE travelfit.source (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  citation text NOT NULL CHECK (btrim(citation) <> ''),
  reuse_basis text NOT NULL CHECK (btrim(reuse_basis) <> ''),
  cleared boolean NOT NULL
);
CREATE TRIGGER freeze_source BEFORE UPDATE OR DELETE OR TRUNCATE ON travelfit.source
  FOR EACH STATEMENT EXECUTE FUNCTION travelfit.reject_change();

CREATE TABLE travelfit.release (
  version text PRIMARY KEY CHECK (version ~ '^[A-Za-z0-9_-]{1,64}$'),
  dataset text NOT NULL CHECK (dataset IN ('real', 'synthetic')),
  draft_revision bigint NOT NULL DEFAULT 0 CHECK (draft_revision >= 0),
  published_at timestamptz CHECK (isfinite(published_at)),
  withdrawn_at timestamptz CHECK (isfinite(withdrawn_at)),
  CHECK (withdrawn_at IS NULL OR (published_at IS NOT NULL AND withdrawn_at >= published_at))
);

CREATE TABLE travelfit.entry (
  version text NOT NULL REFERENCES travelfit.release(version),
  attraction_id text NOT NULL REFERENCES travelfit.attraction(id),
  entrance_id text NOT NULL,
  entrance_kind text GENERATED ALWAYS AS ('entrance'::text) STORED,
  display_name text NOT NULL CHECK (btrim(display_name) <> ''),
  zone text NOT NULL CHECK (zone = 'Asia/Kolkata'),
  PRIMARY KEY (version, attraction_id),
  FOREIGN KEY (attraction_id, entrance_id, entrance_kind)
    REFERENCES travelfit.access_point(attraction_id, id, kind)
);

CREATE TABLE travelfit.claim (
  version text NOT NULL,
  attraction_id text NOT NULL,
  claim_id text NOT NULL CHECK (claim_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  source_id text NOT NULL REFERENCES travelfit.source(id),
  field text NOT NULL CHECK (field IN ('fee', 'hours')),
  status text NOT NULL CHECK (status IN ('verified', 'estimate', 'reported', 'unknown')),
  value jsonb,
  valid_from date NOT NULL CHECK (isfinite(valid_from)),
  valid_to date NOT NULL CHECK (isfinite(valid_to) AND valid_to >= valid_from),
  checked_at timestamptz NOT NULL CHECK (isfinite(checked_at)),
  review_by timestamptz NOT NULL CHECK (isfinite(review_by) AND review_by > checked_at),
  PRIMARY KEY (version, claim_id),
  FOREIGN KEY (version, attraction_id) REFERENCES travelfit.entry(version, attraction_id),
  -- SQL NULL means unknown. An explicit free fee is [0,0] in integer paise.
  CHECK ((status = 'unknown') = (value IS NULL)),
  CHECK (CASE
    WHEN value IS NULL THEN true
    WHEN field = 'hours' THEN jsonb_typeof(value) = 'object' AND value <> '{}'::jsonb
    WHEN jsonb_typeof(value) <> 'array' THEN false
    ELSE jsonb_array_length(value) = 2
      AND jsonb_typeof(value->0) = 'number' AND jsonb_typeof(value->1) = 'number'
      AND (value->>0) ~ '^[0-9]+$' AND (value->>1) ~ '^[0-9]+$'
      AND (value->0) <= (value->1) AND (value->1) <= '9007199254740991'::jsonb
  END)
);
CREATE INDEX claim_lookup ON travelfit.claim(version, attraction_id, field);

-- Serialize edits with publication using the same parent row. A revision write
-- also makes stale repeatable-read writers fail rather than publish an old snapshot.
CREATE FUNCTION travelfit.require_draft() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target_version text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.version <> OLD.version THEN
    RAISE EXCEPTION 'Cannot move records between releases' USING ERRCODE = '23514';
  END IF;
  target_version := CASE WHEN TG_OP = 'DELETE' THEN OLD.version ELSE NEW.version END;
  UPDATE travelfit.release SET draft_revision = draft_revision + 1
    WHERE version = target_version AND published_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A draft release is required' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER edit_entry BEFORE INSERT OR UPDATE OR DELETE ON travelfit.entry
  FOR EACH ROW EXECUTE FUNCTION travelfit.require_draft();
CREATE TRIGGER edit_claim BEFORE INSERT OR UPDATE OR DELETE ON travelfit.claim
  FOR EACH ROW EXECUTE FUNCTION travelfit.require_draft();

CREATE FUNCTION travelfit.guard_release() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.published_at IS NOT NULL THEN
      RAISE EXCEPTION 'Create a draft first' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.published_at IS NOT NULL THEN
    -- One-way withdrawal changes availability only. Never unpublish or rewrite.
    IF OLD.withdrawn_at IS NOT NULL OR NEW.withdrawn_at IS NULL
       OR (to_jsonb(NEW) - 'withdrawn_at') <> (to_jsonb(OLD) - 'withdrawn_at') THEN
      RAISE EXCEPTION 'Published release is immutable' USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.version <> OLD.version OR NEW.dataset <> OLD.dataset THEN
    RAISE EXCEPTION 'Release identity is fixed' USING ERRCODE = '23514';
  ELSIF NEW.published_at IS NOT NULL THEN
    IF NEW.withdrawn_at IS NOT NULL
       OR NOT EXISTS (SELECT FROM travelfit.entry WHERE version = OLD.version)
       OR EXISTS (SELECT FROM travelfit.claim c JOIN travelfit.source s ON s.id = c.source_id
                  WHERE c.version = OLD.version AND NOT s.cleared)
       OR EXISTS (SELECT FROM travelfit.claim WHERE version = OLD.version
                  GROUP BY attraction_id, field HAVING count(*) > 16) THEN
      RAISE EXCEPTION 'Release failed publication checks' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER publish_release BEFORE INSERT OR UPDATE ON travelfit.release
  FOR EACH ROW EXECUTE FUNCTION travelfit.guard_release();
CREATE TRIGGER protect_release BEFORE DELETE OR TRUNCATE ON travelfit.release
  FOR EACH STATEMENT EXECUTE FUNCTION travelfit.reject_change();
CREATE TRIGGER protect_entry BEFORE TRUNCATE ON travelfit.entry
  FOR EACH STATEMENT EXECUTE FUNCTION travelfit.reject_change();
CREATE TRIGGER protect_claim BEFORE TRUNCATE ON travelfit.claim
  FOR EACH STATEMENT EXECUTE FUNCTION travelfit.reject_change();

-- Grant only the seven catalogue tables, never the migration ledger.
DO $$
BEGIN
  EXECUTE format('GRANT SELECT ON travelfit.destination, travelfit.attraction,
    travelfit.access_point, travelfit.source, travelfit.release, travelfit.entry,
    travelfit.claim TO %I', current_database() || '_app');
END;
$$;

-- Owners retain historical access. Runtime reads see only available snapshots.
ALTER TABLE travelfit.release ENABLE ROW LEVEL SECURITY;
ALTER TABLE travelfit.entry ENABLE ROW LEVEL SECURITY;
ALTER TABLE travelfit.claim ENABLE ROW LEVEL SECURITY;
ALTER TABLE travelfit.source ENABLE ROW LEVEL SECURITY;
CREATE POLICY visible_release ON travelfit.release FOR SELECT
  USING (published_at IS NOT NULL AND withdrawn_at IS NULL);
CREATE POLICY visible_entry ON travelfit.entry FOR SELECT
  USING (version IN (SELECT version FROM travelfit.release));
CREATE POLICY visible_claim ON travelfit.claim FOR SELECT
  USING (version IN (SELECT version FROM travelfit.release));
CREATE POLICY cleared_source ON travelfit.source FOR SELECT USING (cleared);
