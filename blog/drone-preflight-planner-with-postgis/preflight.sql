-- GeoKnight GIS: Drone Preflight Airspace & Obstacle Screening (Read-Only)
-- Target: PostGIS database containing FAA UASFM, DOF, Class Airspace, NSUFR,
--         Special Use Airspace, Airports, TFR snapshots, and USGS 3DEP catalog.
-- Usage:  psql "$DATABASE_URL" -f preflight.sql

-- 1. County-wide UASFM ceiling area breakdown (Duval County, FL; EPSG:32617)
WITH duval AS (
  SELECT ST_Transform(geom, 32617) AS g32617, geom AS g4326
  FROM fl_base.tiger_county
  WHERE statefp = '12' AND countyfp = '031'
),
duval_area AS (
  SELECT ST_Area(g32617) / 2589988.110336 AS total_sqmi FROM duval
),
cells AS (
  SELECT u.ceiling_ft,
         ST_Intersection(ST_Transform(u.geom, 32617), d.g32617) AS geom_clip
  FROM fl_uas.uasfm_grid u
  JOIN duval d ON ST_Intersects(u.geom, d.g4326)
)
SELECT c.ceiling_ft,
       COUNT(*) AS cell_count,
       ROUND((ST_Area(ST_Union(c.geom_clip)) / 2589988.110336)::numeric, 2) AS area_sqmi,
       ROUND((100.0 * ST_Area(ST_Union(c.geom_clip)) / 2589988.110336 / a.total_sqmi)::numeric, 2) AS pct_county
FROM cells c, duval_area a
GROUP BY c.ceiling_ft, a.total_sqmi
ORDER BY c.ceiling_ft;

-- 2. County-wide FAA Digital Obstacle File (DOF) summary
WITH duval AS (
  SELECT geom FROM fl_base.tiger_county WHERE statefp = '12' AND countyfp = '031'
)
SELECT COUNT(*) AS total_obstacles,
       COUNT(*) FILTER (WHERE o.agl_ft >= 200) AS agl_200_plus,
       COUNT(*) FILTER (WHERE o.agl_ft >= 400) AS agl_400_plus,
       MAX(o.agl_ft) AS max_agl_ft,
       MAX(o.amsl_ft) AS max_amsl_ft
FROM fl_uas.dof_obstacles o
JOIN duval d ON ST_Intersects(o.geom, d.geom);

-- 3. Site-level UASFM ceiling check (Ed Austin Regional Park, gid = 40)
WITH site AS (
  SELECT ST_Transform(geom, 32617) AS g32617, geom AS g4326
  FROM jax_opendata.coj_parks
  WHERE name = 'Ed Austin Regional Park'
)
SELECT u.ceiling_ft,
       u.apt1_faaid,
       u.apt1_icao,
       u.apt1_name,
       u.airspace_1 AS airspace_class,
       u.apt1_laanc,
       u.map_eff,
       ROUND((ST_Area(ST_Intersection(ST_Transform(u.geom, 32617), s.g32617)) / 4046.8564224)::numeric, 2) AS overlap_acres,
       ROUND((100.0 * ST_Area(ST_Intersection(ST_Transform(u.geom, 32617), s.g32617)) / ST_Area(s.g32617))::numeric, 1) AS pct_site
FROM fl_uas.uasfm_grid u
JOIN site s ON ST_Intersects(u.geom, s.g4326)
ORDER BY u.ceiling_ft, overlap_acres DESC;

-- 4. Obstacles within 1 nautical mile (1,852 m) of the survey site
WITH site AS (
  SELECT ST_Transform(geom, 32617) AS g32617, geom AS g4326
  FROM jax_opendata.coj_parks
  WHERE name = 'Ed Austin Regional Park'
)
SELECT o.oas_number,
       o.type_code,
       o.agl_ft,
       o.amsl_ft,
       o.lighting,
       o.marking,
       ROUND(ST_Distance(ST_Transform(o.geom, 32617), s.g32617)::numeric, 1) AS dist_m,
       ST_Intersects(o.geom, s.g4326) AS inside_site
FROM fl_uas.dof_obstacles o, site s
WHERE ST_DWithin(ST_Transform(o.geom, 32617), s.g32617, 1852)
ORDER BY dist_m ASC;

-- 5. NSUFR, Special Use Airspace, and TFR snapshot screening for the site
WITH site AS (
  SELECT ST_Transform(geom, 32617) AS g32617, geom AS g4326
  FROM jax_opendata.coj_parks
  WHERE name = 'Ed Austin Regional Park'
)
SELECT 'NSUFR' AS layer, COUNT(*) AS overlaps
FROM fl_uas.nsufr n, site s WHERE ST_Intersects(n.geom, s.g4326)
UNION ALL
SELECT 'SUA', COUNT(*)
FROM fl_uas.special_use_airspace u, site s WHERE ST_Intersects(u.geom, s.g4326)
UNION ALL
SELECT 'TFR_SNAPSHOT', COUNT(*)
FROM fl_uas.active_tfrs t, site s WHERE ST_Intersects(t.geom, s.g4326);

-- 6. Identify USGS 3DEP 1 m DEM Cloud Optimized GeoTIFFs covering the site (+600 m)
WITH site AS (
  SELECT ST_Buffer(ST_Transform(geom, 26917), 600) AS gbuf
  FROM jax_opendata.coj_parks
  WHERE name = 'Ed Austin Regional Park'
)
SELECT r.raster_id, r.vintage, r.epsg, r.res_x, r.is_cog, r.source_url
FROM fl_base.raster_catalog r, site s
WHERE r.dataset_id = 'usgs_3dep_1m'
  AND ST_Intersects(ST_Transform(r.footprint, 26917), s.gbuf);
