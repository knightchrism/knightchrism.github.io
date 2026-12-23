#!/usr/bin/env python3
"""Validate the front-wide ORBAT layer: sightings.py (input) and layers/orbat/*.json (output, guardrails).

  python3 scripts/orbat/validate_orbat.py [--layers layers/orbat] [--as-of YYYY-MM-DD]
Exit 1 on any error. Checks:
  input : required fields, unique ids, unit/source refs, ISO dates, http(s) URLs, grade A-D,
          one of the 11 claimant groups, place or direction (a known direction id, or "any" for a
          row with no location that never places a symbol), echelon >= regiment,
          parent chain exists and has no cycles, place names geocode.
  output: no coordinates/geometry anywhere except `map.anchor` (exactly on the 0.05 x 0.075 deg
          grid: the ~5 km generalized last-reported area) and `map.pos` (the schematic symbol position:
          0.01 deg, inside the unit's own side and direction rear area, clear of the front line and gray
          zone, within 60 km of its anchor); every unit echelon >= regiment; newest shown sighting
          at least 72 hours (3 full days) old; status matches the 30/90-day windows; every cited
          source has a URL; every node is reachable from a root; index lists every sector file;
          orbat_map.json symbols obey the same hold / echelon / grid / URL rules and match their sector file.
"""
import argparse, datetime as dt, json, math, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import sightings as SG  # noqa: E402
import build_orbat as B  # noqa: E402

GROUPS = {"ukraine_official", "russia_official", "ukraine_milblogger", "russia_milblogger", "israel_official", "iran_official",
          "houthi_official", "armed_group", "western_official", "other_official", "independent"}
ECH = set(B.ECHELONS)
TYPES = {"mot", "mech", "armor", "art", "sp_art", "rocket", "airassault", "naval", "uav", "sof", "inf", "combat"}
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
URL = re.compile(r"^https?://[^\s]+$")
FORBIDDEN_KEYS = {"lon", "lat", "lng", "coordinates", "geometry", "coords", "x", "y", "bbox", "place", "near", "pos", "anchor", "_pt"}
DIRECTIONS = {s["id"] for s in B.ORBAT_SECTORS} | {"any"}


def on_grid(v, step):
    q = v / step
    return abs(q - round(q)) < 1e-6 and round(v, 4) == v


def check_pos(pos, where, err, kind="anchor"):
    if not (isinstance(pos, list) and len(pos) == 2 and all(isinstance(v, (int, float)) for v in pos)):
        err.append("%s: map.%s must be [lon, lat]" % (where, kind))
        return
    lon, lat = pos
    if kind == "anchor" and not (on_grid(lon, B.GRID_LON) and on_grid(lat, B.GRID_LAT)):
        err.append("%s: map.anchor %s is not snapped to the %.3f x %.3f deg grid" % (where, pos, B.GRID_LAT, B.GRID_LON))
    if kind == "pos" and round(lon, 2) != lon or kind == "pos" and round(lat, 2) != lat:
        err.append("%s: map.pos %s finer than 0.01 deg" % (where, pos))
    if not (20 < lon < 45 and 43 < lat < 53.5):
        err.append("%s: map.%s %s outside the Ukraine theatre" % (where, kind, pos))


def check_input(err):
    for k, s in SG.SOURCES.items():
        for f in ("publisher", "title", "date", "url", "claimant"):
            if not s.get(f):
                err.append("source %s: missing %s" % (k, f))
        if s.get("url") and not URL.match(s["url"]):
            err.append("source %s: bad url" % k)
        if s.get("date") and not DATE.match(s["date"]):
            err.append("source %s: bad date" % k)
    for uid, u in SG.UNITS.items():
        if u.get("side") not in ("ru", "ua"):
            err.append("unit %s: side" % uid)
        if u.get("echelon") not in ECH:
            err.append("unit %s: echelon %r not allowed (minimum regiment/brigade; battalions go in notes)" % (uid, u.get("echelon")))
        if u.get("type") not in TYPES:
            err.append("unit %s: type %r" % (uid, u.get("type")))
        if u.get("parent") and u["parent"] not in SG.UNITS:
            err.append("unit %s: parent %s unknown" % (uid, u["parent"]))
        seen, p = set(), uid
        while p:
            if p in seen:
                err.append("unit %s: parent cycle" % uid)
                break
            seen.add(p)
            p = SG.UNITS.get(p, {}).get("parent")
        if u.get("parent") and SG.UNITS.get(u["parent"], {}).get("side") != u.get("side"):
            err.append("unit %s: parent on the other side" % uid)
        if u.get("parent") and u.get("echelon") in ECH and SG.UNITS.get(u["parent"], {}).get("echelon") in ECH and B.ECHELONS.index(SG.UNITS[u["parent"]]["echelon"]) <= B.ECHELONS.index(u["echelon"]) and not (u["echelon"] == "regiment" and SG.UNITS[u["parent"]]["echelon"] == "brigade"):
            err.append("unit %s: parent echelon not higher" % uid)
    ids = set()
    geo = B.Geo()
    for s in SG.SIGHTINGS:
        i = s.get("id")
        if not i or i in ids:
            err.append("sighting %r: missing or duplicate id" % i)
        ids.add(i)
        for f in ("unit", "date", "group", "source", "grade", "note"):
            if not s.get(f):
                err.append("sighting %s: missing %s" % (i, f))
        if s.get("unit") not in SG.UNITS:
            err.append("sighting %s: unknown unit %s" % (i, s.get("unit")))
        if s.get("source") not in SG.SOURCES:
            err.append("sighting %s: unknown source %s" % (i, s.get("source")))
        if s.get("group") not in GROUPS:
            err.append("sighting %s: claimant group %r not one of the 11" % (i, s.get("group")))
        if s.get("grade") not in tuple("ABCD"):
            err.append("sighting %s: grade %r" % (i, s.get("grade")))
        if not DATE.match(s.get("date") or ""):
            err.append("sighting %s: date" % i)
        if s.get("claimed_parent") and s["claimed_parent"] not in SG.UNITS:
            err.append("sighting %s: claimed_parent unknown" % i)
        if not s.get("place") and not s.get("direction"):
            err.append("sighting %s: needs place or direction" % i)
        if s.get("direction") and s["direction"] not in DIRECTIONS:
            err.append("sighting %s: direction %r is not a known direction id (or \"any\")" % (i, s["direction"]))
        if s.get("place"):
            try:
                geo.locate(s["place"], s.get("near"))
            except Exception as e:  # noqa: BLE001
                err.append("sighting %s: %s" % (i, e))
        if re.search(r"\b\d{1,2}\.\d{3,}\s*[NE]?\b|\b\d{2}\.\d{4,},\s*\d{2}\.\d{4,}", s.get("note") or ""):
            err.append("sighting %s: note looks like it contains coordinates" % i)
        if s.get("grade") == "A" and "geoloc" not in (s.get("note") or "").lower():
            err.append("sighting %s: grade A requires a named geolocator in the note" % i)


def walk_keys(o, path, err, fn):
    if isinstance(o, dict):
        for k, v in o.items():
            if k in ("pos", "anchor") and path.endswith(".map"):
                check_pos(v, fn + " " + path, err, k)
                continue
            if k == "grid" and isinstance(v, dict):
                continue
            if k in ("depth_km", "shift_km", "band_km", "gap_km", "max_shift_km"):
                continue
            if k in FORBIDDEN_KEYS:
                err.append("%s: forbidden key %r in output (%s)" % (fn, k, path))
            walk_keys(v, path + "." + k, err, fn)
    elif isinstance(o, list):
        for j, v in enumerate(o):
            walk_keys(v, "%s[%d]" % (path, j), err, fn)
    elif isinstance(o, (int, float)) and not isinstance(o, bool) and isinstance(o, float) and 20 < abs(o) < 60:
        err.append("%s: float %s looks like a coordinate (%s)" % (fn, o, path))


def check_output(layers, as_of, err):
    idx_fn = os.path.join(layers, "orbat_latest.json")
    if not os.path.exists(idx_fn):
        err.append("missing orbat_latest.json")
        return
    idx = json.load(open(idx_fn, encoding="utf-8"))
    as_of = as_of or dt.date.fromisoformat(idx["as_of"])
    walk_keys(idx, "index", err, "orbat_latest.json")
    cutoff = as_of - dt.timedelta(days=B.HOLD_DAYS)
    files = {s["file"] for s in idx["sectors"]}
    on_disk = {f for f in os.listdir(layers) if f.startswith("orbat_") and f.endswith(".json") and f not in ("orbat_latest.json", "orbat_map.json")}
    if files != on_disk:
        err.append("index/sector files mismatch: %s vs %s" % (sorted(files), sorted(on_disk)))
    sector_maps = {}
    for fn in sorted(files & on_disk):
        d = json.load(open(os.path.join(layers, fn), encoding="utf-8"))
        sector_maps.update({(d["id"], i): n["map"] for i, n in d["units"].items() if n.get("map")})
        walk_keys(d, "root", err, fn)
        U = d["units"]
        reach = set()

        def go(i):
            reach.add(i)
            for c in U[i]["children"]:
                go(c)
        for side in ("ru", "ua"):
            for r in d["roots"][side]:
                go(r)
        if reach != set(U):
            err.append("%s: unreachable nodes %s" % (fn, sorted(set(U) - reach)))
        for i, n in U.items():
            if n["echelon"] not in ECH:
                err.append("%s: %s echelon %s below the minimum" % (fn, i, n["echelon"]))
            if "battalion" in n["name"].lower() or re.search(r"\bbn\b", n["name"].lower()):
                err.append("%s: %s looks like a battalion" % (fn, i))
            lr = dt.date.fromisoformat(n["last_reported"])
            if lr > cutoff:
                err.append("%s: %s last_reported %s is newer than the 72-hour hold (%s)" % (fn, i, lr, cutoff))
            exp = B.status_of((as_of - lr).days)
            if n["status"] != exp:
                err.append("%s: %s status %s, expected %s" % (fn, i, n["status"], exp))
            for s in n["sightings"]:
                if dt.date.fromisoformat(s["date"]) > cutoff:
                    err.append("%s: sighting %s inside the 72-hour hold" % (fn, s["id"]))
                src = d["sources"].get(s["source"])
                if not src or not URL.match(src.get("url", "")):
                    err.append("%s: sighting %s source without URL" % (fn, s["id"]))
                if s["group"] not in GROUPS:
                    err.append("%s: sighting %s group" % (fn, s["id"]))
            for s in n.get("unlocated", []):
                if dt.date.fromisoformat(s["date"]) > cutoff:
                    err.append("%s: unlocated row %s inside the 72-hour hold" % (fn, s["id"]))
            if n.get("map"):
                if dt.date.fromisoformat(n["map"]["date"]) > cutoff:
                    err.append("%s: %s map basis inside the 72-hour hold" % (fn, i))
                if n["map"].get("precision") not in ("locality", "axis"):
                    err.append("%s: %s map precision" % (fn, i))
            if not n["direct"] and not n["children"]:
                err.append("%s: %s shown with no sighting and no placed child" % (fn, i))
        if not d.get("sector_ids") or d.get("ua_direction") not in d["sector_ids"]:
            err.append("%s: sector_ids missing or without its own direction (is shapely installed?)" % fn)
        if d.get("newest_shown") and dt.date.fromisoformat(d["newest_shown"]) > cutoff:
            err.append("%s: newest_shown inside the hold" % fn)
    check_map(layers, as_of, err, sector_maps)


def check_map(layers, as_of, err, sector_maps):
    fn = os.path.join(layers, "orbat_map.json")
    if not os.path.exists(fn):
        err.append("missing orbat_map.json")
        return
    m = json.load(open(fn, encoding="utf-8"))
    as_of = as_of or dt.date.fromisoformat(m["as_of"])
    cutoff = as_of - dt.timedelta(days=B.HOLD_DAYS)
    walk_keys({k: v for k, v in m.items() if k != "symbols"}, "map", err, "orbat_map.json")
    seen = set()
    for j, sy in enumerate(m["symbols"]):
        w = "orbat_map.json symbols[%d] %s" % (j, sy.get("id"))
        walk_keys(sy, "sym", err, "orbat_map.json")
        if sy["id"] in seen:
            err.append(w + ": unit placed twice")
        seen.add(sy["id"])
        if sy.get("echelon") not in ECH:
            err.append(w + ": echelon below the minimum")
        if sy.get("side") not in ("ru", "ua"):
            err.append(w + ": side")
        for d_ in [sy["map"]["date"], sy["last_reported"]] + [s["date"] for s in sy["sightings"]]:
            if dt.date.fromisoformat(d_) > cutoff:
                err.append(w + ": date %s inside the 72-hour hold" % d_)
        for s in sy["sightings"]:
            src = sy["sources"].get(s["source"])
            if not src or not URL.match(src.get("url", "")):
                err.append(w + ": source without URL")
        if sector_maps.get((sy["sector"], sy["id"])) != sy["map"]:
            err.append(w + ": map entry differs from its sector file")
    # geometry guardrails on the schematic position: own side + own direction, clear of the line and gray zone
    try:
        from shapely.geometry import Point
        idx = json.load(open(os.path.join(layers, "orbat_latest.json"), encoding="utf-8"))
        _, stretches, polys, _n = B.load_sectors()
        areas = B.load_areas(stretches, polys)
        stretch_of = {s_["id"]: s_["stretch"] for s_ in B.ORBAT_SECTORS}
        for sy in m["symbols"]:
            w = "orbat_map.json %s" % sy["id"]
            pt = Point(*B.km_xy(*sy["map"]["pos"]))
            if not areas[stretch_of[sy["sector"]]][sy["side"]].buffer(0.3).contains(pt):
                err.append(w + ": map.pos is outside its own side's rear area for the direction (or in the gray zone / across the line)")
            a, p_ = sy["map"]["anchor"], sy["map"]["pos"]
            if math.dist(B.km_xy(*a), B.km_xy(*p_)) > 60:
                err.append(w + ": map.pos is more than 60 km from its generalized anchor")
    except ImportError:
        err.append("orbat_map.json: shapely is required to check symbol positions")
    if len(seen) != len(sector_maps):
        err.append("orbat_map.json: %d symbols but %d mapped units in sector files" % (len(seen), len(sector_maps)))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--layers", default=os.path.join(ROOT, "layers", "orbat"))
    ap.add_argument("--as-of", default=None)
    ap.add_argument("--input-only", action="store_true")
    a = ap.parse_args()
    err = []
    check_input(err)
    if not a.input_only:
        check_output(a.layers, dt.date.fromisoformat(a.as_of) if a.as_of else None, err)
    for e in err:
        print("ERROR", e)
    print("orbat: %d sightings, %d units, %d sources - %s" % (len(SG.SIGHTINGS), len(SG.UNITS), len(SG.SOURCES), "OK" if not err else "%d error(s)" % len(err)))
    sys.exit(1 if err else 0)
