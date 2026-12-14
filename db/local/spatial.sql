-- Synthetic points near the equator. X is longitude, Y is latitude.
-- Assign WGS 84 (SRID 4326) to coordinates already expressed in degrees.
WITH points AS (
  SELECT ST_SetSRID(ST_MakePoint(0, 0), 4326) AS a,
         ST_SetSRID(ST_MakePoint(0.01, 0), 4326) AS b
)
SELECT ST_SRID(a) AS srid, ST_Distance(a, b) AS degrees,
       round(ST_Distance(a::geography, b::geography)::numeric, 2) AS metres
FROM points;
