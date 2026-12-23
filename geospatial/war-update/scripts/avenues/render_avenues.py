#!/usr/bin/env python3
"""Render web assets for analysis/avenues-orikhiv from build_avenues.py stage output.
Usage: python3 render_avenues.py --cache CACHE --site SITE/geospatial/war-update
Writes data/avenues.json, data/*.geojson, img/*.jpg|png. No third-party tiles: every raster is rendered here from
Copernicus GLO-30, OpenStreetMap (ODbL) and Copernicus Sentinel-2 data.
"""
import argparse, json, math, pickle, datetime, os, warnings
warnings.filterwarnings("ignore")
import numpy as np, rasterio
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_bounds, Affine
from pyproj import Transformer
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import shape, mapping, box, LineString, Point
from shapely.ops import unary_union, transform as shp_transform
import sys
sys.path.insert(0, os.path.dirname(__file__))
import build_avenues as B

M = Transformer.from_crs(4326, 3857, always_xy=True)
W, E, S, N = B.BOUNDS["W"], B.BOUNDS["E"], B.BOUNDS["S"], B.BOUNDS["N"]
MX0, MY0 = M.transform(W, S); MX1, MY1 = M.transform(E, N)
PXW = 2400; PXH = int(round(PXW * (MY1 - MY0) / (MX1 - MX0)))
TR3857 = from_bounds(MX0, MY0, MX1, MY1, PXW, PXH)

def px(lon, lat, scale=1):
    x, y = M.transform(lon, lat)
    return ((x - MX0) / (MX1 - MX0) * PXW * scale, (MY1 - y) / (MY1 - MY0) * PXH * scale)

def r6(g, nd=5):
    return json.loads(json.dumps(mapping(g)), parse_float=lambda v: round(float(v), nd))

def fc(features): return {"type": "FeatureCollection", "features": features}

def utm_to_3857(arr, grid, resampling=Resampling.nearest, dtype=np.float32):
    out = np.zeros((PXH, PXW), dtype)
    reproject(arr.astype(dtype), out, src_transform=Affine(*grid["transform"]), src_crs=B.UTM, dst_transform=TR3857, dst_crs="EPSG:3857", resampling=resampling)
    return out

def basemap(cache, osm, fname):
    with rasterio.open(f"{cache}/dem.tif") as d:
        z = np.zeros((PXH, PXW), np.float32)
        reproject(rasterio.band(d, 1), z, dst_transform=TR3857, dst_crs="EPSG:3857", resampling=Resampling.bilinear)
    gpx = (MX1 - MX0) / PXW * math.cos(math.radians(47.55))
    gy, gx = np.gradient(z, gpx, gpx)
    sl = np.arctan(np.hypot(gx, gy) * 2.0); asp = np.arctan2(-gx, gy)
    hs = np.clip(np.sin(np.radians(45)) * np.cos(sl) + np.cos(np.radians(45)) * np.sin(sl) * np.cos(np.radians(315) - asp), 0, 1)
    t = np.clip((z - 10) / 150, 0, 1)[..., None]
    low = np.array([226, 232, 214]); high = np.array([214, 196, 160])
    rgb = (low * (1 - t) + high * t) * (0.55 + 0.55 * hs[..., None])
    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).convert("RGBA")
    S2 = 2
    ov = Image.new("RGBA", (PXW * S2, PXH * S2), (0, 0, 0, 0)); dr = ImageDraw.Draw(ov)
    def poly(g, fill):
        for p in getattr(g, "geoms", [g]):
            if p.geom_type != "Polygon" or p.is_empty: continue
            dr.polygon([px(x, y, S2) for x, y in p.exterior.coords], fill=fill)
    for kind, g in osm["cover"]:
        poly(g, (92, 140, 80, 150) if kind != "wetland" else (120, 160, 150, 90))
    for g in osm["resid"]: poly(g, (150, 120, 110, 140))
    for l, kind, nm in osm["water_lines"]:
        dr.line([px(x, y, S2) for x, y in l.coords], fill=(60, 120, 200, 230), width={"river": 6, "canal": 5}.get(kind, 3))
    order = ["track", "unclassified", "tertiary", "secondary", "primary", "trunk"]
    sty = {"track": ((140, 120, 90, 120), 1), "unclassified": ((255, 255, 255, 200), 3), "tertiary": ((255, 255, 255, 255), 4),
           "secondary": ((250, 215, 110, 255), 5), "primary": ((240, 160, 60, 255), 6), "trunk": ((220, 90, 50, 255), 7)}
    for cls in order:
        for ls, hw, ref, br, wid in osm["roads"]:
            if hw != cls: continue
            dr.line([px(x, y, S2) for x, y in ls.coords], fill=sty[cls][0], width=sty[cls][1])
    ov = ov.resize((PXW, PXH), Image.LANCZOS)
    img = Image.alpha_composite(img, ov).convert("RGB")
    img.save(fname, quality=80, optimize=True, progressive=True)
    return img

def overlay(mask_count, grid, rgb, fname, alpha=120):
    v = utm_to_3857(mask_count, grid)
    a = np.zeros((PXH, PXW, 4), np.uint8); a[..., :3] = rgb; a[..., 3] = np.where(v > 0, alpha, 0)
    Image.fromarray(a).save(fname, optimize=True)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--cache", required=True); ap.add_argument("--site", required=True)
    a = ap.parse_args()
    out = f"{a.site}/analysis/avenues-orikhiv"; os.makedirs(f"{out}/data", exist_ok=True); os.makedirs(f"{out}/img", exist_ok=True)
    st = pickle.load(open(f"{a.cache}/stage1.pkl", "rb"))
    grid = json.load(open(f"{a.cache}/grid.json"))
    osm = B.osm_layers(a.cache)
    # --- rasters
    base = basemap(a.cache, osm, f"{out}/img/basemap_terrain.jpg")
    s2 = Image.open(f"{a.cache}/s2_2026-08-17_sector20m.png").convert("RGB").resize((PXW, PXH), Image.LANCZOS)
    s2.save(f"{out}/img/basemap_s2_2026-08.jpg", quality=78, optimize=True, progressive=True)
    overlay(np.load(f"{a.cache}/v_from_ru.npy"), grid, (200, 40, 40), f"{out}/img/seen_from_south.png")
    overlay(np.load(f"{a.cache}/v_from_ua.npy"), grid, (30, 80, 200), f"{out}/img/seen_from_north.png")
    tpi = np.load(f"{a.cache}/tpi.npy")
    low = utm_to_3857(tpi, grid, Resampling.bilinear)
    lg = np.zeros((PXH, PXW, 4), np.uint8); lg[low < -5] = (40, 110, 170, 110); lg[low > 5] = (150, 90, 30, 90)
    Image.fromarray(lg).save(f"{out}/img/low_high_ground.png", optimize=True)
    # --- vectors
    front = st["front_ll"]; bb = box(W, S, E, N)
    fu = B.to_utm(front)
    bands = []
    for side, poly in (("UA-held side", st["ua_ll"]), ("RU-held side", st["ru_ll"])):
        pu = B.to_utm(poly.intersection(bb))
        prev = None
        for lo, hi, wgt, lab in B.BANDS[:3]:
            ring = fu.buffer(hi * 1000).intersection(pu)
            if lo: ring = ring.difference(fu.buffer(lo * 1000))
            g = B.to_ll(ring).simplify(0.001)
            if g.is_empty: continue
            bands.append(dict(type="Feature", geometry=r6(g, 4), properties=dict(side=side, lo_km=lo, hi_km=hi, weight=wgt, label=lab)))
    json.dump(fc(bands), open(f"{out}/data/bands.geojson", "w"))
    json.dump(fc([dict(type="Feature", geometry=r6(front.intersection(bb)), properties=dict(as_of=st["fdate"], ids=list(st["fprops"].keys()),
               confidence={k: v.get("confidence") for k, v in st["fprops"].items()}))]), open(f"{out}/data/front.geojson", "w"))
    # former reservoir outline (Sentinel-2, Sep 2021)
    bed = np.load(f"{a.cache}/bed2021.npy").astype(np.uint8)
    from rasterio.features import shapes
    polys = [shape(g) for g, v in shapes(bed, mask=bed > 0, transform=Affine(*grid["transform"])) if v == 1]
    bedg = B.to_ll(unary_union(polys).buffer(60).buffer(-60)).simplify(0.0015)
    json.dump(fc([dict(type="Feature", geometry=r6(bedg, 4), properties=dict(name="Kakhovka reservoir water surface, 8–10 Sep 2021 (Sentinel-2 NDWI)"))]), open(f"{out}/data/reservoir_2021.geojson", "w"))
    # settlements: our own front-line layer (status), deduplicated
    sf = json.load(open(f"{a.site}/layers/frontline/settlements_front.geojson"))
    seen = set(); sets = []
    for f in sf["features"]:
        x, y = f["geometry"]["coordinates"][:2]; p = f["properties"]
        k = (p.get("name_en"), round(x, 3), round(y, 3))
        if W <= x <= E and S <= y <= N and k not in seen:
            seen.add(k); sets.append(dict(type="Feature", geometry=dict(type="Point", coordinates=[round(x, 4), round(y, 4)]),
                         properties=dict(name=p.get("name_en"), status=p.get("status"), confidence=p.get("confidence"), date=p.get("date"))))
    json.dump(fc(sets), open(f"{out}/data/settlements.geojson", "w"))
    # avenues
    res = st["results"]
    def score_with(wo, wv, wc, key_v, segs):
        lens = np.array([s["km1"] - s["km0"] for s in segs])
        vals = np.array([100 * (wo * s["open"] + wv * s[key_v] + wc * s["crossing"]) * s["band_w"] for s in segs])
        return float((vals * lens).sum() / lens.sum())
    sens = {}
    for name, w in (("model 0.4/0.4/0.2", (.4, .4, .2)), ("equal thirds", (1 / 3, 1 / 3, 1 / 3)), ("no chokepoint term 0.5/0.5/0", (.5, .5, 0))):
        sens[name] = {r["id"]: dict(n2s=round(score_with(*w, "seen_from_south", r["segments"]), 1), s2n=round(score_with(*w, "seen_from_north", r["segments"]), 1)) for r in res}
    segf, crossf = [], []
    for r in res:
        for sg, line in zip(r["segments"], r["seg_lines"]):
            if len(line) < 2: continue
            segf.append(dict(type="Feature", geometry=dict(type="LineString", coordinates=line), properties=dict(id=r["id"], **{k: sg[k] for k in sg})))
        for c in r["crossings"]:
            crossf.append(dict(type="Feature", geometry=dict(type="Point", coordinates=c["lonlat"]), properties=dict(id=r["id"], km=c["km"], kind=c["kind"], name=c["name"])))
    json.dump(fc(segf), open(f"{out}/data/segments.geojson", "w")); json.dump(fc(crossf), open(f"{out}/data/crossings.geojson", "w"))
    avs = []
    for r in res:
        d = {k: r[k] for k in ("id", "name", "short", "axis", "mode", "roads", "summary", "crossings", "profile", "geometry")}
        d["segments"] = [{k: s[k] for k in ("seg", "km0", "km1", "open", "seen_from_south", "seen_from_north", "crossing", "dfront_km", "side", "band", "band_w", "te_n2s", "te_s2n", "de_n2s", "de_s2n", "z")} for s in r["segments"]]
        avs.append(d)
    meta = dict(title="Drone-era avenues of approach: Orikhiv–Stepnohirsk sector", generated=datetime.date.today().isoformat(),
                bounds=dict(west=W, east=E, south=S, north=N), front_line_as_of=st["fdate"], front_line_ids=list(st["fprops"].keys()),
                osm_snapshot=st["osm_base"], dem="Copernicus DEM GLO-30 (DSM), tile N47 E035, resampled to %d m UTM 36N" % B.RES,
                model=dict(formula="TE = 100 x (%.1f x Open + %.1f x Seen + %.1f x Crossing);  DE = TE x B(d)" % (B.W_OPEN, B.W_OBS, B.W_CHOKE),
                           weights=dict(open=B.W_OPEN, seen=B.W_OBS, crossing=B.W_CHOKE),
                           bands=[dict(lo_km=lo, hi_km=(hi if hi < 1e8 else None), weight=w, label=l) for lo, hi, w, l in B.BANDS],
                           observer=dict(n_per_side=[len(st["obs_ua"]), len(st["obs_ru"])], height_m=B.OBS_H, target_height_m=B.TGT_H, range_m=B.OBS_RANGE,
                                         search_band_m=list(B.OBS_BAND), min_spacing_m=3000, grid_m=B.RES),
                           sensitivity=sens),
                images=dict(width=PXW, height=PXH))
    json.dump(dict(meta=meta, avenues=avs), open(f"{out}/data/avenues.json", "w"), separators=(",", ":"))
    # --- Sentinel-2 comparison crops
    crops = {"robotyne": (35.74, 47.42, 35.90, 47.56, "Robotyne–Orikhiv axis"), "reservoir": (35.13, 47.44, 35.36, 47.63, "Kakhovka reservoir bed, Vasylivka–Stepnohirsk"),
             "stepnohirsk": (35.30, 47.50, 35.48, 47.61, "Kamianske–Stepnohirsk–Plavni")}
    dates = [("2021-09-10", "8–10 Sep 2021"), ("2023-09-25", "23–25 Sep 2023"), ("2026-08-17", "13–17 Aug 2026")]
    gx0, gy1 = M.transform(W, N)
    try: font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 22)
    except Exception: font = ImageFont.load_default()
    for k, (w0, s0, e0, n0, lab) in crops.items():
        for dt, dl in dates:
            im = Image.open(f"{a.cache}/s2_{dt}_sector20m.png")
            x0, y0 = M.transform(w0, n0); x1, y1 = M.transform(e0, s0)
            c = im.crop((int((x0 - gx0) / 20), int((gy1 - y0) / 20), int((x1 - gx0) / 20), int((gy1 - y1) / 20)))
            if c.width > 900: c = c.resize((900, int(c.height * 900 / c.width)), Image.LANCZOS)
            from PIL import ImageEnhance
            c = ImageEnhance.Contrast(ImageEnhance.Brightness(c).enhance(1.15)).enhance(1.15)
            dr = ImageDraw.Draw(c); dr.rectangle((0, 0, 260, 34), fill=(0, 0, 0)); dr.text((8, 5), dl, fill=(255, 255, 255), font=font)
            c.save(f"{out}/img/s2_{k}_{dt[:4]}.jpg", quality=80, optimize=True, progressive=True)
    json.dump(dict(crops={k: dict(bbox=v[:4], label=v[4]) for k, v in crops.items()}, dates=[dict(date=d, label=l) for d, l in dates]), open(f"{out}/data/s2_crops.json", "w"))
    print("ok", PXW, PXH, json.dumps(sens))

if __name__ == "__main__":
    main()
