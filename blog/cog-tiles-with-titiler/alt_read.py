import sys, time, numpy as np, rasterio, morecantile
from rasterio.vrt import WarpedVRT
from rasterio.windows import from_bounds
from rasterio.enums import Resampling
url, z, x, y = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
b = morecantile.tms.get("WebMercatorQuad").xy_bounds(morecantile.Tile(x, y, z))
t0=time.perf_counter()
with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif"):
    with rasterio.open(url) as src:
        with WarpedVRT(src, crs="EPSG:3857", resampling=Resampling.bilinear) as vrt:
            win = from_bounds(b.left, b.bottom, b.right, b.top, vrt.transform)
            arr = vrt.read(1, window=win, out_shape=(256, 256), resampling=Resampling.bilinear)
print('%.3f s'%(time.perf_counter()-t0), arr.shape, float(arr[arr!=src.nodata].min()), float(arr.max()))
