-- Synthetic TF23 fixtures only. The test harness runs this file in one transaction.
DO $$
BEGIN
  IF current_database() <> 'travelfit_test' OR current_user <> 'travelfit_test_migrator'
     OR session_user <> current_user OR inet_server_addr() IS NOT NULL THEN
    RAISE EXCEPTION 'Synthetic fixtures require the local test migrator';
  END IF;
END;
$$;

INSERT INTO travelfit.destination VALUES
  ('tf23_north', 'Synthetic North', 'Asia/Kolkata'),
  ('tf23_south', 'Synthetic South', 'Asia/Kolkata');
INSERT INTO travelfit.attraction VALUES
  ('tf23_A','tf23_north','Synthetic A'), ('tf23_B','tf23_north','Synthetic B'),
  ('tf23_C','tf23_south','Synthetic C'), ('tf23_D','tf23_south','Synthetic D');

INSERT INTO travelfit.access_point(id,attraction_id,kind,label,longitude,latitude) VALUES
  ('tf23_A_gate','tf23_A','entrance','Synthetic A gate',0.01,0.02),
  ('tf23_A_park','tf23_A','parking','Synthetic A parking',0.02,0.03),
  ('tf23_B_gate','tf23_B','entrance','Synthetic B gate',0.03,0.04),
  ('tf23_C_gate','tf23_C','entrance','Synthetic C gate',0.04,0.05),
  ('tf23_D_gate','tf23_D','entrance','Synthetic D gate',0.05,0.06),
  ('tf23_D_alt','tf23_D','entrance','Synthetic D alternate',NULL,NULL);
INSERT INTO travelfit.source VALUES
  ('tf23_primary','Synthetic fixture A','Internal test only',true),
  ('tf23_other','Synthetic fixture B','Internal test only',true),
  ('tf23_uncleared','Synthetic restricted fixture','No clearance',false);

INSERT INTO travelfit.release(version,dataset) VALUES
  ('tf23_demo','synthetic'), ('tf23_edges','synthetic'),
  ('tf23_draft','synthetic'), ('tf23_withdrawn','synthetic');

INSERT INTO travelfit.entry(version,attraction_id,entrance_id,display_name,zone)
SELECT r.version, a.id,
       CASE WHEN r.version='tf23_edges' AND a.id='tf23_D' THEN 'tf23_D_alt' ELSE a.id || '_gate' END,
       a.name || ' ' || r.version, 'Asia/Kolkata'
FROM travelfit.release r CROSS JOIN travelfit.attraction a
WHERE r.version IN ('tf23_demo','tf23_edges','tf23_draft','tf23_withdrawn')
  AND a.id IN ('tf23_A','tf23_B','tf23_C','tf23_D');

-- Four-stop example. Each admission costs 25,000 paise. No separate cutoffs.
INSERT INTO travelfit.claim(version,attraction_id,claim_id,source_id,field,status,value,
                            valid_from,valid_to,checked_at,review_by)
SELECT e.version, e.attraction_id, e.attraction_id || '_' || v.field,
       CASE WHEN e.version='tf23_draft' THEN 'tf23_uncleared' ELSE 'tf23_primary' END,
       v.field,v.status,v.payload,DATE '2026-12-01',DATE '2026-12-31',
       TIMESTAMPTZ '2026-12-01 09:00:00.123456+05:30',TIMESTAMPTZ '2027-01-01 00:00Z'
FROM travelfit.entry e CROSS JOIN (VALUES
  ('fee','verified','[25000,25000]'::jsonb),
  ('visit_duration','estimate','[45,45]'::jsonb),
  ('hours','verified','{"closed":false,"open":"09:00","close":"18:00","lastEntry":null,"ticketCutoff":null}'::jsonb)
) AS v(field,status,payload)
WHERE e.version IN ('tf23_demo','tf23_draft','tf23_withdrawn');

-- Separate edge cases. C has competing sources and a review date already past
-- at the synthetic evaluation instant 2026-12-14. D has no claims at all.
INSERT INTO travelfit.claim(version,attraction_id,claim_id,source_id,field,status,value,
                            valid_from,valid_to,checked_at,review_by)
SELECT 'tf23_edges',id,claim_id,source_id,field,status,payload,
       DATE '2026-12-01', DATE '2026-12-31', TIMESTAMPTZ '2026-12-01 00:00Z', review_by
FROM (VALUES
  ('tf23_A','tf23_free','tf23_primary','fee','verified','[0,0]'::jsonb,TIMESTAMPTZ '2027-01-01 00:00Z'),
  ('tf23_B','tf23_gap','tf23_primary','fee','unknown',NULL,'2027-01-01 00:00Z'),
  ('tf23_B','tf23_limits','tf23_primary','hours','verified',
   '{"closed":false,"open":"09:00","close":"18:00","ticketCutoff":"16:30","lastEntry":"17:00"}','2027-01-01 00:00Z'),
  ('tf23_C','tf23_price_b','tf23_other','fee','verified','[200,200]','2027-01-01 00:00Z'),
  ('tf23_C','tf23_price_a','tf23_primary','fee','verified','[100,100]','2027-01-01 00:00Z'),
  ('tf23_C','tf23_old','tf23_primary','visit_duration','estimate','[30,60]','2026-12-10 00:00Z')
) AS v(id,claim_id,source_id,field,status,payload,review_by);

UPDATE travelfit.release SET published_at='2026-12-10 00:00Z'
WHERE version IN ('tf23_demo','tf23_edges','tf23_withdrawn');
UPDATE travelfit.release SET withdrawn_at='2026-12-12 00:00Z' WHERE version='tf23_withdrawn';
