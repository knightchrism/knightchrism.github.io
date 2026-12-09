"""Geocode the official-list settlements to OSM place nodes (name + oblast; ties broken by hromada)."""
import json, re, sys, collections, math
import shapely
from shapely.geometry import shape, Point
from shapely.strtree import STRtree
import os
C = os.environ.get('FRONT_CACHE', '/workspace/war_update_globe/front2_work/cache').rstrip('/') + '/'
gaz = json.load(open(C + 'gaz.json')); tot = json.load(open(C + 'tot.json'))
txt = open(C + 'tot.txt', encoding='utf-8').read()
ob = json.load(open(os.environ.get('BOUNDARY_CACHE', '/workspace/war_update_globe/borders2_work/cache') + '/gb_UKR.geojson'))
OBMAP = {'Dnipropetrovsk Oblast': 'Dnipropetrovska', 'Donetsk Oblast': 'Donetska', 'Zaporizhia Oblast': 'Zaporizka', 'Kherson Oblast': 'Khersonska',
         'Kharkiv Oblast': 'Kharkivska', 'Sumy Oblast': 'Sumska', 'Luhansk Oblast': 'Luhanska', 'Mykolaiv Oblast': 'Mykolaivska', 'Chernihiv Oblast': 'Chernihivska'}
polys = [(OBMAP[f['properties']['shapeName']], shape(f['geometry'])) for f in ob['features'] if f['properties']['shapeName'] in OBMAP]
tree = STRtree([p for _, p in polys])
def oblast(lon, lat):
    pt = Point(lon, lat)
    for i in tree.query(pt):
        if polys[i][1].contains(pt): return polys[i][0]
FIRST = {'є': 'ye', 'ї': 'yi', 'й': 'y', 'ю': 'yu', 'я': 'ya'}
MID = {'а':'a','б':'b','в':'v','г':'h','ґ':'g','д':'d','е':'e','є':'ie','ж':'zh','з':'z','и':'y','і':'i','ї':'i','й':'i','к':'k','л':'l','м':'m','н':'n','о':'o','п':'p','р':'r','с':'s','т':'t','у':'u','ф':'f','х':'kh','ц':'ts','ч':'ch','ш':'sh','щ':'shch','ь':'','ю':'iu','я':'ia',"'":'','’':'','ʼ':''}
def kmu(s):
    out = []; s = s.lower().replace('зг', 'zgh')
    for i, ch in enumerate(s):
        start = i == 0 or not s[i - 1].isalpha() and s[i - 1] not in "'’ʼ"
        out.append(FIRST[ch] if start and ch in FIRST else MID.get(ch, ch))
    return ''.join(out)
def norm(s): return re.sub(r'[^a-z]+', ' ', s.lower().replace("'", '').replace('’', '')).strip()
idx = collections.defaultdict(list)
for g in gaz:
    o = oblast(g['lon'], g['lat'])
    if not o: continue
    g['obl'] = o
    keys = {norm(kmu(g['uk']))} if g.get('uk') else set()
    if g.get('en'): keys.add(norm(g['en']))
    for k in keys: idx[(o, k)].append(g)
# hromada for each code from the text
hrom = {}
for blk in re.split(r'\n\s*\n', txt):
    m = re.search(r'UA\d{17}', blk)
    if m:
        h = re.search(r'([A-Z][A-Za-z\-\' ]+?)\s+(urban|rural|settlement)\b', blk)
        hrom[m.group(0)] = h.group(1).strip() if h else None
done, amb = {}, []
for r in tot:
    if r['obl'] not in OBMAP.values() or r['st'] not in ('occupied', 'active', 'possible'): continue
    c = idx.get((r['obl'], norm(r['base'])), [])
    r['hromada'] = hrom.get(r['code'])
    if len(c) == 1: done[r['code']] = (r, c[0])
    elif c: amb.append((r, c))
cent = collections.defaultdict(list)
for r, g in done.values(): cent[(r['obl'], r['hromada'])].append((g['lon'], g['lat']))
for r, c in amb:
    hc = cent.get((r['obl'], r['hromada']))
    if not hc:
        hn = idx.get((r['obl'], norm(r['hromada'] or '')), [])
        hc = [(h['lon'], h['lat']) for h in hn] if len(hn) == 1 else None
    if not hc: continue
    x = sum(p[0] for p in hc) / len(hc); y = sum(p[1] for p in hc) / len(hc)
    best = min(c, key=lambda g: (g['lon'] - x) ** 2 + (g['lat'] - y) ** 2)
    if math.hypot((best['lon'] - x) * 70, (best['lat'] - y) * 111) < 30: done[r['code']] = (r, best)
out = [dict(r, lon=g['lon'], lat=g['lat'], osm=g['id'], uk=g['uk'], en=g.get('en') or r['base']) for r, g in done.values()]
json.dump(out, open(C + 'tot_geo.json', 'w'), ensure_ascii=False)
tot_n = sum(1 for r in tot if r['obl'] in OBMAP.values() and r['st'] in ('occupied', 'active', 'possible'))
print('geocoded', len(out), 'of', tot_n, collections.Counter(r['st'] for r in out))
