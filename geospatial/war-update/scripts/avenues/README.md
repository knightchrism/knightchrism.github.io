# Avenues of approach: Orikhiv–Stepnohirsk (analysis/avenues-orikhiv)

Drone-era military-geography analysis of the Orikhiv–Stepnohirsk sector (35.10–35.95°E, 47.37–47.71°N).
Terrain and route analysis only: no unit positions, no fortification features, no targeting.

## Inputs (cached outside the repo, in --cache)
- dem.tif: Copernicus DEM GLO-30 window, from https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N47_00_E035_00_DEM/ (read with rasterio /vsicurl/, window 35.05–36.0°E, 47.35–47.8°N).
- osm.json: Overpass API "out geom" extract for the bounds (roads trunk–track, rail, wood/scrub/wetland/water, forest, residential, waterways, culverts, places). OSM military=* features are dropped by the scripts.
- s2_<date>_sector20m.png: Sentinel-2 L2A "visual" mosaics in EPSG:3857 at 20 m, from Element 84 Earth Search (fetch_s2 step; dates 2021-09-08/10, 2023-09-23/25, 2026-08-13/17).
- veg_share_2026.npy / water_share_2021.npy: Sentinel-2 NDVI (Aug 2026) and NDWI (Sep 2021) on the 60 m analysis grid.
- isd/*.csv: NOAA NCEI Global Hourly for station 34601099999 (2012–2021), dataTypes VIS,CIG,REPORT_TYPE.

## Build
```
python3 build_avenues.py --cache CACHE --site SITE/geospatial/war-update      # routes, viewsheds, exposure (stage1.pkl)
python3 render_avenues.py --cache CACHE --site SITE/geospatial/war-update     # data/*.json|geojson, img/*
python3 build_weather.py CACHE SITE/geospatial/war-update/analysis/avenues-orikhiv/data/weather.json
python3 export_overview.py SITE/geospatial/war-update OUT.png                 # static overview map
```
Not part of the daily routine. Rebuild by hand when the front line in this sector moves materially.

## Model
TE = 100 × (0.4·Open + 0.4·Seen + 0.2·Crossing); DE = TE × B(distance to front). Bands 0–10 km ×1.0, 10–20 ×0.75, 20–40 ×0.5, >40 ×0.25.
Seen = line of sight from generic terrain high points 1.5–10 km behind the other side's line (≤30 per side, ≥3 km apart, eye 5 m, target 3 m, 12 km).
Analytical model, not a measurement. Sources for drone ranges and the narrative are in data/sources.json.

## A2 deep dive (former Kakhovka reservoir bed)

Page: `analysis/avenues-orikhiv/a2/` (data `a2/data/a2.json`, images `a2/img/`). Area 34.40–35.45°E, 47.38–47.78°N.

1. `fetch_a2_s2.py CACHE LABEL START/END [ndvi|ndwi]`: Sentinel-2 L2A NDVI/NDWI, 20 m UTM 36N, from Earth Search (no key). Used: 2021-09 (ndwi), 2023-06, 2024-08, 2025-08, 2026-08, latest.
2. `fetch_a2_s1.py CACHE YYYY-MM ...`: one Sentinel-1 RTC VV scene per month, 40 m, Microsoft Planetary Computer (free signed URLs, no key).
3. `fetch_a2_tci.py OUT.npy ITEM_IDS...`: Sentinel-2 true-colour basemap, 40 m.
4. GLO-30 (dem40.npy, tiles N47E034 + N47E035), OSM place nodes (places.json, Overpass) and the AMS NL 36-3 scan (ams_nl36-3.jpg, UT Austin PCL) go in the cache.
5. `build_a2.py --cache CACHE --site SITE --evidence a2_evidence.json` writes everything. Terrain analysis only; no unit positions.
6. build_a2_reported.py --evidence ../research/a2_evidence.json --site SITE adds the reported-activity markers (reported block in a2/data/a2.json).
