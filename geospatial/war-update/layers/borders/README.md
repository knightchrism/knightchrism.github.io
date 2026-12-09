# Boundary lines (geoBoundaries)

Drawn by `js/linetiles.js` / `js/layers.js` as canvas tiles in an imagery layer (they drape on terrain at any exaggeration; no ground-polyline geometry).

| File | Content |
|---|---|
| `countries_coarse.geojson` | Land borders worldwide, simplified (0.01 deg), used at zoom levels below 6 and outside the detail regions |
| `countries_ukraine.geojson`, `countries_mideast.geojson` | Detailed land borders (0.0004 deg) for Ukraine [20,41,48,57] and the Middle East [33,24,63,41], loaded when zoomed in |
| `admin1_coarse.geojson`, `admin1_ukraine.geojson`, `admin1_mideast.geojson` | Province lines, same tiers. Ukraine, Russia's border oblasts, Israel/Palestine, Lebanon, Syria, Iran, Estonia, Lithuania |
| `meta.json` | Exact source URLs, release dates and per-country licences |

## Sources and licences
- Countries: geoBoundaries **CGAZ ADM0** (Comprehensive Global Administrative Zones), simplified, gap-filled, U.S. State Department disputed-area handling (Crimea, Donetsk, Luhansk are Ukraine). Polygons of type DISP are not used to make lines.
- Provinces: geoBoundaries **gbOpen ADM1**. Licences vary per country (see `meta.json`): ODbL 1.0 for UKR, RUS, IRN, EST, LTU (OpenStreetMap, Wambacher); CC BY 3.0 IGO (SYR), CC BY 4.0 (PSE), public domain (ISR, LBN). Credit: "geoBoundaries, William & Mary geoLab"; OSM-derived units also "(c) OpenStreetMap contributors" (ODbL, share-alike).
- Palestine is not a CGAZ ADM0 unit: West Bank + Gaza Strip are the DISP polygons.
- Dashed gold disputed lines remain Natural Earth (`../disputed.geojson`, public domain).

## Method
Lines are the exact shared edges (shapely) between neighbouring polygons, so coasts are excluded; simplified per tier; clipped to the country polygon. `../countries.geojson` and `../admin1.geojson` (Natural Earth) are superseded and no longer loaded.

## Rebuild
`python3 scripts/build_boundaries.py --help` (from this folder) (downloads and caches the geoBoundaries sources, needs pyogrio, shapely>=2, pyproj; see the script header).
