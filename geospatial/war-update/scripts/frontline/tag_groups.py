#!/usr/bin/env python3
"""Tag the published front-line layers with "Claimed by" source groups (no geometry change).

Adds `groups` to every entry in the `sources` dict of settlements_front.geojson / settlements_pokrovsk.geojson,
and `source_groups` to every settlement and contact-line feature (union of its sources' groups, plus
russia_milblogger / ukraine_milblogger when the note says a milblogger makes the claim). A grade-D place whose
only basis is a milblogger claim relayed by ISW gets the milblogger group only (ISW is relaying, not asserting).
Vocabulary: ../source_groups.py (same as the event data).

Usage: python3 tag_groups.py ../../layers/frontline        (build_front.py also calls it at the end)
"""
import json, os, re, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import source_groups as SG

def src_groups(s):
    c = (s.get('claimant') or '') + ' | ' + (s.get('publisher') or '')
    k = s.get('kind') or ''
    if k == 'boundary_data': return ['independent']
    if k == 'official_list': return ['ukraine_official']
    if re.search(r'^ISW|Institute for the Study of War|ISW/CTP', c):
        g = ['independent']
        if re.search(r'milblogger|Russian sources \(', c, re.I): g.append('russia_milblogger')
        if re.search(r'Mashovets|DeepState', c): g.append('ukraine_milblogger')
        if re.search(r'Russian MoD', c): g.append('russia_official')
        if re.search(r'Ukrainian (General Staff|officials|military source|regiment|brigade|\d+\w* Assault)', c): g.append('ukraine_official')
        return sorted(set(g), key=SG.ORDER.index)
    if re.search(r'DeepState|AMK Mapping|Mashovets|OSINT mapper|Kordon|Ukrainian mapper', c, re.I): return ['ukraine_milblogger']

    if re.search(r'General Staff|Commander-in-Chief|Defence Forces|Joint Forces|Army Corps|Centre for Countering|Ukrainian official|Brigade spokesperson|Mechanized Brigade', c): return ['ukraine_official']
    if re.search(r'Ukrainian outlet', c): return ['independent']
    g = SG.derive([s.get('claimant') or ''])
    return g or ['independent']

MB_RU = re.compile(r'Russian milblogger|Russian sources? claim|milbloggers? claim', re.I)
MB_UA = re.compile(r'DeepState|AMK Mapping|Mashovets', re.I)

def feat_groups(p, sources):
    g = []
    keys = p.get('sources') or []
    if p.get('basis') != 'official_list' and len(keys) > 1: keys = [k for k in keys if k != 'L1']   # L1 is the base layer the claim overrides
    for k in keys:
        src = sources.get(k.get('id'), k) if isinstance(k, dict) else sources.get(k, {})
        for x in (src.get('groups') or src_groups(src) if src else []):
            if x not in g: g.append(x)
    note = p.get('note') or ''
    if MB_RU.search(note) and 'russia_milblogger' not in g: g.append('russia_milblogger')
    if MB_UA.search(note) and 'ukraine_milblogger' not in g: g.append('ukraine_milblogger')
    if p.get('confidence') == 'D' and re.match(r'\s*A Russian milblogger claims', note) and set(g) <= {'independent', 'russia_milblogger', 'ukraine_official'}:
        g = ['russia_milblogger']
    return sorted(g, key=SG.ORDER.index)

def main(d):
    latest = json.load(open(os.path.join(d, 'front_latest.json')))
    allsrc = {}
    for fn in ('settlements_front.geojson', 'settlements_pokrovsk.geojson'):
        p = os.path.join(d, fn)
        if not os.path.exists(p): continue
        fc = json.load(open(p, encoding='utf-8'))
        for k, s in (fc.get('sources') or {}).items(): s['groups'] = src_groups(s); allsrc[k] = s
        for f in fc['features']:
            if f['properties'].get('sources'): f['properties']['source_groups'] = feat_groups(f['properties'], fc['sources'])
        json.dump(fc, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        print('tagged', fn, len(fc['features']))
    p = os.path.join(d, latest['line'])
    fc = json.load(open(p, encoding='utf-8'))
    for f in fc['features']:
        if f['properties'].get('sources'): f['properties']['source_groups'] = feat_groups(f['properties'], allsrc)
    json.dump(fc, open(p, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('tagged', latest['line'])

if __name__ == '__main__': main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '../../layers/frontline'))
