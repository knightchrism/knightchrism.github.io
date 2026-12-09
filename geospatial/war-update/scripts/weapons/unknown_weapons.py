#!/usr/bin/env python3
"""Flag weapon-like names in a day's events/briefs that no library alias matches.
Usage: python3 scripts/weapons/unknown_weapons.py data/2026-12-09.json [more.json ...]
Prints candidates with event ids. A hint list for the routine, not an authority."""
import json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__)); WU = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
from build_weapons import alias_regex
lib = json.load(open(os.path.join(WU, 'weapons', 'weapons.json')))['entries']
rx, look, pairs = alias_regex(lib)
known = {a.lower() for a, _, _ in pairs}
PAT = re.compile(r"\b(?:[A-Z][A-Za-z]{0,6}-\d{1,4}[A-Za-z0-9-]*|[A-Z]{2,6}-?\d{0,3}[A-Z]?|[A-Z][a-z]{3,}(?:-\d+)?)(?=\s+(?:missiles?|drones?|UAVs?|bombs?|systems?|rockets?|interceptors?|launchers?|jets?|helicopters?|boats?)\b)|\b[A-Z]\d{3,5}\b|\b(?:Kh|S|Su|MiG|Tu|Ka|Mi|F|KN|FP|R|BM|TOS|T)-\d{1,4}[A-Za-z0-9-]*")
STOP = {'Russian', 'Ukrainian', 'Iranian', 'Israeli', 'Houthi', 'Saudi', 'American', 'Western', 'Several', 'These', 'Those', 'Three', 'Two', 'Four', 'Five', 'Ballistic', 'Cruise', 'Attack', 'Strike', 'Combat', 'Enemy', 'Other', 'Several', 'Hezbollah', 'Hamas', 'Iran', 'Israel', 'Russia', 'Ukraine', 'NATO', 'Lebanese', 'Syrian', 'Turkish', 'Polish', 'German', 'British', 'French', 'Chinese'}
hits = {}
for f in sys.argv[1:]:
    d = json.load(open(f))
    items = [(e['id'], (e.get('summary') or '')) for e in d.get('events', [])] + [('brief:' + k, (b.get('headline') or '') + ' ' + ' '.join(b.get('text') or [])) for k, b in (d.get('briefs') or {}).items()]
    for iid, txt in items:
        for m in PAT.finditer(txt):
            n = m.group(0).rstrip('-')
            if n in STOP or n.lower() in known or len(n) < 3: continue
            if any(n.lower() in k or k in n.lower() for k in known if len(k) > 3): continue
            hits.setdefault(n, []).append(iid)
if not hits: print('No unknown weapon-like names found.')
for n, ids in sorted(hits.items(), key=lambda x: -len(x[1])):
    print(f'{n}: {len(ids)} mention(s) -> {", ".join(sorted(set(ids))[:8])}')
