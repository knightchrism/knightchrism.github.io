#!/usr/bin/env python3
"""Build the boundary line layers for the Daily War Update globe from geoBoundaries.

Solid country borders : geoBoundaries CGAZ ADM0 (global composite; disputed areas follow US State Dept: Crimea, Donetsk,
                        Luhansk are Ukraine). Shared edges between neighbouring country polygons = land borders (no coasts).
Province lines        : geoBoundaries gbOpen ADM1 for UKR, RUS (border oblasts only), ISR+PSE, LBN, SYR, IRN, EST, LTU:
                        edges shared between two units of the same group (no coasts, no external borders).
Output (layers/borders/): countries_coarse.geojson (world, ~1 km), countries_ukraine.geojson + countries_mideast.geojson (detail, ~40 m),
                        admin1_coarse.geojson, admin1_ukraine.geojson, admin1_mideast.geojson, meta.json
Licences: CGAZ composite + gbOpen are CC BY 4.0 / ODbL compatible (per-country; UKR, RUS, IRN, EST, LTU = ODbL (OpenStreetMap); SYR = CC BY 3.0 IGO;
          PSE = CC BY 4.0; ISR, LBN = public domain). Credit: geoBoundaries, William & Mary geoLab; (c) OpenStreetMap contributors for the ODbL units.
Needs: pyogrio, shapely>=2, pyproj. Inputs are downloaded into --cache (CGAZ zip from GitHub releaseData, gbOpen via the geoBoundaries API).
Usage: python3 scripts/build_boundaries.py [--cache DIR] [--out DIR]
"""
import argparse, io, json, os, sys, zipfile, urllib.request, datetime, collections
import pyogrio, shapely
from shapely.geometry import box, MultiLineString, LineString
from shapely.ops import linemerge
from shapely.strtree import STRtree

CGAZ_ZIP = "https://media.githubusercontent.com/media/wmgeolab/geoBoundaries/main/releaseData/CGAZ/geoBoundariesCGAZ_ADM0.zip"
API = "https://www.geoboundaries.org/api/current/gbOpen/{iso}/ADM1/"
REGIONS = {"ukraine": (20.0, 41.0, 48.0, 57.0), "mideast": (33.0, 24.0, 63.0, 41.0)}
COARSE_TOL, DETAIL_TOL = 0.01, 0.0004
ADM1_GROUPS = {"UKR": ["UKR"], "RUS": ["RUS"], "ISRPSE": ["ISR", "PSE"], "LBN": ["LBN"], "SYR": ["SYR"], "IRN": ["IRN"], "EST": ["EST"], "LTU": ["LTU"]}
RUS_KEEP = {"Belgorod Oblast", "Kursk Oblast", "Bryansk Oblast", "Voronezh Oblast", "Rostov Oblast", "Krasnodar Krai", "Adygea", "Smolensk Oblast",
            "Oryol Oblast", "Lipetsk Oblast", "Volgograd Oblast", "Kalmykia", "Stavropol Krai"}
DROP_UNITS = {"Kyiv"}           # city polygon inside Kyiv Oblast: its ring would clutter the map


def fetch(url, path):
    if not os.path.exists(path) or os.path.getsize(path) < 1000:
        print("download", url)
        with urllib.request.urlopen(url) as r, open(path, "wb") as f:
            while True:
                b = r.read(1 << 20)
                if not b: break
                f.write(b)
    return path


def lines_of(g):
    if g is None or g.is_empty: return []
    if g.geom_type == "LineString": return [g]
    if g.geom_type in ("MultiLineString", "GeometryCollection"):
        out = []
        for x in g.geoms: out += lines_of(x)
        return out
    return []


def shared_edges(polys, names):
    """exact shared boundary lines between every pair of polygons that touch"""
    tree = STRtree([p for p in polys])
    bnd = [p.boundary for p in polys]
    out = []
    for i, p in enumerate(polys):
        for j in tree.query(p):
            if j <= i: continue
            if not p.intersects(polys[j]): continue
            inter = bnd[i].intersection(bnd[j])
            ls = lines_of(inter)
            if ls:
                m = linemerge(ls)
                for l in lines_of(m): out.append((names[i], names[j], l))
    return out


def tier(lines_by_pair, tol, rect=None, nd=4):
    feats = []
    for (a, b), ls in lines_by_pair.items():
        merged = linemerge(ls) if len(ls) > 1 else ls[0]
        parts = lines_of(merged)
        coords = []
        for l in parts:
            if rect is not None:
                for c in lines_of(shapely.clip_by_rect(l, *rect)): coords.append(c)
            else: coords.append(l)
        coords = [c.simplify(tol, preserve_topology=False) for c in coords]
        coords = [[[round(x, nd), round(y, nd)] for x, y in c.coords] for c in coords if len(c.coords) >= 2 and c.length > 0]
        if coords:
            feats.append({"type": "Feature", "properties": {"a": a, "b": b}, "geometry": {"type": "MultiLineString", "coordinates": coords}})
    return feats


def write(path, feats, note):
    gj = {"type": "FeatureCollection", "name": os.path.basename(path), "attribution": "geoBoundaries (William & Mary geoLab); (c) OpenStreetMap contributors for ODbL units",
          "note": note, "features": feats}
    with open(path, "w") as f: json.dump(gj, f, separators=(",", ":"))
    return os.path.getsize(path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default="/workspace/war_update_globe/borders2_work/cache")
    ap.add_argument("--out", default="/workspace/war_globe_loc/geospatial/war-update/layers/borders")
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True); os.makedirs(a.cache, exist_ok=True)
    z = fetch(CGAZ_ZIP, os.path.join(a.cache, "cgaz0.zip"))
    shp = os.path.join(a.cache, "geoBoundariesCGAZ_ADM0.shp")
    if not os.path.exists(shp): zipfile.ZipFile(z).extractall(a.cache)
    g = pyogrio.read_dataframe(shp)
    disp = g[g.shapeType == "DISP"]
    g = g[g.shapeType == "ADM0"].reset_index(drop=True)
    polys, names = list(g.geometry), list(g.shapeGroup)
    print("CGAZ ADM0 polygons", len(polys), flush=True)
    pairs = collections.defaultdict(list)
    for na, nb, l in shared_edges(polys, names): pairs[tuple(sorted((na, nb)))].append(l)
    print("country pairs", len(pairs), flush=True)
    sizes = {}
    sizes["countries_coarse"] = write(os.path.join(a.out, "countries_coarse.geojson"), tier(pairs, COARSE_TOL, None, 3), "world land borders, simplified ~1 km")
    for r, rect in REGIONS.items():
        sizes["countries_" + r] = write(os.path.join(a.out, f"countries_{r}.geojson"), tier(pairs, DETAIL_TOL, rect, 5), f"detail {rect}")

    iso_poly = dict(zip(names, polys))
    # Palestine is not an ADM0 in CGAZ: West Bank + Gaza Strip are "disputed area" polygons
    iso_poly["PSE"] = shapely.union_all(list(disp[disp.shapeName.isin(["West Bank", "Gaza Strip"])].geometry))
    adm1 = collections.defaultdict(list); meta1 = {}
    for grp, isos in ADM1_GROUPS.items():
        units = []
        for iso in isos:
            ap_ = fetch(API.format(iso=iso), os.path.join(a.cache, f"api_{iso}.json"))
            info = json.load(open(ap_)); meta1[iso] = {k: info.get(k) for k in ("boundaryLicense", "boundarySource", "boundaryYear", "gjDownloadURL")}
            gj = fetch(info["gjDownloadURL"], os.path.join(a.cache, f"gb_{iso}.geojson"))
            d = pyogrio.read_dataframe(gj)
            for nm, geom in zip(d.shapeName, d.geometry):
                if nm in DROP_UNITS: continue
                units.append((nm, geom))
        pu = [u[1] for u in units]; nu = [u[0] for u in units]
        land = None
        for iso in isos:
            land = iso_poly[iso].buffer(0.002) if land is None else land.union(iso_poly[iso].buffer(0.002))
        for na, nb, l in shared_edges(pu, nu):
            if grp == "RUS" and na not in RUS_KEEP and nb not in RUS_KEEP: continue
            if grp == "RUS" and not (na in RUS_KEEP and nb in RUS_KEEP) and False: pass
            c = l.intersection(land)             # trim overshoot past the CGAZ country outline
            for x in lines_of(c): adm1[(grp, na + "|" + nb)].append(x)
        print("adm1", grp, len(units), flush=True)
    pairs1 = {(k[0], k[1]): v for k, v in adm1.items()}
    sizes["admin1_coarse"] = write(os.path.join(a.out, "admin1_coarse.geojson"), tier(pairs1, COARSE_TOL, None, 3), "province lines, ~1 km")
    for r, rect in REGIONS.items():
        sizes["admin1_" + r] = write(os.path.join(a.out, f"admin1_{r}.geojson"), tier(pairs1, DETAIL_TOL, rect, 5), f"detail {rect}")
    meta = {"built": datetime.datetime.now().astimezone().isoformat(timespec="minutes"), "sources": {"adm0": "geoBoundaries CGAZ ADM0 (releaseData, file dated 2024-04-20)", "adm1": meta1},
            "regions": REGIONS, "tolerances_deg": {"coarse": COARSE_TOL, "detail": DETAIL_TOL}, "bytes": sizes}
    json.dump(meta, open(os.path.join(a.out, "meta.json"), "w"), indent=1)
    print(json.dumps(sizes, indent=1))


if __name__ == "__main__":
    main()
