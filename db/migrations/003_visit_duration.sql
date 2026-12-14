-- The existing non-hours JSON constraint already checks ordered safe integer pairs.
ALTER TABLE travelfit.claim
  DROP CONSTRAINT claim_field_check,
  ADD CONSTRAINT claim_field_check CHECK (field IN ('fee', 'hours', 'visit_duration')),
  ADD CONSTRAINT visit_duration_positive CHECK (
    field <> 'visit_duration' OR value IS NULL OR (value->0) > '0'::jsonb
  );
