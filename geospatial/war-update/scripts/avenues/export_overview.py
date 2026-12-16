#!/usr/bin/env python3
"""Static overview map (PNG) of the sector with avenues drawn. Usage: export_overview.py SITE/geospatial/war-update OUT.png"""
import json, sys, math
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
import matplotlib.patheffects
from matplotlib.patches import Polygon as MPoly
from PIL import Image
from pyproj import Transformer
site, outpng = sys.argv[1], sys.argv[2]
d = f"{site}/analysis/avenues-orikhiv"
A = json.load(open(f"{d}/data/avenues.json")); m = A["meta"]; b = m["bounds"]
M = Transformer.from_crs(4326, 3857, always_xy=True)
x0, y0 = M.transform(b["west"], b["south"]); x1, y1 = M.transform(b["east"], b["north"])
img = Image.open(f"{d}/img/basemap_terrain.jpg")
fig = plt.figure(figsize=(16, 10.6), dpi=110); ax = fig.add_axes([0.01, 0.07, 0.98, 0.86])
ax.imshow(img, extent=(x0, x1, y0, y1), interpolation="bilinear")
def P(c): return M.transform(*c)
COL = {"A1": "#d7263d", "A2": "#1b998b", "A3": "#2e86ab", "A4": "#f46036", "A5": "#7b2cbf", "A6": "#222222"}
for f in json.load(open(f"{d}/data/bands.geojson"))["features"]:
    pr = f["properties"]; g = f["geometry"]
    polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
    col = "#c0392b" if pr["side"].startswith("RU") else "#2c6fbb"
    alpha = {0: .16, 10: .09, 20: .04}[pr["lo_km"]]
    for p in polys:
        ax.add_patch(MPoly([P(c) for c in p[0]], closed=True, fc=col, ec=col, alpha=alpha, lw=.6))
res = json.load(open(f"{d}/data/reservoir_2021.geojson"))["features"][0]["geometry"]
for p in (res["coordinates"] if res["type"] == "MultiPolygon" else [res["coordinates"]]):
    ax.add_patch(MPoly([P(c) for c in p[0]], closed=True, fc="none", ec="#2b6cb0", lw=1.2, ls="--"))
for f in json.load(open(f"{d}/data/front.geojson"))["features"]:
    g = f["geometry"]; lines = g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]
    for l in lines:
        xs, ys = zip(*[P(c) for c in l]); ax.plot(xs, ys, color="#111", lw=3.2); ax.plot(xs, ys, color="#ffd400", lw=1.6, ls=(0, (4, 2)))
for av in A["avenues"]:
    xs, ys = zip(*[P(c) for c in av["geometry"]["coordinates"]])
    ax.plot(xs, ys, color="white", lw=6.5, solid_capstyle="round"); ax.plot(xs, ys, color=COL[av["id"]], lw=3.6, solid_capstyle="round")
    i = len(xs) // 5 if av["id"] != "A6" else len(xs) // 2
    ax.annotate(av["id"], (xs[i], ys[i]), fontsize=13, weight="bold", color="white", ha="center", va="center",
                bbox=dict(boxstyle="round,pad=0.25", fc=COL[av["id"]], ec="white", lw=1.5))
for f in json.load(open(f"{d}/data/crossings.geojson"))["features"]:
    x, y = P(f["geometry"]["coordinates"]); ax.plot(x, y, marker="D", ms=5, mfc="#ffd400", mec="#111", mew=.8)
for f in json.load(open(f"{d}/data/settlements.geojson"))["features"]:
    n = f["properties"]["name"]
    if n in ("Orikhiv", "Stepnohirsk", "Prymorske", "Kamianske", "Vasylivka", "Robotyne", "Pavlivka", "Mala Tokmachka", "Novodanylivka", "Stepove", "Mali Shcherbaky", "Malokaterynivka", "Lukianivske", "Novoandriivka", "Verbove", "Plavni"):
        x, y = P(f["geometry"]["coordinates"]); ax.plot(x, y, "o", ms=4, color="#111")
        ax.text(x + 500, y + 300, n, fontsize=9.5, weight="bold", color="#111", path_effects=[matplotlib.patheffects.withStroke(linewidth=3, foreground="white")])
import matplotlib.patheffects
ax.set_xlim(x0, x1); ax.set_ylim(y0, y1); ax.set_xticks([]); ax.set_yticks([])
# scale bar (10 km ground at 47.55N)
k = 10000 / math.cos(math.radians(47.55)); sx, sy = x0 + 2500, y0 + 2500
ax.plot([sx, sx + k], [sy, sy], color="black", lw=4); ax.text(sx + k / 2, sy + 700, "10 km", ha="center", fontsize=10, weight="bold")
ax.annotate("N", xy=(x1 - 2500, y1 - 2000), xytext=(x1 - 2500, y1 - 6000), ha="center", fontsize=14, weight="bold", arrowprops=dict(arrowstyle="-|>", lw=2, color="black"))
fig.text(0.01, 0.955, m["title"], fontsize=17, weight="bold")
fig.text(0.01, 0.935, "Avenues A1–A6, approximate drone reach bands from the front line (blue: Ukrainian-held side, red: Russian-held side; 0–10, 10–20, 20–40 km), stream/bridge crossings (yellow diamonds), 2021 reservoir shoreline (dashed). Front line as of %s (GeoKnight, confidence C/D in this sector)." % m["front_line_as_of"], fontsize=9.2)
from matplotlib.lines import Line2D
h = [Line2D([0], [0], color=COL[a["id"]], lw=4, label=a["id"] + " " + a["short"]) for a in A["avenues"]]
ax.legend(handles=h, loc="lower right", fontsize=9, framealpha=.9)
fig.text(0.01, 0.045, "Analytical terrain model, not a measurement and not a targeting product. Bounds %.2f–%.2f E, %.2f–%.2f N." % (b["west"], b["east"], b["south"], b["north"]), fontsize=8.5)
fig.text(0.01, 0.025, "Data: Copernicus DEM GLO-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; map data © OpenStreetMap contributors (ODbL); contains modified Copernicus Sentinel data 2021; front line © GeoKnight GIS. geoknightgis.com", fontsize=7.5)
plt.savefig(outpng, dpi=110); print("saved", outpng)
