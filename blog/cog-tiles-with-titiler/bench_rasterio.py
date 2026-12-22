#!/usr/bin/env python3
"""Rasterio/GDAL reads one 256x256 Web Mercator tile from each HTTP-hosted file.

Each read runs in a fresh Python process, so GDAL's caches start empty.
Counts the HTTP requests and bytes the logging Range server recorded.
"""
import json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
LOG = os.path.join(HERE, "range.log")
TILES = [(12, 1118, 1685), (15, 8951, 13484), (16, 17903, 26968)]
SOURCES = ["jacksonville_dem_plain.tif", "cog_deflate_pred3.tif"]

def nlines():
    return sum(1 for _ in open(LOG)) if os.path.exists(LOG) else 0

out = []
for src in SOURCES:
    for z, x, y in TILES:
        for rep in range(1, 4):
            n = nlines()
            p = subprocess.run([sys.executable, os.path.join(HERE, "alt_read.py"),
                                f"http://127.0.0.1:18765/{src}", str(z), str(x), str(y)],
                               capture_output=True, text=True)
            recs = [json.loads(l) for l in open(LOG).readlines()[n:]]
            st = {}
            for r in recs: st[str(r["status"])] = st.get(str(r["status"]), 0) + 1
            secs = float(p.stdout.split()[0]) if p.returncode == 0 else None
            row = {"source": src, "tile": f"{z}/{x}/{y}", "rep": rep, "seconds": secs,
                   "requests": len(recs), "statuses": st,
                   "bytes": sum(r["bytes_sent"] for r in recs), "read": p.stdout.strip(),
                   "error": p.stderr.strip()[-300:] if p.returncode else ""}
            out.append(row)
            print(json.dumps(row), flush=True)
json.dump(out, open(os.path.join(HERE, "rasterio_bench.json"), "w"), indent=1)
