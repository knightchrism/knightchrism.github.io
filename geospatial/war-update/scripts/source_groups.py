#!/usr/bin/env python3
"""Source groups ("Claimed by") for the Daily War Update.

Every event carries `source_groups`: a list of who makes the claim (the claimant,
not the outlet that relays it). Fixed vocabulary below. `derive(claimed_by)` maps
the free-text `claimed_by` strings to groups; it is used to backfill old days and
by validate_and_append.py --derive-groups for new ones. Review the result: the
mapping is a heuristic and unknown strings return [] (the validator flags them).

Usage:
  python3 scripts/source_groups.py --backfill data/        # add/refresh source_groups in every day file
  python3 scripts/source_groups.py --check data/           # list events whose groups could not be derived
"""
import json, os, re, sys

GROUPS = {   # id: (label, short description)
    'ukraine_official':   ('Ukraine (official)', 'Ukrainian government, armed forces, regional and local authorities, emergency services'),
    'russia_official':    ('Russia (official)', 'Russian MoD, General Staff, Kremlin, MFA, governors; Russian state media relaying them'),
    'ukraine_milblogger': ('Ukrainian milbloggers / OSINT', 'Ukrainian milbloggers, monitoring/OSINT projects (DeepState text, AMK Mapping), military observers, soldiers and unit channels'),
    'russia_milblogger':  ('Russian milbloggers', 'Russian milbloggers and war correspondents (Rybar, Two Majors, WarGonzo, Military Informant, Voenkor Kotenok, ...)'),
    'israel_official':    ('Israel (official)', 'Israeli government and IDF'),
    'iran_official':      ('Iran (official)', 'Iranian government, armed forces, IRGC and state media'),
    'houthi_official':    ('Houthis (Ansar Allah)', 'Houthi military spokesman, Saba, Al-Masirah, Houthi officials'),
    'armed_group':        ('Hezbollah / Hamas / other armed groups', 'Statements by non-state armed groups other than the Houthis'),
    'western_official':   ('US / NATO / Europe (official)', 'US government and CENTCOM, NATO, EU, UK and European governments and militaries, UKMTO, EUNAVFOR'),
    'other_official':     ('Other governments', 'Other states and official bodies: Saudi-led coalition, Gulf states, Lebanon, Syria, Iraq, Belarus, UN, local health officials'),
    'independent':        ('Independent media & analysts', 'Wire services, international and local news media reporting on their own, think tanks (ISW/CTP), eyewitnesses'),
}
ORDER = list(GROUPS)

# Checked first; a hit here decides the string (stops further matching).
OVERRIDES = [
    (r'\bIran International\b|\bChannel 12\b|^Kan\b|\bThe Insider\b|\bARD\b|Tagesschau|^AP\b|^Reuters\b|Maritime security sources|Gaza local media|Al-Shifa', ['independent']),
    (r'DeepState|Butusov|Mashovets|AMK Mapping|Exilenova|Crimean Wind|Ukrainian monitoring channels|Ukrainian (military )?observer|Ukrainian battalion officer|Ukrainian (milblogger|OSINT)', ['ukraine_milblogger']),
    (r'Rybar|Two Majors|Dva Majora|WarGonzo|Kotenok|Military Informant|Voenniy Osvedomitel|Russian milblogger|Russian war ?correspondent|Russian (military )?bloggers?', ['russia_milblogger']),
]
RULES = [
    (r'\bISW\b|Institute for the Study of War|\bCTP\b|Critical Threats|\bBBC\b|\bAP\b|Associated Press|\bAFP\b|eyewitness|\bmedia report\b', 'independent'),
    (r'Ukrain|Zelensky|Drapatyi|Koretsky|Klitschko|Syniehubov|Terekhov|Hanzha|Fedorov|Tkachenko|Chaus|Semikin|Brave1|State Emergency Service|'
     r'(Kharkiv|Kyiv|Odesa|Zaporizhzhia|Dnipropetrovsk|Kherson|Chernihiv|Cherkasy|Poltava|Vinnytsia|Rivne|Sumy|Mykolaiv|Lviv|Zolochiv|Chernivtsi|Brovary)\b.*\b(Oblast|Regional|city|Mayor|Governor|governor|authorit|administration|police|officials|Prosecutor)|'
     r'^(Kyiv|Kharkiv|Cherkasy|Rivne|Zolochiv) |General Staff of the Armed Forces of Ukraine|Airborne Assault Forces|7th Army Corps|3rd Army Corps', 'ukraine_official'),
    (r'Russia|Kremlin|Peskov|Zakharova|Gerasimov|Putin|Tambov|Rostov Governor|Belgorod|Kursk Governor|\bTASS\b|\bRIA\b', 'russia_official'),
    (r'\bIDF\b|Israel|Netanyahu|\bKatz\b', 'israel_official'),
    (r'Iran|IRGC|Khatam al-Anbiya|Rezaei|Araghchi|Khamenei|Pezeshkian|Tasnim|\bIRNA\b|\bFars\b|Mehr News|Mohebbi', 'iran_official'),
    (r'Houthi|Saree|\bSaba\b|Al-Masirah|Ansar Allah|Hezam|Sanaa forces', 'houthi_official'),
    (r'Hezbollah|Hamas|Qassem|Islamic Jihad', 'armed_group'),
    (r'\bUS\b|U\.S\.|United States|CENTCOM|Central Command|Trump|Rubio|Hegseth|Pentagon|NATO|Rutte|\bEU\b|European (Commission|Council|officials|Union)|EU Council|'
     r'\bUK\b|FCDO|British|Burnham|German|French|France|Dutch|Finnish|Swedish|Polish|Poland|Latvian|Lithuanian|Estonian|Romanian|Albanian|Danish|Norwegian|'
     r'EUNAVFOR|UKMTO|Jasper Jeffers|Allied Land Command|Bundeswehr', 'western_official'),
    (r'Saudi|coalition|Turki al-Mal|Lebanese|Lebanon|Nawaf Salam|Syrian|Iraqi|Qatar|Emirat|Omani?\b|Kuwait|Bahrain|Egypt|Jordan|Turkish|Belarus|\bUN\b|United Nations|IAEA|'
     r'Palestinian health|National News Agency', 'other_official'),
]
_OV = [(re.compile(p, re.I), g) for p, g in OVERRIDES]
_RU = [(re.compile(p, re.I if g not in ('western_official', 'other_official') else 0), g) for p, g in RULES]

def claimant_part(s):
    """'X (as reported by Y)' -> 'X' ; keeps 'X (claim)' context words out of the way."""
    return re.sub(r'\((?:[^()]*?,\s*)?(?:as )?(?:reported|cited|relayed)\s+by[^()]*\)|\(via [^()]*\)|\(claim[^()]*\)|\(statement[^()]*\)', '', s).strip()

def derive_one(s):
    c = claimant_part(s)
    for rx, g in _OV:
        if rx.search(c): return list(g)
    out = [g for rx, g in _RU if rx.search(c)]
    # 'Ukrainian officials (as reported by BBC)' etc. -> the official, not the outlet. A plain ISW/BBC line -> independent.
    if len(out) > 1 and 'independent' in out: out.remove('independent')
    return out

def derive(claimed_by):
    seen = []
    for s in claimed_by or []:
        for g in derive_one(s):
            if g not in seen: seen.append(g)
    return sorted(seen, key=ORDER.index)

def valid(groups):
    return isinstance(groups, list) and groups and all(g in GROUPS for g in groups) and len(set(groups)) == len(groups)

def _days(d):
    for f in sorted(os.listdir(d)):
        if re.fullmatch(r'\d{4}-\d{2}-\d{2}\.json', f): yield os.path.join(d, f)

def main(argv):
    if len(argv) < 3 or argv[1] not in ('--backfill', '--check'): print(__doc__); return 2
    bad = 0
    for p in _days(argv[2]):
        obj = json.load(open(p, encoding='utf-8')); changed = False
        for e in obj.get('events', []):
            g = derive(e.get('claimed_by'))
            if not g: bad += 1; print('UNMAPPED', e.get('id'), e.get('claimed_by')); continue
            if argv[1] == '--backfill' and 'source_groups' not in e:
                e['source_groups'] = g; changed = True
        if changed:
            with open(p + '.tmp', 'w', encoding='utf-8') as f: json.dump(obj, f, indent=1, ensure_ascii=False); f.write('\n')
            os.replace(p + '.tmp', p); print('updated', os.path.basename(p))
    return 1 if bad else 0

if __name__ == '__main__': sys.exit(main(sys.argv))
