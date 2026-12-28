-- ============================================================================
-- Fire & EMS Road-Network Drive-Time Analysis (Read-Only PostGIS SQL)
-- Target CRS: EPSG:2236 (NAD83 / Florida East, US survey feet)
-- Usage: psql "$DATABASE_URL" -f fire_drivetimes.sql
-- ============================================================================

-- 1. Pre-flight data quality & county containment audit
WITH duval AS (
  SELECT ST_Subdivide(ST_Transform(geom, 2236), 64) AS g
  FROM fl_base.tiger_county
  WHERE statefp = '12' AND countyfp = '031'
)
SELECT 'hifld_fire_ems_stations' AS layer,
       COUNT(*) AS total_rows,
       COUNT(*) FILTER (WHERE geom IS NULL OR ST_IsEmpty(geom)) AS null_geom,
       COUNT(*) FILTER (WHERE geom IS NOT NULL AND NOT ST_IsValid(geom)) AS invalid_geom,
       COUNT(*) FILTER (
         WHERE EXISTS (SELECT 1 FROM duval d WHERE ST_Intersects(ST_Transform(geom, 2236), d.g))
       ) AS in_duval
FROM jax_opendata.hifld_fire_ems_stations
UNION ALL
SELECT 'tiger_roads',
       COUNT(*),
       COUNT(*) FILTER (WHERE geom IS NULL OR ST_IsEmpty(geom)),
       COUNT(*) FILTER (WHERE geom IS NOT NULL AND NOT ST_IsValid(geom)),
       COUNT(*)
FROM jax_opendata.tiger_roads
UNION ALL
SELECT 'duval_addresses',
       COUNT(*),
       COUNT(*) FILTER (WHERE geom IS NULL OR ST_IsEmpty(geom)),
       COUNT(*) FILTER (WHERE geom IS NOT NULL AND NOT ST_IsValid(geom)),
       COUNT(*) FILTER (
         WHERE EXISTS (SELECT 1 FROM duval d WHERE ST_Intersects(geom_state_plane, d.g))
       )
FROM flgis_fl_data.duval_addresses;


-- 2. Road network MTFCC breakdown (identify non-motorized paths to exclude)
SELECT mtfcc,
       COUNT(*) AS edge_features,
       ROUND((SUM(ST_Length(ST_Transform(geom, 2236))) / 5280.0)::numeric, 1) AS total_miles
FROM jax_opendata.tiger_roads
GROUP BY mtfcc
ORDER BY edge_features DESC;


-- 3. Naive straight-line coverage baseline (1.5-mi ISO & 2.0-mi buffers)
--    ST_Subdivide speeds up point-in-polygon checks by ~100x on large polygons.
WITH duval_parts AS (
  SELECT ST_Subdivide(ST_Transform(geom, 2236), 64) AS g
  FROM fl_base.tiger_county
  WHERE statefp = '12' AND countyfp = '031'
),
stations AS (
  SELECT h.gid,
         ST_PointOnSurface(ST_Transform(h.geom, 2236)) AS g2236
  FROM jax_opendata.hifld_fire_ems_stations h
  WHERE EXISTS (
    SELECT 1 FROM duval_parts dp
    WHERE ST_Intersects(ST_Transform(h.geom, 2236), dp.g)
  )
),
buf_1_5_mi AS (
  SELECT ST_Subdivide(ST_Union(ST_Buffer(g2236, 7920)), 64) AS g FROM stations
),
buf_2_0_mi AS (
  SELECT ST_Subdivide(ST_Union(ST_Buffer(g2236, 10560)), 64) AS g FROM stations
)
SELECT COUNT(*) AS valid_duval_addresses,
       COUNT(*) FILTER (
         WHERE EXISTS (SELECT 1 FROM buf_1_5_mi b WHERE ST_Intersects(a.geom_state_plane, b.g))
       ) AS within_1_5_mi_straight,
       COUNT(*) FILTER (
         WHERE EXISTS (SELECT 1 FROM buf_2_0_mi b WHERE ST_Intersects(a.geom_state_plane, b.g))
       ) AS within_2_0_mi_straight
FROM flgis_fl_data.duval_addresses a
WHERE EXISTS (SELECT 1 FROM duval_parts dp WHERE ST_Intersects(a.geom_state_plane, dp.g));


-- 4. Extract motor-vehicle road edges in EPSG:2236 (excluding S1710 walkways & S1820 bike paths)
SELECT r.gid,
       COALESCE(r.fullname, '') AS fullname,
       r.mtfcc,
       ROUND(ST_Length(ST_Transform(r.geom, 2236))::numeric, 2) AS length_ft,
       ST_AsText(ST_GeometryN(ST_Transform(r.geom, 2236), 1), 1) AS wkt_2236
FROM jax_opendata.tiger_roads r
WHERE r.mtfcc NOT IN ('S1710', 'S1820')
ORDER BY r.gid;


-- 5. Extract valid Duval County addresses with exact PostGIS KNN (<->) nearest station
--    (Sample / export query; run_drivetimes.py reads stations, roads, and addresses directly.)
WITH duval_parts AS (
  SELECT ST_Subdivide(ST_Transform(geom, 2236), 64) AS g
  FROM fl_base.tiger_county
  WHERE statefp = '12' AND countyfp = '031'
),
stations AS (
  SELECT h.gid, h.name,
         ST_PointOnSurface(ST_Transform(h.geom, 2236)) AS g2236
  FROM jax_opendata.hifld_fire_ems_stations h
  WHERE EXISTS (
    SELECT 1 FROM duval_parts dp
    WHERE ST_Intersects(ST_Transform(h.geom, 2236), dp.g)
  )
)
SELECT a."OGC_FID" AS ogc_fid,
       ROUND(ST_X(a.geom_state_plane)::numeric, 1) AS x_2236,
       ROUND(ST_Y(a.geom_state_plane)::numeric, 1) AS y_2236,
       COALESCE(TRIM(a."NEIGHBOR"), '') AS neighbor,
       COALESCE(TRIM(a."ZIPCODE"), '') AS zipcode,
       nn.gid AS nearest_station_gid,
       ROUND(nn.dist_ft::numeric, 1) AS straight_dist_ft
FROM flgis_fl_data.duval_addresses a
CROSS JOIN LATERAL (
  SELECT s.gid, ST_Distance(a.geom_state_plane, s.g2236) AS dist_ft
  FROM stations s
  ORDER BY a.geom_state_plane <-> s.g2236
  LIMIT 1
) nn
WHERE EXISTS (SELECT 1 FROM duval_parts dp WHERE ST_Intersects(a.geom_state_plane, dp.g))
LIMIT 25;
