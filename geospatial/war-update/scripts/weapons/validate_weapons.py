#!/usr/bin/env python3
"""Validate weapons/weapons.json (Daily War Update weapons library).
Usage: python3 scripts/weapons/validate_weapons.py [path/to/weapons.json]
Exit code 1 on any error. Checks: required fields, ids, categories, claimant groups,
every spec value has a source URL/date/claimant, image licences in the allowlist and
images self-hosted and present on disk, alias collisions between entries."""
import json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
WU = os.path.abspath(os.path.join(HERE, '..', '..'))
CATEGORIES = {'drone', 'cruise missile', 'ballistic missile', 'glide bomb', 'air defense', 'artillery/rocket', 'aircraft', 'naval drone', 'EW', 'loitering munition', 'other'}
GROUPS = {'ukraine_official', 'ukraine_milblogger', 'russia_official', 'russia_milblogger', 'israel_official', 'iran_official', 'houthi_official', 'armed_group', 'western_official', 'other_official', 'independent'}
SIDES = {'russia', 'ukraine', 'iran', 'houthis', 'israel', 'us_nato', 'hezbollah', 'other'}
THEATERS = {'ukraine', 'middle_east', 'europe'}
CONF = {'high', 'medium', 'low'}
SPEC_KEYS = {'range', 'payload', 'speed', 'altitude', 'guidance', 'length', 'wingspan', 'weight', 'launch_platform', 'unit_cost'}
LICENSE_OK = re.compile(r'^(Public domain|PD.*|CC0|CC BY( |-)?\d\.\d( [a-z]{2})?|CC BY-SA( |-)?\d\.\d( [a-z]{2})?)$', re.I)
REQ = ['id', 'name', 'aliases', 'family', 'category', 'users', 'origin', 'first_combat_use', 'theaters', 'specs', 'countermeasures', 'summary', 'images', 'last_updated']
SPEC_REQ = ['value', 'unit', 'claimant_group', 'claimant', 'source_name', 'url', 'date', 'confidence']
DATE = re.compile(r'^\d{4}-\d{2}-\d{2}$')

def validate(doc, root=WU):
    errs, warns = [], []
    ents = doc.get('entries')
    if not isinstance(ents, list) or not ents: return ['no entries'], warns
    ids, alias_owner = set(), {}
    for e in ents:
        eid = e.get('id', '?')
        for k in REQ:
            if k not in e: errs.append(f'{eid}: missing field {k}')
        if not re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+)*', str(eid)): errs.append(f'{eid}: bad id (lowercase-hyphen only)')
        if eid in ids: errs.append(f'{eid}: duplicate id')
        ids.add(eid)
        if e.get('category') not in CATEGORIES: errs.append(f'{eid}: unknown category {e.get("category")}')
        for u in e.get('users', []):
            if u.get('side') not in SIDES: errs.append(f'{eid}: unknown user side {u.get("side")}')
        for t in e.get('theaters', []):
            if t not in THEATERS: errs.append(f'{eid}: unknown theater {t}')
        if not e.get('summary') or len(e['summary']) < 40: errs.append(f'{eid}: summary too short')
        if not DATE.match(str(e.get('last_updated', ''))): errs.append(f'{eid}: last_updated not YYYY-MM-DD')
        al = list(e.get('aliases', [])) + list(e.get('aliases_case_sensitive', []))
        if not al: errs.append(f'{eid}: no aliases')
        for a in al:
            k = a.lower()
            if len(a) < 3: errs.append(f'{eid}: alias too short "{a}"')
            if k in alias_owner and alias_owner[k] != eid: errs.append(f'{eid}: alias "{a}" also used by {alias_owner[k]}')
            alias_owner[k] = eid
        specs = e.get('specs', {})
        if not specs: warns.append(f'{eid}: no specs')
        for key, claims in specs.items():
            if key not in SPEC_KEYS: errs.append(f'{eid}: unknown spec key {key}')
            if not isinstance(claims, list) or not claims: errs.append(f'{eid}.{key}: must be a non-empty list of claims'); continue
            for i, c in enumerate(claims):
                for f in SPEC_REQ:
                    if f not in c or (c[f] in (None, '') and f != 'unit'): errs.append(f'{eid}.{key}[{i}]: missing {f}')
                if not str(c.get('url', '')).startswith(('http://', 'https://')): errs.append(f'{eid}.{key}[{i}]: spec has no source URL')
                if c.get('claimant_group') not in GROUPS: errs.append(f'{eid}.{key}[{i}]: unknown claimant_group {c.get("claimant_group")}')
                if c.get('confidence') not in CONF: errs.append(f'{eid}.{key}[{i}]: confidence must be high/medium/low')
                if c.get('date') and not DATE.match(str(c['date'])): errs.append(f'{eid}.{key}[{i}]: date not YYYY-MM-DD')
        for i, im in enumerate(e.get('images', [])):
            for f in ('src', 'thumb', 'license', 'credit', 'source_url'):
                if not im.get(f): errs.append(f'{eid}.images[{i}]: missing {f}')
            if not LICENSE_OK.match(str(im.get('license', ''))): errs.append(f'{eid}.images[{i}]: licence "{im.get("license")}" not in allowlist')
            for f in ('src', 'thumb'):
                s = str(im.get(f, ''))
                if '://' in s or s.startswith('//'): errs.append(f'{eid}.images[{i}].{f}: must be self-hosted (relative path)')
                elif s and not os.path.exists(os.path.join(root, 'weapons', s)): errs.append(f'{eid}.images[{i}].{f}: file missing weapons/{s}')
            if not str(im.get('source_url', '')).startswith('https://'): errs.append(f'{eid}.images[{i}]: source_url must be the file page URL')
        for u in e.get('notable_uses', []):
            if not u.get('event_id') and not u.get('url'): errs.append(f'{eid}: notable use needs event_id or url')
    return errs, warns

if __name__ == '__main__':
    p = sys.argv[1] if len(sys.argv) > 1 else os.path.join(WU, 'weapons', 'weapons.json')
    doc = json.load(open(p))
    errs, warns = validate(doc, os.path.dirname(os.path.dirname(os.path.abspath(p))))
    for w in warns: print('WARN', w)
    for x in errs: print('ERROR', x)
    print(f'{len(doc.get("entries", []))} entries, {len(errs)} errors, {len(warns)} warnings')
    sys.exit(1 if errs else 0)
