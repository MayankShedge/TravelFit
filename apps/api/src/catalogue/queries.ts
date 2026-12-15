// SQL fragments are constants. Values are always bound separately.
// UTC text preserves PostgreSQL microseconds. Calendar dates stay local dates.
const releaseColumns = `
  r.version, r.dataset,
  to_char(r.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "publishedAt"`;
const eligible = `r.dataset = $1 AND r.published_at IS NOT NULL AND r.withdrawn_at IS NULL`;

const releaseSelection = `
  FROM travelfit.release r
  WHERE ${eligible} AND r.published_at <= statement_timestamp()
    AND ($2::text IS NULL OR r.version = $2)
  ORDER BY r.published_at DESC, r.version COLLATE "C"`;
export const releases = `SELECT ${releaseColumns} ${releaseSelection}`;

const summary = `jsonb_build_object(
  'id', e.attraction_id, 'name', e.display_name, 'zone', e.zone,
  'entrance', jsonb_build_object('id', p.id, 'label', p.label,
    'coordinates', CASE WHEN p.location IS NOT NULL THEN
      jsonb_build_object('longitude', p.longitude, 'latitude', p.latitude) END))`;
const joins = `
  JOIN travelfit.attraction a ON a.id = e.attraction_id
  JOIN travelfit.access_point p ON p.attraction_id = e.attraction_id
    AND p.id = e.entrance_id AND p.kind = 'entrance'`;

// Select latest or exact version in the same statement as its summaries.
// bool_or returns NULL for no rows, false for only explicit unknowns.
export const destinations = `
  SELECT ${releaseColumns}, COALESCE((
    SELECT jsonb_agg(groups.item ORDER BY groups.id COLLATE "C") FROM (
      SELECT d.id, jsonb_build_object('id', d.id, 'name', d.name, 'zone', d.zone,
        'attractions', jsonb_agg(${summary} || jsonb_build_object('availability', to_jsonb(ev))
          ORDER BY e.attraction_id COLLATE "C")) AS item
      FROM travelfit.entry e
      ${joins}
      JOIN travelfit.destination d ON d.id = a.destination_id
      CROSS JOIN LATERAL (
        SELECT bool_or(c.status <> 'unknown') FILTER (WHERE c.field = 'fee') AS fee,
          bool_or(c.status <> 'unknown') FILTER (WHERE c.field = 'hours') AS hours,
          bool_or(c.status <> 'unknown') FILTER (WHERE c.field = 'visit_duration') AS "visitDuration"
        FROM travelfit.claim c JOIN travelfit.source s ON s.id = c.source_id AND s.cleared
        WHERE c.version = e.version AND c.attraction_id = e.attraction_id
      ) ev
      WHERE e.version = r.version
      GROUP BY d.id
    ) groups
  ), '[]') AS destinations
  FROM (SELECT r.* ${releaseSelection} LIMIT 1) r`;

export const attractions = `
  SELECT ${releaseColumns}, COALESCE((
    SELECT jsonb_agg(items.item ORDER BY items.id COLLATE "C") FROM (
      SELECT e.attraction_id AS id, ${summary} || jsonb_build_object(
        'destinationId', a.destination_id,
        'claims', COALESCE(jsonb_agg(jsonb_build_object(
          'id', c.claim_id, 'field', c.field, 'status', c.status, 'value', c.value,
          'validFrom', to_char(c.valid_from, 'YYYY-MM-DD'),
          'validTo', to_char(c.valid_to, 'YYYY-MM-DD'),
          'checkedAt', to_char(c.checked_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
          'reviewBy', to_char(c.review_by AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
          'source', jsonb_build_object('id', s.id, 'citation', s.citation,
            'reuseBasis', s.reuse_basis, 'cleared', s.cleared)
        ) ORDER BY c.field COLLATE "C", c.claim_id COLLATE "C")
          FILTER (WHERE c.claim_id IS NOT NULL), '[]')) AS item
      FROM travelfit.entry e
      ${joins}
      LEFT JOIN travelfit.claim c ON c.version = e.version AND c.attraction_id = e.attraction_id
      LEFT JOIN travelfit.source s ON s.id = c.source_id
      WHERE e.version = r.version AND e.attraction_id = ANY($3::text[])
      GROUP BY e.version, e.attraction_id, a.id, p.id
    ) items
  ), '[]') AS attractions
  FROM travelfit.release r WHERE ${eligible} AND r.version = $2`;
