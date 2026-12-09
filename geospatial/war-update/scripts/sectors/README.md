# Sectors build

`claims_sectors.py` - sourced text claims: Russian Groups of Forces and Ukrainian General Staff directions, their
seams (points on the front where sources put the boundary), commanders, formations, sources and disagreements.

`build_sectors.py` - builds `layers/sectors/sectors_<date>.geojson` and `sectors_latest.json`:

    BOUNDARY_CACHE=/path/to/cache python3 build_sectors.py ../../layers/sectors 2026-12-09

Needs shapely 2 and pyproj, `gb_UKR.geojson` / `gb_RUS.geojson` (geoBoundaries gbOpen ADM1) in `$BOUNDARY_CACHE`,
and `ne_land_ua.geojson` (Natural Earth 10 m land, public domain, cut to 29-42E 44-54N) next to the script.
Method and grades: `layers/sectors/METHODOLOGY.md`. No third-party map geometry is read.
