#!/usr/bin/env python3
"""
Read-only PostGIS + Python Fire & EMS Road-Network Drive-Time Analysis.

Connects to a PostgreSQL/PostGIS database via DATABASE_URL (read-only SELECTs),
builds a 1-ft noded street graph in EPSG:2236 from TIGER/Line motor-vehicle roads,
runs multi-source Dijkstra from all county fire/EMS stations simultaneously,
compares real street-network drive times against naive straight-line buffers,
and runs a +/-20% speed-assumption sensitivity check.

Requirements:
    pip install psycopg[binary] numpy scipy shapely

Usage:
    export DATABASE_URL="postgresql://readonly_user:password@localhost:5432/gis"
    python3 run_drivetimes.py --out results.json
"""
import argparse
import json
import math
import os
import sys
from collections import defaultdict

import numpy as np
import psycopg
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree
from shapely import wkt

# Baseline travel speeds (mph) by U.S. Census TIGER MTFCC road class
SPEED_MPH = {
    "S1100": 55.0,  # Primary limited-access highway / interstate
    "S1200": 35.0,  # Secondary / primary arterial highway
    "S1630": 30.0,  # Ramp
    "S1400": 25.0,  # Local neighborhood / city street
    "S1640": 25.0,  # Service drive
    "S1740": 15.0,  # Private road
    "S1750": 15.0,  # Internal / private driveway
    "S1780": 15.0,  # Parking lot road
    "S1730": 15.0,  # Alley
    "S1500": 15.0,  # 4WD vehicular trail
}
SNAP_SPEED_MPH = 15.0  # Off-network access speed from street vertex to point

SQL_STATIONS = """
WITH duval AS (
  SELECT ST_Subdivide(ST_Transform(geom, 2236), 64) AS g
  FROM fl_base.tiger_county
  WHERE statefp = '12' AND countyfp = '031'
)
SELECT h.gid,
       h.name,
       ST_X(ST_PointOnSurface(ST_Transform(h.geom, 2236))) AS x_2236,
       ST_Y(ST_PointOnSurface(ST_Transform(h.geom, 2236))) AS y_2236
FROM jax_opendata.hifld_fire_ems_stations h
WHERE EXISTS (
  SELECT 1 FROM duval d WHERE ST_Intersects(ST_Transform(h.geom, 2236), d.g)
)
ORDER BY h.gid;
"""

SQL_ROADS = """
SELECT r.mtfcc,
       ST_AsText(ST_GeometryN(ST_Transform(r.geom, 2236), 1), 1) AS wkt_2236
FROM jax_opendata.tiger_roads r
WHERE r.mtfcc NOT IN ('S1710', 'S1820');
"""

SQL_ADDRESSES = """
WITH duval AS (
  SELECT ST_Subdivide(ST_Transform(geom, 2236), 64) AS g
  FROM fl_base.tiger_county
  WHERE statefp = '12' AND countyfp = '031'
)
SELECT ST_X(a.geom_state_plane) AS x_2236,
       ST_Y(a.geom_state_plane) AS y_2236,
       COALESCE(TRIM(a."NEIGHBOR"), '') AS neighbor
FROM flgis_fl_data.duval_addresses a
WHERE EXISTS (SELECT 1 FROM duval d WHERE ST_Intersects(a.geom_state_plane, d.g));
"""


def build_street_graph(road_rows):
    """Build a 1-ft noded undirected street graph preserving grade-separated overpasses."""
    node_map = {}
    node_coords = []
    edge_best = {}  # (u, v) -> (time_min, dist_ft)

    def get_node(x, y):
        key = (int(round(x)), int(round(y)))
        nid = node_map.get(key)
        if nid is None:
            nid = len(node_coords)
            node_map[key] = nid
            node_coords.append((x, y))
        return nid

    for mtfcc, geom_wkt in road_rows:
        spd = SPEED_MPH.get(mtfcc, 20.0)
        coords = list(wkt.loads(geom_wkt).coords)
        for i in range(len(coords) - 1):
            x1, y1 = coords[i][0], coords[i][1]
            x2, y2 = coords[i + 1][0], coords[i + 1][1]
            u, v = get_node(x1, y1), get_node(x2, y2)
            if u == v:
                continue
            d_ft = math.hypot(x2 - x1, y2 - y1)
            if d_ft <= 0.0:
                continue
            t_min = (d_ft / 5280.0) / spd * 60.0
            a, b = (u, v) if u < v else (v, u)
            prev = edge_best.get((a, b))
            if prev is None or t_min < prev[0]:
                edge_best[(a, b)] = (t_min, d_ft)

    n_nodes = len(node_coords)
    u_arr = np.empty(len(edge_best) * 2, dtype=np.int32)
    v_arr = np.empty(len(edge_best) * 2, dtype=np.int32)
    t_arr = np.empty(len(edge_best) * 2, dtype=np.float64)

    idx = 0
    for (a, b), (tm, _) in edge_best.items():
        u_arr[idx] = a; v_arr[idx] = b; t_arr[idx] = tm; idx += 1
        u_arr[idx] = b; v_arr[idx] = a; t_arr[idx] = tm; idx += 1

    return np.array(node_coords, dtype=np.float64), u_arr, v_arr, t_arr, edge_best


def main():
    parser = argparse.ArgumentParser(description="PostGIS + Python Fire/EMS Drive-Time Analysis")
    parser.add_argument("--out", default="fire_drivetimes_summary.json", help="Output JSON summary path")
    args = parser.parse_args()

    dsn = os.environ.get("DATABASE_URL")
    if not dsn:
        sys.exit("Set DATABASE_URL (e.g. postgresql://user:pass@host:5432/dbname) before running.")

    with psycopg.connect(dsn, options="-c default_transaction_read_only=on") as conn:
        with conn.cursor() as cur:
            cur.execute(SQL_STATIONS)
            stations = cur.fetchall()
            cur.execute(SQL_ROADS)
            roads = cur.fetchall()
            cur.execute(SQL_ADDRESSES)
            addresses = cur.fetchall()

    st_coords = np.array([[r[2], r[3]] for r in stations], dtype=np.float64)
    node_coords, u_arr, v_arr, t_arr, edge_best = build_street_graph(roads)
    n_nodes = len(node_coords)

    # Identify giant connected component so points never snap to isolated stubs
    G_time = csr_matrix((t_arr, (u_arr, v_arr)), shape=(n_nodes, n_nodes))
    n_comp, labels = connected_components(G_time, directed=False)
    giant_id = int(np.argmax(np.bincount(labels)))
    giant_nodes = np.where(labels == giant_id)[0]
    giant_tree = cKDTree(node_coords[giant_nodes])

    # Snap stations and build a super-source node for exact multi-source Dijkstra
    st_snap_ft, st_gidx = giant_tree.query(st_coords)
    st_node_ids = giant_nodes[st_gidx]
    st_snap_min = (st_snap_ft / 5280.0) / SNAP_SPEED_MPH * 60.0

    super_src = n_nodes
    su = np.concatenate([u_arr, np.full(len(stations), super_src, dtype=np.int32)])
    sv = np.concatenate([v_arr, st_node_ids.astype(np.int32)])
    sw = np.concatenate([t_arr, st_snap_min])
    G_aug = csr_matrix((sw, (su, sv)), shape=(n_nodes + 1, n_nodes + 1))

    dist_aug, pred_aug = dijkstra(G_aug, directed=True, indices=super_src, return_predecessors=True)
    node_time_min = dist_aug[:n_nodes]

    # Recover road distance and serving station along the shortest-time tree
    node_road_ft = np.full(n_nodes, np.inf, dtype=np.float64)
    node_st_idx = np.full(n_nodes, -1, dtype=np.int32)
    node_to_st = {}
    for si, nid in enumerate(st_node_ids):
        if int(nid) not in node_to_st or st_snap_ft[si] < st_snap_ft[node_to_st[int(nid)]]:
            node_to_st[int(nid)] = si

    for nid in np.argsort(node_time_min):
        if not np.isfinite(node_time_min[nid]):
            break
        p = int(pred_aug[nid])
        if p == super_src:
            si = node_to_st[int(nid)]
            node_road_ft[nid] = st_snap_ft[si]
            node_st_idx[nid] = si
        elif p >= 0:
            a, b = (int(nid), p) if nid < p else (p, int(nid))
            node_road_ft[nid] = node_road_ft[p] + edge_best[(a, b)][1]
            node_st_idx[nid] = node_st_idx[p]

    # Evaluate all addresses: straight-line vs. street-network travel time
    addr_coords = np.array([[r[0], r[1]] for r in addresses], dtype=np.float64)
    addr_neighbors = [r[2] for r in addresses]
    n_addr = len(addr_coords)

    straight_ft, straight_st = cKDTree(st_coords).query(addr_coords)
    addr_snap_ft, addr_gidx = giant_tree.query(addr_coords)
    addr_nodes = giant_nodes[addr_gidx]

    drive_min = node_time_min[addr_nodes] + (addr_snap_ft / 5280.0) / SNAP_SPEED_MPH * 60.0
    road_ft = node_road_ft[addr_nodes] + addr_snap_ft
    drive_st = node_st_idx[addr_nodes]

    buf15 = straight_ft <= 7920.0
    t4 = drive_min <= 4.0
    false_cov = buf15 & (~t4)
    circuity = np.where(straight_ft >= 500.0, road_ft / np.maximum(straight_ft, 1.0), np.nan)

    # Speed-assumption sensitivity (-20%, Baseline, +20%)
    sensitivity = {}
    for name, mult in [("slow_minus20", 0.80), ("baseline", 1.00), ("fast_plus20", 1.20)]:
        scaled = drive_min / mult
        sensitivity[name] = {
            "within_4_min_pct": round(100.0 * float((scaled <= 4.0).mean()), 2),
            "within_6_min_pct": round(100.0 * float((scaled <= 6.0).mean()), 2),
            "within_8_min_pct": round(100.0 * float((scaled <= 8.0).mean()), 2),
            "false_cov_15_4": int((buf15 & (scaled > 4.0)).sum()),
        }

    # Neighborhood false-coverage ranking
    nb_idx = defaultdict(list)
    for i, nb in enumerate(addr_neighbors):
        if nb:
            nb_idx[nb].append(i)
    top_nb = []
    for nb, idxs in nb_idx.items():
        if len(idxs) < 200:
            continue
        arr = np.array(idxs, dtype=np.int32)
        top_nb.append({
            "neighborhood": nb,
            "addresses": int(len(arr)),
            "false_cov_15_4": int(false_cov[arr].sum()),
            "median_drive_min": round(float(np.median(drive_min[arr])), 2),
            "median_circuity": round(float(np.nanmedian(circuity[arr])), 2),
        })
    top_nb.sort(key=lambda x: x["false_cov_15_4"], reverse=True)

    summary = {
        "stations": len(stations),
        "road_features": len(roads),
        "graph_nodes": n_nodes,
        "graph_edges": len(edge_best),
        "graph_components": int(n_comp),
        "giant_component_pct": round(100.0 * len(giant_nodes) / n_nodes, 2),
        "valid_addresses": n_addr,
        "within_1_5_mi_straight_pct": round(100.0 * float(buf15.mean()), 2),
        "within_4_min_road_pct": round(100.0 * float(t4.mean()), 2),
        "within_6_min_road_pct": round(100.0 * float((drive_min <= 6.0).mean()), 2),
        "within_8_min_road_pct": round(100.0 * float((drive_min <= 8.0).mean()), 2),
        "false_cov_15_4_count": int(false_cov.sum()),
        "diff_station_pct": round(100.0 * float((straight_st != drive_st).mean()), 2),
        "median_circuity": round(float(np.nanmedian(circuity)), 2),
        "sensitivity": sensitivity,
        "top_10_false_cov_neighborhoods": top_nb[:10],
    }

    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
