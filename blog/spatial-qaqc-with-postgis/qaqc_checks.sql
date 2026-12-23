-- ============================================================================
-- PostGIS Spatial QA/QC Audit Suite (100% Read-Only)
-- GeoKnight GIS | https://geoknightgis.com/blog/spatial-qaqc-with-postgis/
--
-- Runs read-only geometry, attribute, key-uniqueness, and cross-layer spatial
-- integrity checks against four core municipal GIS layers:
--   1. Address points      (projected + WGS84, e.g. EPSG:2236 / EPSG:4326)
--   2. Parcel polygons     (projected, e.g. EPSG:2236)
--   3. Road centerlines    (WGS84 or projected, GiST indexed)
--   4. Building footprints (WGS84 or projected, GiST indexed)
--
-- Usage:
--   PGHOST=localhost PGPORT=5432 PGDATABASE=gis PGUSER=gis_readonly \
--     psql -v ON_ERROR_STOP=1 -f qaqc_checks.sql
--
-- Adjust table/column names below if your schema differs.
-- ============================================================================

SET default_transaction_read_only = on;

-- ----------------------------------------------------------------------------
-- 1. GEOMETRY HEALTH, CRS CONSISTENCY & BOUNDING-BOX OUTLIERS
-- ----------------------------------------------------------------------------
WITH health AS (
  SELECT
    'addresses (EPSG:2236)' AS layer,
    count(*) AS total_rows,
    count(*) FILTER (WHERE geom_state_plane IS NULL) AS null_geom,
    count(*) FILTER (WHERE geom_state_plane IS NOT NULL AND ST_IsEmpty(geom_state_plane)) AS empty_geom,
    count(*) FILTER (WHERE geom_state_plane IS NOT NULL AND NOT ST_IsValid(geom_state_plane)) AS invalid_geom,
    count(*) FILTER (
      WHERE geom IS NOT NULL
        AND (ST_X(geom) < -82.1 OR ST_X(geom) > -81.3 OR ST_Y(geom) < 30.05 OR ST_Y(geom) > 30.65)
    ) AS bbox_outliers,
    string_agg(DISTINCT GeometryType(geom_state_plane), ', ') AS geom_types,
    string_agg(DISTINCT ST_SRID(geom_state_plane)::text, ', ') AS srids
  FROM flgis_fl_data.duval_addresses

  UNION ALL

  SELECT
    'parcels (EPSG:2236)',
    count(*),
    count(*) FILTER (WHERE geometry IS NULL),
    count(*) FILTER (WHERE geometry IS NOT NULL AND ST_IsEmpty(geometry)),
    count(*) FILTER (WHERE geometry IS NOT NULL AND NOT ST_IsValid(geometry)),
    count(*) FILTER (
      WHERE geometry IS NOT NULL
        AND NOT ST_Intersects(geometry, ST_Transform(ST_MakeEnvelope(-82.1, 30.05, -81.3, 30.65, 4326), 2236))
    ),
    string_agg(DISTINCT GeometryType(geometry), ', '),
    string_agg(DISTINCT ST_SRID(geometry)::text, ', ')
  FROM jax.parcels

  UNION ALL

  SELECT
    'tiger_roads (EPSG:4326)',
    count(*),
    count(*) FILTER (WHERE geom IS NULL),
    count(*) FILTER (WHERE geom IS NOT NULL AND ST_IsEmpty(geom)),
    count(*) FILTER (WHERE geom IS NOT NULL AND NOT ST_IsValid(geom)),
    count(*) FILTER (
      WHERE geom IS NOT NULL
        AND NOT ST_Intersects(geom, ST_MakeEnvelope(-82.1, 30.05, -81.3, 30.65, 4326))
    ),
    string_agg(DISTINCT GeometryType(geom), ', '),
    string_agg(DISTINCT ST_SRID(geom)::text, ', ')
  FROM jax_opendata.tiger_roads

  UNION ALL

  SELECT
    'usa_structures (EPSG:4326)',
    count(*),
    count(*) FILTER (WHERE geom IS NULL),
    count(*) FILTER (WHERE geom IS NOT NULL AND ST_IsEmpty(geom)),
    count(*) FILTER (WHERE geom IS NOT NULL AND NOT ST_IsValid(geom)),
    count(*) FILTER (
      WHERE geom IS NOT NULL
        AND NOT ST_Intersects(geom, ST_MakeEnvelope(-82.1, 30.05, -81.3, 30.65, 4326))
    ),
    string_agg(DISTINCT GeometryType(geom), ', '),
    string_agg(DISTINCT ST_SRID(geom)::text, ', ')
  FROM jax_opendata.usa_structures
)
SELECT * FROM health;

-- ----------------------------------------------------------------------------
-- 2. ADDRESS ATTRIBUTE COMPLETENESS & SOURCE ANOMALY FLAGS
-- ----------------------------------------------------------------------------
SELECT
  count(*) AS total_rows,
  count(*) FILTER (WHERE "EXPIRE_DATE" IS NULL) AS active_rows,
  count(*) FILTER (WHERE "EXPIRE_DATE" IS NOT NULL) AS expired_rows,
  count(*) FILTER (
    WHERE "EXPIRE_DATE" IS NULL AND ("WHOLE_ADDRESS" IS NULL OR btrim("WHOLE_ADDRESS") = '')
  ) AS active_missing_whole_addr,
  count(*) FILTER (
    WHERE "EXPIRE_DATE" IS NULL
      AND ("HOUSE_NUMBER" IS NULL OR btrim("HOUSE_NUMBER"::text) = '' OR btrim("HOUSE_NUMBER"::text) = '0')
  ) AS active_missing_or_zero_hnum,
  count(*) FILTER (
    WHERE "EXPIRE_DATE" IS NULL AND ("RE" IS NULL OR btrim("RE") = '')
  ) AS active_missing_re,
  count(*) FILTER (
    WHERE "EXPIRE_DATE" IS NULL
      AND "ANOMALY" IS NOT NULL AND btrim("ANOMALY"::text) <> ''
      AND upper(btrim("ANOMALY"::text)) NOT IN ('N', 'NO', 'NONE', '0', 'FALSE')
  ) AS active_anomaly_flagged
FROM flgis_fl_data.duval_addresses;

-- ----------------------------------------------------------------------------
-- 3. STACKED COORDINATES: MULTI-UNIT BUILDINGS VS TRUE IDENTICAL DUPLICATES
-- ----------------------------------------------------------------------------
WITH coord_groups AS (
  SELECT
    round(ST_X(geom_state_plane)::numeric, 2) AS rx,
    round(ST_Y(geom_state_plane)::numeric, 2) AS ry,
    count(*) AS pt_count,
    count(DISTINCT upper(btrim(regexp_replace(coalesce("WHOLE_ADDRESS", ''), '\s+', ' ', 'g')))) AS distinct_addr
  FROM flgis_fl_data.duval_addresses
  WHERE "EXPIRE_DATE" IS NULL AND geom_state_plane IS NOT NULL
  GROUP BY 1, 2
  HAVING count(*) > 1
)
SELECT
  count(*) AS stacked_coord_locations,
  sum(pt_count) AS stacked_coord_rows,
  count(*) FILTER (WHERE distinct_addr = 1) AS true_duplicate_stacked_locations,
  coalesce(sum(pt_count) FILTER (WHERE distinct_addr = 1), 0) AS true_duplicate_stacked_rows,
  count(*) FILTER (WHERE distinct_addr > 1) AS multi_unit_stacked_locations,
  coalesce(sum(pt_count) FILTER (WHERE distinct_addr > 1), 0) AS multi_unit_stacked_rows
FROM coord_groups;

-- Duplicate normalized full address strings (with spatial spread in feet)
WITH addr_dups AS (
  SELECT
    upper(btrim(regexp_replace("WHOLE_ADDRESS", '\s+', ' ', 'g'))) AS norm_addr,
    count(*) AS cnt,
    ST_MaxDistance(ST_Collect(geom_state_plane), ST_Collect(geom_state_plane)) AS max_spread_ft
  FROM flgis_fl_data.duval_addresses
  WHERE "EXPIRE_DATE" IS NULL
    AND "WHOLE_ADDRESS" IS NOT NULL
    AND btrim("WHOLE_ADDRESS") <> ''
    AND geom_state_plane IS NOT NULL
  GROUP BY 1
  HAVING count(*) > 1
)
SELECT
  count(*) AS dup_addr_groups,
  sum(cnt) AS dup_addr_total_rows,
  sum(cnt - 1) AS dup_addr_excess_rows,
  count(*) FILTER (WHERE max_spread_ft < 1) AS spread_lt_1ft,
  count(*) FILTER (WHERE max_spread_ft >= 1 AND max_spread_ft <= 100) AS spread_1_to_100ft,
  count(*) FILTER (WHERE max_spread_ft > 100) AS spread_gt_100ft
FROM addr_dups;

-- ----------------------------------------------------------------------------
-- 4. CROSS-LAYER: ADDRESSES VS PARCELS (EPSG:2236 GiST) & RE KEY SYNC
-- ----------------------------------------------------------------------------
WITH addr_parcel AS (
  SELECT
    a."OGC_FID",
    a."TRUE_LOCATION",
    btrim(coalesce(a."RE", '')) AS addr_re,
    count(p.parcel_feature_id) AS matched_parcels,
    bool_or(btrim(coalesce(a."RE", '')) = btrim(coalesce(p.re, ''))) AS re_exact_match,
    bool_or(split_part(btrim(coalesce(a."RE", '')), ' ', 1) = split_part(btrim(coalesce(p.re, '')), ' ', 1)) AS re_base_match
  FROM flgis_fl_data.duval_addresses a
  LEFT JOIN jax.parcels p
    ON ST_Intersects(p.geometry, a.geom_state_plane)
  WHERE a."EXPIRE_DATE" IS NULL
    AND a.geom_state_plane IS NOT NULL
  GROUP BY a."OGC_FID", a."TRUE_LOCATION", a."RE"
)
SELECT
  count(*) AS total_active_addr,
  count(*) FILTER (WHERE matched_parcels = 0) AS outside_all_parcels,
  count(*) FILTER (WHERE matched_parcels = 0 AND "TRUE_LOCATION" = 1) AS outside_true_loc_1,
  count(*) FILTER (WHERE matched_parcels = 0 AND "TRUE_LOCATION" = 2) AS outside_true_loc_2,
  count(*) FILTER (WHERE matched_parcels > 1) AS inside_multiple_parcels,
  count(*) FILTER (WHERE matched_parcels >= 1 AND addr_re <> '') AS inside_parcel_with_re,
  count(*) FILTER (WHERE matched_parcels >= 1 AND addr_re <> '' AND NOT re_exact_match) AS re_mismatch_total,
  count(*) FILTER (WHERE matched_parcels >= 1 AND addr_re <> '' AND NOT re_exact_match AND re_base_match) AS re_mismatch_same_base,
  count(*) FILTER (WHERE matched_parcels >= 1 AND addr_re <> '' AND NOT re_exact_match AND NOT re_base_match) AS re_mismatch_diff_base
FROM addr_parcel;

-- ----------------------------------------------------------------------------
-- 5. CROSS-LAYER: ADDRESSES VS ROAD CENTERLINES (KNN <-> ON GiST INDEX)
-- ----------------------------------------------------------------------------
WITH nearest_road AS (
  SELECT
    a."OGC_FID",
    ST_Distance(a.geom_state_plane, ST_Transform(r.geom, 2236)) AS dist_ft
  FROM flgis_fl_data.duval_addresses a
  CROSS JOIN LATERAL (
    SELECT geom
    FROM jax_opendata.tiger_roads r
    ORDER BY r.geom <-> a.geom
    LIMIT 1
  ) r
  WHERE a."EXPIRE_DATE" IS NULL
    AND a.geom IS NOT NULL
    AND a.geom_state_plane IS NOT NULL
)
SELECT
  count(*) AS checked_active_addr,
  count(*) FILTER (WHERE dist_ft > 250) AS gt_250ft,
  count(*) FILTER (WHERE dist_ft > 500) AS gt_500ft,
  count(*) FILTER (WHERE dist_ft > 1000) AS gt_1000ft,
  count(*) FILTER (WHERE dist_ft > 2640) AS gt_half_mile,
  round(percentile_cont(0.50) WITHIN GROUP (ORDER BY dist_ft)::numeric, 1) AS median_ft,
  round(percentile_cont(0.95) WITHIN GROUP (ORDER BY dist_ft)::numeric, 1) AS p95_ft,
  round(percentile_cont(0.99) WITHIN GROUP (ORDER BY dist_ft)::numeric, 1) AS p99_ft,
  round(max(dist_ft)::numeric, 1) AS max_ft
FROM nearest_road;

-- ----------------------------------------------------------------------------
-- 6. PARCEL SLIVERS, KEY UNIQUENESS & BUILDING FOOTPRINT CHECKS
-- ----------------------------------------------------------------------------
SELECT
  count(*) AS total_parcels,
  count(*) FILTER (WHERE geometry IS NOT NULL AND ST_Area(geometry) < 100) AS slivers_lt_100_sqft,
  count(*) FILTER (WHERE geometry IS NOT NULL AND ST_Area(geometry) < 10) AS slivers_lt_10_sqft,
  count(*) FILTER (WHERE geometry IS NOT NULL AND ST_Area(geometry) = 0) AS zero_area_parcels,
  count(*) - count(DISTINCT re) AS duplicate_re_rows,
  count(*) - count(DISTINCT strap) AS duplicate_strap_rows
FROM jax.parcels;

SELECT
  count(*) AS total_structures,
  count(*) FILTER (WHERE geom IS NOT NULL AND ST_Area(geom::geography) = 0) AS zero_area_structures,
  count(*) FILTER (WHERE sqfeet IS NULL OR sqfeet <= 0) AS missing_or_zero_sqfeet,
  count(*) FILTER (WHERE prop_addr IS NULL OR btrim(prop_addr) = '') AS missing_prop_addr
FROM jax_opendata.usa_structures;
