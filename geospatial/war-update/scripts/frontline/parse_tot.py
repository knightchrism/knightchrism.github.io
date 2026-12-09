"""Parse the Ukrainian government's official List of territories (hostilities / temporarily occupied), Order No. 376 as amended
(edition with Order No. 2291 of 24.10.2026, in force 13.11.2026), English PDF -> per-settlement current status.
Text table only (an official document); no map geometry."""
import re, json, sys, collections
txt = open(sys.argv[1], encoding='utf-8').read()
CODE = re.compile(r'UA\d{17}'); DATE = re.compile(r'\d\d\.\d\d\.\d{4}')
OBL = ('Dnipropetrovska','Donetska','Zaporizka','Khersonska','Kharkivska','Sumska','Luhanska','Mykolaivska','Chernihivska')
recs = []
L = txt.split('\n')
codes = [i for i, l in enumerate(L) if CODE.search(l)]
for n, i in enumerate(codes):
    cl = L[i]; code = CODE.search(cl).group(0)
    lo = codes[n - 1] + 1 if n else max(0, i - 4); hi = codes[n + 1] if n + 1 < len(codes) else i + 4
    lo = max(lo, i - 4); hi = min(hi, i + 4)
    ctx = ' '.join(' '.join(L[lo:hi]).split()).lower()
    # status text sits in column 6, right of the code; read only that column of the nearby lines
    c0 = cl.index(code) + len(code)
    col6 = ' '.join(l[c0:c0 + 30] for l in L[lo:hi] if len(l) > c0).lower()
    own = cl[c0:c0 + 34].lower()
    prev = ' '.join(L[k][c0:c0 + 34] for k in (i - 1, i - 2) if k > (codes[n - 1] if n else -1) and len(L[k]) > c0).lower()
    st = 'occupied' if 'occupied' in own else 'active' if 'active' in prev else 'possible' if 'possible' in prev else None
    left = cl[:cl.index(code)]
    fields = [f for f in re.split(r'\s{2,}', left.strip()) if f]
    obl = next((f for f in fields if f in OBL), None)
    if not obl:
        for k in range(i - 1, max(0, i - 6), -1):
            o = next((f for f in OBL if L[k].strip().startswith(f)), None)
            if o: obl = o; break
    name = fields[-1] if fields else ''
    dates = DATE.findall(cl[c0:])
    recs.append(dict(code=code, obl=obl, name=name.strip(), st=st, start=dates[0] if dates else None, end=dates[1] if len(dates) > 1 else None))
cur = {}
for r in recs:
    if r['end']: continue
    k = r['code']
    if k not in cur or (r['st'] == 'occupied'): cur[k] = r
out = list(cur.values())
for r in out:
    r['kind'] = (re.search(r'\b(city|town|village|settlement|rural settlement)\b$', r['name']) or [None])[0] if re.search(r'\b(city|town|village|settlement)\b$', r['name']) else None
    r['base'] = re.sub(r'(\s+(city|town|village|rural|settlement))+$', '', r['name']).strip()
json.dump(out, open(sys.argv[2], 'w'), ensure_ascii=False)
c = collections.Counter((r['obl'], r['st']) for r in out); print(len(recs), len(out)); [print(k, v) for k, v in sorted(c.items(), key=str)]
