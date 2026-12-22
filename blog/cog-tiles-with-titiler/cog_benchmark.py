#!/usr/bin/env python3
"""Measure HTTP Range reads for one 256 px Web Mercator tile: plain GeoTIFF vs COG.

Starts two local servers:
  * range_server.py on port 18765, which serves ./data and logs every request
    (method, path, Range header, status, bytes sent) to range.log
  * TiTiler (uvicorn titiler.application.main:app) on port 18766

Then runs:
  1. bench_rasterio.py: rasterio reads the tile directly, fresh process each time
  2. bench_titiler.py: TiTiler renders the tile as a PNG with
     colormap_name=terrain&rescale=-1,12; TiTiler is restarted before each
     tile so the first request is cold

Needs: rasterio, morecantile, titiler.application, uvicorn, httpx.
Run build_cog.sh first so ./data holds the files. Ports 18765 and 18766 must be free.
"""
import os, shutil, signal, subprocess, sys, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
os.chdir(HERE)
DATA = os.path.join(HERE, "data")
LOG = os.path.join(HERE, "range.log")
FILES = ["jacksonville_dem_plain.tif", "cog_deflate_pred3.tif"]

for f in FILES:
    if not os.path.exists(os.path.join(DATA, f)):
        sys.exit(f"missing data/{f}; run build_cog.sh first")

if os.path.exists(LOG):
    os.remove(LOG)
server = subprocess.Popen([sys.executable, os.path.join(HERE, "range_server.py"), "18765", DATA, LOG],
                          start_new_session=True)
try:
    for _ in range(50):
        try:
            urllib.request.urlopen("http://127.0.0.1:18765/cog_deflate_pred3.tif", timeout=2).close(); break
        except Exception:
            time.sleep(0.2)

    print("\n== rasterio reads one tile directly ==")
    subprocess.run([sys.executable, os.path.join(HERE, "bench_rasterio.py")], check=True)

    print("\n== TiTiler renders one tile as PNG ==")
    env = dict(os.environ, GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
               CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", TAG="_run")
    subprocess.run([sys.executable, os.path.join(HERE, "bench_titiler.py")], check=True, env=env)
finally:
    os.killpg(server.pid, signal.SIGTERM)
    server.wait()
print("\nDone. Per-request log: range.log. Summaries: rasterio_bench.json, titiler_bench_*_run.json")
