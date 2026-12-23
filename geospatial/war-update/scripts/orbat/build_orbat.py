#!/usr/bin/env python3
"""Build the front-wide task-organization (order of battle) layer from scripts/orbat/sightings.py.

Outputs:
  layers/orbat/orbat_<sector>.json   one file per Ukrainian General Staff direction (tree, sightings, sources)
  layers/orbat/orbat_latest.json     index (as_of, sectors, counts by side and source family)
  layers/orbat/orbat_map.json        globe symbols: one per unit, generalized to a ~5 km grid cell
                                     (lat step 0.05 deg, lon step 0.075 deg), never finer

  python3 scripts/orbat/build_orbat.py [--as-of YYYY-MM-DD] [--out layers/orbat]

Method (layers/orbat/METHODOLOGY.md):
  * An ORBAT sector is a Ukrainian General Staff direction's front stretch (from layers/sectors)
    buffered 30 km on both sides. A sighting with a place is geocoded (scripts/orbat/places_orbat.json)
    and assigned to the nearest UA stretch within 30 km; a sighting with only a direction goes to it.
  * Status by the newest sighting: current <=30 days, likely 31-90, historical >90.
  * 72-hour hold: sightings dated less than 3 full days before --as-of are held back (counted, not shown).
  * Brigade/regiment is the minimum echelon; parents are shown when a child is placed or they are sighted.
  * Map symbol: the unit's most recent reported area. Among its sightings within 14 days of its newest
    one, a named locality wins over a direction-only report ("locality" precision); otherwise the point
    is the middle of that direction's front stretch ("axis" precision). Either way the point is snapped
    to the 0.05 x 0.075 deg grid. Rows with direction "any" (no location) never place a symbol.
"""
import argparse, datetime as dt, json, math, os, sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import sightings as SG  # noqa: E402

ORBAT_SECTORS = [  # every Ukrainian General Staff direction in layers/sectors, north to south (id, UA stretch id, display name)
    dict(id="n-sloboz", stretch="ua-n-sloboz", name="North Slobozhanshchyna (Chernihiv / Sumy border)"),
    dict(id="s-sloboz", stretch="ua-s-sloboz", name="South Slobozhanshchyna (Kharkiv border, Vovchansk)"),
    dict(id="kupiansk", stretch="ua-kupiansk", name="Kupiansk direction (Oskil, Borova)"),
    dict(id="lyman", stretch="ua-lyman", name="Lyman direction"),
    dict(id="sloviansk", stretch="ua-sloviansk", name="Sloviansk direction (Siversk)"),
    dict(id="kramatorsk", stretch="ua-kramatorsk", name="Kramatorsk direction (Chasiv Yar)"),
    dict(id="kostiantynivka", stretch="ua-kostiantynivka", name="Kostiantynivka direction (Toretsk)"),
    dict(id="pokrovsk", stretch="ua-pokrovsk", name="Pokrovsk direction (incl. Dobropillia)"),
    dict(id="oleksandrivka", stretch="ua-oleksandrivka", name="Oleksandrivka direction (Velyka Novosilka)"),
    dict(id="huliaipole", stretch="ua-huliaipole", name="Huliaipole direction"),
    dict(id="orikhiv", stretch="ua-orikhiv", name="Orikhiv direction (Zaporizhzhia)"),
    dict(id="prydniprovske", stretch="ua-prydniprovske", name="Prydniprovske direction (Dnipro river, Kherson)"),
]
GRID_LAT, GRID_LON = 0.05, 0.075   # ~5.5 km cells: the generalized ANCHOR of every symbol; the validator rejects an anchor off this grid
# --- schematic placement (symbol position = anchor displaced on purpose, inside the unit's own side and direction) ---
BAND_KM = 40.0        # rear area depth behind the front line, per side
GAP_KM = 2.5          # never closer than this to the front line (also keeps clear of the gray zone)
# echelon -> (preferred depth, deepest allowed) km behind the line; lower echelons sit nearest the line
DEPTH = {"regiment": (3.0, 16.0), "brigade": (3.0, 16.0), "division": (14.0, 26.0), "corps": (22.0, 33.0),
         "army": (30.0, 38.0), "group": (36.0, BAND_KM - 0.5)}
BOX_KM = (9.0, 5.0)   # symbol footprint (east-west, north-south) used for de-confliction at close zoom
BOX_SCALES = (1.0, 0.8, 0.65)
STEP_KM = 1.5
POS_DP = 2            # schematic positions are rounded to 0.01 deg (~1 km)
PREFER_PLACE_DAYS = 14
FAMILY = {"ukraine_official": "ua_official", "ukraine_milblogger": "ua_milblogger_osint", "russia_official": "ru_official",
          "russia_milblogger": "ru_milblogger", "independent": "independent", "western_official": "independent"}
ECH_ABBR = {"regiment": "Rgt", "brigade": "Bde", "division": "Div", "corps": "Corps", "army": "Army", "group": "GoF"}
BUFFER_KM = 30
HOLD_DAYS = 3
ECHELONS = ["regiment", "brigade", "division", "corps", "army", "group"]
GRADES = "ABCD"
CAMP = {"ukraine_official": "ua", "ukraine_milblogger": "ua", "russia_official": "ru", "russia_milblogger": "ru", "independent": "ind"}
KIND_RANK = {"city": 0, "town": 1, "village": 2, "hamlet": 3}


def km_xy(lon, lat, lat0=48.0):
    return lon * 111.32 * math.cos(math.radians(lat0)), lat * 110.57


def seg_dist(p, a, b):
    (px, py), (ax, ay), (bx, by) = p, a, b
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def line_dist(lon, lat, coords):
    p = km_xy(lon, lat)
    pts = [km_xy(*c[:2]) for c in coords]
    return min(seg_dist(p, pts[i], pts[i + 1]) for i in range(len(pts) - 1))


def load_sectors():
    d = os.path.join(ROOT, "layers", "sectors")
    idx = json.load(open(os.path.join(d, "sectors_latest.json")))
    fc = json.load(open(os.path.join(d, idx["file"])))
    stretches, polys, names = {}, {}, {}
    for f in fc["features"]:
        p, g = f["properties"], f["geometry"]
        if p.get("kind") == "stretch":
            stretches[p["id"]] = g["coordinates"]
        elif p.get("kind") == "sector":
            polys[p["id"]] = g
            names[p["id"]] = p.get("name")
    return idx, stretches, polys, names


class Geo:
    def __init__(self):
        self.places = json.load(open(os.path.join(HERE, "places_orbat.json"), encoding="utf-8"))["places"]

    def cands(self, name):
        c = self.places.get(name) or []
        if not c:
            raise KeyError("place not in places_orbat.json: %s" % name)
        return c

    def locate(self, name, near=None):
        c = self.cands(name)
        if near:
            best = min(((math.dist(km_xy(a["lon"], a["lat"]), km_xy(b["lon"], b["lat"])), a) for a in c for b in self.cands(near)), key=lambda t: t[0])
            return best[1]
        if len(c) == 1:
            return c[0]
        r = sorted(c, key=lambda a: KIND_RANK.get(a["kind"], 9))
        if KIND_RANK.get(r[0]["kind"], 9) < KIND_RANK.get(r[1]["kind"], 9):
            return r[0]
        raise ValueError("ambiguous place %s: add `near`" % name)


def overlaps(stretch, polys, min_share=0.15):
    """Sector ids (both sides) covering at least `min_share` of the stretch's 30 km buffer."""
    try:
        from shapely.geometry import LineString, Polygon, MultiPolygon
    except ImportError:
        return []
    proj = lambda ring: [km_xy(*c[:2]) for c in ring]  # noqa: E731
    buf = LineString(proj(stretch)).buffer(BUFFER_KM)
    out = []
    for sid, g in polys.items():
        parts = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
        geom = MultiPolygon([Polygon(proj(rs[0]), [proj(r) for r in rs[1:]]) for rs in parts]).buffer(0)
        if geom.intersection(buf).area / buf.area >= min_share:
            out.append(sid)
    return sorted(out)


def xy_ll(x, y, lat0=48.0):
    return y / 110.57, x / (111.32 * math.cos(math.radians(lat0)))   # (lat, lon)


def load_areas(stretches, polys):
    """Rear-area polygon per (direction stretch id, side) in km space, plus the forbidden zone (gray zone + contact line)."""
    from shapely.geometry import LineString, Polygon, MultiPolygon, shape
    from shapely.ops import unary_union
    proj = lambda ring: [km_xy(*c[:2]) for c in ring]  # noqa: E731
    uapoly = unary_union([MultiPolygon([Polygon(proj(rs[0])) for rs in ([g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"])]).buffer(0)
                          for sid, g in polys.items() if sid.startswith("ua-")])
    fdir = os.path.join(ROOT, "layers", "frontline")
    fidx = json.load(open(os.path.join(fdir, "front_latest.json")))
    fc = json.load(open(os.path.join(fdir, fidx["line"])))
    forb, lines = [], []
    for f in fc["features"]:
        k = f["properties"].get("kind")
        if k == "gray_zone":
            g = f["geometry"]
            parts = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
            forb.append(MultiPolygon([Polygon(proj(rs[0]), [proj(r) for r in rs[1:]]) for rs in parts]).buffer(0))
        elif k == "contact_line":
            lines.append(LineString(proj(f["geometry"]["coordinates"])))
    forb.append(unary_union(lines).buffer(GAP_KM))
    forbidden = unary_union(forb)
    areas = {}
    for sid, coords in stretches.items():
        if not sid.startswith("ua-"):
            continue
        ln = LineString(proj(coords))
        left = ln.buffer(BAND_KM, single_sided=True, cap_style=2, join_style=2, mitre_limit=2.0)
        right = ln.buffer(-BAND_KM, single_sided=True, cap_style=2, join_style=2, mitre_limit=2.0)
        ua_left = left.intersection(uapoly).area >= right.intersection(uapoly).area
        ua_band, ru_band = (left, right) if ua_left else (right, left)
        # sign of the left-hand normal that points into each side's own territory
        areas[sid] = dict(line=ln, ua_sign=1 if ua_left else -1,
                          ua=ua_band.difference(forbidden).buffer(0), ru=ru_band.difference(forbidden).buffer(0))
    return areas


def place_group(areas, items):
    """Schematic placement for the units of ONE (direction, side). items: dicts with id, echelon, s0 (anchor km along the
    line or None), date, side. Returns {id: dict(pos=(lat, lon), depth, shift)} and a 'crowded' flag."""
    from shapely.geometry import Point
    from shapely.prepared import prep
    ln, sign = areas["line"], areas["ua_sign"] if items[0]["side"] == "ua" else -areas["ua_sign"]
    poly = areas[items[0]["side"]]
    pp = prep(poly)
    L = ln.length

    def frame(s, d):
        a, b = ln.interpolate(max(0, s - 2.0)), ln.interpolate(min(L, s + 2.0))
        tx, ty = b.x - a.x, b.y - a.y
        n = math.hypot(tx, ty) or 1.0
        nx, ny = -ty / n * sign, tx / n * sign
        c = ln.interpolate(s)
        x, y = c.x + nx * d, c.y + ny * d
        lat, lon = xy_ll(x, y)
        lat, lon = round(lat, POS_DP), round(lon, POS_DP)
        return km_xy(lon, lat), (lat, lon)

    order = sorted(items, key=lambda r: (-ECHELONS.index(r["echelon"]), r["date"] and -dt.date.fromisoformat(r["date"]).toordinal(), r["id"]))
    for scale in BOX_SCALES:
        bw, bh = BOX_KM[0] * scale, BOX_KM[1] * scale
        placed, out, crowded = [], {}, False
        for r in order:
            d0, dmax = DEPTH[r["echelon"]]
            s0 = min(max(r["s0"], 0.0), L)
            lat_offs = [0.0]
            k = 1
            while k * 2.5 <= L:
                lat_offs += [k * 2.5, -k * 2.5]
                k += 1
            depths = lambda lo, hi: [lo + i * STEP_KM for i in range(int((hi - lo) / STEP_KM) + 1)]  # noqa: E731
            tries = [(0.0, depths(d0, dmax))] + [(o, depths(d0, dmax)) for o in lat_offs[1:]] + [(o, depths(dmax, BAND_KM - 0.5)) for o in lat_offs]
            best = None
            for off, ds_ in tries:
                s = s0 + off
                if s < 0 or s > L:
                    continue
                for d in ds_:
                    (x, y), ll = frame(s, d)
                    if not pp.contains(Point(x, y)):
                        continue
                    if any(abs(x - px) < bw and abs(y - py) < bh for px, py in placed):
                        continue
                    best = (x, y, ll, d, off)
                    break
                if best:
                    break
            if not best:   # nothing free: take the preferred spot clamped into the area and flag the sector as crowded
                crowded = True
                for d in depths(d0, BAND_KM - 0.5):
                    (x, y), ll = frame(s0, d)
                    if pp.contains(Point(x, y)):
                        best = (x, y, ll, d, 0.0)
                        break
                if not best:
                    c = poly.representative_point()
                    lat, lon = xy_ll(c.x, c.y)
                    best = (c.x, c.y, (round(lat, POS_DP), round(lon, POS_DP)), d0, 0.0)
            x, y, ll, d, off = best
            (ix, iy), _ = frame(s0, d0)
            placed.append((x, y))
            out[r["id"]] = dict(pos=(ll[1], ll[0]), depth=round(d, 1), shift=round(math.hypot(x - ix, y - iy), 1), s=round(s0 + off, 1))
        if not crowded:
            break
    return out, crowded, scale


def snap(lon, lat):
    return [round(round(lon / GRID_LON) * GRID_LON, 4), round(round(lat / GRID_LAT) * GRID_LAT, 4)]


def mid_of(coords):
    pts = [km_xy(*c[:2]) for c in coords]
    seg = [math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
    half, acc = sum(seg) / 2, 0
    for i, L in enumerate(seg):
        if acc + L >= half:
            t = (half - acc) / L if L else 0
            a, b = coords[i], coords[i + 1]
            return a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])
        acc += L
    return coords[-1][:2]


def short_of(uid):
    U = SG.UNITS[uid]
    if U.get("short"):
        return U["short"]
    import re
    m = re.match(r"(\d+)", U["name"])
    return (m.group(1) + " " + ECH_ABBR[U["echelon"]]) if m else U["name"].split(" (")[0]


def status_of(days):
    return "current" if days <= 30 else "likely" if days <= 90 else "historical"


def build(as_of, out_dir):
    idx, stretches, polys, sec_names = load_sectors()
    geo = Geo()
    ua_str = {k: v for k, v in stretches.items() if k.startswith("ua-")}
    enabled = {s["id"]: s for s in ORBAT_SECTORS}
    by_stretch = {s["stretch"]: s["id"] for s in ORBAT_SECTORS}
    per = defaultdict(list)
    held = defaultdict(Counter)
    outside = []
    unlocated = defaultdict(list)
    for s in SG.SIGHTINGS:
        if s["direction"] == "any" and not s["place"]:
            if (as_of - dt.date.fromisoformat(s["date"])).days >= HOLD_DAYS:
                unlocated[s["unit"]].append(s)
            continue
        d = dt.date.fromisoformat(s["date"])
        age = (as_of - d).days
        if s["place"]:
            loc = geo.locate(s["place"], s["near"])
            dists = sorted((line_dist(loc["lon"], loc["lat"], c), k) for k, c in ua_str.items())
            dkm, sid = dists[0]
            sec = by_stretch.get(sid) if dkm <= BUFFER_KM else None
            if sec is None:
                outside.append(dict(id=s["id"], reason="nearest UA direction %s is %.0f km away (> %d km)" % (sid, dkm, BUFFER_KM)))
                continue
            s = dict(s, _pt=(loc["lon"], loc["lat"]))
        else:
            sec = s["direction"]
            if sec not in enabled:
                outside.append(dict(id=s["id"], reason="direction %s is not a known direction" % sec))
                continue
        side = SG.UNITS[s["unit"]]["side"]
        if age < HOLD_DAYS:
            held[sec][side] += 1
            continue
        per[sec].append(dict(s, age=age))

    hold_until = (as_of - dt.timedelta(days=HOLD_DAYS)).isoformat()
    os.makedirs(out_dir, exist_ok=True)
    index = dict(as_of=as_of.isoformat(), newest_allowed=hold_until, hold_hours=72, buffer_km=BUFFER_KM,
                 sectors=[], coming=None, grid=dict(lat_step=GRID_LAT, lon_step=GRID_LON),
                 method="methodology.html#orbat", sources_total=0)
    all_src = set()
    # newest placed sighting per unit across the whole front -> its map sector
    latest = {}
    for sid_, rows in per.items():
        for r in rows:
            if r["unit"] not in latest or r["date"] > latest[r["unit"]][1]["date"]:
                latest[r["unit"]] = (sid_, r)
    symbols = []
    areas = load_areas(stretches, polys)
    place_stats = dict(units=0, displaced=0, max_shift_km=0.0, crowded=[], tight=[])
    pending = defaultdict(list)   # (sector id, side) -> items for place_group
    for sec in ORBAT_SECTORS:
        rows = per[sec["id"]]
        units = {}
        for r in rows:
            u = units.setdefault(r["unit"], dict(sightings=[]))
            u["sightings"].append(r)
        # roll up ancestors
        nodes = {}

        def node(uid):
            if uid in nodes:
                return nodes[uid]
            U = SG.UNITS[uid]
            n = dict(id=uid, name=U["name"], short=short_of(uid), side=U["side"], echelon=U["echelon"], type=U["type"], aliases=U.get("aliases", []),
                     parent=U["parent"], direct=False, sightings=[], children=[])
            nodes[uid] = n
            if U["parent"]:
                node(U["parent"])
            return n
        for uid, u in units.items():
            n = node(uid)
            n["direct"] = True
            for r in sorted(u["sightings"], key=lambda r: r["date"], reverse=True):
                n["sightings"].append(dict(id=r["id"], date=r["date"], group=r["group"], source=r["source"], grade=r["grade"],
                                           claimed_parent=r["claimed_parent"], note=r["note"]))
                all_src.add(r["source"])
            extra = sorted(unlocated.get(uid, []), key=lambda r: r["date"], reverse=True)[:5]
            n["unlocated"] = [dict(id=r["id"], date=r["date"], group=r["group"], source=r["source"], grade=r["grade"], note=r["note"]) for r in extra]
            for r in extra:
                all_src.add(r["source"])
            if latest[uid][0] == sec["id"]:
                rs = u["sightings"]
                newest = max(r["date"] for r in rs)
                cut = (dt.date.fromisoformat(newest) - dt.timedelta(days=PREFER_PLACE_DAYS)).isoformat()
                placed = sorted([r for r in rs if r.get("_pt") and r["date"] >= cut], key=lambda r: r["date"], reverse=True)
                if placed:
                    b = placed[0]
                    pt, prec, area = b["_pt"], "locality", b["place"].split(" (")[0]
                else:
                    b = sorted(rs, key=lambda r: r["date"], reverse=True)[0]
                    pt, prec, area = mid_of(stretches[sec["stretch"]]), "axis", sec["name"]
                anc = snap(*pt)
                n["map"] = dict(anchor=anc, precision=prec, area=area, basis=b["id"], date=b["date"])
                ln = areas[sec["stretch"]]["line"]
                from shapely.geometry import Point
                s0 = ln.length / 2 if prec == "axis" else ln.project(Point(*km_xy(*anc)))
                pending[(sec["id"], n["side"])].append(dict(id=uid, echelon=n["echelon"], s0=s0, date=b["date"], side=n["side"], node=n, stretch=sec["stretch"]))
        for side_ in ("ru", "ua"):
            items = pending.pop((sec["id"], side_), [])
            if not items:
                continue
            res, crowded, scale = place_group(areas[sec["stretch"]], items)
            for it in items:
                r_ = res[it["id"]]
                it["node"]["map"].update(pos=[r_["pos"][0], r_["pos"][1]], depth_km=r_["depth"], shift_km=r_["shift"])
                place_stats["units"] += 1
                if r_["shift"] > 0.5:
                    place_stats["displaced"] += 1
                place_stats["max_shift_km"] = max(place_stats["max_shift_km"], r_["shift"])
            if crowded:
                place_stats["crowded"].append("%s/%s" % (sec["id"], side_))
            elif scale < 1.0:
                place_stats["tight"].append("%s/%s (footprint x%.2f)" % (sec["id"], side_, scale))
        for n in nodes.values():
            if n["parent"]:
                nodes[n["parent"]]["children"].append(n["id"])
        disagreements = []

        def finish(uid):
            n = nodes[uid]
            for c in n["children"]:
                finish(c)
            dates = [s["date"] for s in n["sightings"]] + [nodes[c]["last_reported"] for c in n["children"]]
            n["last_reported"] = max(dates)
            age = (as_of - dt.date.fromisoformat(n["last_reported"])).days
            n["status"] = status_of(age)
            if n["sightings"]:
                best = min(GRADES.index(s["grade"]) for s in n["sightings"])
                camps = {CAMP.get(s["group"], s["group"]) for s in n["sightings"]}
                if len(camps) >= 2 and best > 1:
                    best = 1  # B: both sides or an independent source confirm
                n["grade"] = GRADES[best]
                n["groups"] = sorted({s["group"] for s in n["sightings"]})
            else:
                n["grade"] = None
                n["groups"] = []
            n["children"].sort(key=lambda c: (ECHELONS.index(nodes[c]["echelon"]) * -1, nodes[c]["name"]))
            claimed = {s["claimed_parent"] for s in n["sightings"] if s["claimed_parent"]}
            if claimed - {n["parent"]} or len(claimed) > 1:
                disagreements.append(dict(unit=uid, kind="parent", text="%s: sources attribute it to %s." % (
                    n["name"], " / ".join(sorted(SG.UNITS[c]["name"] for c in claimed | ({n["parent"]} if n["parent"] else set())))),
                    sightings=[s["id"] for s in n["sightings"] if s["claimed_parent"]]))
        roots = {"ru": [], "ua": []}
        for n in nodes.values():
            if not n["parent"]:
                finish(n["id"])
                roots[n["side"]].append(n["id"])
        # curated disagreements (text comparisons that a parent check cannot see)
        for dsg in DISAGREE.get(sec["id"], []):
            if all(any(s["id"] == sid for n in nodes.values() for s in n["sightings"]) for sid in dsg["sightings"]):
                disagreements.append(dsg)
        counts = Counter(s["group"] for n in nodes.values() for s in n["sightings"])
        fam = defaultdict(Counter)
        for n in nodes.values():
            for s_ in n["sightings"]:
                fam[n["side"]][FAMILY.get(s_["group"], "other")] += 1
        shown = {side: sorted(n["id"] for n in nodes.values() if n["side"] == side) for side in ("ru", "ua")}
        newest = max((s["date"] for n in nodes.values() for s in n["sightings"]), default=None)
        srcs = sorted({s["source"] for n in nodes.values() for s in n["sightings"] + n.get("unlocated", [])})
        out = dict(id=sec["id"], name=sec["name"], as_of=as_of.isoformat(), newest_allowed=hold_until, newest_shown=newest,
                   ua_direction=sec["stretch"], sector_ids=(lambda o: sorted(set(o) | {sec["stretch"]}) if o else [])(overlaps(stretches[sec["stretch"]], polys)),
                   roots=roots, units={k: nodes[k] for k in sorted(nodes)},
                   disagreements=disagreements, counts_by_group=dict(sorted(counts.items())),
                   counts_by_side={s: sum(len(n["sightings"]) for n in nodes.values() if n["side"] == s) for s in ("ru", "ua")},
                   counts_by_family={k: dict(sorted(v.items())) for k, v in sorted(fam.items())},
                   held=dict(held[sec["id"]]), gaps=GAPS.get(sec["id"], []) + GAPS_ALL,
                   sources={k: SG.SOURCES[k] for k in srcs})
        fn = "orbat_%s.json" % sec["id"]
        json.dump(out, open(os.path.join(out_dir, fn), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        index["sectors"].append(dict(id=sec["id"], name=sec["name"], file=fn, sector_ids=out["sector_ids"], ua_direction=sec["stretch"],
                                     units={s: len(v) for s, v in shown.items()}, sightings=sum(counts.values()), held=dict(held[sec["id"]]),
                                     sightings_by_side=out["counts_by_side"], by_family=out["counts_by_family"], newest_shown=newest))
        for n in nodes.values():
            if n.get("map"):
                srcl = sorted({s_["source"] for s_ in n["sightings"]})
                symbols.append(dict(id=n["id"], sector=sec["id"], sector_name=sec["name"], name=n["name"], short=n["short"], side=n["side"],
                                    echelon=n["echelon"], type=n["type"], parent=n["parent"],
                                    parent_name=SG.UNITS[n["parent"]]["name"] if n["parent"] else None,
                                    status=n["status"], grade=n["grade"], last_reported=n["last_reported"], map=n["map"],
                                    sightings=[dict(date=s_["date"], group=s_["group"], grade=s_["grade"], source=s_["source"], note=s_["note"]) for s_ in n["sightings"]],
                                    sources={k: dict(publisher=SG.SOURCES[k]["publisher"], title=SG.SOURCES[k]["title"], date=SG.SOURCES[k]["date"], url=SG.SOURCES[k]["url"]) for k in srcl}))
        print("%-14s RU %2d units, UA %2d units, %2d sightings shown, held %s, overlaps %s" % (
            sec["id"], len(shown["ru"]), len(shown["ua"]), sum(counts.values()), dict(held[sec["id"]]), out["sector_ids"]))
    index["placement"] = dict(band_km=BAND_KM, gap_km=GAP_KM, depth_km={k: list(v) for k, v in DEPTH.items()}, box_km=list(BOX_KM), **place_stats)
    index["sources_total"] = len(all_src)
    index["outside_sectors"] = len(outside)
    index["unlocated_rows"] = sum(len(v) for v in unlocated.values())
    index["map"] = dict(file="orbat_map.json", symbols=len(symbols))
    symbols.sort(key=lambda x: (x["side"], x["sector"], x["id"]))
    json.dump(dict(as_of=as_of.isoformat(), newest_allowed=hold_until, hold_hours=72, grid=dict(lat_step=GRID_LAT, lon_step=GRID_LON),
                   note="Approximate and delayed: each symbol sits on a ~5 km grid cell at the unit's most recent reported locality or, "
                        "failing that, the middle of its reported direction; only reports at least 72 hours old are used. Colour shows "
                        "which side a unit belongs to, not a judgment.", symbols=symbols),
              open(os.path.join(out_dir, "orbat_map.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    json.dump(index, open(os.path.join(out_dir, "orbat_latest.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    for o in outside:
        print("  outside sectors:", o["id"], "-", o["reason"])
    return index


DISAGREE = {
    "pokrovsk": [
        dict(kind="identity", unit="ru-61nib", sightings=["mz22-ru-61nib", "mz22-ru-177nir"],
             text="Russian naval infantry near Dobropillia: Mashovets names either the 61st Naval Infantry Brigade or the 177th Naval Infantry Regiment; the Ukrainian 1st OShP commander speaks only of a Russian naval infantry grouping. Both are shown, graded D."),
        dict(kind="placement", unit="ru-90td", sightings=["mz22-ru-228mrr", "mz22-ru-239tr"],
             text="90th Tank Division elements: Mashovets puts them on the Tsentr right flank toward Druzhkivka, at the edge of this sector (the Kostiantynivka direction); shown here as reported, graded D."),
        dict(kind="placement", unit="ru-41caa", sightings=["mz22-ru-35smrb"],
             text="41st CAA: Mashovets says it mainly operates west and northwest of Pokrovsk, with only part regrouped toward the Dobropillia-Kramatorsk road; which of its brigades moved is not stated."),
    ],
    "huliaipole": [
        dict(kind="hedged", unit="ru-76aad", sightings=["mz30-ru-104aar", "mz30-ru-234aar"],
             text="76th Air Assault Division: Mashovets says it \"likely\" operates with 1-2 tactical groups from the 104th \"and/or\" 234th regiments - not confirmed which."),
        dict(kind="placement", unit="ru-120nid", sightings=["mz30-ru-120nid"],
             text="120th Naval Infantry Division: introduced into battle per Mashovets, but his wording does not fix whether in the Huliaipole or the Oleksandrivka direction."),
        dict(kind="echelon", unit="ua-225osp", sightings=["up1110-225"],
             text="225th: called an assault battalion before the 7th Corps arrived (Ukrainska Pravda interviewer) and a regiment by the corps commander and Militarnyi; shown as a regiment."),
    ],
}
GAPS_ALL = [
    "Front-wide rows outside Pokrovsk/Huliaipole come mostly from Telegram text (Russian MoD, Russian milbloggers, Ukrainian General Staff weekly recognition, DeepState) read as claims; most name a direction, not a village, so most symbols are axis-level.",
    "Russian MoD posts name units far more often than Ukrainian official posts do, so Russian rows outnumber Ukrainian rows; this reflects publishing habits, not force size.",
]
GAPS = {
    "pokrovsk": [
        "Ukrainian brigades of the 1st NGU Corps beyond the 12th (e.g. National Guard units the 1st OShP commander says held the defence) are not named in the sources opened.",
        "Russian MoD briefings in the window name villages for the Tsentr group but rarely the credited unit; only the 1437th MRR claim (Petrivske) was found with a unit and place.",
        "No geolocated footage (grade A) write-ups by named geolocators were found for this direction.",
        "Mediazona/BBC Russian loss data by unit was not used: their public tables do not tie units to these settlements.",
    ],
    "huliaipole": [
        "Only six Ukrainian formations are named; the Zaporizhzhia city award (6 Dec) speaks of ten brigades and regiments under the 7th Corps without naming them.",
        "Russian MoD capture claims for the Vostok group name units only for some villages; Russian milblogger reporting was limited to one war correspondent remark.",
        "No geolocated footage (grade A) write-ups by named geolocators were found for this direction.",
    ],
}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--as-of", default=None)
    ap.add_argument("--out", default=os.path.join(ROOT, "layers", "orbat"))
    a = ap.parse_args()
    as_of = dt.date.fromisoformat(a.as_of) if a.as_of else dt.date.today()
    build(as_of, a.out)
