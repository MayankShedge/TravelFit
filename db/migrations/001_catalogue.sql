-- Stable identities and access revisions are append-only. Release-specific names live in entry.
CREATE TABLE travelfit.destination (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  name text NOT NULL CHECK (btrim(name) <> ''),
  zone text NOT NULL CHECK (zone = 'Asia/Kolkata')
);

CREATE TABLE travelfit.attraction (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  destination_id text NOT NULL REFERENCES travelfit.destination(id),
  name text NOT NULL CHECK (btrim(name) <> '')
);
CREATE INDEX attraction_destination ON travelfit.attraction(destination_id);

CREATE TABLE travelfit.access_point (
  id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  attraction_id text NOT NULL REFERENCES travelfit.attraction(id),
  kind text NOT NULL CHECK (kind IN ('entrance', 'parking', 'transit')),
  label text NOT NULL CHECK (btrim(label) <> ''),
  longitude double precision CHECK (longitude BETWEEN -180 AND 180),
  latitude double precision CHECK (latitude BETWEEN -90 AND 90),
  CHECK ((longitude IS NULL) = (latitude IS NULL)),
  location public.geography(Point,4326) GENERATED ALWAYS AS
    (public.ST_SetSRID(public.ST_MakePoint(longitude, latitude), 4326)::public.geography) STORED,
  -- Target for the entry FK. Its leading column also indexes access points by attraction.
  UNIQUE (attraction_id, id, kind)
);

CREATE FUNCTION travelfit.reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'immutable catalogue record in %', TG_TABLE_NAME USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER freeze_destination BEFORE UPDATE OR DELETE OR TRUNCATE ON travelfit.destination
  FOR EACH STATEMENT EXECUTE FUNCTION travelfit.reject_change();
CREATE TRIGGER freeze_attraction BEFORE UPDATE OR DELETE OR TRUNCATE ON travelfit.attraction
  FOR EACH STATEMENT EXECUTE FUNCTION travelfit.reject_change();
CREATE TRIGGER freeze_access BEFORE UPDATE OR DELETE OR TRUNCATE ON travelfit.access_point
  FOR EACH STATEMENT EXECUTE FUNCTION travelfit.reject_change();
