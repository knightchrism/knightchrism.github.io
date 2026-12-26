#!/usr/bin/env python3
"""Build the Weapons & Capabilities library for the Daily War Update globe.
Reads  weapons/weapons.json + data/2026-*.json (events and briefs)
Writes weapons/aliases.json        compact alias index for client-side auto-linking (js/weapons-link.js)
       weapons/mentions.json       which events/briefs mention which weapon (for "seen in reports")
       weapons/index.html          filterable card grid (Jekyll page, layout null)
       weapons/<id>/index.html     one static brief per entry (Jekyll page with OG meta)
       weapons/img/icon-*.svg      category icons for entries with no openly licensed photo
Usage: python3 scripts/weapons/build_weapons.py   (run from anywhere; validates first)"""
import glob, html, json, os, re, sys
import hashlib as _hl
def asset_v(name):
    fp = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'weapons', name)
    return _hl.sha256(open(fp, 'rb').read()).hexdigest()[:10]
HERE = os.path.dirname(os.path.abspath(__file__))
WU = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
from validate_weapons import validate
WDIR = os.path.join(WU, 'weapons')
BASE = '/geospatial/war-update/weapons/'
esc = lambda s: html.escape(str(s if s is not None else ''), quote=True)

GROUP = {  # mirror of js/sourcegroups.js
 'ukraine_official': 'Ukraine (official)', 'ukraine_milblogger': 'Ukrainian milbloggers / OSINT', 'russia_official': 'Russia (official)',
 'russia_milblogger': 'Russian milbloggers', 'israel_official': 'Israel (official)', 'iran_official': 'Iran (official)',
 'houthi_official': 'Houthis (Ansar Allah)', 'armed_group': 'Hezbollah / Hamas / other armed groups', 'western_official': 'US / NATO / Europe (official)',
 'other_official': 'Other governments', 'independent': 'Independent media & analysts'}
SHORT = {'ukraine_official': 'UA official', 'ukraine_milblogger': 'UA milblogger', 'russia_official': 'RU official', 'russia_milblogger': 'RU milblogger',
 'israel_official': 'Israel', 'iran_official': 'Iran', 'houthi_official': 'Houthis', 'armed_group': 'Armed group', 'western_official': 'US/NATO/EU',
 'other_official': 'Other govt', 'independent': 'Independent'}
SPEC_ORDER = [('range', 'Range'), ('payload', 'Payload / warhead'), ('speed', 'Speed'), ('altitude', 'Altitude'), ('guidance', 'Guidance / navigation'),
              ('length', 'Length'), ('wingspan', 'Wingspan'), ('weight', 'Weight'), ('launch_platform', 'Launch platform'), ('unit_cost', 'Unit cost')]
CAT_LABEL = {'drone': 'Drone', 'cruise missile': 'Cruise missile', 'ballistic missile': 'Ballistic missile', 'glide bomb': 'Glide bomb', 'air defense': 'Air defence',
             'artillery/rocket': 'Artillery / rocket', 'aircraft': 'Aircraft', 'naval drone': 'Naval drone', 'EW': 'Electronic warfare', 'loitering munition': 'Loitering munition', 'other': 'Other'}
THEATER_LABEL = {'ukraine': 'Ukraine', 'middle_east': 'Middle East', 'europe': 'Europe / NATO'}
CONF_LABEL = {'high': 'high', 'medium': 'medium', 'low': 'low'}

def slugcat(c): return re.sub(r'[^a-z]+', '-', c.lower()).strip('-')

# ---------- category icons (drawn here; used when no openly licensed photo exists)
ICON_PATHS = {
 'drone': '<path d="M20 60 L60 40 L100 60 L60 66 Z" /><path d="M56 40 L60 22 L64 40" /><rect x="57" y="60" width="6" height="10"/>',
 'cruise-missile': '<path d="M14 58 h78 l14 2 -14 2 h-78 z"/><path d="M40 58 l-8 -14 h8 l12 14z"/><path d="M40 62 l-8 14 h8 l12 -14z"/><path d="M16 58 l-6 -8 h6 l6 8z"/>',
 'ballistic-missile': '<path d="M60 12 c8 10 10 22 10 34 v40 h-20 v-40 c0 -12 2 -24 10 -34z"/><path d="M50 74 l-10 18 h10z"/><path d="M70 74 l10 18 h-10z"/>',
 'glide-bomb': '<ellipse cx="62" cy="60" rx="34" ry="9"/><path d="M40 60 L22 46 h8 L52 60z"/><path d="M40 60 L22 74 h8 L52 60z"/><path d="M50 52 l26 -18 4 3 -20 17z"/>',
 'air-defense': '<rect x="22" y="76" width="76" height="10" rx="2"/><path d="M34 76 l40 -40 6 6 -40 40z"/><path d="M44 76 l40 -40 6 6 -40 40z"/>',
 'artillery-rocket': '<rect x="18" y="74" width="84" height="10" rx="2"/><path d="M30 74 l46 -30 6 9 -46 30z"/>',
 'aircraft': '<path d="M60 14 l6 26 34 18 v6 l-34 -8 -2 26 10 8 v5 l-14 -4 -14 4 v-5 l10 -8 -2 -26 -34 8 v-6 l34 -18z"/>',
 'naval-drone': '<path d="M16 64 h80 l10 -8 v8 l-8 10 h-78 z"/><rect x="56" y="50" width="16" height="8" rx="2"/><path d="M8 84 q12 -6 24 0 t24 0 t24 0 t24 0"/>',
 'other': '<circle cx="60" cy="60" r="26"/>'}
def write_icons():
    for k, p in ICON_PATHS.items():
        svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" role="img" aria-label="' + k.replace('-', ' ') + ' icon">'
               '<rect width="120" height="120" fill="#0b1f3a"/><g fill="#c9a227" stroke="#c9a227" stroke-width="1.5" stroke-linejoin="round">' + p + '</g></svg>\n')
        open(os.path.join(WDIR, 'img', 'icon-' + k + '.svg'), 'w').write(svg)
def icon_for(cat):
    k = slugcat(cat)
    return 'icon-' + (k if k in ICON_PATHS else 'other') + '.svg'

# ---------- mentions scan (same matching rule as js/weapons-link.js)
def alias_regex(entries):
    pairs = []
    for e in entries:
        for a in e['aliases']: pairs.append((a, e['id'], False))
        for a in e.get('aliases_case_sensitive', []): pairs.append((a, e['id'], True))
    pairs.sort(key=lambda p: -len(p[0]))
    rx = re.compile(r'(?<![\w-])(' + '|'.join(re.escape(a) for a, _, _ in pairs) + r')(?![\w])', re.I)
    look = {}
    for a, i, cs in pairs: look.setdefault(a.lower(), []).append((a, i, cs))
    return rx, look, pairs
def find_ids(text, rx, look):
    out = []
    for m in rx.finditer(text or ''):
        s = m.group(1)
        tok_start = text.rfind(' ', 0, m.start()) + 1
        tok = text[tok_start: text.find(' ', m.end()) if text.find(' ', m.end()) > 0 else len(text)]
        if '://' in tok or 'www.' in tok: continue
        for a, i, cs in look.get(s.lower(), []):
            if cs and s != a: continue
            if i not in out: out.append(i)
            break
    return out

def scan(entries):
    rx, look, pairs = alias_regex(entries)
    M = {e['id']: {'events': [], 'briefs': []} for e in entries}
    for f in sorted(glob.glob(os.path.join(WU, 'data', '20??-??-??.json'))):
        d = json.load(open(f)); date = d.get('date') or os.path.basename(f)[:10]
        for th, b in (d.get('briefs') or {}).items():
            txt = (b.get('headline') or '') + ' ' + ' '.join(b.get('text') or [])
            for i in find_ids(txt, rx, look): M[i]['briefs'].append({'date': date, 'theater': th, 'headline': b.get('headline', '')})
        for ev in d.get('events', []):
            for i in find_ids((ev.get('summary') or '') + ' ' + (ev.get('place') or ''), rx, look):
                M[i]['events'].append({'event_id': ev['id'], 'date': ev.get('date', date), 'theater': ev.get('theater'), 'place': ev.get('place', ''),
                                      'summary': ev.get('summary', ''), 'source_groups': ev.get('source_groups', []), 'source_name': ev.get('source_name', ''), 'source_url': ev.get('source_url', '')})
    return M, pairs

# ---------- page chrome from methodology.html
def chrome():
    t = open(os.path.join(WU, 'methodology.html')).read()
    head_end = t.index('<body>') + len('<body>')
    header = t[head_end: t.index('<main id="main">')]
    footer = t[t.index('<footer'): t.index('</footer>') + len('</footer>')]
    return header, footer

def head(title, desc, canon_path, image, extra_css=''):
    fm = '---\nlayout: null\npermalink: %s\ntitle: "%s"\ndescription: "%s"\nimage: %s\n---\n' % (canon_path, title.replace('"', "'"), desc.replace('"', "'"), image)
    return fm + ('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n'
      '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\' https://stats.geoknightgis.com; style-src \'self\'; img-src \'self\' data:; base-uri \'self\'; form-action \'self\'; connect-src \'self\' https://stats.geoknightgis.com">\n'
      '<meta name="theme-color" content="#0b1f3a">\n{% include head-meta.html %}\n<meta property="og:type" content="article">\n<meta property="og:site_name" content="GeoKnight GIS">\n<meta name="twitter:site" content="@GeoKnightGIS">\n'
      '<link rel="stylesheet" href="/styles.css?v=20261226seal">\n<link rel="stylesheet" href="/assets/css/brief.css?v=20261204brief">\n<link rel="stylesheet" href="' + BASE + 'weapons.css?v=' + asset_v('weapons.css') + '">\n' + extra_css +
      '<script defer src="https://stats.geoknightgis.com/script.js" data-website-id="7f06cda6-da84-4d54-90c3-11f413e53f8d"></script>\n</head>\n<body>')

def tail(footer, scripts=''):
    return (footer + '\n<script src="/assets/js/year.js" defer></script>\n<script src="/assets/js/nav.js?v=20261208cat" defer></script>\n' + scripts + '</body>\n</html>\n')

def sgtag(g): return '<span class="sgtag sg-' + esc(g) + '" title="Claimed by: ' + esc(GROUP.get(g, g)) + '">' + esc(SHORT.get(g, g)) + '</span>'
def side_tags(users): return ''.join('<span class="side side-' + esc(u['side']) + '">' + esc(u['label']) + '</span>' for u in users)
def fmt_val(c): return esc(c['value']) + ((' ' + esc(c['unit'])) if c.get('unit') else '')
def key_chips(e):
    out = []
    for k, lab in (('range', 'Range'), ('payload', 'Payload'), ('speed', 'Speed')):
        cl = e['specs'].get(k)
        if cl:
            c = cl[0]; v = fmt_val(c)
            if len(c['value']) > 34: continue
            out.append('<li><b>' + lab + '</b> ' + v + (' <i>+%d more</i>' % (len(cl) - 1) if len(cl) > 1 else '') + '</li>')
        if len(out) == 2: break
    return '<ul class="kchips">' + ''.join(out) + '</ul>' if out else ''
def img_block(e, big):
    if e['images']:
        im = e['images'][0]
        src = BASE + (im['src'] if big else im['thumb'])
        return src, im
    return BASE + 'img/' + icon_for(e['category']), None
def credit_line(im):
    lic = esc(im['license']); 
    if im.get('license_url'): lic = '<a href="' + esc(im['license_url']) + '" rel="license noopener" target="_blank">' + lic + '</a>'
    return ('Photo: ' + esc(im['credit'] or 'unknown') + ' &middot; ' + lic + ' &middot; via <a href="' + esc(im['source_url']) + '" target="_blank" rel="noopener">' + esc(im.get('host', 'source')) + '</a>')

def card_html(e, n):
    src, im = img_block(e, False)
    cats = slugcat(e['category'])
    sides = ' '.join(u['side'] for u in e['users']); ths = ' '.join(e['theaters'])
    search = ' '.join([e['name'], e['family']] + e['aliases'] + e.get('aliases_case_sensitive', [])).lower()
    alt = ('Photo of ' + e['name']) if im else (CAT_LABEL.get(e['category'], e['category']) + ' icon (no openly licensed photo found)')
    return ('<article class="wcard" data-cat="' + esc(cats) + '" data-sides="' + esc(sides) + '" data-theaters="' + esc(ths) + '" data-search="' + esc(search) + '" data-n="' + str(n) + '">'
      '<a class="wthumb' + ('' if im else ' noimg') + '" href="' + BASE + esc(e['id']) + '/" tabindex="-1" aria-hidden="true"><img src="' + esc(src) + '" alt="' + esc(alt) + '" loading="lazy" width="480" height="300"></a>'
      '<div class="wpad"><p class="wcat">' + esc(CAT_LABEL.get(e['category'], e['category'])) + ' &middot; ' + esc(e['family']) + '</p>'
      '<h3><a href="' + BASE + esc(e['id']) + '/">' + esc(e['name']) + '</a></h3>'
      '<p class="sides">' + side_tags(e['users']) + '</p>' + key_chips(e) +
      '<p class="seen">' + ('Seen in reports: <b>%d</b>' % n if n else 'Not yet seen in our reports') + (' &middot; <span class="nophoto">no openly licensed photo found</span>' if not im else '') + '</p></div></article>')

def spec_rows(e):
    rows = []
    for k, lab in SPEC_ORDER:
        cl = e['specs'].get(k)
        if not cl: continue
        vals = {re.sub(r'\W+', '', c['value'].lower()) for c in cl}; groups = {c['claimant_group'] for c in cl}
        differs = len(cl) > 1 and len(vals) > 1
        cells = ''.join('<div class="claim conf-' + esc(c['confidence']) + '"><div class="cv">' + fmt_val(c) + '</div>'
                '<div class="cm">' + sgtag(c['claimant_group']) + ' ' + esc(c['claimant']) + '</div>'
                + ('<div class="cn">' + esc(c['note']) + '</div>' if c.get('note') else '') +
                '<div class="cs"><a href="' + esc(c['url']) + '" target="_blank" rel="noopener noreferrer">' + esc(c['source_name']) + '</a> &middot; ' + esc(c['date']) + ' &middot; ' + esc(CONF_LABEL.get(c['confidence'])) + ' confidence</div></div>' for c in cl)
        rows.append('<tr' + (' class="differs"' if differs else '') + '><th scope="row">' + esc(lab) + (' <span class="dflag">sources differ</span>' if differs else '') + '</th><td><div class="claims">' + cells + '</div></td></tr>')
    return rows

def detail_html(e, M, header, footer, by_id):
    src, im = img_block(e, True)
    m = M[e['id']]; evs = sorted(m['events'], key=lambda x: (x['date'], x['event_id']), reverse=True)
    title = e['name'] + ' – Weapons & Capabilities | Daily War Update | GeoKnight GIS'
    desc = (e['summary'][:150].rsplit(' ', 1)[0] + '…') if len(e['summary']) > 155 else e['summary']
    ogimg = (BASE + e['images'][0]['src']) if e['images'] else '/geospatial/war-update/og/war-globe-og.png'
    h = head(title, desc, BASE + e['id'] + '/', ogimg)
    h += '\n<a class="skip" href="#main">Skip to content</a>' + header + '<main id="main" class="wpage">'
    h += ('<section class="band pagehead wdhead"><div class="wrap"><p class="eyebrow"><span><a href="' + BASE + '">Weapons &amp; Capabilities</a> &middot; ' + esc(CAT_LABEL.get(e['category'], e['category'])) + '</span></p>'
          '<h1>' + esc(e['name']) + '</h1><p class="sides">' + side_tags(e['users']) + '</p>'
          '<p class="lead">' + esc(e['summary']) + '</p>'
          '<p class="small muted">Every value on this page is a <b>reported claim</b>, shown with who makes it and where it comes from. Where sources disagree, the values are shown side by side. Last updated ' + esc(e['last_updated']) + '.</p></div></section>')
    h += '<section class="band"><div class="wrap wgrid">'
    # left column: figure + quick facts
    h += '<aside class="wside"><figure class="wfig' + ('' if im else ' noimg') + '"><img src="' + esc(src) + '" alt="' + esc(('Photo: ' + (im['caption'] or e['name'])) if im else (CAT_LABEL.get(e['category'], '') + ' icon')) + '"' + (' width="%d" height="%d"' % (im['width'], im['height']) if im else ' width="480" height="480"') + '>'
    h += '<figcaption>' + (esc(im['caption'][:180]) + '<br><span class="credit">' + credit_line(im) + '</span>' if im else 'No openly licensed photo found. Icon drawn by GeoKnight GIS.') + '</figcaption></figure>'
    h += ('<dl class="facts"><dt>Family</dt><dd>' + esc(e['family']) + '</dd><dt>Category</dt><dd>' + esc(CAT_LABEL.get(e['category'], e['category'])) + '</dd>'
          '<dt>Origin / maker</dt><dd>' + esc(e['origin']) + '</dd><dt>First combat use</dt><dd>' + esc(e['first_combat_use']) + '</dd>'
          '<dt>Theaters on the globe</dt><dd>' + esc(', '.join(THEATER_LABEL.get(t, t) for t in e['theaters'])) + '</dd>'
          '<dt>Also called</dt><dd>' + esc(', '.join((e['aliases'] + e.get('aliases_case_sensitive', []))[:14])) + '</dd>'
          '<dt>Seen in reports</dt><dd>' + str(len(evs) + len(m['briefs'])) + ' (' + str(len(evs)) + ' events, ' + str(len(m['briefs'])) + ' daily briefs)</dd></dl>')
    h += '<p><a class="btn btn-sm" href="/geospatial/war-update/">Open the globe →</a></p></aside>'
    h += '<div class="wmain prose">'
    rows = spec_rows(e)
    h += '<h2 id="specs">Reported specifications</h2>'
    if rows: h += '<div class="tblwrap"><table class="wspec"><tbody>' + ''.join(rows) + '</tbody></table></div>'
    else: h += '<p class="quiet">No sourced figures recorded yet.</p>'
    h += '<p class="small muted">Confidence is our grade of the claim, not of the weapon: <b>high</b> = official or manufacturer fact sheets on basic, checkable facts; <b>medium</b> = analyst estimates or official figures that are plausible but unverified; <b>low</b> = performance claims by a party with an interest in them (for example, an adversary-proof or hypersonic claim) that independent sources dispute or cannot check.</p>'
    if e['variants']:
        h += '<h2 id="variants">Variants and related</h2><ul>' + ''.join('<li><b>' + esc(v['name']) + '</b>' + (' &mdash; ' + esc(v['note']) if v.get('note') else '') + '</li>' for v in e['variants']) + '</ul>'
    sib = [x for x in by_id.values() if x['family'] == e['family'] and x['id'] != e['id']]
    if sib: h += '<p class="small">Same family: ' + ', '.join('<a href="' + BASE + esc(x['id']) + '/">' + esc(x['name']) + '</a>' for x in sib) + '</p>'
    h += '<h2 id="uses">Recent uses on the globe</h2>'
    if evs:
        h += '<p class="small muted">Events on the Daily War Update globe whose summary mentions this weapon (matched by name, December 2026 onward). Each claim keeps its own source and claimant.</p><ol class="uses">'
        for x in evs[:14]:
            h += ('<li><a href="/geospatial/war-update/#date=' + esc(x['date']) + '&amp;event=' + esc(x['event_id']) + '"><b>' + esc(x['date']) + '</b> &middot; ' + esc(x['place'][:90]) + '</a> '
                  + ''.join(sgtag(g) for g in x['source_groups']) + '<br><span class="small">' + esc(x['summary'][:260]) + ('…' if len(x['summary']) > 260 else '') + '</span></li>')
        h += '</ol>' + ('<p class="small muted">Showing the 14 most recent of %d.</p>' % len(evs) if len(evs) > 14 else '')
    else: h += '<p class="quiet">Not yet mentioned in a globe event.</p>'
    for u in e.get('notable_uses', []):
        pass
    if e['countermeasures']:
        h += '<h2 id="counter">Reported countermeasures</h2><ul>' + ''.join('<li>' + esc(c) + '</li>' for c in e['countermeasures']) + '</ul>'
    srcs = {}
    for cl in e['specs'].values():
        for c in cl: srcs.setdefault(c['url'], c)
    h += '<h2 id="sources">Sources</h2><ul class="src-list">' + ''.join('<li><a href="' + esc(c['url']) + '" target="_blank" rel="noopener noreferrer">' + esc(c['source_name']) + '</a> ' + sgtag(c['claimant_group']) + ' <span class="small muted">' + esc(c['date']) + '</span></li>' for c in srcs.values())
    if im: h += '<li>Photo: <a href="' + esc(im['source_url']) + '" target="_blank" rel="noopener">' + esc(im['source_url'].split('/')[-1].replace('File:', '').replace('_', ' ')) + '</a> (' + esc(im['license']) + ', ' + esc(im['credit']) + ')</li>'
    h += '</ul><p class="small muted">Spotted an error? See <a href="/geospatial/war-update/methodology.html#weapons">how this library is built</a> and our <a href="/geospatial/war-update/methodology.html#takedown">corrections contact</a>.</p>'
    h += '</div></div></section></main>'
    return h + tail(footer)

def index_html(entries, M, header, footer):
    n = lambda e: len(M[e['id']]['events']) + len(M[e['id']]['briefs'])
    order = sorted(entries, key=lambda e: (-n(e), e['name'].lower()))
    cats = sorted({e['category'] for e in entries}, key=lambda c: list(CAT_LABEL).index(c))
    sides = [('russia', 'Russia'), ('ukraine', 'Ukraine'), ('us_nato', 'US / NATO'), ('israel', 'Israel'), ('iran', 'Iran'), ('houthis', 'Houthis')]
    desc = 'A source-transparent library of the weapons and capabilities in the Daily War Update reports: Shahed and Geran drones, Russian missiles, Ukrainian long-range strike weapons, air defences and Middle East missiles, with every reported spec attributed to its source.'
    h = head('Weapons & Capabilities – Daily War Update | GeoKnight GIS', desc, BASE, '/geospatial/war-update/og/war-globe-og.png')
    h += '\n<a class="skip" href="#main">Skip to content</a>' + header + '<main id="main" class="wpage">'
    h += ('<section class="band pagehead"><div class="wrap"><p class="eyebrow">Daily War Update &middot; Library</p><h1>Weapons &amp; Capabilities</h1>'
          '<p class="lead">The drones, missiles, bombs, air defences and aircraft that appear in the <a href="/geospatial/war-update/">Daily War Update</a> reports. Each brief lists <b>reported</b> specifications with who claims them and a source link, and shows the values side by side where sources disagree. Names in the globe&rsquo;s briefs and event cards link here.</p>'
          '<p class="small muted">%d entries &middot; data as of %s &middot; photos are openly licensed (public domain or Creative Commons) and credited on each brief &middot; <a href="/geospatial/war-update/methodology.html#weapons">How this library is built</a></p></div></section>' % (len(entries), esc(DOC['as_of'])))
    h += '<section class="band wlib"><div class="wrap"><form class="wfilters" role="search" aria-label="Filter weapons" id="wfilters">'
    h += '<label class="wsearch"><span>Search</span><input type="search" id="wq" placeholder="Name or alias, e.g. Geran, Iskander, Patriot" autocomplete="off"></label>'
    h += '<fieldset><legend>Category</legend><div class="wchips" data-f="cat"><button type="button" class="on" data-v="">All</button>' + ''.join('<button type="button" data-v="' + esc(slugcat(c)) + '">' + esc(CAT_LABEL.get(c, c)) + '</button>' for c in cats) + '</div></fieldset>'
    h += '<fieldset><legend>Used by</legend><div class="wchips" data-f="side"><button type="button" class="on" data-v="">All</button>' + ''.join('<button type="button" data-v="' + v + '">' + l + '</button>' for v, l in sides) + '</div></fieldset>'
    h += '<fieldset><legend>Theater</legend><div class="wchips" data-f="theater"><button type="button" class="on" data-v="">All</button>' + ''.join('<button type="button" data-v="' + v + '">' + l + '</button>' for v, l in THEATER_LABEL.items()) + '</div></fieldset>'
    h += '<p class="wcount small muted" id="wcount" aria-live="polite">' + str(len(entries)) + ' shown &middot; sorted by how often they appear in the reports</p></form>'
    h += '<div class="wcards" id="wcards">' + ''.join(card_html(e, n(e)) for e in order) + '</div><p class="quiet" id="wnone" hidden>No entries match. Try another name or clear the filters.</p></div></section></main>'
    return h + tail(footer, '<script src="' + BASE + 'weapons.js?v=' + asset_v('weapons.js') + '" defer></script>\n')

if __name__ == '__main__':
    DOC = json.load(open(os.path.join(WDIR, 'weapons.json')))
    errs, warns = validate(DOC)
    if errs:
        print('\n'.join(errs)); sys.exit('validation failed')
    entries = DOC['entries']; by_id = {e['id']: e for e in entries}
    write_icons()
    M, pairs = scan(entries)
    json.dump({'as_of': DOC['as_of'], 'mentions': {k: {'events': [x['event_id'] for x in v['events']], 'briefs': [x['date'] + ':' + x['theater'] for x in v['briefs']]} for k, v in M.items()}},
              open(os.path.join(WDIR, 'mentions.json'), 'w'), separators=(',', ':'))
    ali = {'v': DOC['as_of'], 'base': BASE, 'w': {e['id']: [e['name'], e['category']] for e in entries}, 'a': [[a, i, 1 if cs else 0] for a, i, cs in pairs]}
    json.dump(ali, open(os.path.join(WDIR, 'aliases.json'), 'w'), separators=(',', ':'), ensure_ascii=False)
    header, footer = chrome()
    open(os.path.join(WDIR, 'index.html'), 'w').write(index_html(entries, M, header, footer))
    for e in entries:
        os.makedirs(os.path.join(WDIR, e['id']), exist_ok=True)
        open(os.path.join(WDIR, e['id'], 'index.html'), 'w').write(detail_html(e, M, header, footer, by_id))
    # remove stale brief folders
    for d in glob.glob(os.path.join(WDIR, '*', 'index.html')):
        slug = os.path.basename(os.path.dirname(d))
        if slug not in by_id: os.remove(d); os.rmdir(os.path.dirname(d)); print('removed stale', slug)
    tot = sum(len(v['events']) + len(v['briefs']) for v in M.values())
    print(f'{len(entries)} entries, {tot} mentions; wrote index, {len(entries)} briefs, aliases.json ({len(pairs)} aliases)')
    for e in sorted(entries, key=lambda e: -len(M[e["id"]]["events"])):
        print(f'  {e["id"]:16s} events={len(M[e["id"]]["events"]):3d} briefs={len(M[e["id"]]["briefs"]):2d}')
