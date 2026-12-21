-- Grocery-access gaps in Duval County (Jacksonville, FL) from Overture Maps Places
-- DuckDB 2.0.0 with the spatial and httpfs extensions. Run from an empty folder:
--   python grocery_gaps_fetch.py   (or the duckdb CLI: duckdb < grocery_gaps.sql)
-- Then run analyze.py for the store cleaning, distances, and tables.

INSTALL spatial; LOAD spatial;
INSTALL httpfs;  LOAD httpfs;
SET s3_region = 'us-west-2';

-- 1. Stream only the places near Duval County. The bbox columns are stored in
--    each Parquet row group, so DuckDB skips the rest of the 16 files.
--    Box = Duval County bounds expanded by 10 km, so stores just over the
--    county line can be the nearest store for a tract near the edge.
COPY (
  SELECT id,
         names."primary"                       AS name,
         brand.names."primary"                 AS brand,
         basic_category,
         taxonomy."primary"                    AS tax_primary,
         taxonomy.hierarchy                    AS hierarchy,
         taxonomy.alternates                   AS alternates,
         confidence,
         operating_status,
         addresses[1].freeform                 AS addr,
         addresses[1].locality                 AS locality,
         addresses[1].postcode                 AS postcode,
         list_transform(sources, lambda s: s.dataset) AS datasets,
         ST_X(geometry) AS lon,
         ST_Y(geometry) AS lat
  FROM read_parquet('s3://overturemaps-us-west-2/release/2026-12-16.0/theme=places/type=place/*',
                    hive_partitioning = 1)
  WHERE bbox.xmin BETWEEN -82.1534 AND -81.2126
    AND bbox.ymin BETWEEN  30.0135 AND  30.6765
) TO 'buffer10km_places.csv' (HEADER, DELIMITER ',');

-- 2. What categories does Overture give these places?
SELECT taxonomy."primary" AS category,
       count(*) AS records,
       count(*) FILTER (WHERE operating_status = 'permanently_closed') AS permanently_closed
FROM read_parquet('s3://overturemaps-us-west-2/release/2026-12-16.0/theme=places/type=place/*')
WHERE bbox.xmin BETWEEN -82.1534 AND -81.2126
  AND bbox.ymin BETWEEN  30.0135 AND  30.6765
  AND taxonomy."primary" IN ('grocery_store', 'supermarket', 'superstore', 'convenience_store',
                            'gas_station', 'discount_store', 'warehouse_club_store',
                            'international_grocery_store', 'asian_grocery_store')
GROUP BY 1 ORDER BY 2 DESC;

-- 3. Source licenses on the places in that box (for attribution).
SELECT s.dataset, s.license, count(*) AS n
FROM read_parquet('s3://overturemaps-us-west-2/release/2026-12-16.0/theme=places/type=place/*'),
     unnest(sources) AS t(s)
WHERE bbox.xmin BETWEEN -82.1534 AND -81.2126
  AND bbox.ymin BETWEEN  30.0135 AND  30.6765
GROUP BY 1, 2 ORDER BY 3 DESC;
