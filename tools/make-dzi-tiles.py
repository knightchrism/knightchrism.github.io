#!/usr/bin/env python3
"""Build a Deep Zoom (DZI) tile pyramid in WebP from a large poster render.
Usage: mktiles.py SOURCE OUTDIR_BASE NAME [TILE=512] [QUALITY=80]
Writes OUTDIR_BASE/NAME.dzi and OUTDIR_BASE/NAME_files/<level>/<col>_<row>.webp
"""
import sys, os, math
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
src, outbase, name = sys.argv[1], sys.argv[2], sys.argv[3]
T = int(sys.argv[4]) if len(sys.argv) > 4 else 512
Q = int(sys.argv[5]) if len(sys.argv) > 5 else 80
im = Image.open(src).convert("RGB")
W, H = im.size
maxlevel = math.ceil(math.log2(max(W, H)))
files = os.path.join(outbase, name + "_files")
for L in range(maxlevel + 1):
    f = 2 ** (maxlevel - L)
    w, h = max(1, math.ceil(W / f)), max(1, math.ceil(H / f))
    lvl = im if f == 1 else im.resize((w, h), Image.LANCZOS)
    d = os.path.join(files, str(L)); os.makedirs(d, exist_ok=True)
    for c in range(math.ceil(w / T)):
        for r in range(math.ceil(h / T)):
            x0, y0 = c * T, r * T
            x1, y1 = min(w, x0 + T), min(h, y0 + T)
            lvl.crop((x0, y0, x1, y1)).save(os.path.join(d, f"{c}_{r}.webp"), "WEBP", quality=Q, method=6)
os.makedirs(outbase, exist_ok=True)
with open(os.path.join(outbase, name + ".dzi"), "w") as fh:
    fh.write('<?xml version="1.0" encoding="UTF-8"?>\n'
             f'<Image xmlns="http://schemas.microsoft.com/deepzoom/2008" Format="webp" Overlap="0" TileSize="{T}">'
             f'<Size Width="{W}" Height="{H}"/></Image>\n')
print(name, W, H, "levels", maxlevel + 1)
