#!/usr/bin/env python3
"""Read-only PostGIS ST_ClusterDBSCAN traffic crash hotspot runner.

Connects to PostgreSQL/PostGIS using DATABASE_URL or standard PGHOST/PGPORT/
PGDATABASE/PGUSER/PGPASSWORD environment variables, runs the read-only DBSCAN
sensitivity check and primary hotspot clustering (eps=150 ft, minpoints=50 in
EPSG:2236), and exports CSV, GeoJSON, and a summary chart.

Usage:
    export DATABASE_URL="postgresql://user:password@host:5432/dbname"
    python3 run_hotspots.py --out-dir ./outputs --eps 150 --minpoints 50
"""

from __future__ import annotations

import argparse
import csv
import json
import os
from pathlib import Path
from typing import Any

import psycopg
from psycopg.rows import dict_row


SENSITIVITY_SQL = """
WITH valid_crashes AS (
  SELECT gid, crashtype, ST_Transform(ST_GeometryN(geom, 1), 2236) AS g2236
  FROM jax_opendata.jso_traffic_crashes
  WHERE ST_X(ST_GeometryN(geom, 1)) BETWEEN -82.15 AND -81.30
    AND ST_Y(ST_GeometryN(geom, 1)) BETWEEN 30.05 AND 30.65
),
runs AS (
  SELECT 150 AS eps_ft,  25 AS min_pts, crashtype, ST_ClusterDBSCAN(g2236, 150,  25) OVER () AS cid FROM valid_crashes
  UNION ALL SELECT 150,  50, crashtype, ST_ClusterDBSCAN(g2236, 150,  50) OVER () FROM valid_crashes
  UNION ALL SELECT 150, 100, crashtype, ST_ClusterDBSCAN(g2236, 150, 100) OVER () FROM valid_crashes
  UNION ALL SELECT 250,  25, crashtype, ST_ClusterDBSCAN(g2236, 250,  25) OVER () FROM valid_crashes
  UNION ALL SELECT 250,  50, crashtype, ST_ClusterDBSCAN(g2236, 250,  50) OVER () FROM valid_crashes
  UNION ALL SELECT 250, 100, crashtype, ST_ClusterDBSCAN(g2236, 250, 100) OVER () FROM valid_crashes
  UNION ALL SELECT 400,  25, crashtype, ST_ClusterDBSCAN(g2236, 400,  25) OVER () FROM valid_crashes
  UNION ALL SELECT 400,  50, crashtype, ST_ClusterDBSCAN(g2236, 400,  50) OVER () FROM valid_crashes
  UNION ALL SELECT 400, 100, crashtype, ST_ClusterDBSCAN(g2236, 400, 100) OVER () FROM valid_crashes
),
cluster_sizes AS (
  SELECT eps_ft, min_pts, cid, COUNT(*) AS cnt
  FROM runs WHERE cid IS NOT NULL
  GROUP BY eps_ft, min_pts, cid
)
SELECT
  r.eps_ft, r.min_pts,
  COUNT(DISTINCT r.cid) AS n_clusters,
  COUNT(*) FILTER (WHERE r.cid IS NOT NULL) AS clustered_crashes,
  ROUND(100.0 * COUNT(*) FILTER (WHERE r.cid IS NOT NULL) / COUNT(*), 2) AS pct_clustered,
  COUNT(*) FILTER (WHERE r.cid IS NOT NULL AND r.crashtype = 'FATALITY') AS clustered_fatals,
  (SELECT MAX(cnt) FROM cluster_sizes cs WHERE cs.eps_ft = r.eps_ft AND cs.min_pts = r.min_pts) AS max_cluster,
  (SELECT PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY cnt)::int FROM cluster_sizes cs
   WHERE cs.eps_ft = r.eps_ft AND cs.min_pts = r.min_pts) AS median_cluster
FROM runs r
GROUP BY r.eps_ft, r.min_pts
ORDER BY r.eps_ft, r.min_pts;
"""

CLUSTERS_SQL = """
WITH valid_crashes AS (
  SELECT gid, crashtype, victimcount, ST_Transform(ST_GeometryN(geom, 1), 2236) AS g2236
  FROM jax_opendata.jso_traffic_crashes
  WHERE ST_X(ST_GeometryN(geom, 1)) BETWEEN -82.15 AND -81.30
    AND ST_Y(ST_GeometryN(geom, 1)) BETWEEN 30.05 AND 30.65
),
clustered AS (
  SELECT *, ST_ClusterDBSCAN(g2236, eps => %(eps)s, minpoints => %(minpoints)s) OVER () AS cid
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
  a.crashes, a.fatals, a.victims, a.span_ft,
  ROUND(ST_X(a.cent_4326)::numeric, 5) AS lon,
  ROUND(ST_Y(a.cent_4326)::numeric, 5) AS lat,
  (SELECT fi.intsec_roa FROM jax_opendata.fdot_intersections fi
   ORDER BY ST_Transform(fi.geom, 2236) <-> a.cent_2236 LIMIT 1) AS nearest_fdot_intersection,
  (SELECT ROUND(ST_Distance(ST_Transform(fi.geom, 2236), a.cent_2236)::numeric, 0)
   FROM jax_opendata.fdot_intersections fi
   ORDER BY ST_Transform(fi.geom, 2236) <-> a.cent_2236 LIMIT 1) AS fdot_dist_ft,
  (SELECT fa.aadt FROM jax_opendata.fdot_aadt fa
   WHERE ST_DWithin(ST_Transform(fa.geom, 2236), a.cent_2236, 500)
   ORDER BY fa.aadt DESC NULLS LAST LIMIT 1) AS max_nearby_aadt,
  (SELECT STRING_AGG(DISTINCT r.fullname, ' / ')
   FROM jax_opendata.tiger_roads r
   WHERE r.fullname IS NOT NULL AND r.fullname <> ''
     AND ST_DWithin(ST_Transform(r.geom, 2236), a.cent_2236, 350)) AS nearby_roads,
  a.hull_geojson
FROM agg a
ORDER BY a.crashes DESC, a.fatals DESC;
"""


def get_conninfo() -> str:
    """Build a PostgreSQL connection string from DATABASE_URL or PG* env vars."""
    if url := os.getenv("DATABASE_URL"):
        return url
    parts = []
    for key, env_var in [
        ("host", "PGHOST"),
        ("port", "PGPORT"),
        ("dbname", "PGDATABASE"),
        ("user", "PGUSER"),
        ("password", "PGPASSWORD"),
    ]:
        if val := os.getenv(env_var):
            parts.append(f"{key}={val}")
    return " ".join(parts)


def write_csv(path: Path, rows: list[dict[str, Any]], exclude: set[str] | None = None) -> None:
    if not rows:
        return
    exclude = exclude or set()
    fields = [k for k in rows[0].keys() if k not in exclude]
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def write_geojson(path: Path, rows: list[dict[str, Any]]) -> None:
    features = []
    for r in rows:
        hull = r.get("hull_geojson")
        geom = json.loads(hull) if hull else {
            "type": "Point",
            "coordinates": [float(r["lon"]), float(r["lat"])],
        }
        props = {k: (float(v) if hasattr(v, "as_tuple") else v) for k, v in r.items() if k != "hull_geojson"}
        features.append({"type": "Feature", "geometry": geom, "properties": props})
    fc = {"type": "FeatureCollection", "features": features}
    path.write_text(json.dumps(fc, indent=2), encoding="utf-8")


def plot_top10(rows: list[dict[str, Any]], out_png: Path) -> None:
    """Optional quick-look horizontal bar chart of the top 10 hotspots."""
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    top = rows[:10][::-1]
    labels = [
        f"#{r['rank']} {(r['nearest_fdot_intersection'] or r['nearby_roads'] or 'Cluster')[:34]}"
        for r in top
    ]
    counts = [int(r["crashes"]) for r in top]
    colors = ["#b91c1c" if int(r["fatals"]) >= 2 else ("#ea580c" if int(r["fatals"]) == 1 else "#1e3a5f") for r in top]

    fig, ax = plt.subplots(figsize=(10, 5.5), dpi=160)
    ax.barh(range(len(top)), counts, color=colors, height=0.65)
    ax.set_yticks(range(len(top)))
    ax.set_yticklabels(labels, fontsize=9)
    ax.set_xlabel("Clustered crashes")
    ax.set_title("Top 10 PostGIS ST_ClusterDBSCAN Traffic Crash Hotspots", fontweight="bold")
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    for i, r in enumerate(top):
        fat = f" · {r['fatals']} fatal" if int(r["fatals"]) > 0 else ""
        ax.text(int(r["crashes"]) + 12, i, f"{int(r['crashes']):,}{fat}", va="center", fontsize=8.5)
    fig.tight_layout()
    fig.savefig(out_png)
    plt.close(fig)


def main() -> None:
    parser = argparse.ArgumentParser(description="Run read-only PostGIS ST_ClusterDBSCAN crash hotspot analysis.")
    parser.add_argument("--out-dir", type=Path, default=Path("outputs"), help="Directory for CSV, GeoJSON, and PNG outputs")
    parser.add_argument("--eps", type=float, default=150.0, help="DBSCAN search radius in EPSG:2236 feet (default: 150)")
    parser.add_argument("--minpoints", type=int, default=50, help="Minimum crashes per cluster (default: 50)")
    parser.add_argument("--skip-sensitivity", action="store_true", help="Skip the 3x3 sensitivity matrix query")
    parser.add_argument("--plot", action="store_true", help="Render a quick-look PNG bar chart of the top 10 hotspots")
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    conninfo = get_conninfo()

    with psycopg.connect(conninfo, row_factory=dict_row) as conn:
        conn.read_only = True
        with conn.cursor() as cur:
            if not args.skip_sensitivity:
                cur.execute(SENSITIVITY_SQL)
                sens_rows = cur.fetchall()
                write_csv(args.out_dir / "sensitivity_matrix.csv", sens_rows)
                print(f"Wrote {len(sens_rows)} sensitivity rows -> {args.out_dir / 'sensitivity_matrix.csv'}")

            cur.execute(CLUSTERS_SQL, {"eps": args.eps, "minpoints": args.minpoints})
            cluster_rows = cur.fetchall()

    write_csv(args.out_dir / "hotspots_summary.csv", cluster_rows, exclude={"hull_geojson"})
    write_geojson(args.out_dir / "hotspots.geojson", cluster_rows)
    print(f"Wrote {len(cluster_rows)} hotspot clusters -> {args.out_dir / 'hotspots_summary.csv'} & hotspots.geojson")

    if args.plot and cluster_rows:
        plot_top10(cluster_rows, args.out_dir / "top10_hotspots.png")
        print(f"Wrote chart -> {args.out_dir / 'top10_hotspots.png'}")


if __name__ == "__main__":
    main()
