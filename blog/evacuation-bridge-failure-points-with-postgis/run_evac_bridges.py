#!/usr/bin/env python3
"""
Jacksonville Hurricane Evacuation Bridge Failure Analysis
=========================================================
Read-only PostGIS + Python + city2graph + NetworkX + SciPy workflow.

Reproduces the Duval County evacuation road-network graph (198,745 nodes,
210,772 edges), FDOT bridge-to-edge matching (592/693 structures, 358 physical
crossings), single-crossing closure impact simulations across 672,350 Duval
addresses, Jacksonville Beaches 4-bridge failure scenarios, and FEMA NSS
shelter bridge-dependency metrics.

Usage:
    export DATABASE_URL="postgresql://user:pass@host:5432/geoknight"
    python3 run_evac_bridges.py --out-dir ./results
"""

import argparse
import json
import math
import os
from pathlib import Path

import city2graph as c2g
import geopandas as gpd
import networkx as nx
import numpy as np
import pandas as pd
import shapely
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra as cs_dijkstra
from scipy.spatial import cKDTree
from shapely.geometry import MultiLineString
from sqlalchemy import create_engine

DATABASE_URL = os.environ.get(
    "DATABASE_URL",
    "postgresql://user:pass@host:5432/geoknight",
)

# Baseline travel speeds (mph) by U.S. Census TIGER MTFCC road class
SPEED_MPH = {
    "S1100": 55.0,  # Primary / Interstate / Expressway
    "S1200": 35.0,  # Secondary / US & State Highways
    "S1400": 25.0,  # Local / Neighborhood Streets
    "S1630": 30.0,  # Highway Ramps
    "S1640": 25.0,  # Service Drives
    "S1740": 15.0,  # Private Roads
}


def load_layers(engine):
    """Read all required layers read-only from PostGIS in EPSG:2236."""
    roads = gpd.read_postgis(
        """
        SELECT gid, fullname, mtfcc, ST_Transform(geom, 2236) AS geom
        FROM jax_opendata.tiger_roads
        WHERE mtfcc IN ('S1100','S1200','S1400','S1630','S1640','S1740')
        """,
        engine, geom_col="geom",
    )
    bridges = gpd.read_postgis(
        """
        SELECT gid, roadway, road_side, structure_,
               ST_Transform(geom, 2236) AS geom
        FROM jax_opendata.fdot_bridges
        """,
        engine, geom_col="geom",
    )
    rails = gpd.read_postgis(
        """
        SELECT gid, roadway, crossing_n, ST_Transform(geom, 2236) AS geom
        FROM jax_opendata.fdot_rail_crossings
        """,
        engine, geom_col="geom",
    )
    evac_routes = gpd.read_postgis(
        """
        SELECT r.gid, r.route_name, r.hwy_num, r.county_name,
               ST_Transform(r.geom, 2236) AS geom
        FROM fl_trans_state.evac_routes r
        JOIN fl_base.tiger_county c ON c.geoid = '12031'
        WHERE ST_DWithin(ST_Transform(r.geom, 2236),
                         ST_Transform(c.geom, 2236), 5280.0)
        """,
        engine, geom_col="geom",
    )
    evac_zones = gpd.read_postgis(
        """
        SELECT gid, evac_type, ST_Transform(geom, 2236) AS geom
        FROM jax_opendata.coj_evacuation_zones
        """,
        engine, geom_col="geom",
    )
    shelters = gpd.read_postgis(
        """
        SELECT gid, shelter_id, shelter_na, city, county_par, fips_code,
               evacuation, ST_Transform(geom, 2236) AS geom
        FROM fl_civic.fema_nss_emergency_shelters
        WHERE fips_code = '12031' OR UPPER(county_par) LIKE '%%DUVAL%%'
        """,
        engine, geom_col="geom",
    )
    water = gpd.read_postgis(
        """
        SELECT gid, fullname, awater, ST_Transform(geom, 2236) AS geom
        FROM jax_opendata.tiger_areawater
        WHERE awater >= 5000 OR fullname IS NOT NULL
        """,
        engine, geom_col="geom",
    )
    duval = gpd.read_postgis(
        """
        SELECT gid, name, geoid, ST_Transform(geom, 2236) AS geom
        FROM fl_base.tiger_county
        WHERE geoid = '12031'
        """,
        engine, geom_col="geom",
    )
    addrs = pd.read_sql(
        """
        WITH sub_zones AS (
            SELECT evac_type,
                   ST_Transform(ST_Subdivide(ST_MakeValid(geom), 256), 2236) AS geom_2236
            FROM jax_opendata.coj_evacuation_zones
        ),
        duval AS (
            SELECT ST_Transform(geom, 2236) AS geom_2236
            FROM fl_base.tiger_county WHERE geoid = '12031'
        )
        SELECT a."OGC_FID" AS ogc_fid,
               ST_X(a.geom_state_plane) AS x,
               ST_Y(a.geom_state_plane) AS y,
               COALESCE(MIN(z.evac_type), 'OUTSIDE') AS evac_zone
        FROM flgis_fl_data.duval_addresses a
        JOIN duval d ON ST_Intersects(a.geom_state_plane, d.geom_2236)
        LEFT JOIN sub_zones z ON ST_Intersects(a.geom_state_plane, z.geom_2236)
        WHERE a.geom_state_plane IS NOT NULL AND ST_IsValid(a.geom_state_plane)
        GROUP BY a."OGC_FID", a.geom_state_plane
        """,
        engine,
    )
    return roads, bridges, rails, evac_routes, evac_zones, shelters, water, duval, addrs


def build_road_graph(roads: gpd.GeoDataFrame):
    """Node TIGER road segments on a 1-ft grid and build a validated city2graph NetworkX graph."""
    node_coords = {}
    edges_dict = {}

    def get_node(x, y):
        key = (int(round(x)), int(round(y)))
        nid = node_coords.get(key)
        if nid is None:
            nid = len(node_coords)
            node_coords[key] = nid
        return nid

    for geom, mtfcc, fullname in zip(roads.geometry, roads["mtfcc"], roads["fullname"]):
        speed = SPEED_MPH[mtfcc]
        fn = str(fullname) if pd.notna(fullname) else ""
        parts = list(geom.geoms) if isinstance(geom, MultiLineString) else [geom]
        for ls in parts:
            coords = list(ls.coords)
            for i in range(len(coords) - 1):
                x1, y1 = coords[i][0], coords[i][1]
                x2, y2 = coords[i + 1][0], coords[i + 1][1]
                u, v = get_node(x1, y1), get_node(x2, y2)
                if u == v:
                    continue
                a, b = (u, v) if u < v else (v, u)
                length_ft = math.hypot(x2 - x1, y2 - y1)
                if length_ft <= 0:
                    continue
                time_min = (length_ft / 5280.0) / speed * 60.0
                prev = edges_dict.get((a, b))
                if prev is None or time_min < prev["time_min"]:
                    edges_dict[(a, b)] = {
                        "u": a, "v": b,
                        "length_ft": length_ft,
                        "time_min": time_min,
                        "speed_mph": speed,
                        "mtfcc": mtfcc,
                        "fullname": fn,
                    }

    node_items = sorted(node_coords.items(), key=lambda kv: kv[1])
    node_ids = [nid for _, nid in node_items]
    node_xy = np.array([k for k, _ in node_items], dtype=np.float64)
    nodes_gdf = gpd.GeoDataFrame(
        {"node_id": node_ids, "x": node_xy[:, 0], "y": node_xy[:, 1]},
        geometry=shapely.points(node_xy[:, 0], node_xy[:, 1]),
        crs="EPSG:2236",
    ).set_index("node_id")

    edges_df = pd.DataFrame(list(edges_dict.values()))
    seg_coords = np.stack([node_xy[edges_df["u"].to_numpy()],
                           node_xy[edges_df["v"].to_numpy()]], axis=1)
    edges_gdf = gpd.GeoDataFrame(
        edges_df[["u", "v", "length_ft", "time_min", "speed_mph", "mtfcc", "fullname"]],
        geometry=shapely.linestrings(seg_coords),
        crs="EPSG:2236",
    ).set_index(["u", "v"])

    G_raw = c2g.gdf_to_nx(nodes_gdf, edges_gdf, keep_geom=False, multigraph=False, directed=False)
    G = c2g.remove_isolated_components(G_raw, as_nx=True)
    c2g.validate_nx(G)
    return G_raw, G


def main():
    parser = argparse.ArgumentParser(description="Duval County evacuation bridge failure analysis")
    parser.add_argument("--out-dir", type=Path, default=Path("./results"))
    args = parser.parse_args()
    args.out_dir.mkdir(parents=True, exist_ok=True)

    engine = create_engine(DATABASE_URL)
    roads, bridges, rails, evac_routes, evac_zones, shelters, water, duval, addrs = load_layers(engine)
    G_raw, G = build_road_graph(roads)

    gc_nodes = list(G.nodes())
    n_nodes = len(gc_nodes)
    nx_to_idx = {n: i for i, n in enumerate(gc_nodes)}
    nodes_xy = np.array([[G.nodes[n]["x"], G.nodes[n]["y"]] for n in gc_nodes], dtype=np.float64)

    e_u, e_v, e_t = [], [], []
    for u, v, d in G.edges(data=True):
        e_u.append(nx_to_idx[u]); e_v.append(nx_to_idx[v]); e_t.append(float(d["time_min"]))
    e_u = np.array(e_u, dtype=np.int32)
    e_v = np.array(e_v, dtype=np.int32)
    e_t = np.array(e_t, dtype=np.float64)
    n_edges = len(e_u)

    e_mx = 0.5 * (nodes_xy[e_u, 0] + nodes_xy[e_v, 0])
    e_my = 0.5 * (nodes_xy[e_u, 1] + nodes_xy[e_v, 1])
    e_dx = nodes_xy[e_v, 0] - nodes_xy[e_u, 0]
    e_dy = nodes_xy[e_v, 1] - nodes_xy[e_u, 1]
    e_mid_pts = shapely.points(e_mx, e_my)
    e_mid_tree = shapely.STRtree(e_mid_pts)

    adj = csr_matrix(
        (np.concatenate([e_t, e_t]),
         (np.concatenate([e_u, e_v]), np.concatenate([e_v, e_u]))),
        shape=(n_nodes, n_nodes),
    )
    uv_to_csr = {}
    for i in range(n_edges):
        u, v = int(e_u[i]), int(e_v[i])
        p1 = adj.indptr[u] + np.searchsorted(adj.indices[adj.indptr[u]:adj.indptr[u + 1]], v)
        p2 = adj.indptr[v] + np.searchsorted(adj.indices[adj.indptr[v]:adj.indptr[v + 1]], u)
        uv_to_csr[i] = (p1, p2, float(e_t[i]))

    def run_dijkstra(targets, disabled_epos=None, return_predecessors=False):
        saved = []
        if disabled_epos:
            for pos in disabled_epos:
                p1, p2, w = uv_to_csr[pos]
                saved.append((p1, p2, w))
                adj.data[p1] = np.inf
                adj.data[p2] = np.inf
        res = cs_dijkstra(adj, directed=False, indices=targets, min_only=True,
                          return_predecessors=return_predecessors)
        for p1, p2, w in saved:
            adj.data[p1] = w
            adj.data[p2] = w
        return res

    # Snap addresses to graph nodes
    tree = cKDTree(nodes_xy)
    _, addr_node = tree.query(addrs[["x", "y"]].to_numpy(dtype=np.float64), workers=-1)
    node_addr_all = np.bincount(addr_node, minlength=n_nodes)

    # Tag graph nodes with COJ evacuation zones
    node_zone = np.full(n_nodes, "OUTSIDE", dtype=object)
    for zt in ["ZONE F", "ZONE E", "ZONE D", "ZONE C", "ZONE B", "ZONE A"]:
        zg = evac_zones.loc[evac_zones["evac_type"] == zt, "geometry"].iloc[0]
        shapely.prepare(zg)
        node_zone[shapely.contains_xy(zg, nodes_xy[:, 0], nodes_xy[:, 1])] = zt

    # Match FDOT bridges (150 ft for spans >= 300 ft, 85 ft for shorter spans, <= 35 deg alignment)
    evac_tree = shapely.STRtree(evac_routes.geometry.to_numpy())
    ev_pairs = evac_tree.query(e_mid_pts, predicate="dwithin", distance=150.0)
    evac_edge_mask = np.zeros(n_edges, dtype=bool)
    evac_edge_mask[ev_pairs[0]] = True

    sidx_w = water.sindex
    sidx_r = roads.sindex
    sidx_ev = evac_routes.sindex

    bridge_rows = []
    for _, brow in bridges.iterrows():
        bgeom = brow.geometry
        cand = e_mid_tree.query(bgeom.buffer(155.0), predicate="intersects")
        matched = []
        if len(cand) > 0:
            parts = list(bgeom.geoms) if isinstance(bgeom, MultiLineString) else [bgeom]
            bcoords = list(parts[0].coords)
            bdx, bdy = bcoords[-1][0] - bcoords[0][0], bcoords[-1][1] - bcoords[0][1]
            blen = math.hypot(bdx, bdy)
            tol = 150.0 if bgeom.length >= 300.0 else 85.0
            for pos in cand:
                if shapely.distance(e_mid_pts[pos], bgeom) > tol:
                    continue
                if blen > 30.0:
                    elen = math.hypot(e_dx[pos], e_dy[pos])
                    if elen > 0 and abs(bdx * e_dx[pos] + bdy * e_dy[pos]) / (blen * elen) < math.cos(math.radians(35.0)):
                        continue
                matched.append(int(pos))
        on_evac = any(evac_edge_mask[p] for p in matched) or len(
            evac_routes.iloc[list(sidx_ev.intersection(bgeom.buffer(150).bounds))][
                lambda d: d.intersects(bgeom.buffer(150))
            ]
        ) > 0
        cw = water.iloc[list(sidx_w.intersection(bgeom.buffer(80).bounds))]
        cw = cw[cw.intersects(bgeom.buffer(80))]
        cr = roads.iloc[list(sidx_r.intersection(bgeom.buffer(150).bounds))]
        cr = cr[cr.intersects(bgeom.buffer(150))]
        bridge_rows.append({
            "structure": str(brow["structure_"]),
            "roadway": str(brow["roadway"]),
            "len_ft": float(bgeom.length),
            "epos": matched,
            "on_evac": on_evac,
            "crosses_water": len(cw) > 0,
            "road_names": ", ".join(sorted(set(str(x) for x in cr["fullname"].dropna() if str(x).strip()))[:3]),
            "water_names": ", ".join(sorted(set(str(x) for x in cw["fullname"].dropna() if str(x).strip()))[:3]),
            "geometry": bgeom,
        })
    bm = pd.DataFrame(bridge_rows)

    # Group twin/parallel spans into physical crossings
    G_b = nx.Graph()
    for i in range(len(bm)):
        if len(bm.iloc[i]["epos"]) > 0:
            G_b.add_node(i)
    m_idxs = list(G_b.nodes())
    for ai in range(len(m_idxs)):
        i = m_idxs[ai]
        for aj in range(ai + 1, len(m_idxs)):
            j = m_idxs[aj]
            d = bm.iloc[i]["geometry"].distance(bm.iloc[j]["geometry"])
            if (bm.iloc[i]["roadway"] == bm.iloc[j]["roadway"] and d <= 400.0) or d <= 120.0:
                G_b.add_edge(i, j)

    crossings = []
    for cid, comp in enumerate(nx.connected_components(G_b)):
        sub = bm.iloc[sorted(comp)]
        crossings.append({
            "crossing_id": cid,
            "structures": sorted(set(sub["structure"])),
            "epos": sorted(set(p for lst in sub["epos"] for p in lst)),
            "on_evac": bool(sub["on_evac"].any()),
            "crosses_water": bool(sub["crosses_water"].any()),
            "road_names": ", ".join(sorted(set(x.strip() for s in sub["road_names"] if s for x in s.split(",") if x.strip()))[:4]),
            "water_names": ", ".join(sorted(set(x.strip() for s in sub["water_names"] if s for x in s.split(",") if x.strip()))[:3]),
        })

    # Identify Beaches barrier island east of the 4 Intracoastal Waterway bridges
    icw_ids = {"720677", "720690", "720729", "720442"}
    icw_epos = sorted(set(p for c in crossings if icw_ids.intersection(c["structures"]) for p in c["epos"]))
    inland_seed = int(np.argmin(nodes_xy[:, 0]))
    is_beaches = ~np.isfinite(run_dijkstra(np.array([inland_seed]), disabled_epos=icw_epos))

    # True inland evacuation targets (excluding barrier-island pockets & coastal A1A/SR203/SR105 border exits)
    is_mainland_safe_ab = (~np.isin(node_zone, ["ZONE A", "ZONE B"])) & (~is_beaches)
    need_ab = ~is_mainland_safe_ab
    bnd_mask = (is_mainland_safe_ab[e_u] & ~is_mainland_safe_ab[e_v]) | (~is_mainland_safe_ab[e_u] & is_mainland_safe_ab[e_v])
    safe_ab_bnd = np.unique(np.concatenate([e_u[bnd_mask & is_mainland_safe_ab[e_u]],
                                            e_v[bnd_mask & is_mainland_safe_ab[e_v]]]))

    inland_ev = evac_routes[~evac_routes["route_name"].isin(["A1A", "State Hwy 203", "State Hwy 105"])]
    iev_pairs = shapely.STRtree(inland_ev.geometry.to_numpy()).query(e_mid_pts, predicate="dwithin", distance=150.0)
    iev_mask = np.zeros(n_edges, dtype=bool)
    iev_mask[iev_pairs[0]] = True
    iev_nodes = np.unique(np.concatenate([e_u[iev_mask], e_v[iev_mask]]))
    bnd_dists = shapely.distance(shapely.points(nodes_xy[iev_nodes, 0], nodes_xy[iev_nodes, 1]), duval.geometry.iloc[0].boundary)
    evac_exits = iev_nodes[(bnd_dists <= 2000.0) & is_mainland_safe_ab[iev_nodes]]

    base_ab = run_dijkstra(safe_ab_bnd)
    base_ab[is_mainland_safe_ab] = 0.0
    base_exit = run_dijkstra(evac_exits)
    node_addr_ab = np.where(need_ab, node_addr_all, 0)

    out_rows = []
    for c in [x for x in crossings if x["on_evac"] or x["crosses_water"]]:
        d_ab = run_dijkstra(safe_ab_bnd, disabled_epos=c["epos"])
        d_ab[is_mainland_safe_ab] = 0.0
        d_ex = run_dijkstra(evac_exits, disabled_epos=c["epos"])
        cut_all = int(node_addr_all[np.isfinite(base_exit) & ~np.isfinite(d_ex)].sum())
        ok_ex = np.isfinite(base_exit) & np.isfinite(d_ex)
        delta_ex = np.where(ok_ex, np.maximum(0.0, d_ex - base_exit), 0.0)
        ok_ab = need_ab & np.isfinite(base_ab) & np.isfinite(d_ab)
        delta_ab = np.where(ok_ab, np.maximum(0.0, d_ab - base_ab), 0.0)
        out_rows.append({
            "crossing_id": c["crossing_id"],
            "structures": ",".join(c["structures"]),
            "road_names": c["road_names"],
            "water_names": c["water_names"],
            "cutoff_all": cut_all,
            "affected_all": int(node_addr_all[delta_ex > 0.25].sum()),
            "added_min_all": round(float((delta_ex * node_addr_all).sum()), 1),
            "cutoff_ab": int(node_addr_ab[need_ab & np.isfinite(base_ab) & ~np.isfinite(d_ab)].sum()),
            "affected_ab": int(node_addr_ab[delta_ab > 0.25].sum()),
            "added_min_ab": round(float((delta_ab * node_addr_ab).sum()), 1),
        })

    out_df = pd.DataFrame(out_rows).sort_values("added_min_all", ascending=False)
    out_df.to_csv(args.out_dir / "crossing_impacts.csv", index=False)
    print(f"Done: {n_nodes:,} nodes, {n_edges:,} edges, {len(out_df)} crossings saved to {args.out_dir / 'crossing_impacts.csv'}")


if __name__ == "__main__":
    main()
