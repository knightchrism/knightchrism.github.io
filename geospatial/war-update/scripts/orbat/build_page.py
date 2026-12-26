#!/usr/bin/env python3
"""Write geospatial/war-update/orbat/index.html (static shell; data is rendered client-side by js/orbat.js
from layers/orbat/*.json). Header/footer are copied from methodology.html so the page matches the site.
    python3 scripts/orbat/build_page.py
"""
import hashlib, html, os

HERE = os.path.dirname(os.path.abspath(__file__))
WU = os.path.abspath(os.path.join(HERE, '..', '..'))
P = '/geospatial/war-update/'


def v(rel):
    return hashlib.sha256(open(os.path.join(WU, rel), 'rb').read()).hexdigest()[:10]


def main():
    t = open(os.path.join(WU, 'methodology.html'), encoding='utf-8').read()
    header = t[t.index('<body>') + len('<body>'): t.index('<main id="main">')]
    footer = t[t.index('<footer'): t.index('</footer>') + len('</footer>')]
    title = 'Task organization - Daily War Update | GeoKnight GIS'
    desc = 'Sourced order of battle for Russian and Ukrainian forces on all twelve Ukrainian General Staff directions of the front: who reports which brigades and regiments, with claimant, grade and last-reported date.'
    fm = '---\nlayout: null\npermalink: %sorbat/\ntitle: "%s"\ndescription: "%s"\nimage: %sog/war-globe-og.png\n---\n' % (P, title, desc, P)
    page = fm + (
        '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n'
        '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\' https://stats.geoknightgis.com; style-src \'self\'; img-src \'self\' data:; base-uri \'self\'; form-action \'self\'; connect-src \'self\' https://stats.geoknightgis.com">\n'
        '<meta name="theme-color" content="#0b1f3a">\n{% include head-meta.html %}\n<meta property="og:type" content="article">\n<meta property="og:site_name" content="GeoKnight GIS">\n<meta name="twitter:site" content="@GeoKnightGIS">\n'
        '<link rel="stylesheet" href="/styles.css?v=20261226seal">\n<link rel="stylesheet" href="/assets/css/brief.css?v=20261204brief">\n'
        '<link rel="stylesheet" href="' + P + 'css/orbat.css?v=' + v('css/orbat.css') + '">\n'
        '<script defer src="https://stats.geoknightgis.com/script.js" data-website-id="7f06cda6-da84-4d54-90c3-11f413e53f8d"></script>\n</head>\n<body>'
        + header +
        '<main id="main" class="obpage"><section class="band pagehead"><div class="wrap"><p class="eyebrow"><a href="' + P + '">Daily War Update</a> &middot; Front-wide</p>'
        '<h1>Task organization</h1><p class="lead">Which Russian and Ukrainian brigades and regiments are <b>reported</b> on each of the twelve directions of the front, '
        'with who reports them, how strong the evidence is, and when each was last reported. Built from dated, sourced claims; '
        'every unit links to the reports behind it.</p></div></section>'
        '<section class="band"><div class="wrap">'
        '<div class="ob-guardbox"><b>Approximate and delayed.</b> Units are listed for a whole direction. On the globe each unit is drawn at a schematic spot on its own side of the front within its direction, deeper for higher echelons; its last reported area is only generalized to ~5&nbsp;km, so a symbol is never an exact position. '
        'The smallest unit shown is a brigade or regiment (battalions are mentioned only inside the parent brigade&rsquo;s note). '
        'Nothing newer than <b>72 hours</b> is shown, so this is not real-time position data. '
        'Method: <a href="' + P + 'methodology.html#orbat">methodology</a>.</div>'
        '<div id="orbatApp"><p>Loading&hellip; (this page needs JavaScript; the data is also available as '
        '<a href="' + P + 'layers/orbat/orbat_latest.json">JSON</a>.)</p></div>'
        '<p class="kicker">Symbols: APP-6 / MIL-STD-2525 frames drawn with <a href="https://github.com/spatialillusions/milsymbol" rel="noopener" target="_blank">milsymbol</a> (MIT). '
        'Both sides use the same neutral frame; the fill colour (blue for Ukraine, red for Russia) only says which side a unit belongs to, not a judgment. '
        'Statuses: <b>current</b> = last reported 30 days ago or less, <b>likely</b> = 31&ndash;90 days, <b>historical</b> = more than 90 days. '
        'Grades: A geolocated footage by a named geolocator, B both sides or independent confirmation, C a single official claim (including the unit&rsquo;s own channel), D a single unverified report.</p>'
        '<p><a href="' + P + '">&larr; Back to the globe</a> &middot; <a href="' + P + 'weapons/">Weapons &amp; Capabilities</a></p>'
        '</div></section></main>\n'
        + footer +
        '\n<script src="/assets/js/year.js" defer></script>\n<script src="/assets/js/nav.js?v=20261208cat" defer></script>\n'
        '<script src="' + P + 'js/orbat.js?v=' + v('js/orbat.js') + '" data-page="1" data-base="' + P + 'layers/orbat/" data-root="' + P + '"></script>\n</body>\n</html>\n')
    os.makedirs(os.path.join(WU, 'orbat'), exist_ok=True)
    open(os.path.join(WU, 'orbat', 'index.html'), 'w', encoding='utf-8').write(page)
    print('wrote orbat/index.html')


if __name__ == '__main__':
    main()
