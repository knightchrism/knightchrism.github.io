"""Build layers/sectors/sectors_<date>.geojson: approximate military sector zones for each side.

Method (see layers/sectors/METHODOLOGY.md):
  1. Take GeoKnight's own front line (layers/frontline/front_latest.json -> line file), merge it into one chain and
     orient it north (Sumy) -> south (Kinburn spit).
  2. Snap every seam point in claims_sectors.py to that chain -> distance along the front. Sectors are the stretches
     between consecutive seams, separately for Russia and Ukraine.
  3. Draw a band DEPTH_KM deep on each side of the (simplified) line: single-sided buffers, Russian side = the side
     holding most Russian-held settlements. Split each band among its stretches by nearest-stretch (Voronoi of points
     sampled along the line), and clip to land (geoBoundaries ADM1: Ukraine + Russian border oblasts).
  4. Write sector polygons, seam lines (boundaries between neighbouring sectors) and per-sector front stretches (used
     by the globe to name the sector at any front-line point), plus label points.
No third-party map geometry is read: only our front line, geoBoundaries ADM1 + Natural Earth coastline (land mask) and the claims file.

Usage: python3 build_sectors.py ../../layers/sectors 2026-12-09     (needs $BOUNDARY_CACHE/gb_UKR.geojson, gb_RUS.geojson)
"""
import json, os, sys, math
from pathlib import Path
import shapely
from shapely.geometry import shape, mapping, LineString, Point, MultiPoint, Polygon, MultiPolygon
import warnings; warnings.filterwarnings('ignore', category=DeprecationWarning)
from shapely.ops import linemerge, transform, unary_union, substring
from pyproj import Transformer
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import claims_sectors as CS

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else '../../layers/sectors')
AS_OF = sys.argv[2] if len(sys.argv) > 2 else CS.AS_OF
ROOT = Path(__file__).resolve().parents[2]
FRONT = ROOT / 'layers' / 'frontline'
BC = Path(os.environ.get('BOUNDARY_CACHE', '/workspace/war_update_globe/borders2_work/cache'))
D = CS.DEPTH_KM * 1000.0

fwd = Transformer.from_crs(4326, 3035, always_xy=True).transform
inv = Transformer.from_crs(3035, 4326, always_xy=True).transform
P = lambda g: transform(fwd, g)
G = lambda g: transform(inv, g)

# ---- 1. front chain ----
idx = json.load(open(FRONT / 'front_latest.json'))
L = json.load(open(FRONT / idx['line']))
PTS = json.load(open(FRONT / idx['points']))
segs = [shape(f['geometry']) for f in L['features'] if f['properties']['kind'] == 'contact_line']
m = linemerge(segs)
chain = max(getattr(m, 'geoms', [m]), key=lambda g: g.length)
if chain.coords[0][1] < chain.coords[-1][1]: chain = LineString(chain.coords[::-1])   # start in the north
line = P(chain)
lsimp = line.simplify(2500)                                   # for the bands: smooth enough for single-sided buffers
print('front chain %.0f km (simplified %d vertices)' % (line.length / 1000, len(lsimp.coords)))

# ---- 2. land mask ----
ukr = json.load(open(BC / 'gb_UKR.geojson'))
rus = json.load(open(BC / 'gb_RUS.geojson'))
RUS_KEEP = {'Bryansk Oblast', 'Kursk Oblast', 'Belgorod Oblast', 'Voronezh Oblast', 'Rostov Oblast'}
land_ua = unary_union([shape(f['geometry']).buffer(0) for f in ukr['features']]).simplify(0.002)
land_ru = unary_union([shape(f['geometry']).buffer(0) for f in rus['features'] if f['properties'].get('shapeName') in RUS_KEEP]).simplify(0.002)
# geoBoundaries polygons run out over the sea, so also clip to the Natural Earth 10m coastline (public domain, cut to the region)
ne = shape(json.load(open(Path(__file__).with_name('ne_land_ua.geojson')))['features'][0]['geometry']).buffer(0)
land_ua, land_ru = land_ua.intersection(ne), land_ru.intersection(ne)
land_ua_m, land_all_m = P(land_ua), P(unary_union([land_ua, land_ru]))

# ---- 3. side bands ----
left = lsimp.buffer(D, single_sided=True, join_style='round')
right = lsimp.buffer(-D, single_sided=True, join_style='round')
left, right = left.difference(right), right.difference(left)
ru_pts = [P(shape(f['geometry'])) for f in PTS['features'] if f['properties']['status'] == 'RU-held']
nl = sum(left.contains(p) for p in ru_pts); nr = sum(right.contains(p) for p in ru_pts)
band = {'RU': left if nl > nr else right, 'UA': right if nl > nr else left}
print('RU-held settlements: left %d right %d -> Russian side = %s' % (nl, nr, 'left' if nl > nr else 'right'))
band['UA'] = band['UA'].intersection(land_ua_m)
band['RU'] = band['RU'].intersection(land_all_m)

def snap(lonlat):
    p = P(Point(lonlat)); d = lsimp.project(p)
    return d, p.distance(lsimp.interpolate(d)) / 1000

def build(side, sectors):
    seams = []
    for s in sectors[:-1]:
        d, off = snap(s['seam']['at']); seams.append(d)
        print('  %s seam %s -> %.0f km along, %.1f km from line' % (s['id'], s['seam']['at'], d / 1000, off))
        assert off < 15, ('seam too far from the front line', s['id'], off)
    assert seams == sorted(seams), ('seams not in north->south order', side, seams)
    cuts = [0.0] + seams + [lsimp.length]
    # Voronoi of points sampled along the line, labelled by stretch
    n = int(lsimp.length // 1000)
    dist = [lsimp.length * i / n for i in range(n + 1)]
    pts = [lsimp.interpolate(d) for d in dist]
    lab = [max(0, min(len(sectors) - 1, sum(d > c for c in seams))) for d in dist]
    vor = shapely.voronoi_polygons(MultiPoint(pts), extend_to=band[side].buffer(D))
    cells = {}
    for cell in vor.geoms:
        k = next((i for i, p in enumerate(pts) if cell.contains(p) or cell.touches(p)), None)
        if k is None: continue
        cells.setdefault(lab[k], []).append(cell)
    out = []
    for i, s in enumerate(sectors):
        zone = unary_union(cells.get(i, [])).intersection(band[side]).buffer(200).buffer(-200)
        stretch = substring(lsimp, cuts[i], cuts[i + 1])
        # keep only pieces that touch this stretch (drop slivers across bends)
        parts = [g for g in getattr(zone, 'geoms', [zone]) if g.area > 2e6 and g.distance(stretch) < 3000]
        zone = unary_union(parts)
        # label: middle of the stretch, pushed half the depth into the band
        mid = stretch.interpolate(0.5, normalized=True); a = stretch.interpolate(max(0, stretch.length / 2 - 3000)); b = stretch.interpolate(min(stretch.length, stretch.length / 2 + 3000))
        nx, ny = -(b.y - a.y), (b.x - a.x); nn = math.hypot(nx, ny) or 1
        lp = None
        for sign in (1, -1):
            for f in (0.5, 0.35, 0.2):
                c = Point(mid.x + sign * nx / nn * D * f, mid.y + sign * ny / nn * D * f)
                if zone.contains(c): lp = c; break
            if lp: break
        if lp is None: lp = zone.representative_point()
        out.append(dict(s=s, zone=zone, stretch=stretch, label=lp, km=round(substring(line, line.project(lsimp.interpolate(cuts[i])), line.project(lsimp.interpolate(cuts[i + 1]))).length / 1000)))
    return out

def r4(g, tol=0.0015):
    g = G(g).simplify(tol, preserve_topology=True)
    return json.loads(json.dumps(mapping(g)), parse_float=lambda x: round(float(x), 4))

feats = []
summary = {}
for side, sectors in (('RU', CS.RU), ('UA', CS.UA)):
    print(side)
    res = build(side, sectors)
    summary[side] = []
    for i, r in enumerate(res):
        s = r['s']
        groups = sorted({g for k in s['src'] for g in CS.SOURCES[k]['groups']})
        props = dict(kind='sector', side=side, id=s['id'], order=i, name=s['name'], short=s['short'], native=s.get('ru') or s.get('uk'),
                     area=s['area'], places=s.get('mod_places') or s.get('gs_places'), confidence=s['conf'], sources=s['src'], source_groups=groups,
                     front_km=r['km'], band_km2=round(r['zone'].area / 1e6), as_of=AS_OF,
                     seam_north=(sectors[i - 1]['seam'] if i else None), seam_south=s['seam'],
                     disagreements=[d for d in CS.DISAGREEMENTS if s['id'] in d['ids']])
        if side == 'RU': props.update(commanders=s['commanders'], formations=s['formations'])
        else: props.update(grouping=s['grouping'], corps=s['corps'])
        feats.append(dict(type='Feature', geometry=r4(r['zone']), properties=props))
        feats.append(dict(type='Feature', geometry=r4(r['stretch'], 0.003), properties=dict(kind='stretch', side=side, id=s['id'])))
        feats.append(dict(type='Feature', geometry=r4(r['label']), properties=dict(kind='label', side=side, id=s['id'])))
        summary[side].append((s['id'], r['km'], s['conf']))
        print('  %-18s %4d km of front  %6d km2  conf %s  parts %d' % (s['id'], r['km'], r['zone'].area / 1e6, s['conf'], len(getattr(r['zone'], 'geoms', [r['zone']]))))
        if i:   # seam line between this sector and the previous one
            prev = res[i - 1]['zone']
            sl = r['zone'].boundary.intersection(prev.buffer(300))
            sl = linemerge(sl) if sl.geom_type == 'MultiLineString' else sl
            parts = [g for g in getattr(sl, 'geoms', [sl]) if g.geom_type == 'LineString' and g.length > 2000]
            if parts:
                seam = sectors[i - 1]['seam']
                feats.append(dict(type='Feature', geometry=r4(max(parts, key=lambda g: g.length), 0.001),
                                  properties=dict(kind='seam', side=side, id=sectors[i - 1]['id'] + '|' + s['id'], confidence=seam['conf'], why=seam['why'], sources=seam['src'])))

used = set()
for s in CS.RU + CS.UA:
    used.update(s['src'])
    for c in s.get('commanders', []) + s.get('formations', []) + s.get('corps', []) + [s.get('grouping') or {}]: used.update(c.get('src', []))
    if s['seam']: used.update(s['seam']['src'])
for d in CS.DISAGREEMENTS: used.update(d['src'])
missing = used - set(CS.SOURCES)
assert not missing, ('cited sources missing from SOURCES', missing)
meta = dict(name='GeoKnight GIS - military sectors (approximate)', as_of=AS_OF, depth_km=CS.DEPTH_KM, front_file=idx['line'],
            license='(c) GeoKnight GIS 2026. Built on the GeoKnight front line; land mask geoBoundaries ADM1 (Ukraine: ODbL / OSM; Russia: CC BY 4.0) and Natural Earth (public domain). No third-party map geometry.',
            method='See layers/sectors/METHODOLOGY.md', counts={k: len(v) for k, v in summary.items()})
OUT.mkdir(parents=True, exist_ok=True)
fn = 'sectors_%s.geojson' % AS_OF
json.dump(dict(type='FeatureCollection', name='sectors_' + AS_OF, metadata=meta, sources={k: CS.SOURCES[k] for k in sorted(used)}, features=feats),
          open(OUT / fn, 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump(dict(file=fn, as_of=AS_OF), open(OUT / 'sectors_latest.json', 'w'))
print('wrote', OUT / fn, os.path.getsize(OUT / fn) // 1024, 'KB')
