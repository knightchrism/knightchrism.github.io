-- ============================================================================
-- Evacuation Bridge Failure Points — Read-Only PostGIS Queries (Duval County)
-- Database: geoknight (PostgreSQL + PostGIS)
-- CRS: EPSG:2236 (NAD83 / Florida East, US survey feet)
-- Usage: psql "$DATABASE_URL" -f evac_bridges.sql
-- ============================================================================

-- 1. Geometry validity audit across all input layers
SELECT 'fdot_bridges' AS layer, COUNT(*) AS rows, COUNT(*) FILTER (WHERE NOT ST_IsValid(geom)) AS invalid
FROM jax_opendata.fdot_bridges
UNION ALL
SELECT 'fdot_rail_crossings', COUNT(*), COUNT(*) FILTER (WHERE NOT ST_IsValid(geom))
FROM jax_opendata.fdot_rail_crossings
UNION ALL
SELECT 'coj_evacuation_zones', COUNT(*), COUNT(*) FILTER (WHERE NOT ST_IsValid(geom))
FROM jax_opendata.coj_evacuation_zones
UNION ALL
SELECT 'tiger_roads', COUNT(*), COUNT(*) FILTER (WHERE NOT ST_IsValid(geom))
FROM jax_opendata.tiger_roads
UNION ALL
SELECT 'evac_routes_duval', COUNT(*), COUNT(*) FILTER (WHERE NOT ST_IsValid(geom))
FROM fl_trans_state.evac_routes
WHERE UPPER(county_name) LIKE '%DUVAL%' OR county_geoid = '12031'
UNION ALL
SELECT 'duval_addresses', COUNT(*), COUNT(*) FILTER (WHERE geom_state_plane IS NULL OR NOT ST_IsValid(geom_state_plane))
FROM flgis_fl_data.duval_addresses
ORDER BY 1;

-- 2. In-Duval addresses by City of Jacksonville evacuation zone (A–F)
--    ST_Subdivide splits large multipolygons for fast indexed point-in-polygon joins.
WITH sub_zones AS (
    SELECT evac_type,
           ST_Transform(ST_Subdivide(ST_MakeValid(geom), 256), 2236) AS geom_2236
    FROM jax_opendata.coj_evacuation_zones
),
duval AS (
    SELECT ST_Transform(geom, 2236) AS geom_2236
    FROM fl_base.tiger_county
    WHERE geoid = '12031'
),
tagged AS (
    SELECT a."OGC_FID" AS ogc_fid,
           COALESCE(MIN(z.evac_type), 'OUTSIDE A-F') AS evac_zone
    FROM flgis_fl_data.duval_addresses a
    JOIN duval d ON ST_Intersects(a.geom_state_plane, d.geom_2236)
    LEFT JOIN sub_zones z ON ST_Intersects(a.geom_state_plane, z.geom_2236)
    WHERE a.geom_state_plane IS NOT NULL AND ST_IsValid(a.geom_state_plane)
    GROUP BY a."OGC_FID"
)
SELECT evac_zone,
       COUNT(*) AS addresses,
       ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 2) AS pct_of_duval
FROM tagged
GROUP BY evac_zone
ORDER BY evac_zone;

-- 3. Duval FEMA NSS emergency shelters overlaid with COJ evacuation zones
WITH duval_shelters AS (
    SELECT gid, shelter_id, shelter_na, city, evacuation,
           ST_Transform(geom, 2236) AS geom_2236
    FROM fl_civic.fema_nss_emergency_shelters
    WHERE fips_code = '12031' OR UPPER(county_par) LIKE '%DUVAL%'
),
sub_zones AS (
    SELECT evac_type,
           ST_Transform(ST_Subdivide(ST_MakeValid(geom), 256), 2236) AS geom_2236
    FROM jax_opendata.coj_evacuation_zones
),
sh_tagged AS (
    SELECT s.gid, s.evacuation,
           COALESCE(MIN(z.evac_type), 'OUTSIDE A-F') AS evac_zone
    FROM duval_shelters s
    LEFT JOIN sub_zones z ON ST_Intersects(s.geom_2236, z.geom_2236)
    GROUP BY s.gid, s.evacuation
)
SELECT evac_zone,
       COUNT(*) AS shelters,
       COALESCE(SUM(evacuation), 0) AS listed_evac_capacity
FROM sh_tagged
GROUP BY evac_zone
ORDER BY evac_zone;

-- 4. At-grade FDOT rail crossings within 100 ft of Florida evacuation routes in Duval
WITH duval_evac AS (
    SELECT r.gid, r.route_name, ST_Transform(r.geom, 2236) AS geom_2236
    FROM fl_trans_state.evac_routes r
    JOIN fl_base.tiger_county c ON c.geoid = '12031'
    WHERE ST_Intersects(r.geom, c.geom)
)
SELECT COUNT(DISTINCT x.gid) AS rail_crossings_on_evac_routes
FROM jax_opendata.fdot_rail_crossings x
JOIN duval_evac e ON ST_DWithin(ST_Transform(x.geom, 2236), e.geom_2236, 100.0);

-- 5. Longest FDOT bridge structures in Duval with mapped water crossings
SELECT b.structure_ AS structure_no,
       b.roadway,
       b.road_side,
       ROUND(ST_Length(ST_Transform(b.geom, 2236))::numeric, 1) AS length_ft,
       STRING_AGG(DISTINCT w.fullname, ', ') FILTER (WHERE w.fullname IS NOT NULL) AS water_crossed
FROM jax_opendata.fdot_bridges b
LEFT JOIN jax_opendata.tiger_areawater w
       ON ST_DWithin(ST_Transform(b.geom, 2236), ST_Transform(w.geom, 2236), 60.0)
GROUP BY b.gid, b.structure_, b.roadway, b.road_side, b.geom
ORDER BY length_ft DESC
LIMIT 20;
