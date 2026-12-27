-- =============================================================================
-- Traffic Crash Hotspot Clustering with PostGIS ST_ClusterDBSCAN
-- 100% READ-ONLY SQL suite for PostgreSQL 14+ / PostGIS 3.2+
-- Projected CRS: EPSG:2236 (NAD83 / Florida East, US survey feet)
-- =============================================================================
SET default_transaction_read_only = on;

-- -----------------------------------------------------------------------------
-- 1. Pre-flight QA check: geometry validity, date span, and coordinate outliers
-- -----------------------------------------------------------------------------
WITH pts AS (
  SELECT
    gid,
    cmnincidentnbr,
    crashtype,
    victimcount,
    crashdatetime,
    ST_GeometryN(geom, 1) AS pt
  FROM jax_opendata.jso_traffic_crashes
)
SELECT
  COUNT(*) AS total_rows,
  COUNT(DISTINCT cmnincidentnbr) AS distinct_incidents,
  COUNT(*) FILTER (WHERE pt IS NULL OR NOT ST_IsValid(pt)) AS invalid_geom,
  MIN(crashdatetime AT TIME ZONE 'America/New_York') AS min_dt_et,
  MAX(crashdatetime AT TIME ZONE 'America/New_York') AS max_dt_et,
  COUNT(*) FILTER (
    WHERE NOT (ST_X(pt) BETWEEN -82.15 AND -81.30 AND ST_Y(pt) BETWEEN 30.05 AND 30.65)
  ) AS outside_duval_bbox,
  COUNT(*) FILTER (WHERE crashtype = 'FATALITY') AS fatal_crashes,
  SUM(COALESCE(victimcount, 0)) AS total_victims
FROM pts;

-- -----------------------------------------------------------------------------
-- 2. ST_ClusterDBSCAN sensitivity matrix (eps_ft x minpoints in EPSG:2236)
--    Compare intersection scale (150 ft), approach scale (250 ft), and
--    corridor chaining (400 ft) across minpoints = 25, 50, 100.
-- -----------------------------------------------------------------------------
WITH valid_crashes AS (
  SELECT
    gid,
    crashtype,
    ST_Transform(ST_GeometryN(geom, 1), 2236) AS g2236
  FROM jax_opendata.jso_traffic_crashes
  WHERE ST_X(ST_GeometryN(geom, 1)) BETWEEN -82.15 AND -81.30
    AND ST_Y(ST_GeometryN(geom, 1)) BETWEEN 30.05 AND 30.65
),
runs AS (
  SELECT 150 AS eps_ft,  25 AS min_pts, crashtype, ST_ClusterDBSCAN(g2236, 150,  25) OVER () AS cid FROM valid_crashes
  UNION ALL
  SELECT 150,  50, crashtype, ST_ClusterDBSCAN(g2236, 150,  50) OVER () FROM valid_crashes
  UNION ALL
  SELECT 150, 100, crashtype, ST_ClusterDBSCAN(g2236, 150, 100) OVER () FROM valid_crashes
  UNION ALL
  SELECT 250,  25, crashtype, ST_ClusterDBSCAN(g2236, 250,  25) OVER () FROM valid_crashes
  UNION ALL
  SELECT 250,  50, crashtype, ST_ClusterDBSCAN(g2236, 250,  50) OVER () FROM valid_crashes
  UNION ALL
  SELECT 250, 100, crashtype, ST_ClusterDBSCAN(g2236, 250, 100) OVER () FROM valid_crashes
  UNION ALL
  SELECT 400,  25, crashtype, ST_ClusterDBSCAN(g2236, 400,  25) OVER () FROM valid_crashes
  UNION ALL
  SELECT 400,  50, crashtype, ST_ClusterDBSCAN(g2236, 400,  50) OVER () FROM valid_crashes
  UNION ALL
  SELECT 400, 100, crashtype, ST_ClusterDBSCAN(g2236, 400, 100) OVER () FROM valid_crashes
),
cluster_sizes AS (
  SELECT eps_ft, min_pts, cid, COUNT(*) AS cnt
  FROM runs
  WHERE cid IS NOT NULL
  GROUP BY eps_ft, min_pts, cid
)
SELECT
  r.eps_ft,
  r.min_pts,
  COUNT(DISTINCT r.cid) AS n_clusters,
  COUNT(*) FILTER (WHERE r.cid IS NOT NULL) AS clustered_crashes,
  ROUND(100.0 * COUNT(*) FILTER (WHERE r.cid IS NOT NULL) / COUNT(*), 2) AS pct_clustered,
  COUNT(*) FILTER (WHERE r.cid IS NOT NULL AND r.crashtype = 'FATALITY') AS clustered_fatals,
  (SELECT MAX(cnt) FROM cluster_sizes cs
   WHERE cs.eps_ft = r.eps_ft AND cs.min_pts = r.min_pts) AS max_cluster,
  (SELECT PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY cnt)::int FROM cluster_sizes cs
   WHERE cs.eps_ft = r.eps_ft AND cs.min_pts = r.min_pts) AS median_cluster
FROM runs r
GROUP BY r.eps_ft, r.min_pts
ORDER BY r.eps_ft, r.min_pts;

-- -----------------------------------------------------------------------------
-- 3. Primary hotspot clustering (eps = 150 ft, minpoints = 50)
--    Joined to FDOT intersections, FDOT traffic signals, 2025 FDOT AADT,
--    and Census TIGER/Line road names.
-- -----------------------------------------------------------------------------
WITH valid_crashes AS (
  SELECT
    gid,
    crashtype,
    victimcount,
    ST_Transform(ST_GeometryN(geom, 1), 2236) AS g2236
  FROM jax_opendata.jso_traffic_crashes
  WHERE ST_X(ST_GeometryN(geom, 1)) BETWEEN -82.15 AND -81.30
    AND ST_Y(ST_GeometryN(geom, 1)) BETWEEN 30.05 AND 30.65
),
clustered AS (
  SELECT
    *,
    ST_ClusterDBSCAN(g2236, eps => 150, minpoints => 50) OVER () AS cid
  FROM valid_crashes
),
agg AS (
  SELECT
    cid,
    COUNT(*) AS crashes,
    COUNT(*) FILTER (WHERE crashtype = 'FATALITY') AS fatals,
    SUM(COALESCE(victimcount, 0)) AS victims,
    ROUND(ST_MaxDistance(ST_Collect(g2236), ST_Collect(g2236))::numeric, 0) AS span_ft,
    ST_Centroid(ST_Collect(g2236)) AS cent_2236,
    ST_Transform(ST_Centroid(ST_Collect(g2236)), 4326) AS cent_4326,
    ST_AsGeoJSON(ST_Transform(ST_ConvexHull(ST_Collect(g2236)), 4326), 5) AS hull_geojson
  FROM clustered
  WHERE cid IS NOT NULL
  GROUP BY cid
)
SELECT
  ROW_NUMBER() OVER (ORDER BY a.crashes DESC, a.fatals DESC) AS rank,
  a.crashes,
  a.fatals,
  a.victims,
  a.span_ft,
  ROUND(ST_X(a.cent_4326)::numeric, 5) AS lon,
  ROUND(ST_Y(a.cent_4326)::numeric, 5) AS lat,
  (SELECT fi.intsec_roa
   FROM jax_opendata.fdot_intersections fi
   ORDER BY ST_Transform(fi.geom, 2236) <-> a.cent_2236
   LIMIT 1) AS nearest_fdot_intersection,
  (SELECT ROUND(ST_Distance(ST_Transform(fi.geom, 2236), a.cent_2236)::numeric, 0)
   FROM jax_opendata.fdot_intersections fi
   ORDER BY ST_Transform(fi.geom, 2236) <-> a.cent_2236
   LIMIT 1) AS fdot_dist_ft,
  (SELECT ROUND(ST_Distance(ST_Transform(ts.geom, 2236), a.cent_2236)::numeric, 0)
   FROM jax_opendata.fdot_traffic_signals ts
   ORDER BY ST_Transform(ts.geom, 2236) <-> a.cent_2236
   LIMIT 1) AS signal_dist_ft,
  (SELECT fa.aadt
   FROM jax_opendata.fdot_aadt fa
   WHERE ST_DWithin(ST_Transform(fa.geom, 2236), a.cent_2236, 500)
   ORDER BY fa.aadt DESC NULLS LAST
   LIMIT 1) AS max_nearby_aadt,
  (SELECT STRING_AGG(DISTINCT r.fullname, ' / ')
   FROM jax_opendata.tiger_roads r
   WHERE r.fullname IS NOT NULL AND r.fullname <> ''
     AND ST_DWithin(ST_Transform(r.geom, 2236), a.cent_2236, 350)) AS nearby_roads,
  a.hull_geojson
FROM agg a
ORDER BY a.crashes DESC, a.fatals DESC;

-- -----------------------------------------------------------------------------
-- 4. Hour-of-day profile (Eastern Time): total crashes vs. fatal crashes
-- -----------------------------------------------------------------------------
SELECT
  EXTRACT(HOUR FROM crashdatetime AT TIME ZONE 'America/New_York')::int AS hour_et,
  COUNT(*) AS crashes,
  COUNT(*) FILTER (WHERE crashtype = 'FATALITY') AS fatal_crashes,
  ROUND(100.0 * COUNT(*) FILTER (WHERE crashtype = 'FATALITY') / COUNT(*), 3) AS fatal_pct
FROM jax_opendata.jso_traffic_crashes
WHERE ST_X(ST_GeometryN(geom, 1)) BETWEEN -82.15 AND -81.30
  AND ST_Y(ST_GeometryN(geom, 1)) BETWEEN 30.05 AND 30.65
GROUP BY 1
ORDER BY 1;
