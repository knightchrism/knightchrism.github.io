# Front-line build (whole front)

Rebuilds `layers/frontline/front_<date>.geojson`, `settlements_front.geojson` and `front_latest.json`.

1. Official list (only when the Ministry publishes a new order): download the English PDF of the
   "List of territories where hostilities are (were) conducted or temporarily occupied", then
   `pdftotext -layout list.pdf $FRONT_CACHE/tot.txt`, `python3 parse_tot.py $FRONT_CACHE/tot.txt $FRONT_CACHE/tot.json`,
   `python3 geocode_tot.py` (needs `gaz.json`: OSM place nodes from a Geofabrik Ukraine extract via osmium, and the
   geoBoundaries gb_UKR ADM1 file in `$BOUNDARY_CACHE`). Update `SOURCES['L1']` in `claims_front.py`.
2. Claims: edit `claims_front.py` (dated text claims; newest wins; see METHODOLOGY.md for grades and wording rules).
3. Build: `python3 build_front.py ../../layers/frontline 2026-12-09` (needs `tot_geo.json`, `gaz.json`, `dnipro.json`
   in `$FRONT_CACHE`; `gb_UKR.geojson` and `gb_RUS.geojson` in `$BOUNDARY_CACHE`).

Detailed sectors: `DETAIL` in `claims_front.py` (centre, radius, as-of). Inside a circle the grid smoothing is halved and the
list-lag rule drops stale "active" list rows next to Russian-held places (`lag=True`, optional `lag_km`) or only those enclosed by Russian-held places (`lag="enclosed"`, used where Ukraine has been gaining). The build prints per-sector counts (`SECTOR ...`).

Twice-daily data run (not changed here): it could append new dated claims to `claims_front.py` from that run's General Staff /
ISW text and re-run step 3 (~75 s); the official list only changes when a new order is published.

Python: numpy, scipy, shapely 2, pyproj, matplotlib. No API keys. No third-party map geometry is read.

## "Claimed by" source groups

`tag_groups.py` (called automatically at the end of `build_front.py`; can also be run alone:
`python3 tag_groups.py ../../layers/frontline`) adds `groups` to every source and `source_groups` to every settlement
and contact-line segment, using the same vocabulary as the event data (`../source_groups.py`). The base official
list (L1) is left out of a place's groups when a newer claim overrides it. A grade-D place whose only basis is a
Russian milblogger claim relayed by ISW is tagged `russia_milblogger` only. When adding a claim to `claims_front.py`,
write who claims it in the note ("A Russian milblogger claims...", "DeepState says...") and give the source a clear
`claimant`; the tagger reads both. No geometry is changed.
