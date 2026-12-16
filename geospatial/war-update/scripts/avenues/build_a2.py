#!/usr/bin/env python3
"""A2 deep dive: the former Kakhovka reservoir bed (drained since June 2023), Vasylivka-Stepnohirsk-Balabyne.

Builds analysis/avenues-orikhiv/a2/{data,img}/* from cached open inputs fetched by
fetch_a2_s2.py (Sentinel-2 L2A NDVI/NDWI, 20 m), fetch_a2_s1.py (Sentinel-1 RTC VV, 40 m, monthly),
fetch_a2_tci.py (Sentinel-2 true colour, 40 m), Copernicus GLO-30 (dem40.npy), the U.S. Army Map Service
1:250,000 sheet NL 36-3 "Zaporozh'ye" (Series N501, Edition 3-AMS, UT Austin PCL scan), OSM place nodes,
and the GeoKnight front line. Terrain analysis only: no targeting, no unit positions.
Usage: python3 build_a2.py --cache work/a2 --site site/geospatial/war-update --evidence research/a2_evidence.json
"""
import argparse, json, glob, math, datetime, warnings
warnings.filterwarnings("ignore")
import numpy as np, rasterio
from rasterio.warp import reproject, Resampling
from rasterio.transform import Affine, from_origin
from rasterio import features
from pyproj import Transformer
from scipy import ndimage as ndi
from shapely.geometry import shape, LineString, Point, box, mapping
from shapely.ops import linemerge, unary_union, split, transform as shp_transform
from PIL import Image
Image.MAX_IMAGE_PIXELS = None

AOI = dict(W=34.40, S=47.38, E=35.45, N=47.78)
UTM = "EPSG:32636"
FWD = Transformer.from_crs(4326, 32636, always_xy=True)
INV = Transformer.from_crs(32636, 4326, always_xy=True)
FRONT_IDS = ["f060", "f059", "f058", "f057", "f076", "f000"]
H_BED, H_BED_ALT = 5.0, 12.0     # assumed flat bed surface (m a.s.l.) and the sensitivity case
CANOPY_H = 3.0                   # willow/reed canopy height used to block ground LOS (R36: willows ~3 m by May 2024)
OBS_H, OBS_RANGE, SHORE_BAND, N_OBS = 5.0, 12000.0, 3000.0, 25
TGT_FOOT, TGT_VEH = 2.0, 3.0
DENSE = 0.5                      # NDVI threshold for dense green cover (same as the main avenues page)
VV_WATER, VV_WET = -18.0, -15.0  # Sentinel-1 VV dB thresholds: open water / low-backscatter wet or smooth ground
PERM_MONTHS = 12                 # of 18 months -> persistent water (today's channels)
PASS_T = (0.04, 0.10)            # passability indicator thresholds
NDVI_CLASSES = [("water", -9, 0.02, "#2b6cb0"), ("bare", 0.02, 0.25, "#d9c79e"), ("sparse", 0.25, DENSE, "#9ccc65"), ("dense", DENSE, 9, "#1b5e20")]
S2_DATES = [("2023-06", "Jun 2023 (2 weeks after the dam breach)"), ("2024-08", "Aug 2024"), ("2025-08", "Aug 2025"), ("2026-08", "Aug 2026"), ("latest", "1 Dec 2026 (latest clear, leaf-off)")]
W_OPEN, W_SEEN, W_CROSS = 0.4, 0.4, 0.2
BANDS = [(0, 10, 1.0, "radio FPV (typical)"), (10, 20, 0.75, "fibre-optic FPV, heavy bomber multicopters"),
         (20, 40, 0.5, "loitering munitions (Lancet-class), mid-range strike/recon"), (40, 1e9, 0.25, "long-range recon/strike")]
# AMS NL 36-3 neatline corners measured on the PCL scan (pixel x, y) -> lon, lat. Sheet grid is UTM zone 36, so pixel->UTM36 is affine.
AMS_GCP = [((315, 311), (34, 48)), ((289, 3797.5), (34, 47)), ((5063.5, 3802), (36, 47)), ((4997.6, 316), (36, 48))]
PLACES = {"Prymorske": "Prymorske", "Plavni": "Plavni", "Kamianske": "Kamianske", "Kamyanske": "Kamianske", "Stepnohirsk": "Stepnohirsk",
          "Malokaterynivka": "Malokaterynivka", "Balabyne": "Balabyne", "Vasylivka": "Vasylivka"}

def ginfo(p):
    j = json.load(open(p)); return Affine(*j["transform"]), tuple(j["shape"])

def warp(a, str_, dtr, dshape, rs=Resampling.average, scrs=UTM, dcrs=UTM, nodata=np.nan):
    out = np.full(dshape, nodata, np.float32)
    reproject(a.astype(np.float32), out, src_transform=str_, src_crs=scrs, dst_transform=dtr, dst_crs=dcrs, resampling=rs, src_nodata=np.nan, dst_nodata=nodata)
    return out

def web_grid(width=1600):
    m = Transformer.from_crs(4326, 3857, always_xy=True)
    x0, y0 = m.transform(AOI["W"], AOI["S"]); x1, y1 = m.transform(AOI["E"], AOI["N"])
    res = (x1 - x0) / width; h = int(round((y1 - y0) / res))
    return from_origin(x0, y1, res, res), (h, width)

def to_web(a, tr, rs=Resampling.nearest):
    wtr, wsh = web_grid(); return warp(a, tr, wtr, wsh, rs=rs, dcrs="EPSG:3857")

def save_cls(path, cls, colors, alpha=200):
    """cls: float grid with class index (nan = transparent); colors: list of hex."""
    h, w = cls.shape; rgba = np.zeros((h, w, 4), np.uint8)
    for i, c in enumerate(colors):
        if c is None: continue
        m = cls == i; rgba[m, :3] = [int(c[k:k + 2], 16) for k in (1, 3, 5)]; rgba[m, 3] = alpha
    Image.fromarray(rgba).quantize(colors=max(2, len(colors) + 1), method=Image.Quantize.FASTOCTREE).save(path, optimize=True)

def viewshed(z, res, obs, tgt_h, hidden=None, maxr=OBS_RANGE, nrays=1440):
    h, w = z.shape; cnt = np.zeros((h, w), np.uint8)
    steps = np.arange(1, int(maxr / res) + 1) * res
    ang = np.linspace(0, 2 * np.pi, nrays, endpoint=False); R = 6371000.0 * 4 / 3
    for (r0, c0) in obs:
        zo = z[r0, c0] + OBS_H
        rr = (r0 - np.outer(np.sin(ang), steps) / res).round().astype(int); cc = (c0 + np.outer(np.cos(ang), steps) / res).round().astype(int)
        ok = (rr >= 0) & (rr < h) & (cc >= 0) & (cc < w); rr2 = np.clip(rr, 0, h - 1); cc2 = np.clip(cc, 0, w - 1)
        zz = z[rr2, cc2] - steps ** 2 / (2 * R)
        sg = (zz - zo) / steps; st = (zz + tgt_h - zo) / steps
        prev = np.concatenate([np.full((nrays, 1), -np.inf), np.maximum.accumulate(sg, axis=1)[:, :-1]], axis=1)
        vis = (st >= prev) & ok
        if hidden is not None: vis &= ~hidden[rr2, cc2]
        seen = np.zeros((h, w), bool); seen[rr2[vis], cc2[vis]] = True; cnt += seen
    return cnt

def vec(mask, tr, simplify_m, min_area_m2=0):
    geoms = [shape(g) for g, v in features.shapes(mask.astype(np.uint8), mask=mask.astype(bool), transform=tr) if v == 1]
    geoms = [g for g in geoms if g.area >= min_area_m2]
    u = unary_union(geoms).simplify(simplify_m)
    return shp_transform(lambda x, y, z=None: INV.transform(x, y), u)

def rnd(g, nd=5):
    def r(c): return [round(c[0], nd), round(c[1], nd)]
    m = mapping(g)
    def walk(x):
        if isinstance(x, (list, tuple)) and x and isinstance(x[0], (int, float)): return r(x)
        return [walk(y) for y in x]
    return dict(type=m["type"], coordinates=walk(m["coordinates"]))

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--cache", required=True); ap.add_argument("--site", required=True); ap.add_argument("--evidence", required=True)
    a = ap.parse_args(); C = a.cache; SITE = a.site; OUT = f"{SITE}/analysis/avenues-orikhiv/a2"
    import os; os.makedirs(f"{OUT}/data", exist_ok=True); os.makedirs(f"{OUT}/img", exist_ok=True)
    tr20, sh20 = ginfo(f"{C}/s2_ndvi_2026-08.json"); tr40, sh40 = ginfo(f"{C}/dem40.json")
    px20, px40 = 400.0 / 1e6, 1600.0 / 1e6   # km2 per cell
    out = dict(meta=dict(title="A2 deep dive: the former Kakhovka reservoir bed", generated=datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%MZ"),
                         aoi=AOI, wording="former reservoir bed, drained since June 2023"))

    # ---- 1. former reservoir bed (Sentinel-2 NDWI >= 0, Sep 2021, largest connected water body, holes < 2 km2 filled)
    w21 = np.load(f"{C}/s2_ndwi_2021-09.npy").astype(np.float32)
    lab, n = ndi.label((w21 >= 0) & (w21 != -128)); sz = np.bincount(lab.ravel()); sz[0] = 0; bed = lab == sz.argmax()
    hl, _ = ndi.label(ndi.binary_fill_holes(bed) & ~bed); hs = np.bincount(hl.ravel()); bed |= np.isin(hl, np.where(hs < 5000)[0][1:])
    bed40 = warp(bed, tr20, tr40, sh40) >= 0.5
    bed_km2 = float(bed.sum() * px20)
    bed_ll = vec(ndi.binary_opening(bed40, iterations=1), tr40, 60, 2e5)
    json.dump(dict(type="FeatureCollection", features=[dict(type="Feature", properties=dict(name="Former reservoir footprint (Sentinel-2, Sep 2021)"), geometry=rnd(bed_ll))]), open(f"{OUT}/data/bed.geojson", "w"))

    # A2 route (from the main page) densified
    av = json.load(open(f"{SITE}/analysis/avenues-orikhiv/data/avenues.json")); A2 = [x for x in av["avenues"] if x["id"] == "A2"][0]
    line_u = LineString([FWD.transform(*c) for c in A2["geometry"]["coordinates"]]); L = line_u.length
    sx = np.array([line_u.interpolate(d).x for d in np.arange(0, L, 10.0)]); sy = np.array([line_u.interpolate(d).y for d in np.arange(0, L, 10.0)]); skm = np.arange(0, L, 10.0) / 1000
    def samp(arr, tr):
        r = ((tr.f - sy) / -tr.e).astype(int); c = ((sx - tr.c) / tr.a).astype(int)
        return arr[np.clip(r, 0, arr.shape[0] - 1), np.clip(c, 0, arr.shape[1] - 1)]
    corridor = np.zeros(sh20, bool)
    corridor_geom = line_u.buffer(2000)
    corridor = features.rasterize([(corridor_geom, 1)], out_shape=sh20, transform=tr20).astype(bool) & bed

    # ---- 2. vegetation series
    veg = []; wimgs = {}
    for d, lbl in S2_DATES:
        v = np.load(f"{C}/s2_ndvi_{d}.npy"); meta = json.load(open(f"{C}/s2_ndvi_{d}.json"))
        nd = v == -128; f = v.astype(np.float32) / 100
        cls = np.full(sh20, np.nan, np.float32)
        row = dict(key=d, label=lbl, items=[dict(id=i["id"], date=i["date"], cloud=i["cloud"], share=i["filled"]) for i in meta["items"]], classes={}, corridor={})
        for i, (nm, lo, hi, col) in enumerate(NDVI_CLASSES):
            m = (f >= lo) & (f < hi) & ~nd & bed; cls[m] = i
            row["classes"][nm] = round(float(m.sum() * px20), 1); row["corridor"][nm] = round(float((m & corridor).sum() * px20), 1)
        row["nodata_km2"] = round(float((nd & bed).sum() * px20), 1)
        row["dense_share"] = round(row["classes"]["dense"] / bed_km2, 3)
        row["corridor_dense_share"] = round(row["corridor"]["dense"] / float(corridor.sum() * px20), 3)
        veg.append(row)
        save_cls(f"{OUT}/img/veg_{d}.png", to_web(cls, tr20), [c[3] for c in NDVI_CLASSES])
        if d == "2026-08": dense26 = (f >= DENSE) & ~nd
        if d == "latest": cur_water20 = (f < 0.0) & ~nd
        if d == "2026-08": water_aug26 = (f < 0.0) & ~nd
    out["vegetation"] = dict(bed_km2=round(bed_km2, 1), corridor_km2=round(float(corridor.sum() * px20), 1), classes=[dict(key=c[0], lo=c[1], hi=c[2], color=c[3]) for c in NDVI_CLASSES], series=veg)

    # ---- 3. Sentinel-1 monthly water / wet
    s1m = {}
    for p in glob.glob(f"{C}/s1_meta_*.json"):
        for m in json.load(open(p))["months"]: s1m[m["month"]] = m
    months = sorted(s1m)
    wat = {}; wet = {}
    for m in months:
        db = np.load(f"{C}/s1_vv_{m}.npy").astype(np.float32) / 2; db[db == -64] = np.nan
        wat[m] = (db < VV_WATER) & bed40; wet[m] = (db >= VV_WATER) & (db < VV_WET) & bed40
    cnt = sum(wat[m].astype(np.uint8) for m in months); perm = cnt >= PERM_MONTHS
    wetcnt = sum((wat[m] | wet[m]).astype(np.uint8) for m in months)
    nb = float(bed40.sum()); rows = []
    for m in months:
        sw = float((wat[m] & ~perm).sum() / nb); wt = float((wet[m] & ~perm).sum() / nb); idx = sw + 0.5 * wt
        cl = "drier" if idx < PASS_T[0] else ("mixed" if idx < PASS_T[1] else "wetter")
        rs = samp(wat[m] | wet[m], tr40); rw = samp(wat[m], tr40)
        rows.append(dict(month=m, date=s1m[m]["date"], orbit=s1m[m]["relative_orbit"], water_pct=round(100 * float(wat[m].sum() / nb), 1),
                         seasonal_water_pct=round(100 * sw, 1), wet_pct=round(100 * wt, 1), index_pct=round(100 * idx, 1), cls=cl,
                         route_wet_or_water_pct=round(100 * float(rs.mean()), 1), route_water_pct=round(100 * float(rw.mean()), 1)))
    perm_km2 = float(perm.sum() * px40)
    freq = np.full(sh40, np.nan, np.float32); freq[bed40 & (cnt == 0)] = np.nan
    freq[bed40 & (cnt >= 1) & (cnt <= 5)] = 0; freq[bed40 & (cnt >= 6) & (cnt < PERM_MONTHS)] = 1; freq[bed40 & perm] = 2
    save_cls(f"{OUT}/img/water_freq.png", to_web(freq, tr40), ["#90caf9", "#42a5f5", "#0d47a1"], 220)
    snap = {}
    for m in ("2026-04", "2026-08"):
        if m in wat:
            s = np.full(sh40, np.nan, np.float32); s[wet[m]] = 0; s[wat[m]] = 1
            save_cls(f"{OUT}/img/s1_{m}.png", to_web(s, tr40), ["#ffb74d", "#1565c0"], 220); snap[m] = f"img/s1_{m}.png"
    out["water"] = dict(months=rows, perm_km2=round(perm_km2, 1), perm_months=PERM_MONTHS, n_months=len(months), thresholds=dict(water_db=VV_WATER, wet_db=VV_WET, pass_pct=[100 * PASS_T[0], 100 * PASS_T[1]]), snapshots=snap,
                        cal=[dict(cm=cm, rows=[r for r in rows if r["month"][5:] == f"{cm:02d}"]) for cm in range(1, 13)])

    # ---- 4. pre-1956 channels from AMS NL 36-3
    t = FWD; P = np.array([[p[0], p[1], 1] for p, _ in AMS_GCP]); U = np.array([t.transform(*ll) for _, ll in AMS_GCP])
    A, *_ = np.linalg.lstsq(P, U, rcond=None); resid = float(np.abs(P @ A - U).max())
    Ainv = np.linalg.inv(np.c_[A, [0, 0, 1]])
    im = Image.open(f"{C}/ams_nl36-3.jpg")
    corners = np.array([[*t.transform(AOI[k1], AOI[k2]), 1] for k1 in ("W", "E") for k2 in ("S", "N")]) @ Ainv
    x0, y0 = int(corners[:, 0].min()) - 20, int(corners[:, 1].min()) - 20; x1, y1 = int(corners[:, 0].max()) + 20, int(corners[:, 1].max()) + 20
    rgb = np.asarray(im.crop((x0, y0, x1, y1)).convert("RGB")).astype(np.int16)
    blue = (rgb[..., 2] - rgb[..., 0] > 45) & (rgb[..., 2] > 110)
    cl_ = ndi.binary_closing(blue, np.ones((3, 3))); lab, n = ndi.label(cl_); szs = ndi.sum(cl_, lab, range(1, n + 1))
    keep = np.zeros(n + 1, bool); keep[1:] = szs >= 400; amsw = keep[lab]
    marsh = (ndi.uniform_filter(blue.astype(np.float32), 31) > 0.10) & ~amsw
    marsh = ndi.binary_opening(marsh, iterations=3)
    def ams_to_grid(mask, tr, sh):
        res = np.zeros(sh, bool); cols = np.arange(sh[1])
        for r in range(sh[0]):
            X = tr.c + (cols + .5) * tr.a; Y = np.full_like(X, tr.f + (r + .5) * tr.e)
            px = Ainv[0, 0] * X + Ainv[1, 0] * Y + Ainv[2, 0] - x0; py = Ainv[0, 1] * X + Ainv[1, 1] * Y + Ainv[2, 1] - y0
            ok = (px >= 0) & (px < mask.shape[1]) & (py >= 0) & (py < mask.shape[0])
            res[r, ok] = mask[py[ok].astype(int), px[ok].astype(int)]
        return res
    near_bed = ndi.binary_dilation(bed, iterations=50)   # old footprint + 1 km
    ams20 = ams_to_grid(amsw, tr20, sh20) & near_bed; marsh20 = ams_to_grid(marsh, tr20, sh20) & near_bed
    a_img = np.full(sh20, np.nan, np.float32); a_img[marsh20] = 0; a_img[ams20] = 1
    save_cls(f"{OUT}/img/ams_1950s.png", to_web(a_img, tr20), ["#80deea", "#0d47a1"], 200)
    # today's water (S2, 1 Dec 2026, NDVI < 0) inside the bed, objects >= 1 ha
    cw = cur_water20 & bed; lab, n = ndi.label(cw); s_ = np.bincount(lab.ravel()); s_[0] = 0; cw = np.isin(lab, np.where(s_ >= 25)[0])
    c_img = np.full(sh20, np.nan, np.float32); c_img[cw] = 0
    save_cls(f"{OUT}/img/water_2026-12.png", to_web(c_img, tr20), ["#00b0ff"], 230)
    d_ams = ndi.distance_transform_edt(~ams20) * 20
    # width statistics of today's main channel (largest open-water body in the bed) along its centre ridge
    lab_c, _ = ndi.label(cw); s_c = np.bincount(lab_c.ravel()); s_c[0] = 0; main_c = lab_c == s_c.argmax()
    e_main = ndi.distance_transform_edt(main_c) * 20; ridge = main_c & (e_main == ndi.maximum_filter(e_main, 5)) & (e_main >= 20)
    wd = 2 * e_main[ridge]
    other = cw & ~main_c; e_o = ndi.distance_transform_edt(other) * 20; ro = other & (e_o == ndi.maximum_filter(e_o, 5)) & (e_o >= 10); wo = 2 * e_o[ro]
    widths = dict(main_p10=int(round(np.percentile(wd, 10), -1)), main_median=int(round(np.median(wd), -1)), main_p90=int(round(np.percentile(wd, 90), -1)),
                  main_km2=round(float(main_c.sum() * px20), 1), other_median=int(round(np.median(wo), -1)) if len(wo) else None, other_p90=int(round(np.percentile(wo, 90), -1)) if len(wo) else None,
                  note="2 x distance-to-bank on the channel centre ridge; 20 m pixels, so widths below ~40 m are not resolved")
    out["channels"] = dict(source="U.S. Army Map Service, Eastern Europe 1:250,000, Series N501, sheet NL 36-3 'Zaporozh'ye', Edition 3-AMS (printed 1-58; compiled 1947 from earlier Soviet/German mapping); scan: University of Texas at Austin, Perry-Castañeda Library",
                           url="https://maps.lib.utexas.edu/maps/ams/eastern_europe/txu-oclc-6519747-nl36-3.jpg",
                           georef=dict(method="4 neatline corners -> UTM zone 36 affine (the sheet carries the UTM 36 grid)", max_residual_m=round(resid, 0), datum_note="sheet datum not WGS84; expect ~100-300 m offsets"),
                           ams_water_km2_in_bed=round(float((ams20 & bed).sum() * px20), 1), ams_marsh_km2_in_bed=round(float((marsh20 & bed).sum() * px20), 1),
                           water_2026_12_km2=round(float(cw.sum() * px20), 1),
                           water_2026_12_within_200m_of_ams_pct=round(100 * float((cw & (d_ams <= 200)).sum() / max(1, cw.sum())), 1),
                           widths=widths,
                           water_2026_12_within_500m_of_ams_pct=round(100 * float((cw & (d_ams <= 500)).sum() / max(1, cw.sum())), 1))

    # ---- 5. crossings along A2
    edt = ndi.distance_transform_edt(cw) * 20
    on = samp(cw, tr20); onams = samp(ams20, tr20); dams = samp(d_ams, tr20); perm_s = samp(perm, tr40); cnt_s = samp(cnt, tr40)
    def runs(mask, gap=3):
        idx = np.where(mask)[0]; rr = []
        if len(idx) == 0: return rr
        s = idx[0]; p = idx[0]
        for i in idx[1:]:
            if i - p > gap: rr.append((s, p)); s = i
            p = i
        rr.append((s, p)); return rr
    named = A2.get("crossings", [])
    cross = []
    for s, e in runs(on):
        mid = (s + e) // 2; lon, lat = INV.transform(sx[mid], sy[mid])
        wperp = 2 * float(samp(edt, tr20)[s:e + 1].max())
        near = None
        for c0 in named:
            x, y = FWD.transform(*c0["lonlat"])
            if math.hypot(x - sx[mid], y - sy[mid]) < 700: near = c0.get("name") or c0.get("kind")
        cross.append(dict(km=round(float(skm[mid]), 2), along_m=int((e - s + 1) * 10), width_m=int(round(max(wperp, 20), -1)), lonlat=[round(lon, 4), round(lat, 4)],
                          old_channel_within_m=int(round(float(dams[s:e + 1].min()), -1)), s1_water_months=int(cnt_s[s:e + 1].max()), persistent=bool(perm_s[s:e + 1].any()), name=near))
    old = []
    for s, e in runs(onams):
        mid = (s + e) // 2; lon, lat = INV.transform(sx[mid], sy[mid])
        old.append(dict(km=round(float(skm[mid]), 2), along_m=int((e - s + 1) * 10), lonlat=[round(lon, 4), round(lat, 4)], water_today=bool(on[max(0, s - 10):e + 11].any())))
    wetrun = []
    for s, e in runs(cnt_s >= 6, gap=5):
        if (e - s + 1) * 10 < 100: continue
        mid = (s + e) // 2; lon, lat = INV.transform(sx[mid], sy[mid])
        wetrun.append(dict(km0=round(float(skm[s]), 2), km1=round(float(skm[e]), 2), along_m=int((e - s + 1) * 10), lonlat=[round(lon, 4), round(lat, 4)], max_months=int(cnt_s[s:e + 1].max())))
    s1wet = samp(wetcnt, tr40)
    for s, e in runs(s1wet >= 9, gap=5):
        if (e - s + 1) * 10 < 100: continue
        mid = (s + e) // 2; lon, lat = INV.transform(sx[mid], sy[mid])
        wetrun.append(dict(km0=round(float(skm[s]), 2), km1=round(float(skm[e]), 2), along_m=int((e - s + 1) * 10), lonlat=[round(lon, 4), round(lat, 4)], max_months=int(s1wet[s:e + 1].max()), kind="water or wet >= 9 of 18 months"))
    out["crossings"] = dict(today=cross, old=old, wet_stretches=wetrun, route_osm_crossings=len(named), note="Widths: perpendicular estimate = 2 x the largest distance-to-bank inside the crossing (Sentinel-2 20 m pixels, 1 Dec 2026); channels under ~20-40 m are missed.")

    # ---- 6. overwatch from the banks
    z = np.load(f"{C}/dem40.npy").astype(np.float32)
    z_bed_glo = float(np.nanmedian(z[bed40]))
    zb = z.copy(); zb[bed40] = H_BED
    za = z.copy(); za[bed40] = H_BED_ALT
    dense40 = (warp(dense26 & bed, tr20, tr40, sh40) >= 0.5) & bed40
    zc = zb.copy(); zc[dense40] += CANOPY_H
    fr = json.load(open(f"{SITE}/layers/frontline/front_latest.json"))["as_of"]
    fg = json.load(open(f"{SITE}/layers/frontline/front_{fr}.geojson"))
    parts = {f["properties"]["id"]: shape(f["geometry"]) for f in fg["features"] if f["properties"].get("id") in FRONT_IDS}
    fl = linemerge(unary_union(list(parts.values())))
    bb = box(AOI["W"] - .5, AOI["S"] - .5, AOI["E"] + .5, AOI["N"] + .5)
    if fl.geom_type != "LineString": fl = max(fl.geoms, key=lambda g: g.length)
    cs = list(fl.coords)
    def ext(p, q):
        dx, dy = p[0] - q[0], p[1] - q[1]; n_ = math.hypot(dx, dy) or 1
        return (p[0] + dx / n_ * 1.5, p[1] + dy / n_ * 1.5)
    fl_ext = LineString([ext(cs[0], cs[1])] + cs + [ext(cs[-1], cs[-2])])
    pieces = split(bb, fl_ext)
    fl_in = fl.intersection(box(AOI["W"], AOI["S"], AOI["E"], AOI["N"]))
    if fl_in.geom_type != "LineString": fl_in = linemerge(fl_in)
    ua_poly = [p for p in pieces.geoms if p.contains(Point(34.65, 47.65))][0]
    ua_u = shp_transform(lambda x, y, z=None: FWD.transform(x, y), ua_poly)
    ua40 = features.rasterize([(ua_u, 1)], out_shape=sh40, transform=tr40).astype(bool)
    land = ~bed40 & np.isfinite(z)
    lab, n = ndi.label(land, np.ones((3, 3)))
    def comp_at(lon, lat):
        x, y = FWD.transform(lon, lat); r = int((tr40.f - y) / 40); c = int((x - tr40.c) / 40); return lab[r, c]
    right = lab == comp_at(34.6492, 47.6491)  # Marhanets
    groups = {"ua_right": land & right, "ua_left": land & ~right & ua40, "ru_left": land & ~right & ~ua40}
    dshore = ndi.distance_transform_edt(~bed40) * 40
    mx = ndi.maximum_filter(np.nan_to_num(z, nan=-999), size=25)
    obs = {}
    for g, m in groups.items():
        cand = np.argwhere(m & (dshore <= SHORE_BAND) & (z == mx))
        cand = sorted(cand.tolist(), key=lambda rc: -z[rc[0], rc[1]]); ch = []
        for r, c in cand:
            if all(math.hypot((r - q[0]) * 40, (c - q[1]) * 40) > 3000 for q in ch): ch.append((r, c))
            if len(ch) >= N_OBS: break
        obs[g] = ch
    V = {}
    for g in groups:
        V[(g, "foot")] = viewshed(zc, 40.0, obs[g], TGT_FOOT, hidden=dense40)
        V[(g, "veh")] = viewshed(zb, 40.0, obs[g], TGT_VEH)
        V[(g, "veh_alt")] = viewshed(za, 40.0, obs[g], TGT_VEH)
    def cov(m): return round(100 * float((m & bed40).sum() / nb), 1)
    ua_f = (V[("ua_right", "foot")] + V[("ua_left", "foot")]) > 0; ru_f = V[("ru_left", "foot")] > 0
    ua_v = (V[("ua_right", "veh")] + V[("ua_left", "veh")]) > 0; ru_v = V[("ru_left", "veh")] > 0
    ua_a = (V[("ua_right", "veh_alt")] + V[("ua_left", "veh_alt")]) > 0; ru_a = V[("ru_left", "veh_alt")] > 0
    shore = {g: m & ndi.binary_dilation(bed40, iterations=1) for g, m in groups.items()}
    dist = {g: ndi.distance_transform_edt(~s) * 40 for g, s in shore.items()}
    d_ua = np.minimum(dist["ua_right"], dist["ua_left"]); d_ru = dist["ru_left"]
    def band(d): return dict(le10=cov(d <= 10000), b10_20=cov((d > 10000) & (d <= 20000)), gt20=cov(d > 20000))
    out["overwatch"] = dict(assumption=f"Bed treated as flat at {H_BED:.0f} m a.s.l. (GLO-30 shows the old reservoir surface, median {z_bed_glo:.1f} m, inside the footprint); sensitivity case {H_BED_ALT:.0f} m. Observers: up to {N_OBS} generic bank high points per bank group within {SHORE_BAND/1000:.0f} km of the old shoreline, >= 3 km apart, eye {OBS_H:.0f} m; range {OBS_RANGE/1000:.0f} km; refraction 4/3 earth.",
        observers={g: len(o) for g, o in obs.items()},
        foot=dict(target_m=TGT_FOOT, canopy_m=CANOPY_H, ua=cov(ua_f), ru=cov(ru_f), both=cov(ua_f & ru_f), none=cov(~ua_f & ~ru_f), ua_right=cov(V[("ua_right", "foot")] > 0), ua_left=cov(V[("ua_left", "foot")] > 0)),
        vehicle=dict(target_m=TGT_VEH, ua=cov(ua_v), ru=cov(ru_v), both=cov(ua_v & ru_v), none=cov(~ua_v & ~ru_v), ua_right=cov(V[("ua_right", "veh")] > 0), ua_left=cov(V[("ua_left", "veh")] > 0)),
        vehicle_alt_bed=dict(bed_m=H_BED_ALT, ua=cov(ua_a), ru=cov(ru_a)),
        rings=dict(ua=band(d_ua), ru=band(d_ru), ua_right=band(dist["ua_right"]), dense_canopy_share_of_bed=round(float(dense40.sum() / nb), 3)))
    for key, (u_, r_) in {"foot": (ua_f, ru_f), "veh": (ua_v, ru_v)}.items():
        o = np.full(sh40, np.nan, np.float32); o[bed40] = 3; o[bed40 & u_ & ~r_] = 0; o[bed40 & r_ & ~u_] = 1; o[bed40 & u_ & r_] = 2
        save_cls(f"{OUT}/img/overwatch_{key}.png", to_web(o, tr40), ["#1e88e5", "#e53935", "#8e24aa", "#9e9e9e"], 170)
    rings = []
    for g, d in (("UA-held banks", d_ua), ("Russian-held left bank", d_ru)):
        for km in (10, 20):
            m = ndi.binary_opening(d <= km * 1000, iterations=2)
            gg = vec(m, tr40, 150, 5e6)
            inner = box(AOI["W"] + .005, AOI["S"] + .004, AOI["E"] - .005, AOI["N"] - .004)   # drop the edges where the grid ends
            rings.append(dict(type="Feature", properties=dict(side=g, km=km), geometry=rnd(gg.boundary.intersection(inner), 4)))
    json.dump(dict(type="FeatureCollection", features=rings), open(f"{OUT}/data/rings.geojson", "w"))

    # ---- 7. rescore A2 (per-km segments, same weights and drone bands as the main page)
    s_dense = samp(dense26, tr20); s_bed = samp(bed, tr20)
    seen_foot = {"n2s": samp(ru_f, tr40), "s2n": samp(ua_f, tr40)}; seen_veh = {"n2s": samp(ru_v, tr40), "s2n": samp(ua_v, tr40)}
    s_wetfreq = samp(wetcnt, tr40); s_ams = onams
    flu = shp_transform(lambda x, y, z=None: FWD.transform(x, y), fl)
    dfront = np.array([flu.distance(Point(x, y)) for x, y in zip(sx[::10], sy[::10])]) / 1000
    dfront = np.repeat(dfront, 10)[:len(sx)]
    cross_km = [c["km"] for c in cross]; old_km = [c["km"] for c in old]
    def bandw(dk):
        for lo, hi, w_, lb in BANDS:
            if lo <= dk < hi: return w_, lb
        return BANDS[-1][2], BANDS[-1][3]
    segs = []; nkm = int(math.ceil(L / 1000))
    for k in range(nkm):
        m = (skm >= k) & (skm < k + 1)
        if m.sum() < 5: continue
        cf = 1.0 if any(k <= x < k + 1 for x in cross_km) else 0.0
        cm = 1.0 if any(k <= x < k + 1 for x in cross_km + old_km) else 0.0
        going = float((s_dense[m] | (s_wetfreq[m] >= 6) | on[m]).mean())
        Bw, Bl = bandw(float(dfront[m].mean()))
        sg = dict(km0=k, km1=round(min(k + 1, L / 1000), 2), open_foot=round(float((~s_dense[m]).mean()), 3), going_veh=round(going, 3), cross_foot=int(cf), cross_veh=int(cm),
                  dfront_km=round(float(dfront[m].mean()), 1), band_w=Bw, in_bed=round(float(s_bed[m].mean()), 2))
        for dr in ("n2s", "s2n"):
            sf = float(seen_foot[dr][m].mean()); sv = float(seen_veh[dr][m].mean())
            sg[f"seen_foot_{dr}"] = round(sf, 3); sg[f"seen_veh_{dr}"] = round(sv, 3)
            sg[f"foot_{dr}"] = round(100 * (W_OPEN * sg["open_foot"] + W_SEEN * sf + W_CROSS * cf) * Bw, 1)
            sg[f"veh_{dr}"] = round(100 * (W_OPEN * going + W_SEEN * sv + W_CROSS * cm) * Bw, 1)
        segs.append(sg)
    def mean(k): return round(float(np.mean([s[k] for s in segs])), 1)
    monthly = []
    for r_ in rows:
        mth = r_["month"]; wm = samp(wat[mth] | wet[mth], tr40)
        vals = []
        for k in range(nkm):
            m = (skm >= k) & (skm < k + 1)
            if m.sum() < 5: continue
            going = float((s_dense[m] | wm[m] | on[m]).mean()); cm = 1.0 if any(k <= x < k + 1 for x in cross_km + old_km) else 0.0
            vals.append(100 * (W_OPEN * going + W_SEEN * float(seen_veh["s2n"][m].mean()) + W_CROSS * cm) * bandw(float(dfront[m].mean()))[0])
        monthly.append(dict(month=mth, veh_s2n=round(float(np.mean(vals)), 1)))
    out["rescore"] = dict(segments=segs, foot_n2s=mean("foot_n2s"), foot_s2n=mean("foot_s2n"), veh_n2s=mean("veh_n2s"), veh_s2n=mean("veh_s2n"),
                          main_page=dict(de_n2s=A2["summary"]["de_n2s"], de_s2n=A2["summary"]["de_s2n"]), monthly_veh_s2n=monthly,
                          route_km=round(L / 1000, 1), route_dense_share=round(float(s_dense.mean()), 3), route_in_bed=round(float(s_bed.mean()), 3),
                          route_crossings_today=len(cross), route_old_channels=len(old))
    out["route"] = dict(type="Feature", properties=dict(id="A2"), geometry=A2["geometry"])
    out["front"] = dict(type="Feature", properties=dict(as_of=fr, ids=FRONT_IDS), geometry=rnd(fl_in, 4))

    # ---- 8. evidence (text sources; place names only, nothing geolocated by the sources)
    ev = json.load(open(a.evidence)); pl = json.load(open(f"{C}/places.json"))["elements"]
    coords = {}
    for e in pl:
        nm = e["tags"].get("name:en") or e["tags"].get("name")
        if nm in PLACES.values() and e["tags"].get("place") in ("town", "village"):
            if nm == "Kamianske" and e["lon"] < 35: continue
            coords[nm] = [round(e["lon"], 4), round(e["lat"], 4)]
    items = []; mentions = {}
    for e in ev:
        ps = []
        for p in e.get("places", []):
            for k, v in PLACES.items():
                if k.lower() in p.lower() and v in coords and v not in ps: ps.append(v)
        for p in ps: mentions.setdefault(p, []).append(e["id"])
        items.append(dict(id=e["id"], date=e["date"], publisher=e["publisher"], url=e["url"], alt_url=e.get("alt_url"), quote=e.get("quote"), quote_en=e.get("quote_translation"),
                          tier=e.get("source_tier"), confirmation=e.get("confirmation"), geolocation=e.get("geolocation_by_source"), places=ps,
                          reports=(e.get("reports") or "")[:600], notes=(e.get("notes") or "")[:400]))
    out["evidence"] = dict(items=items, places=[dict(name=k, lonlat=coords[k], items=v) for k, v in mentions.items()])
    out["places_ref"] = {k: coords[k] for k in coords}
    json.dump(out, open(f"{OUT}/data/a2.json", "w"), ensure_ascii=False, separators=(",", ":"))

    # basemaps: hillshade and Sentinel-2 true colour (Aug 2026), EPSG:3857 JPEG
    gy, gx = np.gradient(np.nan_to_num(z, nan=0), 40, 40); sl = np.arctan(np.hypot(gx, gy) * 3); asp = np.arctan2(-gx, gy)
    hs = np.clip(np.sin(np.radians(45)) * np.cos(sl) + np.cos(np.radians(45)) * np.sin(sl) * np.cos(np.radians(315) - asp), 0, 1)
    hsw = to_web(hs, tr40, Resampling.bilinear); bw = to_web(bed40.astype(np.float32), tr40) > 0.5
    base = np.dstack([hsw * 200 + 40] * 3); base[bw] = base[bw] * 0.6 + np.array([120, 150, 190]) * 0.4
    Image.fromarray(np.clip(np.nan_to_num(base, nan=255), 0, 255).astype(np.uint8)).save(f"{OUT}/img/base_terrain.jpg", quality=70, optimize=True)
    tci = np.load(f"{C}/tci_2026-08.npy")
    rgbw = np.dstack([to_web(tci[i].astype(np.float32), tr40, Resampling.bilinear) for i in range(3)])
    rgbw = np.clip(np.nan_to_num(rgbw, nan=0) * 1.6, 0, 255).astype(np.uint8)
    Image.fromarray(rgbw).save(f"{OUT}/img/base_s2_2026-08.jpg", quality=72, optimize=True)
    print(json.dumps(dict(wet=out["crossings"]["wet_stretches"], oldc=out["crossings"]["old"], widths=widths, bed=out["vegetation"]["bed_km2"], veg=[(r["key"], r["classes"], r["dense_share"], r["corridor_dense_share"]) for r in veg], perm=perm_km2,
                          channels=out["channels"], cross=cross, old=len(old), overwatch={k: v for k, v in out["overwatch"].items() if k != "assumption"}, obs=out["overwatch"]["observers"],
                          rescore={k: v for k, v in out["rescore"].items() if k not in ("segments", "monthly_veh_s2n")}, zbed=z_bed_glo, ev_places=out["evidence"]["places"]), ensure_ascii=False))

if __name__ == "__main__":
    main()
