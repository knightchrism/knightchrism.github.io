#!/usr/bin/env python3
"""Monthly Sentinel-1 RTC VV backscatter (Planetary Computer, free signed URLs, no key) for the A2 AOI on a 40 m UTM36N grid.
One acquisition date per month (prefers one relative orbit so geometry is consistent). Writes int8 dB*2 arrays.
"""
import sys, json, numpy as np, rasterio, planetary_computer as pc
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
out = sys.argv[1]; months = sys.argv[2:]
c = Client.open("https://planetarycomputer.microsoft.com/api/stac/v1", modifier=pc.sign_inplace)
meta = []
for m in months:
    y, mo = map(int, m.split("-")); end = f"{y + (mo == 12)}-{(mo % 12) + 1:02d}-01"
    items = list(c.search(collections=["sentinel-1-rtc"], bbox=list(AOI), datetime=f"{m}-01/{end}").items())
    by = {}
    for it in items:
        k = (str(it.datetime.date()), it.properties.get("sat:relative_orbit"))
        by.setdefault(k, []).append(it)
    # choose the date+orbit with best AOI fill; prefer mid-month
    best = None
    for (d, orb), its in sorted(by.items(), key=lambda kv: abs(int(kv[0][0][8:]) - 15)):
        vv = np.full((h, w), np.nan, np.float32)
        for it in its:
            try:
                with rasterio.open(it.assets["vv"].href) as src:
                    with WarpedVRT(src, crs="EPSG:32636", transform=tr, width=w, height=h, resampling=Resampling.average) as v:
                        a = v.read(1, out_shape=(h, w)).astype(np.float32)
            except Exception as e:
                print("skip", it.id, e); continue
            ok = (a > 0) & np.isnan(vv); vv[ok] = a[ok]
        fill = 1 - np.isnan(vv).mean()
        if best is None or fill > best[0] + 0.02: best = (fill, d, orb, vv, [i.id for i in its])
        if fill > 0.97: break
    fill, d, orb, vv, ids = best
    db = 10 * np.log10(np.where(vv > 0, vv, np.nan))
    q = np.where(np.isnan(db), -128, np.clip(np.round(db * 2), -127, 127)).astype(np.int8)
    np.save(f"{out}/s1_vv_{m}.npy", q)
    meta.append(dict(month=m, date=d, relative_orbit=orb, fill=round(float(fill), 3), items=ids))
    print(m, d, orb, round(float(fill), 3), flush=True)
json.dump(dict(transform=list(tr)[:6], shape=[h, w], months=meta), open(f"{out}/s1_meta_{months[0]}_{months[-1]}.json", "w"))
