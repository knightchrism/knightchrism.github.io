#!/usr/bin/env python3
"""Drone-era avenues of approach: Orikhiv–Stepnohirsk sector.

Builds analysis/avenues-orikhiv/data/* from cached open inputs:
  - Copernicus GLO-30 DEM (dem.tif, EPSG:4326 window)   (C) DLR/Airbus, Copernicus licence
  - OpenStreetMap extract (osm.json, Overpass "out geom") (C) OSM contributors, ODbL
  - Sentinel-2 L2A true-colour mosaics (s2_*_sector20m.png, EPSG:3857) Copernicus Sentinel data
  - GeoKnight front line (layers/frontline/front_<date>.geojson)
This is an analytical model of terrain exposure, not a measurement and not targeting.
Usage: python3 build_avenues.py --cache /path/to/cache --site /path/to/site/geospatial/war-update
"""
import argparse, json, math, datetime, warnings
warnings.filterwarnings("ignore")
import numpy as np, rasterio
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_origin
from pyproj import Transformer
from shapely.geometry import shape, LineString, Point, Polygon, MultiLineString, box, mapping
from shapely.ops import unary_union, split, linemerge, transform as shp_transform
from shapely.strtree import STRtree
import networkx as nx

BOUNDS = dict(W=35.10, E=35.95, S=47.37, N=47.71)
SECTOR_FEATURES = ["f076", "f000", "f001", "f002"]
UTM = "EPSG:32636"
RES = 60.0              # analysis grid (m)
OBS_H, TGT_H = 5.0, 3.0 # observer eye height above DSM, target height (m)
OBS_RANGE = 12000.0     # ground optical observation range used in the model (m)
OBS_BAND = (1500, 10000)# generic high points searched 1.5–10 km behind each side's line
N_OBS = 30              # per side
W_OPEN, W_OBS, W_CHOKE = 0.4, 0.4, 0.2
# Approximate drone reach bands from the front line (km) and weights; sources on the page.
BANDS = [(0, 10, 1.0, "radio FPV (typical)"), (10, 20, 0.75, "fibre-optic FPV, heavy bomber multicopters"),
         (20, 40, 0.5, "loitering munitions (Lancet-class), mid-range strike/recon"), (40, 1e9, 0.25, "long-range recon/strike")]
CLASS_W = {"trunk": .5, "primary": .6, "secondary": .7, "tertiary": .8, "unclassified": 1.0, "track": 1.6, "motorway": .5}

AVENUES = [
  dict(id="A1", name="Dnipro bank: M-18 highway (Vasylivka–Kamianske–Stepnohirsk–Malokaterynivka)", short="M-18 / Dnipro bank",
       mode="road", classes=None, ref="М-18", axis="ns",
       wp=[(35.335, 47.375), (35.240, 47.705)]),
  dict(id="A2", name="Drained Kakhovka reservoir bed (Velykyi Luh), off-road", short="Drained reservoir bed",
       mode="free", axis="ns",
       wp=[(35.255, 47.455), (35.255, 47.50), (35.27, 47.545), (35.245, 47.59), (35.225, 47.635), (35.20, 47.68)]),
  dict(id="A3", name="Central village chain, cross-country on field tracks: Myrne–Konovalova–Mali Shcherbaky–Pavlivka–Mahdalynivka", short="Central village chain (cross-country)",
       mode="free", axis="ns",
       wp=[(35.556, 47.385), (35.553, 47.44), (35.543, 47.492), (35.552, 47.549), (35.513, 47.602), (35.475, 47.632), (35.456, 47.645), (35.46, 47.70)]),
  dict(id="A4", name="Tokmak–Robotyne–Orikhiv (T-04-08), then N-08 toward Zaporizhzhia", short="Robotyne–Orikhiv (T-04-08)",
       mode="road", classes=None, axis="ns",
       wp=[(35.815, 47.375), (35.786, 47.575), (35.70, 47.64), (35.66, 47.70)]),
  dict(id="A5", name="Eastern flank: Mala Tokmachka–Orikhiv, then north-east to Omelnyk", short="Mala Tokmachka–Orikhiv–Omelnyk",
       mode="road", classes=None, axis="ns",
       wp=[(35.945, 47.495), (35.897, 47.534), (35.786, 47.575), (35.882, 47.641), (35.93, 47.70)]),
  dict(id="A6", name="Konka (Kinska) valley lateral road (T-08-12): Kamianske–Stepove–Mali Shcherbaky–Orikhiv", short="Konka valley lateral",
       mode="road", classes=None, axis="ew",
       wp=[(35.365, 47.54), (35.474, 47.543), (35.786, 47.575)]),
]

def ll2utm_t():
    return Transformer.from_crs(4326, UTM, always_xy=True), Transformer.from_crs(UTM, 4326, always_xy=True)
FWD, INV = ll2utm_t()
def to_utm(g): return shp_transform(lambda x, y, z=None: FWD.transform(x, y), g)
def to_ll(g): return shp_transform(lambda x, y, z=None: INV.transform(x, y), g)

def load_front(site, date):
    g = json.load(open(f"{site}/layers/frontline/front_{date}.geojson"))
    parts = {f["properties"]["id"]: shape(f["geometry"]) for f in g["features"] if f["properties"].get("id") in SECTOR_FEATURES}
    line = linemerge(unary_union([parts[k] for k in SECTOR_FEATURES]))
    if line.geom_type != "LineString":
        line = max(line.geoms, key=lambda l: l.length)
    meta = {k: {kk: parts_props for kk, parts_props in []} for k in []}
    props = {f["properties"]["id"]: f["properties"] for f in g["features"] if f["properties"].get("id") in SECTOR_FEATURES}
    return line, props, g.get("metadata", {})

def sides(front_ll):
    W, E, S, N = BOUNDS["W"] - .3, BOUNDS["E"] + .3, BOUNDS["S"] - .3, BOUNDS["N"] + .3
    bb = box(W, S, E, N)
    coords = list(front_ll.coords)
    # extend both ends out of the box along end direction
    def ext(p, q):
        dx, dy = p[0] - q[0], p[1] - q[1]; n = math.hypot(dx, dy) or 1
        return (p[0] + dx / n * 1.0, p[1] + dy / n * 1.0)
    l = LineString([ext(coords[0], coords[1])] + coords + [ext(coords[-1], coords[-2])])
    pieces = split(bb, l)
    ua = [p for p in pieces.geoms if p.contains(Point(35.786, 47.62))][0]   # north of Orikhiv: Ukrainian-held side
    ru = unary_union([p for p in pieces.geoms if not p.equals(ua)])
    return ua, ru

def load_dem(cache):
    W, E, S, N = BOUNDS["W"], BOUNDS["E"], BOUNDS["S"], BOUNDS["N"]
    x0, y0 = FWD.transform(W, N); x1, y1 = FWD.transform(E, S); x2, y2 = FWD.transform(W, S); x3, y3 = FWD.transform(E, N)
    minx, maxx = min(x0, x2), max(x1, x3); miny, maxy = min(y1, y2), max(y0, y3)
    w = int((maxx - minx) / RES) + 1; h = int((maxy - miny) / RES) + 1
    tr = from_origin(minx, maxy, RES, RES)
    out = np.zeros((h, w), np.float32)
    with rasterio.open(f"{cache}/dem.tif") as d:
        reproject(rasterio.band(d, 1), out, dst_transform=tr, dst_crs=UTM, resampling=Resampling.average)
    return out, tr

def hillshade(z):
    gy, gx = np.gradient(z, RES, RES)
    sl = np.arctan(np.hypot(gx, gy)); asp = np.arctan2(-gx, gy)
    az, alt = np.radians(315), np.radians(45)
    return np.clip(np.sin(alt) * np.cos(sl) + np.cos(alt) * np.sin(sl) * np.cos(az - asp), 0, 1), np.degrees(sl)

def tpi(z, radius_m=1500):
    from scipy.ndimage import uniform_filter
    k = int(radius_m / RES) * 2 + 1
    return z - uniform_filter(z, k, mode="nearest")

def rc(tr, x, y):
    return ((tr.f - y) / RES).astype(int) if isinstance(y, np.ndarray) else int((tr.f - y) / RES), \
           ((x - tr.c) / RES).astype(int) if isinstance(x, np.ndarray) else int((x - tr.c) / RES)

def pick_observers(z, tr, side_utm, front_utm, n=N_OBS):
    """Generic terrain high points (local maxima by prominence) 1.5–10 km behind a side's line. Not known positions."""
    from scipy.ndimage import maximum_filter
    t = tpi(z, 1500)
    h, w = z.shape
    mx = maximum_filter(z, size=int(2000 / RES))
    cand = np.argwhere((z == mx) & (t > 0))
    pts = []
    for r, c in cand:
        x = tr.c + (c + .5) * RES; y = tr.f - (r + .5) * RES
        p = Point(x, y)
        if not side_utm.contains(p): continue
        d = front_utm.distance(p)
        if OBS_BAND[0] <= d <= OBS_BAND[1]:
            pts.append((t[r, c], r, c, x, y, d))
    pts.sort(reverse=True)
    chosen = []
    for p in pts:
        if all(math.hypot(p[3] - q[3], p[4] - q[4]) > 3000 for q in chosen):
            chosen.append(p)
        if len(chosen) >= n: break
    return chosen

def viewshed(z, obs, maxr=OBS_RANGE, nrays=1440):
    """Ray-based viewshed for each observer; returns count of observers seeing each cell (target TGT_H above DSM)."""
    h, w = z.shape
    cnt = np.zeros((h, w), np.uint8)
    steps = np.arange(1, int(maxr / RES) + 1) * RES
    ang = np.linspace(0, 2 * np.pi, nrays, endpoint=False)
    R = 6371000.0 * 4 / 3  # refraction-adjusted earth radius
    for (_, r0, c0, *_rest) in obs:
        zo = z[r0, c0] + OBS_H
        rr = (r0 - np.outer(np.sin(ang), steps) / RES).round().astype(int)
        cc = (c0 + np.outer(np.cos(ang), steps) / RES).round().astype(int)
        ok = (rr >= 0) & (rr < h) & (cc >= 0) & (cc < w)
        rr2 = np.clip(rr, 0, h - 1); cc2 = np.clip(cc, 0, w - 1)
        zz = z[rr2, cc2] - steps ** 2 / (2 * R)
        slope_ground = (zz - zo) / steps
        slope_tgt = (zz + TGT_H - zo) / steps
        runmax = np.maximum.accumulate(slope_ground, axis=1)
        prev = np.concatenate([np.full((nrays, 1), -np.inf), runmax[:, :-1]], axis=1)
        vis = (slope_tgt >= prev) & ok
        seen = np.zeros((h, w), bool)
        seen[rr2[vis], cc2[vis]] = True
        cnt += seen
    return cnt

def osm_layers(cache):
    d = json.load(open(f"{cache}/osm.json"))
    roads, cover, water_lines, water_polys, bridges, places, resid = [], [], [], [], [], [], []
    for e in d["elements"]:
        t = e.get("tags", {})
        if e["type"] == "node" and "place" in t:
            places.append(dict(name=t.get("name:en") or t.get("name"), name_uk=t.get("name:uk") or t.get("name"), place=t["place"], lon=e["lon"], lat=e["lat"]))
            continue
        if "military" in t:   # deliberately excluded: no fortification/military features are used or shown
            continue
        geoms = []
        if e["type"] == "way" and e.get("geometry"):
            geoms = [[(p["lon"], p["lat"]) for p in e["geometry"]]]
        elif e["type"] == "relation":
            from shapely.ops import polygonize
            outer = [LineString([(p["lon"], p["lat"]) for p in m["geometry"]]) for m in e.get("members", []) if m.get("role") == "outer" and m.get("geometry") and len(m["geometry"]) > 1]
            polys = list(polygonize(unary_union(outer))) if outer else []
            geoms = [list(pg.exterior.coords) for pg in polys]
        for cs in geoms:
            if len(cs) < 2: continue
            closed = len(cs) > 3 and cs[0] == cs[-1]
            hw = t.get("highway")
            if hw in CLASS_W:
                roads.append((LineString(cs), hw, t.get("ref"), t.get("bridge") in ("yes", "viaduct"), e.get("id")))
                if t.get("bridge") in ("yes", "viaduct"): bridges.append(LineString(cs))
            elif t.get("natural") in ("wood", "scrub", "wetland") or t.get("landuse") == "forest":
                if closed: cover.append(("wood" if t.get("natural") != "wetland" else "wetland", Polygon(cs).buffer(0)))
            elif t.get("natural") == "tree_row":
                cover.append(("tree_row", LineString(cs).buffer(0.00015)))
            elif t.get("landuse") == "residential":
                if closed: resid.append(Polygon(cs).buffer(0))
            elif t.get("waterway") in ("river", "stream", "canal", "ditch", "drain"):
                water_lines.append((LineString(cs), t.get("waterway"), t.get("name:en") or t.get("name")))
            elif t.get("natural") == "water" and closed:
                water_polys.append(Polygon(cs).buffer(0))
            if t.get("tunnel") == "culvert":
                bridges.append(LineString(cs))
    return dict(roads=roads, cover=cover, water_lines=water_lines, water_polys=water_polys, bridges=bridges, places=places, resid=resid,
                osm_base=d.get("osm3s", {}).get("timestamp_osm_base"))

def build_graph(roads, classes=None, ref=None):
    G = nx.Graph()
    key = lambda p: (round(p[0], 6), round(p[1], 6))
    for ls, hw, rf, br, wid in roads:
        if classes and hw not in classes: continue
        if ref and ref not in (ref_ := (rf or "")): continue
        u = to_utm(ls); cs = list(ls.coords); cu = list(u.coords)
        for i in range(len(cs) - 1):
            L = math.hypot(cu[i + 1][0] - cu[i][0], cu[i + 1][1] - cu[i][1])
            G.add_edge(key(cs[i]), key(cs[i + 1]), w=L * CLASS_W[hw], L=L, hw=hw, ref=rf)
    # join dangling ends that OSM leaves a few metres apart (missing link/residential pieces), max 60 m, penalised
    from scipy.spatial import cKDTree
    nodes = [n for n in G.nodes if G.degree(n) == 1]
    if nodes:
        xy = np.array([FWD.transform(*n) for n in nodes]); allnodes = list(G.nodes); axy = np.array([FWD.transform(*n) for n in allnodes])
        tree = cKDTree(axy)
        for n, p in zip(nodes, xy):
            for j in tree.query_ball_point(p, 60):
                m = allnodes[j]
                if m != n and not G.has_edge(n, m):
                    L = float(np.hypot(*(axy[j] - p))); G.add_edge(n, m, w=L * 3, L=L, hw="link", ref=None)
    big = max(nx.connected_components(G), key=len)
    return G.subgraph(big).copy()

def route(G, wps):
    nodes = list(G.nodes); arr = np.array(nodes)
    coslat = math.cos(math.radians(47.55))
    def snap(p):
        d = ((arr[:, 0] - p[0]) * coslat) ** 2 + (arr[:, 1] - p[1]) ** 2
        return nodes[int(d.argmin())]
    path = []
    for a, b in zip(wps[:-1], wps[1:]):
        sp = nx.shortest_path(G, snap(a), snap(b), weight="w")
        path += sp if not path else sp[1:]
    refs = {}
    for u, v in zip(path[:-1], path[1:]):
        e = G.edges[u, v]; k = e["ref"] or e["hw"]; refs[k] = refs.get(k, 0) + e["L"]
    return LineString(path), refs

def band_of(dkm):
    for lo, hi, wgt, lab in BANDS:
        if lo <= dkm < hi: return wgt, lab
    return BANDS[-1][2], BANDS[-1][3]

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--cache", required=True); ap.add_argument("--site", required=True)
    ap.add_argument("--front-date", default=None); ap.add_argument("--out", default=None)
    a = ap.parse_args()
    site = a.site
    fdate = a.front_date or json.load(open(f"{site}/layers/frontline/front_latest.json"))["as_of"]
    out = a.out or f"{site}/analysis/avenues-orikhiv/data"
    front_ll, fprops, fmeta = load_front(site, fdate)
    ua_ll, ru_ll = sides(front_ll)
    front_u = to_utm(front_ll); ua_u = to_utm(ua_ll); ru_u = to_utm(ru_ll)
    z, tr = load_dem(a.cache)
    hs, slope = hillshade(z); t = tpi(z, 1500)
    osm = osm_layers(a.cache)
    cover_u = [to_utm(g) for _, g in osm["cover"]] + [to_utm(g) for g in osm["resid"]]
    cover_union = unary_union([g.buffer(25) for g in cover_u])
    water_u = [to_utm(l) for l, _, _ in osm["water_lines"]]
    bridges_u = [to_utm(b) for b in osm["bridges"]]
    obs_ua = pick_observers(z, tr, ua_u, front_u); obs_ru = pick_observers(z, tr, ru_u, front_u)
    v_from_ua = viewshed(z, obs_ua); v_from_ru = viewshed(z, obs_ru)
    print("observers UA,RU", len(obs_ua), len(obs_ru), "grid", z.shape, "visible share", (v_from_ua>0).mean().round(3), (v_from_ru>0).mean().round(3))
    np.save(f"{a.cache}/v_from_ua.npy", v_from_ua); np.save(f"{a.cache}/v_from_ru.npy", v_from_ru)
    np.save(f"{a.cache}/z_utm.npy", z); np.save(f"{a.cache}/tpi.npy", t)
    json.dump(dict(transform=list(tr)[:6], res=RES, shape=z.shape), open(f"{a.cache}/grid.json", "w"))
    G_all = build_graph(osm["roads"])
    import os
    veg = np.load(f"{a.cache}/veg_share_2026.npy") if os.path.exists(f"{a.cache}/veg_share_2026.npy") else None
    # Former Kakhovka reservoir surface: largest connected Sentinel-2 water body (NDWI >= 0) on 8–10 Sep 2021, before the June 2023 dam breach.
    from scipy.ndimage import label
    bed = np.zeros(z.shape, bool)
    if os.path.exists(f"{a.cache}/water_share_2021.npy"):
        ws = np.nan_to_num(np.load(f"{a.cache}/water_share_2021.npy")) >= 0.5
        lab, nlab = label(ws)
        if nlab:
            big = np.bincount(lab.ravel())[1:].argmax() + 1
            bed = lab == big
    np.save(f"{a.cache}/bed2021.npy", bed)
    results = []
    for av in AVENUES:
        if av["mode"] == "road":
            G = build_graph(osm["roads"], av.get("classes"), av.get("ref")) if (av.get("classes") or av.get("ref")) else G_all
            line_ll, refs = route(G, av["wp"])
        else:
            line_ll, refs = LineString(av["wp"]), {"off-road": None}
        lu = to_utm(line_ll)
        L = lu.length
        n = max(2, int(L / 100))
        samples = []
        for i in range(n + 1):
            p = lu.interpolate(i / n * L)
            r, c = int((tr.f - p.y) / RES), int((p.x - tr.c) / RES)
            r = min(max(r, 0), z.shape[0] - 1); c = min(max(c, 0), z.shape[1] - 1)
            side = "UA" if ua_u.contains(p) else "RU"
            samples.append(dict(km=i / n * L / 1000, x=p.x, y=p.y, z=float(z[r, c]), slope=float(slope[r, c]), tpi=float(t[r, c]),
                                cov=bool(cover_union.contains(p) or (veg is not None and bed[r, c] and np.nan_to_num(veg[r, c]) >= 0.5)),
                                bed=bool(bed[r, c]), vua=int(v_from_ua[r, c]), vru=int(v_from_ru[r, c]),
                                dfront=front_u.distance(p) / 1000, side=side))
        # crossings: route x waterway intersections, plus OSM bridges/culverts within 30 m of the route
        cross = []
        for wl, (lll, kind, nm) in zip(water_u, osm["water_lines"]):
            if lu.intersects(wl):
                ip = lu.intersection(wl)
                for g in getattr(ip, "geoms", [ip]):
                    if g.geom_type == "Point": cross.append(dict(km=lu.project(g) / 1000, kind=f"{kind} crossing", name=nm, x=g.x, y=g.y))
        for b in bridges_u:
            if lu.distance(b) < 30:
                g = b.centroid; k = lu.project(g) / 1000
                if all(abs(k - c0["km"]) > 0.3 for c0 in cross):
                    cross.append(dict(km=k, kind="bridge/culvert (OSM)", name=None, x=g.x, y=g.y))
        cross.sort(key=lambda c0: c0["km"])
        segs = []
        nseg = int(math.ceil(L / 1000))
        for s in range(nseg):
            ss = [q for q in samples if s <= q["km"] < s + 1] or [samples[-1]]
            O = 1 - np.mean([q["cov"] for q in ss])
            Vs = np.mean([q["vru"] > 0 for q in ss]); Vn = np.mean([q["vua"] > 0 for q in ss])
            C = 1.0 if any(s <= c0["km"] < s + 1 for c0 in cross) else 0.0
            dk = float(np.mean([q["dfront"] for q in ss])); B, blab = band_of(dk)
            te_n2s = 100 * (W_OPEN * O + W_OBS * Vs + W_CHOKE * C)   # moving N->S: observed from the south (RU-side high points)
            te_s2n = 100 * (W_OPEN * O + W_OBS * Vn + W_CHOKE * C)   # moving S->N: observed from the north (UA-side high points)
            segs.append(dict(seg=s + 1, km0=s, km1=min(s + 1, L / 1000), open=round(float(O), 3), seen_from_south=round(float(Vs), 3), seen_from_north=round(float(Vn), 3),
                             crossing=int(C), dfront_km=round(dk, 1), side=max(set(q["side"] for q in ss), key=[q["side"] for q in ss].count),
                             band_w=B, band=blab, te_n2s=round(te_n2s, 1), te_s2n=round(te_s2n, 1), de_n2s=round(te_n2s * B, 1), de_s2n=round(te_s2n * B, 1),
                             z=round(float(np.mean([q["z"] for q in ss])), 1)))
        lens = np.array([sg["km1"] - sg["km0"] for sg in segs])
        wavg = lambda k: round(float(np.sum([sg[k] for sg in segs] * lens) / lens.sum()), 1)
        summ_bed = float(np.mean([q["bed"] for q in samples]))
        lowground = float(np.mean([q["tpi"] < -5 for q in samples]))
        summ = dict(length_km=round(L / 1000, 1), open_share=round(float(np.mean([not q["cov"] for q in samples])), 3),
                    seen_from_south=round(float(np.mean([q["vru"] > 0 for q in samples])), 3), seen_from_north=round(float(np.mean([q["vua"] > 0 for q in samples])), 3),
                    crossings=len(cross), crossings_per_10km=round(len(cross) / (L / 1e4), 1), low_ground_share=round(lowground, 3), former_reservoir_share=round(summ_bed, 3),
                    mean_slope_deg=round(float(np.mean([q["slope"] for q in samples])), 2), max_slope_deg=round(float(np.max([q["slope"] for q in samples])), 1),
                    z_min=round(min(q["z"] for q in samples)), z_max=round(max(q["z"] for q in samples)),
                    te_n2s=wavg("te_n2s"), te_s2n=wavg("te_s2n"), de_n2s=wavg("de_n2s"), de_s2n=wavg("de_s2n"),
                    km_ua_side=round(sum(1 for q in samples if q["side"] == "UA") / len(samples) * L / 1000, 1),
                    km_ru_side=round(sum(1 for q in samples if q["side"] == "RU") / len(samples) * L / 1000, 1))
        prof = [dict(km=round(q["km"], 2), z=round(q["z"], 1), cov=int(q["cov"]), vs=int(q["vru"] > 0), vn=int(q["vua"] > 0)) for q in samples[::2]]
        results.append(dict(id=av["id"], name=av["name"], short=av["short"], axis=av["axis"], mode=av["mode"], roads={k: (round(v / 1000, 1) if v else None) for k, v in refs.items()},
                            geometry=mapping(line_ll.simplify(0.0002)), summary=summ, segments=segs, crossings=[dict(km=round(c0["km"], 2), kind=c0["kind"], name=c0["name"], lonlat=[round(v, 5) for v in INV.transform(c0["x"], c0["y"])]) for c0 in cross],
                            profile=prof, seg_lines=[[[round(v, 5) for v in INV.transform(*lu.interpolate(min(k * 1000, L)).coords[0])] for k in np.arange(sg["km0"], sg["km1"] + 1e-9, 0.1)] for sg in segs]))
        print(av["id"], summ)
    import pickle
    pickle.dump(dict(results=results, obs_ua=obs_ua, obs_ru=obs_ru, front_ll=front_ll, ua_ll=ua_ll, ru_ll=ru_ll, fprops=fprops, fdate=fdate, osm_base=osm["osm_base"]),
                open(f"{a.cache}/stage1.pkl", "wb"))

if __name__ == "__main__":
    main()
