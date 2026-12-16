#!/usr/bin/env python3
"""Fetch clipped Sentinel-2 L2A NDVI/NDWI for the A2 (former Kakhovka reservoir bed) AOI on a 20 m UTM36N grid.
Usage: fetch_a2_s2.py OUTDIR window_label start/end [index: ndvi|ndwi]
"""
import sys, json, numpy as np, rasterio
from rasterio.vrt import WarpedVRT
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from pyproj import Transformer
from pystac_client import Client
AOI = (34.40, 47.38, 35.45, 47.78)
RES = 20.0
def grid():
    t = Transformer.from_crs(4326, 32636, always_xy=True)
    xs, ys = zip(*[t.transform(x, y) for x in (AOI[0], AOI[2]) for y in (AOI[1], AOI[3])])
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    w, h = int((x1 - x0) / RES), int((y1 - y0) / RES)
    return from_origin(x0, y1, RES, RES), w, h
out, label, window = sys.argv[1], sys.argv[2], sys.argv[3]
index = sys.argv[4] if len(sys.argv) > 4 else "ndvi"
tr, w, h = grid()
c = Client.open("https://earth-search.aws.element84.com/v1")
items = list(c.search(collections=["sentinel-2-l2a"], bbox=list(AOI), datetime=window, query={"eo:cloud_cover": {"lt": 10}}).items())
items.sort(key=lambda i: i.properties["eo:cloud_cover"])
val = np.full((h, w), np.nan, np.float32); used = []
b2 = "green" if index == "ndwi" else "red"
for it in items:
    if np.isnan(val).mean() < 0.003: break
    bands = {}
    try:
        for b in (b2, "nir", "scl"):
            with rasterio.open(it.assets[b].href) as src:
                with WarpedVRT(src, crs="EPSG:32636", transform=tr, width=w, height=h, resampling=Resampling.nearest if b == "scl" else Resampling.bilinear) as v:
                    bands[b] = v.read(1).astype(np.float32)
    except Exception as e:
        print("skip", it.id, e); continue
    ok = (bands[b2] > 0) & np.isnan(val) & ~np.isin(bands["scl"], [0, 1, 3, 8, 9, 10])
    if ok.sum() == 0: continue
    if index == "ndwi": v_ = (bands["green"] - bands["nir"]) / (bands["green"] + bands["nir"] + 1e-6)
    else: v_ = (bands["nir"] - bands["red"]) / (bands["nir"] + bands["red"] + 1e-6)
    val[ok] = v_[ok]; used.append(dict(id=it.id, date=str(it.datetime.date()), cloud=round(it.properties["eo:cloud_cover"], 2), filled=round(float(ok.mean()), 3)))
    print(it.id, round(ok.mean(), 3), flush=True)
q = np.where(np.isnan(val), -128, np.clip(np.round(val * 100), -100, 100)).astype(np.int8)
np.save(f"{out}/s2_{index}_{label}.npy", q)
json.dump(dict(label=label, window=window, index=index, items=used, transform=list(tr)[:6], shape=[h, w], nodata_share=round(float(np.isnan(val).mean()), 4)), open(f"{out}/s2_{index}_{label}.json", "w"))
print("done", label, "nodata", round(float(np.isnan(val).mean()), 4))
