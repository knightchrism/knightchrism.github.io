#!/usr/bin/env python3
"""Front-line time-lapse: dated archive + daily snapshots + gained/lost change data (GeoKnight GIS).

Runs after the evening front-line build (scripts/publish_layers.sh --front calls it; an error here is logged
and never fails the publish). Standard open-source stack: Python, shapely, numpy, pyproj.

What it does
  1. Archive: copies the current front_<date>.geojson and settlements_front.geojson to
     layers/frontline/archive/front_<date>_<HHMM>.geojson and settlements_<date>_<HHMM>.geojson
     (HHMM = run time, America/New_York) unless the newest archived copy of that date is identical.
     Updates layers/frontline/archive/index.json (run time, source commit, grey-zone method version, sha1).
  2. Time-lapse: one snapshot per day = the latest archived run of that day. Writes display copies
     (line_/gray_/settlements_<date>.geojson), snapshots.json and sectors.geojson to analysis/front-timelapse/data/.
  3. Change: gained/lost polygons and settlement status changes for a bounded set of date pairs:
     consecutive days, each day's trailing 7-day window, and first day -> each later day.
     Pair results are cached in analysis/front-timelapse/data/changes_cache.json keyed by content hashes,
     so each run only computes pairs that involve new or changed snapshots.

Usage
  build_timelapse.py --root <geospatial/war-update dir> [--stamp YYYY-MM-DDTHH:MM] [--commit SHA] [--no-archive]
  build_timelapse.py --root <dir> --backfill plan.json [--git-repo <repo>]   (one-off: add historical snapshots)
"""
import argparse, datetime as dt, hashlib, json, math, os, shutil, subprocess, sys, tempfile
from collections import Counter, defaultdict
from zoneinfo import ZoneInfo

ET = ZoneInfo('America/New_York')
SCRIPT_VERSION = '1.0'

def log(*a): print('timelapse:', *a, flush=True)

def sha1_bytes(b): return hashlib.sha1(b).hexdigest()
def read_bytes(p):
    with open(p, 'rb') as f: return f.read()
def load(p):
    with open(p, encoding='utf-8') as f: return json.load(f)
def write_atomic(path, data_bytes):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), prefix='.tmp_')
    with os.fdopen(fd, 'wb') as f: f.write(data_bytes)
    os.chmod(tmp, 0o644)
    os.replace(tmp, path)
def dump_bytes(obj, indent=None):
    if indent: return (json.dumps(obj, indent=indent, ensure_ascii=False) + '\n').encode('utf-8')
    return json.dumps(obj, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
def write_if_changed(path, b):
    if os.path.exists(path) and read_bytes(path) == b: return False
    write_atomic(path, b); return True

def grey_method(front):
    """Grey-zone drawing method version, read from the gray-zone note written by build_front.py."""
    g = [f for f in front['features'] if f['properties'].get('kind') == 'gray_zone']
    note = (g[0]['properties'].get('note') or '') if g else ''
    if 'slim corridor' in note: return 'v3-continuous-slim-corridors'
    if note.startswith('Continuous contested ground'): return 'v2-continuous'
    return 'v1-original'
GREY_LABEL = {'v1-original': 'original: near-zero score band plus buffers around contested/infiltrated settlements (separate islands)',
              'v2-continuous': 'continuous: contested/infiltrated pockets bridged to the land front',
              'v3-continuous-slim-corridors': 'continuous + slim corridors to held settlements with infiltration/attack notes (both sides)'}

# ---------------------------------------------------------------- archive
def archive_paths(root): 
    a = os.path.join(root, 'layers', 'frontline', 'archive'); return a, os.path.join(a, 'index.json')

def load_index(root):
    _, ip = archive_paths(root)
    return load(ip) if os.path.exists(ip) else {'name': 'GeoKnight GIS front-line archive (dated copies of each evening front-line build)',
                                               'note': 'One entry per archived run. The time-lapse uses the latest archived run of each day.', 'entries': []}

def add_archive(root, date, hhmm, front_bytes, sett_bytes, run_time, commit, kind):
    adir, _ = archive_paths(root)
    idx = load_index(root)
    same_day = sorted([e for e in idx['entries'] if e['date'] == date], key=lambda e: e['hhmm'])
    fsha, ssha = sha1_bytes(front_bytes), sha1_bytes(sett_bytes)
    if same_day and same_day[-1]['front_sha1'] == fsha and same_day[-1]['settlements_sha1'] == ssha:
        log(f'archive: {date} unchanged since {same_day[-1]["hhmm"]} ET; no new copy'); return False
    fname, sname = f'front_{date}_{hhmm}.geojson', f'settlements_{date}_{hhmm}.geojson'
    if any(e['front_file'] == fname for e in idx['entries']):
        log(f'archive: {fname} already exists; kept'); return False
    write_atomic(os.path.join(adir, fname), front_bytes)
    write_atomic(os.path.join(adir, sname), sett_bytes)
    front = json.loads(front_bytes); sett = json.loads(sett_bytes)
    gm = grey_method(front)
    idx['entries'].append(dict(date=date, hhmm=hhmm, run_time_et=run_time, kind=kind, source_commit=commit,
                               front_file=fname, settlements_file=sname, front_sha1=fsha, settlements_sha1=ssha,
                               grey_method=gm, grey_method_label=GREY_LABEL[gm],
                               front_km=front.get('metadata', {}).get('front_km'), settlements=len(sett['features']),
                               archived_at_et=dt.datetime.now(ET).isoformat(timespec='seconds')))
    idx['entries'].sort(key=lambda e: (e['date'], e['hhmm']))
    idx['updated_et'] = dt.datetime.now(ET).isoformat(timespec='seconds')
    _, ip = archive_paths(root)
    write_atomic(ip, dump_bytes(idx, indent=1))
    log(f'archive: added {fname} + {sname} ({kind}, {gm})')
    return True

def backfill(root, plan_path, repo):
    plan = load(plan_path)
    for p in plan:
        if repo:
            fb = subprocess.check_output(['git', '-C', repo, 'show', f"{p['front_commit']}:geospatial/war-update/layers/frontline/front_{p['date']}.geojson"])
            sb = subprocess.check_output(['git', '-C', repo, 'show', f"{p['settlements_commit']}:geospatial/war-update/layers/frontline/settlements_front.geojson"])
        else:
            fb = read_bytes(p['front_path']); sb = read_bytes(p['settlements_path'])
        add_archive(root, p['date'], p['hhmm'], fb, sb, p['run_time_et'], p['front_commit'] if p['front_commit'] == p['settlements_commit'] else f"{p['front_commit']} (settlements from {p['settlements_commit']})", p.get('kind', 'evening run (backfilled from git history)'))

def archive_current(root, stamp, commit):
    fl = os.path.join(root, 'layers', 'frontline')
    latest = load(os.path.join(fl, 'front_latest.json'))
    date = latest.get('as_of')
    fb = read_bytes(os.path.join(fl, latest['line']))
    sb = read_bytes(os.path.join(fl, latest.get('points', 'settlements_front.geojson')))
    if stamp:
        t = dt.datetime.fromisoformat(stamp)
    else:
        t = dt.datetime.now(ET)
    add_archive(root, date, t.strftime('%H%M'), fb, sb, t.strftime('%Y-%m-%d %H:%M ET'), commit, 'evening run')

# ---------------------------------------------------------------- geometry helpers (loaded lazily)
class Geo:
    def __init__(self):
        import numpy, shapely
        from pyproj import Transformer
        self.np, self.sh = numpy, shapely
        self.fwd = Transformer.from_crs(4326, 6933, always_xy=True)
        self.inv = Transformer.from_crs(6933, 4326, always_xy=True)
    def P(self, g):
        np = self.np
        return self.sh.transform(g, lambda xy: np.column_stack(self.fwd.transform(xy[:, 0], xy[:, 1])))
    def LL(self, g):
        np = self.np
        return self.sh.transform(g, lambda xy: np.column_stack(self.inv.transform(xy[:, 0], xy[:, 1])))

def km2(g): return g.area / 1e6

def rnd(o, nd=5):
    if isinstance(o, (list, tuple)):
        if o and isinstance(o[0], (int, float)): return [round(o[0], nd), round(o[1], nd)]
        return [rnd(x, nd) for x in o]
    return o

def fc(feats, meta=None):
    d = {'type': 'FeatureCollection', 'features': feats}
    if meta: d['metadata'] = meta
    return d

# ---------------------------------------------------------------- build
def build(root):
    import shapely
    from shapely.geometry import shape, mapping, LineString, Polygon
    from shapely.ops import linemerge, unary_union, polygonize
    from shapely import make_valid
    G = Geo()
    adir, ip = archive_paths(root)
    idx = load_index(root)
    if not idx['entries']: raise SystemExit('archive is empty')
    out = os.path.join(root, 'analysis', 'front-timelapse', 'data')
    os.makedirs(out, exist_ok=True)

    # one snapshot per day = latest archived run of that day
    by_day = {}
    for e in sorted(idx['entries'], key=lambda e: (e['date'], e['hhmm'])):
        by_day[e['date']] = e
    dates = sorted(by_day)
    snaps = {}
    for d in dates:
        e = by_day[d]
        snaps[d] = dict(entry=e, front=load(os.path.join(adir, e['front_file'])), sett=load(os.path.join(adir, e['settlements_file'])))

    land = G.P(make_valid(unary_union([shape(f['geometry']) for f in load(os.path.join(root, 'scripts', 'sectors', 'ne_land_ua.geojson'))['features']])))
    sl = load(os.path.join(root, 'layers', 'sectors', 'sectors_latest.json'))
    sec = load(os.path.join(root, 'layers', 'sectors', sl['file'] if 'file' in sl else sl.get('sectors', '')))
    sectors = [dict(id=f['properties']['id'], side=f['properties']['side'], name=f['properties']['name'], short=f['properties'].get('short'),
                    geom=G.P(make_valid(shape(f['geometry'])))) for f in sec['features'] if f['properties']['kind'] == 'sector']

    def lines_of(fr):
        L = [f for f in fr['features'] if f['properties']['kind'] == 'contact_line']
        m = linemerge([shape(f['geometry']) for f in L])
        parts = list(m.geoms) if m.geom_type == 'MultiLineString' else [m]
        main = [p for p in parts if not p.is_ring]; loops = [p for p in parts if p.is_ring]
        if len(main) != 1: raise RuntimeError(f'expected one open contact-line chain, got {len(main)}')
        return G.P(main[0]), [G.P(l) for l in loops], L
    def gray_of(fr):
        g = [f for f in fr['features'] if f['properties']['kind'] == 'gray_zone'][0]
        return G.P(make_valid(shape(g['geometry']))), g

    for d in dates:
        sn = snaps[d]
        sn['main'], sn['loops'], sn['L'] = lines_of(sn['front'])
        sn['gray'], sn['grayfeat'] = gray_of(sn['front'])
    # memory-safe: buffer each line, then union the buffers (unioning the lines first can explode memory)
    study = unary_union([snaps[d]['main'].buffer(30000) for d in dates]).intersection(land)

    def extend(line, dist=80000):
        c = list(line.coords)
        def ext(p, q):
            dx, dy = p[0] - q[0], p[1] - q[1]; n = math.hypot(dx, dy); return (p[0] + dx / n * dist, p[1] + dy / n * dist)
        return LineString([ext(c[0], c[3])] + c + [ext(c[-1], c[-4])])

    def control(sn):
        cut = unary_union([extend(sn['main'])] + sn['loops'] + [study.boundary])
        faces = [f for f in polygonize(cut) if study.contains(f.representative_point())]
        pts = []
        for f in sn['sett']['features']:
            side = {'UA-held': 'UA', 'infiltrated': 'UA', 'RU-held': 'RU'}.get(f['properties']['status'])
            if side: pts.append((G.P(shape(f['geometry'])), side))
        ua = unary_union([]); ru = unary_union([])
        for face in faces:
            rp = face.representative_point()
            if any(Polygon(l).contains(rp) for l in sn['loops']):
                ru = unary_union([ru, face]); continue
            cu = sum(1 for p, s in pts if s == 'UA' and face.contains(p)); cr = sum(1 for p, s in pts if s == 'RU' and face.contains(p))
            if cu >= cr: ua = unary_union([ua, face])
            else: ru = unary_union([ru, face])
        g = sn['gray'].intersection(study)
        return dict(UA=ua.difference(g), RU=ru.difference(g), GREY=g)

    # ---- display copies
    manifest = []
    for d in dates:
        sn = snaps[d]; e = sn['entry']
        lines = [{'type': 'Feature', 'geometry': {'type': f['geometry']['type'], 'coordinates': rnd(f['geometry']['coordinates'])},
                  'properties': {k: f['properties'].get(k) for k in ('id', 'confidence', 'style', 'basis', 'sector', 'length_km', 'chain')}} for f in sn['L']]
        write_if_changed(os.path.join(out, f'line_{d}.geojson'), dump_bytes(fc(lines)))
        gf = sn['grayfeat']['geometry']
        write_if_changed(os.path.join(out, f'gray_{d}.geojson'), dump_bytes(fc([{'type': 'Feature', 'geometry': {'type': gf['type'], 'coordinates': rnd(gf['coordinates'])}, 'properties': {'kind': 'gray_zone'}}])))
        pts = [{'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': rnd(f['geometry']['coordinates'])},
                'properties': {'id': f['properties']['id'], 'name': f['properties'].get('name_en') or f['properties'].get('name_uk'),
                               'status': f['properties']['status'], 'confidence': f['properties'].get('confidence'), 'basis': f['properties'].get('basis')}}
               for f in sn['sett']['features']]
        write_if_changed(os.path.join(out, f'settlements_{d}.geojson'), dump_bytes(fc(pts)))
        manifest.append(dict(date=d, run_time_et=e['run_time_et'].replace(e['date'] + ' ', ''), archive_front=e['front_file'],
                             archive_settlements=e['settlements_file'], source_commit=e['source_commit'], runs_archived=sum(1 for x in idx['entries'] if x['date'] == d),
                             front_km=sn['front']['metadata'].get('front_km'), settlements=len(sn['sett']['features']),
                             by_status=dict(Counter(f['properties']['status'] for f in sn['sett']['features'])),
                             gray_km2=round(km2(sn['gray']), 1), gray_method=e['grey_method'], gray_method_label=e['grey_method_label']))
    # sectors display
    sf = []
    for f in sec['features']:
        if f['properties']['kind'] in ('sector', 'label'):
            sf.append({'type': 'Feature', 'geometry': {'type': f['geometry']['type'], 'coordinates': rnd(f['geometry']['coordinates'])},
                       'properties': {k: f['properties'].get(k) for k in ('id', 'side', 'name', 'short', 'kind')}})
    write_if_changed(os.path.join(out, 'sectors.geojson'), dump_bytes(fc(sf)))

    # ---- bounded pair set
    n = len(dates)
    pairs = set()
    for i in range(1, n):
        pairs.add((dates[i - 1], dates[i]))                 # consecutive days
        pairs.add((dates[max(0, i - 7)], dates[i]))         # trailing 7-day window (7 days apart when daily)
        pairs.add((dates[0], dates[i]))                     # first day -> each later day
    pairs = sorted(p for p in pairs if p[0] < p[1])
    default_pair = (dates[max(0, n - 8)], dates[-1]) if n > 1 else None

    cache_path = os.path.join(out, 'changes_cache.json')
    cache = load(cache_path) if os.path.exists(cache_path) else {'pairs': {}}
    keyhash = {d: snaps[d]['entry']['front_sha1'][:12] + snaps[d]['entry']['settlements_sha1'][:12] for d in dates}
    sechash = sha1_bytes(dump_bytes(sf))[:12]

    bands = {s: unary_union([x['geom'] for x in sectors if x['side'] == s]) for s in ('RU', 'UA')}
    from shapely.geometry import box
    def sector_nearest(parts_by_cat):
        res = {s: defaultdict(lambda: defaultdict(float)) for s in ('RU', 'UA')}
        for cat, g in parts_by_cat.items():
            if g.is_empty: continue
            for side in ('RU', 'UA'):
                mine = [x for x in sectors if x['side'] == side]
                for x in mine:
                    i = g.intersection(x['geom'])
                    if not i.is_empty: res[side][x['id']][cat] += km2(i)
                rest = g.difference(bands[side])
                if rest.is_empty: continue
                for q in (rest.geoms if hasattr(rest, 'geoms') else [rest]):
                    if q.geom_type != 'Polygon' or km2(q) < 0.005: continue
                    if km2(q) < 0.5:
                        cells = [q]
                    else:
                        cells = []; x0, y0, x1, y1 = q.bounds; x = x0
                        while x < x1:
                            y = y0
                            while y < y1:
                                cc = q.intersection(box(x, y, x + 250, y + 250))
                                if not cc.is_empty and cc.area > 0: cells.append(cc)
                                y += 250
                            x += 250
                    for cc in cells:
                        sid = min(mine, key=lambda x: x['geom'].distance(cc.representative_point()))['id']
                        res[side][sid][cat] += km2(cc)
        return {s: {sid: {k: round(v, 2) for k, v in dd.items()} for sid, dd in res[s].items()} for s in ('RU', 'UA')}

    def basis_zone(d, basis):
        return unary_union([G.P(shape(f['geometry'])) for f in snaps[d]['L'] if f['properties'].get('basis') == basis] or [LineString()])

    def compute(a, b):
        A = control(snaps[a]); B = control(snaps[b])
        cats = {'ru_gain': A['UA'].intersection(B['RU']), 'ua_gain': A['RU'].intersection(B['UA']),
                'grey_gain_from_ua': A['UA'].intersection(B['GREY']), 'grey_gain_from_ru': A['RU'].intersection(B['GREY']),
                'grey_to_ua': A['GREY'].intersection(B['UA']), 'grey_to_ru': A['GREY'].intersection(B['RU'])}
        def clean(g):
            g = make_valid(g)
            if g.is_empty: return Polygon()
            ps = [p for p in (g.geoms if hasattr(g, 'geoms') else [g]) if p.geom_type == 'Polygon' and km2(p) >= 0.01]
            return unary_union(ps) if ps else Polygon()
        cats = {k: clean(v) for k, v in cats.items()}
        feats = []
        for k, g in cats.items():
            if g.is_empty: continue
            for p in ([g] if g.geom_type == 'Polygon' else [p for p in g.geoms if p.geom_type == 'Polygon']):
                m = mapping(G.LL(p)); m['coordinates'] = rnd(m['coordinates'])
                feats.append({'type': 'Feature', 'geometry': m, 'properties': {'cat': k, 'km2': round(km2(p), 3)}})
        # settlements: match by id, then same name within 1.5 km (ids change when a claim replaces a list point)
        sa = {f['properties']['id']: f for f in snaps[a]['sett']['features']}
        sb = {f['properties']['id']: f for f in snaps[b]['sett']['features']}
        nm = lambda f: f['properties'].get('name_en') or f['properties'].get('name_uk')
        def dist_km(f, g_):
            (x1, y1), (x2, y2) = f['geometry']['coordinates'][:2], g_['geometry']['coordinates'][:2]
            return math.hypot((x1 - x2) * math.cos(math.radians(y1)) * 111.32, (y1 - y2) * 110.57)
        match = {}; used = set()
        for sid in sa:
            if sid in sb: match[sid] = sid; used.add(sid)
        left_a = [s for s in sa if s not in match]; left_b = [s for s in sb if s not in used]
        for sid in left_a:
            c = sorted((dist_km(sa[sid], sb[t]), t) for t in left_b if t not in used and nm(sb[t]) == nm(sa[sid]))
            if c and c[0][0] <= 1.5: match[sid] = c[0][1]; used.add(c[0][1])
        def rec(fb, fa, s0, s1):
            p = (fb or fa)['properties']; co = (fb or fa)['geometry']['coordinates']
            return dict(id=p['id'], name=p.get('name_en') or p.get('name_uk'), from_status=s0, to_status=s1, lon=round(co[0], 5), lat=round(co[1], 5),
                        confidence=p.get('confidence'), date=p.get('date'))
        ch = []
        for sid, tb in match.items():
            s0, s1 = sa[sid]['properties']['status'], sb[tb]['properties']['status']
            if s0 != s1: ch.append(rec(sb[tb], sa[sid], s0, s1))
        cov = [rec(None, sa[s], sa[s]['properties']['status'], 'not mapped') for s in left_a if s not in match]
        cov += [rec(sb[t], None, 'not mapped', sb[t]['properties']['status']) for t in left_b if t not in used]
        srt = lambda L: sorted(L, key=lambda x: (x['from_status'] or '', x['to_status'], x['name'] or ''))
        # split side-to-side change by line basis (interpolated Kakhovka join, Dnipro river)
        zi = unary_union([basis_zone(a, 'interpolated'), basis_zone(b, 'interpolated')]).buffer(1500)
        zr = unary_union([basis_zone(a, 'river'), basis_zone(b, 'river')]).buffer(1500)
        split = {}
        for cat in ('ru_gain', 'ua_gain'):
            u = cats[cat]
            if u.is_empty: split[cat] = dict(total=0, near_interpolated=0, near_river=0, elsewhere=0); continue
            ni = km2(u.intersection(zi)); nr = km2(u.difference(zi).intersection(zr))
            split[cat] = dict(total=round(km2(u), 2), near_interpolated=round(ni, 2), near_river=round(nr, 2), elsewhere=round(km2(u) - ni - nr, 2))
        sec_near = sector_nearest(cats)
        ga, gb = snaps[a]['entry']['grey_method'], snaps[b]['entry']['grey_method']
        summary = dict(start=a, end=b, totals_km2={k: round(km2(g), 2) for k, g in cats.items()},
                       sectors_ua_scheme_nearest=sec_near['UA'], sectors_ru_scheme_nearest=sec_near['RU'],
                       side_change_by_line_basis=split, settlements_changed=srt(ch), coverage_changes=srt(cov),
                       grey_method_start=ga, grey_method_end=gb, grey_method_changed=(ga != gb))
        return summary, fc(feats)

    changes = {}; computed = 0
    for a, b in pairs:
        k = f'{a}_{b}'; h = f"{keyhash[a]}|{keyhash[b]}|{sechash}|{SCRIPT_VERSION}"
        cpath = os.path.join(out, f'change_{a}_{b}.geojson')
        ent = cache['pairs'].get(k)
        if ent and ent.get('hash') == h and os.path.exists(cpath):
            changes[k] = ent['summary']; continue
        summary, geo = compute(a, b)
        write_if_changed(cpath, dump_bytes(geo))
        cache['pairs'][k] = {'hash': h, 'summary': summary}
        changes[k] = summary; computed += 1
        t = summary['totals_km2']
        log(f"change {a} -> {b}: RU side gained {t['ru_gain']}, UA side gained {t['ua_gain']}, settlements changed {len(summary['settlements_changed'])}")
    # cache keeps only the bounded pair set (cache file only; no published file is deleted)
    cache['pairs'] = {k: v for k, v in cache['pairs'].items() if k in changes}
    write_if_changed(cache_path, dump_bytes(cache))

    secmeta = [dict(id=s['id'], side=s['side'], name=s['name'], short=s['short']) for s in sectors]
    write_if_changed(os.path.join(out, 'snapshots.json'), dump_bytes(dict(updated_et=None, snapshots=manifest), indent=1))
    cj = dict(snapshots=manifest, sectors=secmeta, sector_features_total=len(sec['features']),
              default_start=default_pair[0] if default_pair else None, default_end=default_pair[1] if default_pair else None,
              pairs_kept='consecutive days, trailing 7-day window of each day, first day to each later day', changes=changes)
    # keep changes.json stable when nothing changed (drop nothing volatile)
    write_if_changed(os.path.join(out, 'changes.json'), dump_bytes(cj))
    # snapshots.json: stable content
    write_if_changed(os.path.join(out, 'snapshots.json'), dump_bytes(dict(snapshots=manifest), indent=1))
    log(f'{n} daily snapshots ({dates[0]} .. {dates[-1]}); {len(pairs)} change pairs kept, {computed} computed this run')

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', required=True, help='geospatial/war-update directory (repo checkout or publish stage)')
    ap.add_argument('--stamp', help='run time YYYY-MM-DDTHH:MM (ET); default now')
    ap.add_argument('--commit', default=None, help='source commit (default: git HEAD of the repo containing --root)')
    ap.add_argument('--no-archive', action='store_true')
    ap.add_argument('--backfill', help='JSON plan of historical snapshots to add to the archive')
    ap.add_argument('--git-repo', help='repo to read historical files from for --backfill')
    a = ap.parse_args()
    root = os.path.abspath(a.root)
    if a.backfill:
        backfill(root, a.backfill, a.git_repo)
    elif not a.no_archive:
        commit = a.commit
        if not commit:
            try: commit = subprocess.check_output(['git', '-C', root, 'rev-parse', '--short', 'HEAD'], stderr=subprocess.DEVNULL).decode().strip() + ' (HEAD before this run)'
            except Exception: commit = None
        archive_current(root, a.stamp, commit)
    build(root)

if __name__ == '__main__':
    main()
