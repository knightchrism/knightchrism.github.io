#!/usr/bin/env python3
"""
Read-only Python + PostGIS Spatial QA/QC Validator
GeoKnight GIS | https://geoknightgis.com/blog/spatial-qaqc-with-postgis/

Connects to any PostgreSQL/PostGIS database using standard libpq environment
variables (PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD), enforces a strictly
read-only session, runs geometry, attribute, key-uniqueness, and cross-layer
spatial integrity checks, and exports:
  - qaqc_summary.json  (machine-readable quality-gate report)
  - qaqc_summary.csv   (flat table for dashboards / spreadsheets)
  - qaqc_flagged.geojson (optional GeoJSON of flagged points for QGIS review)

Requirements:
  pip install psycopg[binary]   # or psycopg2-binary

Example:
  export PGHOST=localhost PGPORT=5432 PGDATABASE=gis PGUSER=gis_readonly
  python3 run_qaqc.py --out-dir ./qaqc_report --export-geojson
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

try:
    import psycopg
    from psycopg.rows import dict_row

    DRIVER = "psycopg3"
except ImportError:
    try:
        import psycopg2 as psycopg  # type: ignore
        import psycopg2.extras  # type: ignore

        DRIVER = "psycopg2"
    except ImportError:
        sys.exit("Install psycopg (pip install 'psycopg[binary]') or psycopg2-binary.")


def connect_readonly() -> Any:
    """Open a strictly read-only PostgreSQL connection via PG* env vars."""
    conn_kwargs = {
        "host": os.environ.get("PGHOST", "localhost"),
        "port": int(os.environ.get("PGPORT", "5432")),
        "dbname": os.environ.get("PGDATABASE", "postgres"),
        "user": os.environ.get("PGUSER", os.environ.get("USER", "postgres")),
    }
    if os.environ.get("PGPASSWORD"):
        conn_kwargs["password"] = os.environ["PGPASSWORD"]

    if DRIVER == "psycopg3":
        conn = psycopg.connect(**conn_kwargs, row_factory=dict_row)
        conn.read_only = True
        conn.autocommit = True
    else:
        conn = psycopg.connect(**conn_kwargs)
        conn.set_session(readonly=True, autocommit=True)
    return conn


def fetch_all(conn: Any, sql: str) -> list[dict[str, Any]]:
    if DRIVER == "psycopg3":
        with conn.cursor() as cur:
            cur.execute(sql)
            return [dict(r) for r in cur.fetchall()]
    with conn.cursor(cursor_factory=psycopg.extras.RealDictCursor) as cur:
        cur.execute(sql)
        return [dict(r) for r in cur.fetchall()]


def run_audit(
    conn: Any,
    addresses: str,
    parcels: str,
    roads: str,
    structures: str,
    bbox: tuple[float, float, float, float],
    road_dist_ft: float,
    sliver_sqft: float,
    skip_road_knn: bool = False,
) -> dict[str, Any]:
    minx, miny, maxx, maxy = bbox
    results: dict[str, Any] = {
        "audited_at_utc": datetime.now(timezone.utc).isoformat(),
        "tables": {
            "addresses": addresses,
            "parcels": parcels,
            "roads": roads,
            "structures": structures,
        },
        "parameters": {
            "bbox_wgs84": list(bbox),
            "road_distance_threshold_ft": road_dist_ft,
            "parcel_sliver_threshold_sqft": sliver_sqft,
        },
    }

    ver = fetch_all(conn, "SELECT version() AS pg, PostGIS_Full_Version() AS postgis;")[0]
    results["database"] = ver

    # 1. Geometry health across all four layers
    results["geometry_health"] = fetch_all(
        conn,
        f"""
        SELECT '{addresses}' AS layer,
               count(*) AS total_rows,
               count(*) FILTER (WHERE geom_state_plane IS NULL) AS null_geom,
               count(*) FILTER (WHERE geom_state_plane IS NOT NULL AND ST_IsEmpty(geom_state_plane)) AS empty_geom,
               count(*) FILTER (WHERE geom_state_plane IS NOT NULL AND NOT ST_IsValid(geom_state_plane)) AS invalid_geom,
               count(*) FILTER (
                 WHERE geom IS NOT NULL AND (ST_X(geom) < {minx} OR ST_X(geom) > {maxx} OR ST_Y(geom) < {miny} OR ST_Y(geom) > {maxy})
               ) AS bbox_outliers
        FROM {addresses}
        UNION ALL
        SELECT '{parcels}', count(*),
               count(*) FILTER (WHERE geometry IS NULL),
               count(*) FILTER (WHERE geometry IS NOT NULL AND ST_IsEmpty(geometry)),
               count(*) FILTER (WHERE geometry IS NOT NULL AND NOT ST_IsValid(geometry)),
               count(*) FILTER (WHERE geometry IS NOT NULL AND NOT ST_Intersects(geometry, ST_Transform(ST_MakeEnvelope({minx},{miny},{maxx},{maxy},4326), 2236)))
        FROM {parcels}
        UNION ALL
        SELECT '{roads}', count(*),
               count(*) FILTER (WHERE geom IS NULL),
               count(*) FILTER (WHERE geom IS NOT NULL AND ST_IsEmpty(geom)),
               count(*) FILTER (WHERE geom IS NOT NULL AND NOT ST_IsValid(geom)),
               count(*) FILTER (WHERE geom IS NOT NULL AND NOT ST_Intersects(geom, ST_MakeEnvelope({minx},{miny},{maxx},{maxy},4326)))
        FROM {roads}
        UNION ALL
        SELECT '{structures}', count(*),
               count(*) FILTER (WHERE geom IS NULL),
               count(*) FILTER (WHERE geom IS NOT NULL AND ST_IsEmpty(geom)),
               count(*) FILTER (WHERE geom IS NOT NULL AND NOT ST_IsValid(geom)),
               count(*) FILTER (WHERE geom IS NOT NULL AND NOT ST_Intersects(geom, ST_MakeEnvelope({minx},{miny},{maxx},{maxy},4326)))
        FROM {structures};
        """,
    )

    # 2. Address attributes & duplicates
    results["address_attributes"] = fetch_all(
        conn,
        f"""
        SELECT
          count(*) AS total_rows,
          count(*) FILTER (WHERE "EXPIRE_DATE" IS NULL) AS active_rows,
          count(*) FILTER (WHERE "EXPIRE_DATE" IS NOT NULL) AS expired_rows,
          count(*) FILTER (WHERE "EXPIRE_DATE" IS NULL AND ("WHOLE_ADDRESS" IS NULL OR btrim("WHOLE_ADDRESS") = '')) AS missing_whole_addr,
          count(*) FILTER (WHERE "EXPIRE_DATE" IS NULL AND ("RE" IS NULL OR btrim("RE") = '')) AS missing_re,
          count(*) FILTER (
            WHERE "EXPIRE_DATE" IS NULL AND "ANOMALY" IS NOT NULL AND btrim("ANOMALY"::text) <> ''
              AND upper(btrim("ANOMALY"::text)) NOT IN ('N','NO','NONE','0','FALSE')
          ) AS source_anomaly_flagged
        FROM {addresses};
        """,
    )[0]

    results["address_duplicates"] = fetch_all(
        conn,
        f"""
        WITH addr_dups AS (
          SELECT upper(btrim(regexp_replace("WHOLE_ADDRESS", '\\s+', ' ', 'g'))) AS norm_addr,
                 count(*) AS cnt,
                 ST_MaxDistance(ST_Collect(geom_state_plane), ST_Collect(geom_state_plane)) AS max_spread_ft
          FROM {addresses}
          WHERE "EXPIRE_DATE" IS NULL AND "WHOLE_ADDRESS" IS NOT NULL AND btrim("WHOLE_ADDRESS") <> '' AND geom_state_plane IS NOT NULL
          GROUP BY 1
          HAVING count(*) > 1
        )
        SELECT
          count(*) AS dup_addr_groups,
          coalesce(sum(cnt), 0) AS dup_addr_total_rows,
          coalesce(sum(cnt - 1), 0) AS dup_addr_excess_rows,
          count(*) FILTER (WHERE max_spread_ft < 1) AS spread_lt_1ft,
          count(*) FILTER (WHERE max_spread_ft >= 1 AND max_spread_ft <= 100) AS spread_1_to_100ft,
          count(*) FILTER (WHERE max_spread_ft > 100) AS spread_gt_100ft
        FROM addr_dups;
        """,
    )[0]

    # 3. Cross-layer: Addresses vs Parcels & RE sync
    results["address_vs_parcels"] = fetch_all(
        conn,
        f"""
        WITH ap AS (
          SELECT
            a."OGC_FID",
            a."TRUE_LOCATION",
            btrim(coalesce(a."RE", '')) AS addr_re,
            count(p.parcel_feature_id) AS matched_parcels,
            bool_or(btrim(coalesce(a."RE", '')) = btrim(coalesce(p.re, ''))) AS re_exact_match,
            bool_or(split_part(btrim(coalesce(a."RE", '')), ' ', 1) = split_part(btrim(coalesce(p.re, '')), ' ', 1)) AS re_base_match
          FROM {addresses} a
          LEFT JOIN {parcels} p ON ST_Intersects(p.geometry, a.geom_state_plane)
          WHERE a."EXPIRE_DATE" IS NULL AND a.geom_state_plane IS NOT NULL
          GROUP BY a."OGC_FID", a."TRUE_LOCATION", a."RE"
        )
        SELECT
          count(*) AS active_checked,
          count(*) FILTER (WHERE matched_parcels = 0) AS outside_all_parcels,
          count(*) FILTER (WHERE matched_parcels = 0 AND "TRUE_LOCATION" = 1) AS outside_true_loc_1,
          count(*) FILTER (WHERE matched_parcels = 0 AND "TRUE_LOCATION" = 2) AS outside_true_loc_2,
          count(*) FILTER (WHERE matched_parcels > 1) AS inside_multiple_parcels,
          count(*) FILTER (WHERE matched_parcels >= 1 AND addr_re <> '' AND NOT re_exact_match) AS re_mismatch_total,
          count(*) FILTER (WHERE matched_parcels >= 1 AND addr_re <> '' AND NOT re_exact_match AND re_base_match) AS re_mismatch_same_base,
          count(*) FILTER (WHERE matched_parcels >= 1 AND addr_re <> '' AND NOT re_exact_match AND NOT re_base_match) AS re_mismatch_diff_base
        FROM ap;
        """,
    )[0]

    # 4. Parcel slivers & key uniqueness + structures
    results["parcels_and_structures"] = {
        "parcels": fetch_all(
            conn,
            f"""
            SELECT
              count(*) AS total_parcels,
              count(*) FILTER (WHERE geometry IS NOT NULL AND ST_Area(geometry) < {sliver_sqft}) AS slivers_lt_threshold,
              count(*) FILTER (WHERE geometry IS NOT NULL AND ST_Area(geometry) < 10) AS slivers_lt_10_sqft,
              count(*) - count(DISTINCT re) AS duplicate_re_rows,
              count(*) - count(DISTINCT strap) AS duplicate_strap_rows
            FROM {parcels};
            """,
        )[0],
        "structures": fetch_all(
            conn,
            f"""
            SELECT
              count(*) AS total_structures,
              count(*) FILTER (WHERE geom IS NOT NULL AND ST_Area(geom::geography) = 0) AS zero_area,
              count(*) FILTER (WHERE sqfeet IS NULL OR sqfeet <= 0) AS missing_or_zero_sqfeet,
              count(*) FILTER (WHERE prop_addr IS NULL OR btrim(prop_addr) = '') AS missing_prop_addr
            FROM {structures};
            """,
        )[0],
    }

    # 5. Cross-layer: Addresses vs Road Centerlines (KNN <->)
    if not skip_road_knn:
        results["address_vs_roads"] = fetch_all(
            conn,
            f"""
            WITH nr AS (
              SELECT ST_Distance(a.geom_state_plane, ST_Transform(r.geom, 2236)) AS dist_ft
              FROM {addresses} a
              CROSS JOIN LATERAL (
                SELECT geom FROM {roads} r ORDER BY r.geom <-> a.geom LIMIT 1
              ) r
              WHERE a."EXPIRE_DATE" IS NULL AND a.geom IS NOT NULL AND a.geom_state_plane IS NOT NULL
            )
            SELECT
              count(*) AS checked_active_addr,
              count(*) FILTER (WHERE dist_ft > {road_dist_ft}) AS gt_threshold_ft,
              count(*) FILTER (WHERE dist_ft > 250) AS gt_250ft,
              count(*) FILTER (WHERE dist_ft > 500) AS gt_500ft,
              count(*) FILTER (WHERE dist_ft > 1000) AS gt_1000ft,
              count(*) FILTER (WHERE dist_ft > 2640) AS gt_half_mile,
              round(percentile_cont(0.50) WITHIN GROUP (ORDER BY dist_ft)::numeric, 1) AS median_ft,
              round(percentile_cont(0.95) WITHIN GROUP (ORDER BY dist_ft)::numeric, 1) AS p95_ft,
              round(percentile_cont(0.99) WITHIN GROUP (ORDER BY dist_ft)::numeric, 1) AS p99_ft,
              round(max(dist_ft)::numeric, 1) AS max_ft
            FROM nr;
            """,
        )[0]

    return results


def export_flagged_geojson(conn: Any, addresses: str, parcels: str, out_path: Path, limit: int = 10000) -> int:
    """Export high-priority flagged address points (no owner PII) to GeoJSON for QGIS review."""
    rows = fetch_all(
        conn,
        f"""
        SELECT 'outside_parcel_true_loc_1' AS check_name,
               ST_X(a.geom) AS lon, ST_Y(a.geom) AS lat
        FROM {addresses} a
        WHERE a."EXPIRE_DATE" IS NULL AND a."TRUE_LOCATION" = 1 AND a.geom_state_plane IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM {parcels} p WHERE ST_Intersects(p.geometry, a.geom_state_plane))
        UNION ALL
        SELECT 'duplicate_normalized_address' AS check_name,
               ST_X(ST_Centroid(ST_Collect(geom))) AS lon,
               ST_Y(ST_Centroid(ST_Collect(geom))) AS lat
        FROM {addresses}
        WHERE "EXPIRE_DATE" IS NULL AND "WHOLE_ADDRESS" IS NOT NULL AND btrim("WHOLE_ADDRESS") <> '' AND geom IS NOT NULL
        GROUP BY upper(btrim(regexp_replace("WHOLE_ADDRESS", '\\s+', ' ', 'g')))
        HAVING count(*) > 1
        LIMIT {int(limit)};
        """,
    )
    fc = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"check": r["check_name"]},
                "geometry": {"type": "Point", "coordinates": [round(float(r["lon"]), 6), round(float(r["lat"]), 6)]},
            }
            for r in rows
            if r["lon"] is not None and r["lat"] is not None
        ],
    }
    out_path.write_text(json.dumps(fc, indent=2), encoding="utf-8")
    return len(fc["features"])


def write_summary_csv(summary: dict[str, Any], out_path: Path) -> None:
    rows: list[tuple[str, str, Any]] = []
    for layer in summary.get("geometry_health", []):
        for k, v in layer.items():
            if k != "layer":
                rows.append(("geometry_health", f"{layer['layer']}.{k}", v))
    for section in ("address_attributes", "address_duplicates", "address_vs_parcels", "address_vs_roads"):
        for k, v in summary.get(section, {}).items():
            rows.append((section, k, v))
    for sub, vals in summary.get("parcels_and_structures", {}).items():
        for k, v in vals.items():
            rows.append((f"internal_{sub}", k, v))

    with out_path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(["section", "metric", "value"])
        writer.writerows(rows)


def main() -> None:
    parser = argparse.ArgumentParser(description="Read-only PostGIS spatial QA/QC validator.")
    parser.add_argument("--addresses-table", default="flgis_fl_data.duval_addresses")
    parser.add_argument("--parcels-table", default="jax.parcels")
    parser.add_argument("--roads-table", default="jax_opendata.tiger_roads")
    parser.add_argument("--structures-table", default="jax_opendata.usa_structures")
    parser.add_argument("--bbox", nargs=4, type=float, default=[-82.1, 30.05, -81.3, 30.65], metavar=("MINX", "MINY", "MAXX", "MAXY"))
    parser.add_argument("--road-dist-ft", type=float, default=500.0)
    parser.add_argument("--sliver-sqft", type=float, default=100.0)
    parser.add_argument("--skip-road-knn", action="store_true", help="Skip KNN road distance check for a fast run.")
    parser.add_argument("--export-geojson", action="store_true", help="Export flagged points GeoJSON for QGIS.")
    parser.add_argument("--out-dir", default="./qaqc_report")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    t0 = time.perf_counter()
    conn = connect_readonly()
    try:
        summary = run_audit(
            conn=conn,
            addresses=args.addresses_table,
            parcels=args.parcels_table,
            roads=args.roads_table,
            structures=args.structures_table,
            bbox=tuple(args.bbox),
            road_dist_ft=args.road_dist_ft,
            sliver_sqft=args.sliver_sqft,
            skip_road_knn=args.skip_road_knn,
        )
        summary["elapsed_seconds"] = round(time.perf_counter() - t0, 2)

        json_path = out_dir / "qaqc_summary.json"
        csv_path = out_dir / "qaqc_summary.csv"
        json_path.write_text(json.dumps(summary, indent=2, default=str), encoding="utf-8")
        write_summary_csv(summary, csv_path)
        print(f"Wrote {json_path} and {csv_path} in {summary['elapsed_seconds']} s")

        if args.export_geojson:
            gj_path = out_dir / "qaqc_flagged.geojson"
            n = export_flagged_geojson(conn, args.addresses_table, args.parcels_table, gj_path)
            print(f"Wrote {gj_path} ({n} flagged features)")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
