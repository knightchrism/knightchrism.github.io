#!/usr/bin/env python3
"""Sentinel-2 L2A true-colour (visual/TCI asset) mosaic for the A2 AOI, 40 m UTM36N, from named clear items (Earth Search, no key)."""
import sys, numpy as np, rasterio
from rasterio.vrt import WarpedVRT
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from pyproj import Transformer
from pystac_client import Client
AOI = (34.40, 47.38, 35.45, 47.78); RES = 40.0
t = Transformer.from_crs(4326, 32636, always_xy=True)
xs, ys = zip(*[t.transform(x, y) for x in (AOI[0], AOI[2]) for y in (AOI[1], AOI[3])])
x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
w, h = int((x1 - x0) / RES), int((y1 - y0) / RES); tr = from_origin(x0, y1, RES, RES)
out, ids = sys.argv[1], sys.argv[2:]
c = Client.open("https://earth-search.aws.element84.com/v1")
img = np.zeros((3, h, w), np.uint8)
for it in c.search(collections=["sentinel-2-l2a"], ids=ids).items():
    with rasterio.open(it.assets["visual"].href) as src:
        with WarpedVRT(src, crs="EPSG:32636", transform=tr, width=w, height=h, resampling=Resampling.average) as v:
            a = v.read()
    ok = (a.sum(0) > 0) & (img.sum(0) == 0)
    img[:, ok] = a[:, ok]; print(it.id, round(float(ok.mean()), 3))
np.save(out, img)
