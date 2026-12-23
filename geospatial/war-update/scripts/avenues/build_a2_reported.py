#!/usr/bin/env python3
"""Reported-activity markers for the A2 deep-dive map.

Adds "reported" to analysis/avenues-orikhiv/a2/data/a2.json from:
  - research/a2_evidence.json (12 verified evidence items E1a-E8)
  - analysis/avenues-orikhiv/data/sources.json (earlier research; R26, R28, R34 added where they report activity on or via the bed)
No source gives coordinates. Each marker is placed at the village or area the item names (OSM place node),
or at a fixed point inside the former bed when the item names only the reservoir bed. Markers are approximate:
each gets a dashed ring (2.5 km for a named village, 5-6 km for bed-only items), and markers sharing a place are offset.
Usage: python3 build_a2_reported.py --evidence research/a2_evidence.json --site site/geospatial/war-update [--places work/a2/places.json]
"""
import argparse, json, math

BED_POINT = (35.215, 47.600)   # lon, lat: inside the eastern part of the former bed, west of Prymorske (placement only, not a location claim)
RING_VILLAGE, RING_BED, RING_MULTI = 2.5, 6.0, 4.0
# id: (marker type, anchor place or None for bed, ring km, one-line summary)
SPEC = {
 "E1a": ("news", None, RING_BED, "HUR (via Ukrinform): confrontation between sabotage groups on the bottom of the reservoir; HUR video of counter-sabotage operations by Bratstvo against Russian sabotage groups."),
 "E1b": ("official", None, RING_BED, "HUR (official post): Russian sabotage groups on the bed found and destroyed; three Russian servicemen captured."),
 "E1c": ("official", None, RING_BED, "HUR video, Nov 2026: Bratstvo special forces ambushed Russian troops in the 'Kakhovka forest' on a route used to infiltrate settlements near Zaporizhzhia."),
 "E2a": ("social", None, RING_BED, "X post: video of an HUR reconnaissance-sabotage group on a deep raid in the Kakhovka reservoir area (a Ukrainian raid, not a Russian crossing)."),
 "E2b": ("social", None, RING_BED, "X post sharing HUR counter-sabotage footage from the dense vegetation of the former reservoir bed."),
 "E3": ("social", "Prymorske", RING_VILLAGE, "AMK Mapping (Telegram): Russian DRGs detected in central Prymorske, likely after moving through the residential chain from Plavni; Russian groups using the reservoir bed."),
 "E4": ("news", "Stepnohirsk", RING_MULTI, "Euromaidan Press: Russian sabotage groups using the overgrown bed to slip behind Ukrainian lines; HUR captured three on 19 Oct."),
 "E5": ("analyst", "Malokaterynivka", RING_MULTI, "Mashovets (analyst, via Euromaidan Press): small Russian infantry and sabotage groups use the bed to bypass Ukrainian defences and move toward Malokaterynivka."),
 "E6": ("analyst", "Prymorske", RING_MULTI, "ISW claim (via NV): Russian forces use the reservoir bed to reinforce infantry on the eastern bank and could try to break through toward Zaporizhzhia."),
 "E7a": ("news", "Prymorske", RING_MULTI, "RFE/RL: 128th Brigade battalion commander says Russian forces sometimes crawl through the former reservoir bed; infiltration near Prymorske."),
 "E7b": ("news", "Kamianske", RING_MULTI, "Radio Svoboda report (via ZPRZ.CITY): 128th Brigade drone platoon commander says infiltrating enemy groups get 15-20 km on average."),
 "E8": ("news", None, RING_BED, "Suspilne: heavy armour cannot enter the former bed because of sand and swamp; supplies and wounded moved mostly on foot."),
}
EXTRA = {  # earlier research sources, supportable because they report activity on or via the bed
 "R26": ("news", "Prymorske", RING_MULTI, "Ukrinform, Oct 2025: Russian infiltration toward Stepnohirsk from the west via Kamianske, Plavni and Prymorske."),
 "R28": ("news", "Stepnohirsk", RING_MULTI, "Kyiv Independent, May 2026: HUR claimed Ukrainian forces pushed Russian forces out of key locations in Stepnohirsk; Russian infiltration groups had crept in from Kamianske."),
 "R34": ("news", None, RING_BED, "NV, Sep 2026: Ukrainian commander says dense vegetation, humidity and fog make reconnaissance of the reservoir bed difficult; Russian forces used such conditions."),
}
TYPES = {"official": "Official military / government (HUR)", "social": "Social media post (X, Telegram)", "news": "News report", "analyst": "Analyst / claim only (ISW, Mashovets)"}
CONF = {
 "official_ua": ("c-high", "Ukrainian official statement (one side's claim)"),
 "media": ("c-med", "Media report"),
 "independent_osint": ("c-med", "Independent OSINT / social media post"),
 "claim_isw": ("c-claim", "ISW assessment, shown as a claim"),
}
MEDIA_TYPE = {"Media report": "media", "Independent analysis": "independent_osint"}

def offset(n, k, r_m=900.0):
    if n <= 1: return 0.0, 0.0
    a = math.radians(90 - 360.0 * k / n)
    return r_m * math.cos(a), r_m * math.sin(a)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--evidence", required=True); ap.add_argument("--site", required=True); ap.add_argument("--places")
    a = ap.parse_args()
    outp = f"{a.site}/analysis/avenues-orikhiv/a2/data/a2.json"
    d = json.load(open(outp))
    ref = dict(d.get("places_ref", {}))
    items = []
    for e in json.load(open(a.evidence)):
        t, anchor, ring, summ = SPEC[e["id"]]
        items.append(dict(id=e["id"], date=e["date"], publisher=e["publisher"], url=e["url"], alt_url=e.get("alt_url"), type=t, tier=e.get("source_tier"),
                          anchor=anchor, ring_km=ring, summary=summ, places_named=e.get("places", []), basis="a2_evidence"))
    src = {x["id"]: x for x in json.load(open(f"{a.site}/analysis/avenues-orikhiv/data/sources.json"))["research"]}
    for rid, (t, anchor, ring, summ) in EXTRA.items():
        x = src[rid]
        items.append(dict(id=rid, date=x["date"], publisher=x["publisher"] + (", " + x["author"] if x.get("author") else ""), url=x["url"], alt_url=None, type=t,
                          tier=MEDIA_TYPE.get(x.get("type"), "media"), anchor=anchor, ring_km=ring, summary=summ, places_named=[], basis="earlier research " + rid))
    groups = {}
    for it in items: groups.setdefault(it["anchor"] or "_bed", []).append(it)
    for g, lst in groups.items():
        lon, lat = ref[g] if g != "_bed" else BED_POINT
        for k, it in enumerate(lst):
            dx, dy = offset(len(lst), k, (3000.0 if g == "_bed" else 1300.0) if len(lst) > 1 else 0.0)
            it["lonlat"] = [round(lon + dx / (111320 * math.cos(math.radians(lat))), 5), round(lat + dy / 110540, 5)]
            it["anchor_lonlat"] = [round(lon, 5), round(lat, 5)]
            it["anchor_name"] = g if g != "_bed" else "Former reservoir bed (no village named)"
            ck, cl = CONF.get(it["tier"], ("c-med", it["tier"]))
            if it["id"] == "E5": ck, cl = "c-claim", "Analyst assessment, relayed by media"
            it["conf_class"], it["conf_label"] = ck, cl
            it["type_label"] = TYPES[it["type"]]
    d["reported"] = dict(items=items, types=TYPES, ring_note="Dashed rings show how vague the location is (about 2.5 km around a named village, 4 km when several places are named, 5-6 km when only the reservoir bed is named). They are not event locations.",
                         bed_point=list(BED_POINT))
    json.dump(d, open(outp, "w"), ensure_ascii=False, separators=(",", ":"))
    from collections import Counter
    print(len(items), dict(Counter(i["type"] for i in items)), dict(Counter(i["conf_class"] for i in items)))

if __name__ == "__main__":
    main()
