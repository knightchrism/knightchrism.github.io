#!/usr/bin/env python3
"""Build the task-organization (order of battle) pilot layer from scripts/orbat/sightings.py.

Outputs (no coordinates, sector-level only):
  layers/orbat/orbat_<sector>.json   one file per enabled ORBAT sector
  layers/orbat/orbat_latest.json     index (as_of, sectors, counts)

  python3 scripts/orbat/build_orbat.py [--as-of YYYY-MM-DD] [--out layers/orbat]

Method (layers/orbat/METHODOLOGY.md):
  * An ORBAT sector is a Ukrainian General Staff direction's front stretch (from layers/sectors)
    buffered 30 km on both sides. A sighting with a place is geocoded (scripts/orbat/places_orbat.json)
    and assigned to the nearest UA stretch within 30 km; a sighting with only a direction goes to it.
  * Status by the newest sighting: current <=30 days, likely 31-90, historical >90.
  * 72-hour hold: sightings dated less than 3 full days before --as-of are held back (counted, not shown).
  * Brigade/regiment is the minimum echelon; parents are shown when a child is placed or they are sighted.
"""
import argparse, datetime as dt, json, math, os, sys
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import sightings as SG  # noqa: E402

ORBAT_SECTORS = [  # enable more here to expand front-wide (id, UA stretch id, display name)
    dict(id="pokrovsk", stretch="ua-pokrovsk", name="Pokrovsk direction (incl. Dobropillia)"),
    dict(id="huliaipole", stretch="ua-huliaipole", name="Huliaipole direction"),
]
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
    for s in SG.SIGHTINGS:
        d = dt.date.fromisoformat(s["date"])
        age = (as_of - d).days
        if s["place"]:
            loc = geo.locate(s["place"], s["near"])
            dists = sorted((line_dist(loc["lon"], loc["lat"], c), k) for k, c in ua_str.items())
            dkm, sid = dists[0]
            sec = by_stretch.get(sid) if dkm <= BUFFER_KM else None
            if sec is None:
                outside.append(dict(id=s["id"], reason="nearest UA direction %s (%.0f km) is not in the pilot" % (sid, dkm)))
                continue
        else:
            sec = s["direction"]
            if sec not in enabled:
                outside.append(dict(id=s["id"], reason="direction %s not in the pilot" % sec))
                continue
        side = SG.UNITS[s["unit"]]["side"]
        if age < HOLD_DAYS:
            held[sec][side] += 1
            continue
        per[sec].append(dict(s, age=age))

    hold_until = (as_of - dt.timedelta(days=HOLD_DAYS)).isoformat()
    os.makedirs(out_dir, exist_ok=True)
    index = dict(as_of=as_of.isoformat(), newest_allowed=hold_until, hold_hours=72, buffer_km=BUFFER_KM,
                 sectors=[], coming="More sectors coming: the pilot covers two Ukrainian General Staff directions.",
                 method="methodology.html#orbat", sources_total=0)
    all_src = set()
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
            n = dict(id=uid, name=U["name"], side=U["side"], echelon=U["echelon"], type=U["type"], aliases=U.get("aliases", []),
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
        shown = {side: sorted(n["id"] for n in nodes.values() if n["side"] == side) for side in ("ru", "ua")}
        newest = max((s["date"] for n in nodes.values() for s in n["sightings"]), default=None)
        srcs = sorted({s["source"] for n in nodes.values() for s in n["sightings"]})
        out = dict(id=sec["id"], name=sec["name"], as_of=as_of.isoformat(), newest_allowed=hold_until, newest_shown=newest,
                   ua_direction=sec["stretch"], sector_ids=overlaps(stretches[sec["stretch"]], polys),
                   roots=roots, units={k: nodes[k] for k in sorted(nodes)},
                   disagreements=disagreements, counts_by_group=dict(sorted(counts.items())),
                   counts_by_side={s: sum(len(n["sightings"]) for n in nodes.values() if n["side"] == s) for s in ("ru", "ua")},
                   held=dict(held[sec["id"]]), gaps=GAPS.get(sec["id"], []),
                   sources={k: SG.SOURCES[k] for k in srcs})
        fn = "orbat_%s.json" % sec["id"]
        json.dump(out, open(os.path.join(out_dir, fn), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        index["sectors"].append(dict(id=sec["id"], name=sec["name"], file=fn, sector_ids=out["sector_ids"], ua_direction=sec["stretch"],
                                     units={s: len(v) for s, v in shown.items()}, sightings=sum(counts.values()), held=dict(held[sec["id"]]),
                                     newest_shown=newest))
        print("%-11s RU %2d units, UA %2d units, %2d sightings shown, held %s, overlaps %s" % (
            sec["id"], len(shown["ru"]), len(shown["ua"]), sum(counts.values()), dict(held[sec["id"]]), out["sector_ids"]))
    index["sources_total"] = len(all_src)
    index["outside_pilot"] = len(outside)
    json.dump(index, open(os.path.join(out_dir, "orbat_latest.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    for o in outside:
        print("  outside pilot:", o["id"], "-", o["reason"])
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
GAPS = {
    "pokrovsk": [
        "Ukrainian brigades of the 1st NGU Corps beyond the 12th (e.g. National Guard units the 1st OShP commander says held the defence) are not named in the sources opened.",
        "Russian MoD briefings in the window name villages for the Tsentr group but rarely the credited unit; only the 1437th MRR claim (Petrivske) was found with a unit and place.",
        "No geolocated footage (grade A) write-ups by named geolocators were found for this pilot.",
        "Mediazona/BBC Russian loss data by unit was not used: their public tables do not tie units to these settlements.",
    ],
    "huliaipole": [
        "Only six Ukrainian formations are named; the Zaporizhzhia city award (6 Dec) speaks of ten brigades and regiments under the 7th Corps without naming them.",
        "Russian MoD capture claims for the Vostok group name units only for some villages; Russian milblogger reporting was limited to one war correspondent remark.",
        "No geolocated footage (grade A) write-ups by named geolocators were found for this pilot.",
    ],
}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--as-of", default=None)
    ap.add_argument("--out", default=os.path.join(ROOT, "layers", "orbat"))
    a = ap.parse_args()
    as_of = dt.date.fromisoformat(a.as_of) if a.as_of else dt.date.today()
    build(as_of, a.out)
