#!/usr/bin/env bash
# Build a plain baseline GeoTIFF and Cloud-Optimized GeoTIFFs from one USGS 3DEP 1 m DEM tile.
# Needs: Python with rasterio and rio-cogeo (pip install rasterio rio-cogeo), plus curl.
set -euo pipefail

SRC_URL="https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/FL_Peninsular_FDEM_2018_D19_DRRA/TIFF/USGS_1M_17_x43y336_FL_Peninsular_FDEM_2018_D19_DRRA.tif"

mkdir -p data
[ -f data/dem_src.tif ] || curl -sS -o data/dem_src.tif "$SRC_URL"

# 1. Plain baseline: same pixels, striped (one row per strip), no compression, no overviews.
python - <<'PY'
import rasterio
with rasterio.open("data/dem_src.tif") as s:
    prof = s.profile.copy()
    for k in ("blockxsize", "blockysize", "compress", "tiled", "interleave", "predictor"):
        prof.pop(k, None)
    prof.update(driver="GTiff", tiled=False, compress="NONE", interleave="band", BIGTIFF="IF_SAFER")
    with rasterio.open("data/jacksonville_dem_plain.tif", "w", **prof) as d:
        for _, win in s.block_windows(1):
            d.write(s.read(1, window=win), 1, window=win)
        d.update_tags(**s.tags())
PY
rio cogeo info data/jacksonville_dem_plain.tif

# 2. COGs with different compression profiles.
rio cogeo create data/jacksonville_dem_plain.tif data/cog_deflate.tif -p deflate
rio cogeo create data/jacksonville_dem_plain.tif data/cog_lzw.tif -p lzw
rio cogeo create data/jacksonville_dem_plain.tif data/cog_zstd.tif -p zstd
rio cogeo create data/jacksonville_dem_plain.tif data/cog_lerc_deflate.tif -p lerc_deflate
rio cogeo create data/jacksonville_dem_plain.tif data/cog_deflate_pred3.tif -p deflate --co PREDICTOR=3

# 3. Check each output really is a COG.
for f in data/cog_*.tif; do rio cogeo validate "$f"; done
ls -l data/*.tif
