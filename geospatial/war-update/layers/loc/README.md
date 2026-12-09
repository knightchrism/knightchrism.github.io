# Lines of communication (LOC) layers

Railways, major roads, bridges, airfields and seaports for Ukraine, Moldova, southern Belarus, Crimea and
western Russia to ~41°E. Built by GeoKnight GIS from OpenStreetMap with open-source tools
(osmium-tool, Python, Shapely, pyproj). Each file is loaded only when its toggle is switched on.

| File | Content | Tiers (`t`) |
|---|---|---|
| `rail.geojson` | `railway=rail` + `usage=main/branch` (no service track), merged by operator/electrification and simplified (~60–90 m) | 1 main, 2 branch |
| `roads.geojson` | `highway=motorway/trunk/primary` merged by class + ref; `ref`, `eref` (int_ref / E-route) | 1 motorway+trunk, 2 primary |
| `bridges.geojson` | bridge ways on those rails/roads, crossing a mapped river or ≥ 100 m; twin/split ways merged; Point = midpoint, `seg` = bridge geometry | 1 major river / ≥ 500 m |
| `airports.geojson` | `aeroway=aerodrome` with IATA/ICAO, paved runway ≥ 800 m, or military tagging/overlap; `status` civil/military/joint | 1 IATA / long-runway |
| `ports.geojson` | port areas, harbours and berths on the Black Sea / Azov / estuaries / Danube, grouped by town | 1 major |
| `meta.json` | build time, bbox, counts, sizes | |

Licence: © OpenStreetMap contributors, ODbL 1.0 (these derived files are ODbL too).
Rebuild: `scripts/build_loc_extract.sh` then `python3 scripts/build_loc.py` (private project repo).

## Vendor patch that ships with this layer
`vendor/cesium-1.147.0/Assets/approximateTerrainHeights.json` is a scaled copy of Cesium's file
(max height × 8 + 200 m, min clamped to ≤ 0). Ground-clamped polylines (borders, front line, LOC lines)
are drawn as volumes between those heights; Cesium does not scale them by `scene.verticalExaggeration`,
so with 3–8× relief the terrain poked through the top of the volume and the lines vanished over hills.
The slider maximum is 8×, hence the factor. Original: `Cesium-1.147.0/Build/Cesium/Assets/approximateTerrainHeights.json`.
