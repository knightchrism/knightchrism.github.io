#!/usr/bin/env python3
"""Whole-front coarse contact line + gray zone (GeoKnight GIS).
Inputs (all text or open data; no third-party map geometry):
  cache/tot_geo.json   official Ukrainian List of territories (Order 2291), geocoded to OSM place nodes (scripts/geocode_tot.py)
  cache/gaz.json       OSM place nodes (ODbL) for text-claim settlements
  cache/dnipro.json    OSM waterway=river 'Дніпро' (ODbL) - the line in Kherson
  claims_front.py      dated text claims that override the list
  pilot points         layers/frontline/settlements_pokrovsk.geojson (sourced points only)
  geoBoundaries gb_UKR / gb_RUS ADM1 (CC BY 4.0) - Russia-side anchors across the international border
Usage: build_front.py <repo>/geospatial/war-update/layers/frontline  [as_of YYYY-MM-DD]"""
import json, math, re, sys, difflib, collections, datetime
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter
from pyproj import Transformer
import shapely
from shapely.geometry import shape, Point, LineString, MultiLineString, mapping, Polygon
from shapely.ops import unary_union, linemerge, substring, nearest_points
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt

import os
HERE = Path(os.environ.get('FRONT_WORK', Path(__file__).resolve().parent.parent)); C = Path(os.environ.get('FRONT_CACHE', HERE / 'cache'))
OUT = Path(sys.argv[1]); AS_OF = sys.argv[2] if len(sys.argv) > 2 else datetime.date.today().isoformat()
BORD = Path(os.environ.get('BOUNDARY_CACHE', '/workspace/war_update_globe/borders2_work/cache'))
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(Path(__file__).resolve().parent)); import claims_front as CF

STEP = 0.25; K = 6; P = 2.0; SIG = 1.5; SIG_D = 0.75   # coarse / detailed-sector smoothing      # km grid, IDW neighbours, power, smoothing sigma (km)
MAXD = 15.0; TWO = 10.0; RELAX = 25.0       # nearest-evidence cut, two-sided mask, relaxed (interpolated) mask
BAND = 0.25; SEG_KM = 4.0
VAL = {'UA-held': 1.0, 'infiltrated': 0.6, 'contested': 0.0, 'RU-held': -1.0}
RANK = {'A': 0, 'B': 1, 'C': 2, 'D': 3}
fwd = Transformer.from_crs('EPSG:4326', '+proj=laea +lat_0=48.5 +lon_0=35.5 +units=km', always_xy=True)
inv = Transformer.from_crs('+proj=laea +lat_0=48.5 +lon_0=35.5 +units=km', 'EPSG:4326', always_xy=True)
def xy(lon, lat): return fwd.transform(lon, lat)
def ll(x, y): return inv.transform(x, y)

def kmu(s):
    T = dict(zip('абвгґдезиіїйклмнопрстуфхцчшщьюяє', ['a','b','v','h','g','d','e','z','y','i','i','i','k','l','m','n','o','p','r','s','t','u','f','kh','ts','ch','sh','shch','','iu','ia','ie']))
    T['ж'] = 'zh'; s = s.lower().replace('’', '').replace("'", '').replace('ʼ', '')
    INI = {'ю': 'yu', 'я': 'ya', 'є': 'ye', 'ї': 'yi', 'й': 'y'}
    return ''.join(INI[ch] if ch in INI and (k == 0 or not s[k-1].isalpha()) else T.get(ch, ch) for k, ch in enumerate(s))
def norm(s): return re.sub(r'[^a-z]+', ' ', s.lower().replace("'", '')).strip()

# ---------- oblast lookup ----------
gbu = json.load(open(BORD / 'gb_UKR.geojson'))['features']
OBMAP = {'Sumy Oblast': 'Sumska', 'Kharkiv Oblast': 'Kharkivska', 'Donetsk Oblast': 'Donetska', 'Luhansk Oblast': 'Luhanska', 'Zaporizhia Oblast': 'Zaporizka',
         'Kherson Oblast': 'Khersonska', 'Dnipropetrovsk Oblast': 'Dnipropetrovska', 'Mykolaiv Oblast': 'Mykolaivska', 'Chernihiv Oblast': 'Chernihivska'}
obl_geom = {OBMAP.get(f['properties']['shapeName'], f['properties']['shapeName']): shape(f['geometry']) for f in gbu}
def oblast(lon, lat):
    p = Point(lon, lat)
    for k, g in obl_geom.items():
        if g.contains(p): return k
    return None
UKR = unary_union(list(obl_geom.values()))

# ---------- base points: official list ----------
tot = json.load(open(C / 'tot_geo.json'))
LISTDATE = CF.SOURCES['L1']['date']
pts = {}
def add(pid, **kw): pts[pid] = kw
for r in tot:
    if r['st'] == 'occupied': st, cf = 'RU-held', 'B'; how = f"temporarily occupied since {r['start']}"
    else: st, cf = 'UA-held', 'C'; how = ('territory of active hostilities' if r['st'] == 'active' else 'territory of possible hostilities') + f" since {r['start']}"
    add('ua:' + r['code'], name=r['en'], uk=r['uk'], lon=r['lon'], lat=r['lat'], status=st, conf=cf, basis='official_list',
        date=LISTDATE, src=['L1'], note=f"Official list (Order 2291): {how}; not listed as occupied." if st == 'UA-held' else f"Official list (Order 2291): {how}.",
        obl=r['obl'], chg=None)
print('official list points', len(pts))

# ---------- pilot (Pokrovsk) researched points replace the list inside the pilot circle ----------
PILOT = json.load(open(OUT / 'settlements_pokrovsk.geojson'))
pa = PILOT['metadata']['aoi']; pcx, pcy = xy(*pa['center'])
# (phase 3) the pilot circle no longer drops the list's rows wholesale: a list row is only replaced by the same village in the pilot,
# superseded by a nearby newer claim (SUP rule) or removed by the list-lag rule below.
SOURCES = dict(CF.SOURCES)
for k, v in PILOT['sources'].items(): SOURCES['P' + k[1:]] = v
for f in PILOT['features']:
    p = f['properties']
    if p['basis'] != 'sourced': continue
    lon, lat = f['geometry']['coordinates']
    add(p['id'], name=p['name_en'], uk=p['name_uk'], lon=lon, lat=lat, status=p['status'], conf=p['confidence'], basis='pilot',
        date=max(s['date'] for s in p['sources']), src=['P' + s['id'][1:] for s in p['sources']], note=p['note'], obl='Donetska', chg=p.get('last_change'), sat=p.get('satellite'))
    # same village in the official list: merge (list agrees -> add it as a source, the evidence is then as new as the list) or drop the list row
    for k in [k for k, v in pts.items() if v['basis'] == 'official_list' and math.hypot(*(np.subtract(xy(v['lon'], v['lat']), xy(lon, lat)))) < 2.5
              and difflib.SequenceMatcher(None, norm(v['name']), norm(p['name_en'])).ratio() > 0.8]:
        o = pts.pop(k)
        if o['status'] == p['status']:
            q = pts[p['id']]; q['src'] = q['src'] + ['L1']; q['date'] = max(q['date'], LISTDATE); q['note'] += ' The official list of 24 Oct agrees.'

# ---------- text claims ----------
gaz = json.load(open(C / 'gaz.json'))
for g in gaz: g['k'] = norm(kmu(g['uk'])) if g.get('uk') else norm(g.get('en') or '')
bykey = collections.defaultdict(list)
for g in gaz: bykey[g['k']].append(g)
def hint_xy(name):
    if isinstance(name, tuple): return xy(*name)
    c = [g for g in bykey.get(norm(name), []) if g['place'] in ('city', 'town')] or bykey.get(norm(name), [])
    if not c: raise SystemExit('hint not found: ' + name)
    g = max(c, key=lambda g: g['place'] == 'city'); return xy(g['lon'], g['lat'])
WHALE = {'Novokhatske', 'Pershotravneve', 'Yehorivka', 'Berezove', 'Voskresenka', 'Vyshneve', 'Tovste', 'Perebudova', 'Komar', 'Burlatske', 'Pryvilne'}
_ua = cKDTree([xy(v['lon'], v['lat']) for v in pts.values() if v['status'] == 'UA-held'])
_ru = cKDTree([xy(v['lon'], v['lat']) for v in pts.values() if v['status'] == 'RU-held'])
def front_pen(x, y):   # claims are about front-line places: prefer the namesake that sits between UA- and RU-listed places
    du = _ua.query((x, y))[0]; dr = _ru.query((x, y))[0]
    return 3 * max(0.0, min(du, dr) - 3.0) if dr < 40 else 0.0
miss = []
for (name, obl, hint, status, conf, src, date, note) in CF.CLAIMS:
    hx, hy = hint_xy(hint); want = norm(name)
    best = None
    for key in bykey:
        if key == want or difflib.SequenceMatcher(None, key, want).ratio() > 0.86:
            for g in bykey[key]:
                d = math.hypot(*(np.subtract(xy(g['lon'], g['lat']), (hx, hy))))
                if d >= 60: continue
                sc = d + front_pen(*xy(g['lon'], g['lat'])) + (0 if oblast(g['lon'], g['lat']) == obl else 15)
                if best is None or sc < best[0]: best = (sc, g)
    if not best: miss.append(name); continue
    g = best[1]; gx, gy = xy(g['lon'], g['lat'])
    for k in [k for k, v in pts.items() if v['basis'] == 'official_list' and math.hypot(*(np.subtract(xy(v['lon'], v['lat']), (gx, gy)))) < 2.0
              and difflib.SequenceMatcher(None, norm(v['name']), want).ratio() > 0.8]:
        o = pts.pop(k); src = src + ['L1']; note += f" (The official list has it as: {o['note'].split(': ', 1)[1]})"
    pilot_chg = None
    for k in [k for k, v in pts.items() if v['basis'] == 'pilot' and difflib.SequenceMatcher(None, norm(v['name']), want).ratio() > 0.8
              and math.hypot(*(np.subtract(xy(v['lon'], v['lat']), (gx, gy)))) < 3.0 and date >= v['date']]:
        o = pts.pop(k); note += f" (The pilot of 4 Dec had it as {o['status']}.)"
        pilot_chg = o.get('chg')
    pid = 'c:' + re.sub(r'[^a-z]+', '-', want) + '-' + obl[:4].lower()
    if pid in pts: pid += '-%d' % round(g['lat'] * 100)
    chg = '2026-12-04' if name in WHALE else '2026-12-03' if name == 'Rai-Oleksandrivka' else pilot_chg
    add(pid, name=name, uk=g.get('uk') or '', lon=g['lon'], lat=g['lat'], status=status, conf=conf, basis='claim', date=date, src=list(dict.fromkeys(src)), note=note, obl=obl, chg=chg)
# newer dated claims supersede the (6-week-old) official designation nearby: list points within SUP km of a claim or
# pilot point with a different status are not used (the list says "active hostilities" for many places that are now contested).
SUP = 4.0
cl = [(xy(v['lon'], v['lat']), v['status']) for v in pts.values() if v['basis'] in ('claim', 'pilot')]
ct = cKDTree([c[0] for c in cl]); sup = 0
for k in [k for k, v in pts.items() if v['basis'] == 'official_list']:
    v = pts[k]; q = xy(v['lon'], v['lat'])
    for j in ct.query_ball_point(q, SUP):
        if cl[j][1] != v['status']: del pts[k]; sup += 1; break
print('list points superseded by newer claims', sup)
# detailed sectors: the list lags the fighting by weeks, so its 'active/possible' rows that sit within LAG_KM of a
# Russian-held place (or whose four nearest neighbours are all Russian-held) are not used there; the sector's fresh (Nov-Dec 2026) claims carry the UA side instead.
LAG_KM = 6.0; lag = 0
_rh = cKDTree([xy(v['lon'], v['lat']) for v in pts.values() if v['status'] == 'RU-held'])
for D in [D for D in getattr(CF, 'DETAIL', []) if D.get('lag', True)]:  # lag=True: near-Russian or enclosed rows are dropped; lag='enclosed': only rows whose 4 nearest neighbours are all Russian-held
    cx, cy = xy(*D['center'])
    for k in [k for k, v in pts.items() if v['basis'] == 'official_list' and v['status'] == 'UA-held']:
        q = xy(pts[k]['lon'], pts[k]['lat'])
        if math.hypot(q[0] - cx, q[1] - cy) >= D['radius_km']: continue
        others = sorted(((math.hypot(*(np.subtract(xy(v['lon'], v['lat']), q))), v['status']) for kk, v in pts.items() if kk != k))[:4]
        if (D.get('lag', True) is True and _rh.query(q)[0] < D.get('lag_km', LAG_KM)) or all(st == 'RU-held' for _, st in others):   # near a Russian-held place, or enclosed by them
            print('  lag drop', pts[k]['name']); del pts[k]; lag += 1
print('list active/possible rows dropped in detailed sectors (lag rule)', lag)
_cited = {k for v in pts.values() for k in v['src']}
assert _cited <= set(SOURCES), ('claims cite sources missing from SOURCES', _cited - set(SOURCES))
print('claims placed', len(CF.CLAIMS) - len(miss), 'missing', miss)

# ---------- Russia-side anchors along the Sumy/Kharkiv border ----------
gbr = {f['properties']['shapeName']: shape(f['geometry']) for f in json.load(open(BORD / 'gb_RUS.geojson'))['features']}
RUSN = unary_union([g for n, g in gbr.items() if any(w in n for w in ('Kursk', 'Belgorod', 'Bryansk'))])
def proj_geom(g): return shapely.transform(g, lambda a: np.c_[fwd.transform(a[:, 0], a[:, 1])])
def unproj_geom(g): return shapely.transform(g, lambda a: np.c_[inv.transform(a[:, 0], a[:, 1])])
UKRk = proj_geom(UKR); NORTHk = proj_geom(unary_union([obl_geom['Sumska'], obl_geom['Kharkivska']]))
ring = UKRk.buffer(3.0).exterior.intersection(proj_geom(RUSN)).intersection(NORTHk.buffer(8.0))
anch = []
for ln in getattr(ring, 'geoms', [ring]):
    if ln.length < 1: continue
    for d in np.arange(0, ln.length, 2.5):
        q = ln.interpolate(d); anch.append((q.x, q.y))
print('border anchors', len(anch))

# ---------- field ----------
P_ = [v for v in pts.values() if v['status'] in VAL]
PX = np.array([xy(v['lon'], v['lat']) for v in P_]); PV = np.array([VAL[v['status']] for v in P_])
AX = np.array(anch); allX = np.vstack([PX, AX]); allV = np.r_[PV, -np.ones(len(AX))]
allC = [v['conf'] for v in P_] + ['B'] * len(AX)
allN = [v['name'] for v in P_] + ['Russian Federation (across the international border)'] * len(AX)
allS = [v['src'] for v in P_] + [['G0']] * len(AX)
SOURCES['G0'] = dict(publisher='geoBoundaries (CC BY 4.0)', title='Ukraine and Russia ADM1 boundaries (international border)', date='2023', url='https://www.geoboundaries.org/', claimant='International border: territory across it is Russian', kind='boundary_data')
tree = cKDTree(allX); uaT = cKDTree(allX[allV > 0]); ruT = cKDTree(allX[allV < 0])
uaI = np.where(allV > 0)[0]; ruI = np.where(allV < 0)[0]
x0, y0 = allX.min(0) - 10; x1, y1 = allX.max(0) + 10
gx = np.arange(x0, x1, STEP); gy = np.arange(y0, y1, STEP); GX, GY = np.meshgrid(gx, gy)
Q = np.c_[GX.ravel(), GY.ravel()]
d, i = tree.query(Q, k=K); w = 1 / np.maximum(d, 0.3) ** P
Z = (w * allV[i]).sum(1) / w.sum(1); Z = Z.reshape(GX.shape)
DET = getattr(CF, 'DETAIL', [])
dmask = np.zeros(GX.shape)
for D in DET:
    cx, cy = xy(*D['center']); dmask = np.maximum(dmask, (np.hypot(GX - cx, GY - cy) < D['radius_km']).astype(float))
wdet = np.clip(gaussian_filter(dmask, 3.0 / STEP), 0, 1)          # ~3 km soft seam: no gap or kink where coarse meets detailed
Zs = (1 - wdet) * gaussian_filter(Z, SIG / STEP) + wdet * gaussian_filter(Z, SIG_D / STEP)
dmin = d[:, 0].reshape(GX.shape)
dua = uaT.query(Q)[0].reshape(GX.shape); dru = ruT.query(Q)[0].reshape(GX.shape)
# river zone: west of the Kakhovka reservoir's east bank and all of Kherson/Mykolaiv south - the Dnipro is the line there
LON, LAT = inv.transform(GX, GY)
dn0 = [shape(g) for g in json.load(open(C / 'dnipro.json'))]
rpts = np.vstack([np.c_[fwd.transform(*np.array(g.segmentize(0.002).coords).T)] for g in dn0 if g.geom_type == 'LineString'])
rlat = inv.transform(rpts[:, 0], rpts[:, 1])[1]; rpts = rpts[rlat < 47.85]
river_zone = ((LON < 34.9) & (LAT < 47.3)) | ((LON < 35.33) & (LAT < 47.62)) | (cKDTree(rpts).query(Q)[0].reshape(GX.shape) < 4.0)
valid = (dmin < MAXD) & (dua < RELAX) & (dru < RELAX) & ~river_zone
Zm = np.where(valid, Zs, np.nan)
cs = plt.contour(gx, gy, Zm, levels=[0.0])
lines = []
for seg in cs.allsegs[0]:
    if len(seg) < 3: continue
    L = LineString(seg)
    if L.length >= 3.0: lines.append(L)
# rejoin chains the contour tracer broke at a masked cell (ends within 1.5 km)
changed = True
while changed:
    changed = False
    for a in range(len(lines)):
        for b in range(len(lines)):
            if a == b: continue
            A, B = list(lines[a].coords), list(lines[b].coords)
            if A[0] == A[-1] or B[0] == B[-1]: continue
            for ra in (False, True):
                for rb in (False, True):
                    a2 = A[::-1] if ra else A; b2 = B[::-1] if rb else B
                    if math.dist(a2[-1], b2[0]) < 1.5:
                        lines[a] = LineString(a2 + b2[1:]); del lines[b]; changed = True; break
                if changed: break
            if changed: break
        if changed: break
# drop field pieces that only duplicate the river line across the wide reservoir
rtree = cKDTree(rpts)
lines = [l for l in lines if rtree.query((l.interpolate(0.5, normalized=True).x, l.interpolate(0.5, normalized=True).y))[0] > 10 or l.length > 100]
lines.sort(key=lambda l: -l.length)
print('contour pieces', len(lines), [(round(l.length), [tuple(round(v, 2) for v in ll(*l.coords[e])) for e in (0, -1)]) for l in lines[:12]])

# ---------- Dnipro river line + estuary ----------
dn = [shape(g) for g in json.load(open(C / 'dnipro.json'))]
riv = linemerge(MultiLineString([g for g in dn if g.geom_type == 'LineString']))
riv = [g for g in getattr(riv, 'geoms', [riv]) if g.length > 1]
riv = sorted(riv, key=lambda g: -g.length)
up, low = riv[0], riv[1]           # Kyiv->Kakhovka dam, dam->mouth
upk = proj_geom(up); lowk = proj_geom(low)
# cut the upper river where it meets the land front (southern end of the main contour nearest the river)
main = lines[0]
ends = [Point(main.coords[0]), Point(main.coords[-1])] + [Point(l.coords[e]) for l in lines[1:6] for e in (0, -1)]
cut_pt = min(ends, key=lambda p: upk.distance(p)); s_cut = upk.project(cut_pt)
riv_up = substring(upk, s_cut, upk.length)        # from the join point downstream to the dam
estuary = LineString([xy(*c) for c in [low.coords[-1], (32.10, 46.515), (31.85, 46.545), (31.62, 46.575), (31.50, 46.585), (31.38, 46.58)]])
river_line = linemerge([riv_up, lowk, estuary]) if True else None
join = LineString([cut_pt.coords[0], riv_up.coords[0]])
print('river line km', round(river_line.length if river_line.geom_type == 'LineString' else sum(g.length for g in river_line.geoms)), 'join km', round(join.length, 2))

# ---------- segments ----------
def chaikin(c, n=2):
    c = list(c)
    for _ in range(n):
        if len(c) < 3: return c
        o = [c[0]]
        for a, b in zip(c[:-1], c[1:]): o += [(0.75*a[0]+0.25*b[0], 0.75*a[1]+0.25*b[1]), (0.25*a[0]+0.75*b[0], 0.25*a[1]+0.75*b[1])]
        o.append(c[-1]); c = o
    return c
SECTORS = [('Kinburn spit - Dnipro-Bug estuary', 'Ochakiv'), ('Kherson - Dnipro river', 'Kherson'), ('Nova Kakhovka - Nikopol (Kakhovka reservoir)', 'Nikopol'),
           ('Stepnohirsk - Orikhiv', 'Orikhiv'), ('Huliaipole', 'Huliaipole'), ('Velyka Novosilka - Oleksandrivka', 'Velyka Novosilka'),
           ('Pokrovsk - Dobropillia', 'Dobropillia'), ('Kostiantynivka - Toretsk', 'Kostiantynivka'), ('Chasiv Yar - Bakhmut', 'Chasiv Yar'),
           ('Siversk - Sloviansk', 'Siversk'), ('Lyman', 'Lyman'), ('Borova', 'Borova'), ('Kupiansk - Oskil', 'Kupiansk'), ('Velykyi Burluk', 'Velykyi Burluk'),
           ('Vovchansk', 'Vovchansk'), ('Kharkiv border', 'Zolochiv'), ('Sumy border', 'Krasnopillia'), ('Sumy border (north)', 'Shostka')]
SXY = [(n, hint_xy(h)) for n, h in SECTORS]
def sector(x, y): return min(SXY, key=lambda s: math.hypot(s[1][0]-x, s[1][1]-y))[0]
feats = []; segs = []
def detail_of(x, y):
    for D in DET:
        cx, cy = xy(*D['center'])
        if math.hypot(x - cx, y - cy) < D['radius_km']: return D['name']
    return None
def mk_seg(L, kind):
    mid = L.interpolate(0.5, normalized=True); mx, my = mid.x, mid.y
    if kind == 'join':
        return dict(conf='D', style='faint', basis='interpolated', drivers=['Dnipro (former Kakhovka reservoir bed)'], src=['L1'], ev=round(L.length, 1))
    if kind == 'river':
        return dict(conf='B', style='solid', basis='river', drivers=['Dnipro (OSM waterway)'], src=['L1', 'I8'], ev=0.0)
    du, iu = uaT.query((mx, my)); dr, ir = ruT.query((mx, my))
    a, b = uaI[iu], ruI[ir]
    cf = max(allC[a], allC[b], key=lambda c: RANK[c])
    interp = du > TWO or dr > TWO
    if interp: cf = 'D'
    style = 'solid' if cf in 'AB' else 'dashed' if cf == 'C' else 'faint'
    return dict(conf=cf, style=style, basis='interpolated' if interp else 'settlement_field', drivers=[allN[a], allN[b]],
                src=list(dict.fromkeys(allS[a] + allS[b])), ev=round(max(du, dr), 1))
def split(L, kind):
    n = max(1, round(L.length / SEG_KM)); out = []
    for j in range(n):
        s = substring(L, L.length * j / n, L.length * (j + 1) / n)
        out.append((s, mk_seg(s, kind)))
    return out
pieces = []
for k, L in enumerate(lines):
    for s, m in split(L, 'field'): pieces.append((k, s, m))
for s in list(getattr(river_line, 'geoms', [river_line])):
    for s2, m in split(s, 'river'): pieces.append((-1, s2, m))
for s2, m in split(join, 'join'): pieces.append((-2, s2, m))
# merge runs of equal confidence/style/basis on the same chain to keep the file small
merged = []
for k, s, m in pieces:
    if merged and merged[-1][0] == k and merged[-1][2]['conf'] == m['conf'] and merged[-1][2]['basis'] == m['basis'] \
       and merged[-1][1].length < 20 and merged[-1][1].coords[-1] == s.coords[0]:
        a = merged[-1]; a[1] = LineString(list(a[1].coords) + list(s.coords)[1:])
        a[2]['drivers'] = list(dict.fromkeys(a[2]['drivers'] + m['drivers']))[:8]; a[2]['src'] = list(dict.fromkeys(a[2]['src'] + m['src']))[:12]
        a[2]['ev'] = max(a[2]['ev'], m['ev'])
    else: merged.append([k, s, dict(m)])
tot_km = 0; km_by = collections.Counter()
for n, (k, s, m) in enumerate(merged):
    c = list(LineString(chaikin(s.coords, 2)).simplify(0.03).coords) if m['basis'] != 'river' else list(s.simplify(0.05).coords)
    lonlat = [tuple(round(v, 5) for v in ll(*q)) for q in c]
    mid = s.interpolate(0.5, normalized=True)
    tot_km += s.length; km_by[m['conf']] += s.length
    feats.append(dict(type='Feature', geometry=dict(type='LineString', coordinates=lonlat), properties=dict(
        detail=detail_of(mid.x, mid.y), id=f'f{n:03d}', kind='contact_line', confidence=m['conf'], style=m['style'], basis=m['basis'], sector=sector(mid.x, mid.y),
        driving_names=m['drivers'], sources=m['src'], nearest_evidence_km=m['ev'], length_km=round(s.length, 1), chain=k, as_of=AS_OF)))
print('front km', round(tot_km), {k: round(v) for k, v in km_by.items()})

# ---------- gray zone ----------
# Land contact line (exclude Dnipro river + former Kakhovka reservoir join so
# contested pockets never bridge across open water)
land_segs = [s for k, s, _ in merged if k >= 0]
landline = unary_union(land_segs) if land_segs else unary_union([s for _, s, _ in merged])
allline = unary_union([s for _, s, _ in merged])
band = (np.abs(Zs) < BAND) & valid
two = valid & (dua < TWO) & (dru < TWO)      # no gray band where the line is only interpolated
cs2 = plt.contourf(gx, gy, np.where(two, np.abs(Zs), 9), levels=[0, BAND])
polys = []
for path in cs2.get_paths():
    for poly in path.to_polygons():
        if len(poly) >= 4: polys.append(Polygon(poly))
gz_base = unary_union([p.buffer(0) for p in polys]) if polys else Polygon()
gz_base = gz_base.intersection(landline.buffer(4.0)).buffer(0)
if gz_base.geom_type == 'MultiPolygon':
    gz_base = unary_union([p for p in gz_base.geoms if p.distance(landline) < 0.05])
elif not gz_base.is_empty and gz_base.distance(landline) >= 0.05:
    gz_base = Polygon()

cands = []
for v in pts.values():
    if v['status'] in ('contested', 'infiltrated'):
        p = Point(xy(v['lon'], v['lat']))
        r = 1.5 if v['status'] == 'contested' else 1.0
        if p.distance(allline) < 6.0 + r:
            cands.append((p, r))

# Connect every qualifying contested/infiltrated settlement continuously back to
# the land front line (nearest-anchor chaining so adjacent contested villages
# bridge on land rather than floating as detached circles or crossing water)
lobes = [gz_base] if not gz_base.is_empty else []
connected_pts = []
remaining = list(cands)
while remaining:
    best_i, best_d, best_q, best_rb = None, 1e9, None, None
    for i, (p, r) in enumerate(remaining):
        _, q_line = nearest_points(p, landline)
        d_line = p.distance(q_line)
        cand_d, cand_q, cand_rb = d_line, q_line, min(r * 1.35, 2.0)
        for cp, cr in connected_pts:
            dc = p.distance(cp)
            if dc < cand_d * 0.85:
                cand_d, cand_q, cand_rb = dc, cp, cr
        if cand_d < best_d:
            best_i, best_d, best_q, best_rb = i, cand_d, cand_q, cand_rb
    p, r = remaining.pop(best_i)
    lobe = unary_union([p.buffer(r, quad_segs=12), best_q.buffer(best_rb, quad_segs=12)]).convex_hull
    lobes.append(lobe)
    connected_pts.append((p, r))

for i in range(len(connected_pts)):
    pi, ri = connected_pts[i]
    for j in range(i + 1, len(connected_pts)):
        pj, rj = connected_pts[j]
        if pi.distance(pj) <= 4.5 and not LineString([pi, pj]).intersects(landline):
            lobes.append(unary_union([pi.buffer(ri, quad_segs=12), pj.buffer(rj, quad_segs=12)]).convex_hull)

gz = unary_union(lobes).buffer(0)
gz = gz.buffer(0.5, quad_segs=12).buffer(-0.5, quad_segs=12).buffer(0)
gz = gz.simplify(0.06, preserve_topology=True).buffer(0)
gzll = unproj_geom(gz); gzll = shapely.set_precision(gzll, 1e-4)
feats.append(dict(type='Feature', geometry=mapping(gzll), properties=dict(id='gray', kind='gray_zone', as_of=AS_OF,
    note='Continuous contested ground: near-zero score band (|score| < 0.25) bridged smoothly to contested (1.5 km) and infiltrated (1.0 km) settlements within 6 km of the front line.')))

# ---------- slim grey-zone corridors (both sides) ----------
# Held settlements (UA-held / RU-held) whose note reports ENEMY infiltration, cleared/repelled infiltrators,
# bypassing groups or attacks/pushes toward the place get a slim corridor of grey zone back to the existing
# grey zone (which touches the land front). Same text rule for both sides; see slim_corridor_decision().
import re

ENEMY_WORD = {'UA-held': r"(?:Russian|Russians|Russia)", 'RU-held': r"(?:Ukrainian|Ukrainians|Ukraine)"}
OWN_WORD = {'UA-held': 'Ukrainian', 'RU-held': 'Russian'}
SLIM_MAX_LAND_KM = 11.0   # settlement centre to the land contact line

NEVER_REACHED = re.compile(r"no (?:ukrainian|russian) presence|km short\b|short of|have not reached|has not reached|furthest assessed|farthest assessed|nearest (?:russian|ukrainian)-held ground is over", re.I)

def _include_patterns(side):
    E = ENEMY_WORD[side]
    return [
        (r"infiltrat", "enemy infiltration / infiltrators (incl. cleared or repelled)"),
        (E + r"[^.;()]{0,60}?\b(?:cleared out|pushed out|driven out)", "enemy cleared / pushed out"),
        (r"\bcleared out of\b", "enemy cleared out"),
        (r"clearing operations", "clearing operations (enemy presence cleared)"),
        (E + r"\s+(?:infantry |assault |sabotage |small )?(?:groups?|troops|infantry|units|forces)\b[^.;]{0,40}?\b(?:bypass|push|advance|entered|reach)", "enemy groups pushing / bypassing"),
        (E + r"[^.;()]{0,40}?\bbypass", "enemy bypassing"),
        (r"attacks? (?:repelled|repulsed)", "attacks repelled at/near the place"),
        (r"(?:attacks?|assaults?|attacked)\b[^.;]{0,40}?(?:'toward'|'towards'|'near'|'on'|toward|towards|on)\b", "attacks toward / on the place"),
        (r"(?:attempts? to advance|advance[sd]?)[^.;]{0,60}?\btoward", "advance toward the place"),
        (r"gr[ae]y zone (?:widening|widened) toward|widened the gr[ae]y zone toward", "enemy widened the grey zone toward it"),
        (r"(?:groups|forces|troops) pushing[^.;]{0,60}toward", "enemy groups pushing toward it"),
        (r"trying to dislodge|bypassing it", "enemy trying to dislodge / bypassing it"),
        (E + r" (?:advance|attacks?) (?:south-west|south-east|north-west|north-east|east|west|north|south)? ?of ", "enemy advance near it"),
        (r"presence in the area", "enemy presence reported in the area"),
    ]

def _exclude_patterns(side):
    E = ENEMY_WORD[side]; O = OWN_WORD[side]
    return [
        (r"(?:attacks?|assaults?|advances?|advance)[^.;]{0,80}?\b(?:come|comes|launched|launch|start|started|starting) from\b", "launch point: attacks come FROM it toward somewhere else"),
        (r"(?:attacks?|assaults?)\s+(?:toward|towards)\s+(?!it\b)[A-Z][\w' -]+?\s+from\b", "launch point: attacks from it toward another place"),
        (r"(?:attack|attacks|assaults?|advance)[^.;]{0,60}?\bfrom (?:the direction of )?(?:it|[A-Z][\w'-]+)\s+(?:toward|towards)", "launch point: attacks from it toward another place"),
        (r"launch area", "launch area (origin of infiltration, not a target)"),
        (r"push(?:es)? started from", "holder's own push started from it"),
        (r"preparing assaults", "assaults only being prepared, none reported"),
        (O + r" assault groups", "holder's own assault groups"),
        (O + r" forces restored control|control re-established|retook|recaptured", "holder restored control; no enemy action at the place"),
        (O + r" infiltration (?:west|east|north|south) of", "holder's own infiltration beyond it"),
    ]

def slim_corridor_decision(side, note, name=None):
    """Return (include: bool, reason: str). Only meaningful for side in UA-held / RU-held."""
    note = note or ''
    if side not in ENEMY_WORD: return False, 'not a held settlement'
    if NEVER_REACHED.search(note):
        return False, 'note says the enemy never reached / was not present: "%s"' % NEVER_REACHED.search(note).group(0)
    inc = [why for p, why in _include_patterns(side) if re.search(p, note, re.I)]
    exc = []
    for p, why in _exclude_patterns(side):
        for m in re.finditer(p, note, re.I):
            # 'from A toward B': only a launch point when A is this settlement (or 'it') and B is somewhere else
            if 'from it toward another place' in why and 'direction of' in p:
                frm = note[m.start():]
                mm = re.search(r"\bfrom (?:the direction of )?(it|[A-Z][\w'-]+)\s+(?:toward|towards)\s+([A-Za-z][\w'-]+)", frm)
                if mm:
                    origin, target = mm.group(1), mm.group(2)
                    if target == 'it' or (name and target.lower() == name.lower()):
                        continue
                    if origin != 'it' and name and origin.lower() != name.lower():
                        continue
                else:
                    continue
            exc.append(why)
            break
    if exc:
        return False, '; '.join(dict.fromkeys(exc))
    if inc:
        return True, '; '.join(dict.fromkeys(inc))
    return False, 'no enemy action at/toward the place in the note'

SLIM_HALF_KM = 0.42     # corridor half-width at the settlement end (~0.85 km wide)
SLIM_TIP_KM = 0.58     # tip radius around the settlement
SLIM_ROOT_KM = 0.85    # half-width where the corridor joins the grey zone (tapers outward toward the front)
waterline = unary_union([s for k, s, _ in merged if k < 0]) if any(k < 0 for k, _, _ in merged) else None
slim_added, slim_skipped = [], []
slim_lobes = []
for pid, v in sorted(pts.items()):
    side = v['status']
    if side not in ('UA-held', 'RU-held'): continue
    ok, why = slim_corridor_decision(side, v.get('note'), v.get('name'))
    if not ok: continue
    p = Point(xy(v['lon'], v['lat']))
    d_land = p.distance(landline)
    if d_land > SLIM_MAX_LAND_KM:
        slim_skipped.append((v['name'], side, round(d_land, 2), 'beyond %.0f km' % SLIM_MAX_LAND_KM)); continue
    if gz.contains(p) or gz.distance(p) <= SLIM_TIP_KM:
        slim_skipped.append((v['name'], side, round(d_land, 2), 'already inside / touching the grey zone')); continue
    _, q = nearest_points(p, gz)
    seg = LineString([p, q])
    if waterline is not None and not waterline.is_empty and seg.crosses(waterline):
        slim_skipped.append((v['name'], side, round(d_land, 2), 'would cross the Dnipro / reservoir line')); continue
    # tapered corridor: tip disk at the settlement, wider disk rooted inside the grey zone, straight sides
    root = q
    if seg.length > 0.3:
        root = seg.interpolate(min(seg.length + 0.4, seg.length))
    corr = unary_union([p.buffer(SLIM_TIP_KM, quad_segs=12), q.buffer(SLIM_ROOT_KM, quad_segs=12)]).convex_hull
    slim_lobes.append(corr)
    slim_added.append((v['name'], side, round(d_land, 2), round(p.distance(q), 2), why))
if slim_lobes:
    gz = unary_union([gz] + slim_lobes).buffer(0)
    gz = gz.buffer(0.15, quad_segs=12).buffer(-0.15, quad_segs=12).buffer(0)
    gz = gz.simplify(0.05, preserve_topology=True).buffer(0)
    # keep only parts connected to the land front
    if gz.geom_type == 'MultiPolygon':
        gz = unary_union([g for g in gz.geoms if g.distance(landline) < 0.05])
    gzll = unproj_geom(gz); gzll = shapely.set_precision(gzll, 1e-4)
    for ft in feats:
        if ft['properties'].get('kind') == 'gray_zone':
            ft['geometry'] = mapping(gzll)
            ft['properties']['note'] = ('Continuous contested ground: near-zero score band (|score| < 0.25) bridged smoothly to contested (1.5 km) and '
                'infiltrated (1.0 km) settlements within 6 km of the front line, plus slim corridors (~0.85-1.7 km wide) to UA-held and RU-held '
                'settlements within 11 km whose reports mention enemy infiltration, cleared/repelled infiltrators, bypassing groups or attacks toward them.')
print('slim corridors added', len(slim_added)); [print('  +', *a) for a in slim_added]
print('slim corridors skipped', len(slim_skipped)); [print('  -', *a) for a in slim_skipped]

# ---------- settlements to publish: everything within 15 km of the line, plus all claims ----------
pubs = []; cnt = collections.Counter(); oldest = None
srcused = set()
for pid, v in pts.items():
    dkm = allline.distance(Point(xy(v['lon'], v['lat'])))
    if v['basis'] == 'official_list' and dkm > 12: continue
    cnt[v['status']] += 1
    srcused.update(v['src'])
    pubs.append(dict(type='Feature', geometry=dict(type='Point', coordinates=[round(v['lon'], 4), round(v['lat'], 4)]), properties=dict(
        id=pid, name_en=v['name'], name_uk=v['uk'], status=v['status'], confidence=v['conf'], basis=v['basis'], date=v['date'], last_change=v['chg'],
        sources=v['src'], note=v['note'], distance_to_line_km=round(dkm, 1), **({'satellite': v['sat']} if v.get('sat') else {}))))
for f in feats: srcused.update(f['properties'].get('sources', []))
srcs = {k: SOURCES[k] for k in sorted(srcused) if k in SOURCES}
oldest = min(s['date'] for s in srcs.values() if s['date'][:2] == '20' and s['kind'] != 'boundary_data')
meta = dict(name='GeoKnight GIS front line - whole front (coarse)', as_of=AS_OF, oldest_source=oldest,
    license='© GeoKnight GIS 2026. Settlement points and the Dnipro river © OpenStreetMap contributors (ODbL). Border: geoBoundaries (CC BY 4.0).',
    method='See layers/frontline/METHODOLOGY.md', front_km=round(tot_km), km_by_confidence={k: round(v) for k, v in sorted(km_by.items())},
    settlements_by_status=dict(cnt), detailed_sectors=[dict(name=D['name'], center=D['center'], radius_km=D['radius_km'], as_of=D['as_of']) for D in DET])
json.dump(dict(type='FeatureCollection', name='front_' + AS_OF, metadata=meta, features=feats), open(OUT / f'front_{AS_OF}.geojson', 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump(dict(type='FeatureCollection', name='settlements_front', metadata=meta, sources=srcs, features=pubs), open(OUT / 'settlements_front.geojson', 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump(dict(line=f'front_{AS_OF}.geojson', points='settlements_front.geojson', as_of=AS_OF), open(OUT / 'front_latest.json', 'w'))
import tag_groups; tag_groups.main(str(OUT))   # add "Claimed by" source_groups to sources, settlements and segments
print(json.dumps(meta, ensure_ascii=False, indent=1))
for D in DET:
    cx, cy = xy(*D['center']); c2 = collections.Counter(); old_ = []
    for f in pubs:
        q = xy(*f['geometry']['coordinates'])
        if math.hypot(q[0] - cx, q[1] - cy) < D['radius_km']:
            c2[(f['properties']['basis'], f['properties']['status'])] += 1
            old_ += [srcs[k]['date'] for k in f['properties']['sources'] if k in srcs]
    pd = [f['properties']['date'] for f in pubs if math.hypot(*(np.subtract(xy(*f['geometry']['coordinates']), (cx, cy)))) < D['radius_km']]
    print('SECTOR', D['name'], dict(c2), 'oldest cited source', min(old_) if old_ else None, 'oldest place evidence', min(pd) if pd else None)
# quick-look plot
fig, ax = plt.subplots(figsize=(13, 13))
for f in pubs:
    x_, y_ = xy(*f['geometry']['coordinates']); ax.plot(x_, y_, '.', ms=2.5, color={'UA-held': '#3f8cff', 'RU-held': '#e5383b', 'contested': '#ff9f1c', 'infiltrated': '#b07cff'}[f['properties']['status']])
for _, s, m in merged:
    xs, ys = s.xy; ax.plot(xs, ys, '-' if m['style'] == 'solid' else '--', lw=1.4 if m['style'] != 'faint' else 0.8, color='k' if m['style'] != 'faint' else '#999')
ax.plot(AX[:, 0], AX[:, 1], 'x', ms=2, color='#800'); ax.set_aspect(1); fig.savefig(C / 'check_front.png', dpi=80)
