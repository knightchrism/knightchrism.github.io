"""Mark roads on one NAIP chip with a pretrained TorchGeo U-Net.

Center: 30.340 N, 81.590 W. The Census geocoder places that point in
Jacksonville city, Duval County. OpenStreetMap places it on Gamewell Road
in Arlington Hills (32211), east of the St. Johns River.

I ran this on a CPU. One 512 by 512 chip. No training.

    python3 -m venv .venv
    source .venv/bin/activate
    pip install torchgeo planetary-computer pystac-client rasterio pillow
    python infer.py
"""

import time

import numpy as np
import planetary_computer as pc
import rasterio
import torch
from PIL import Image
from pystac_client import Client
from rasterio.enums import Resampling
from rasterio.warp import transform as warp_transform
from rasterio.windows import bounds as window_bounds
from rasterio.windows import from_bounds
from torchgeo.models import Unet_Weights, unet

LON = -81.590
LAT = 30.340
SIZE_M = 512
SIZE_PX = 512
# A second point, downtown at the Main Street Bridge, used only as a check.
DOWNTOWN = (-81.6586, 30.3248)


def find_naip(lon, lat):
    catalog = Client.open("https://planetarycomputer.microsoft.com/api/stac/v1")
    search = catalog.search(
        collections=["naip"],
        intersects={"type": "Point", "coordinates": [lon, lat]},
        datetime="2025-01-01/2025-12-31",
        query={"gsd": {"lt": 0.5}},
    )
    item = sorted(search.items(), key=lambda it: it.datetime, reverse=True)[0]
    href = pc.sign(item).assets["image"].href
    return item, href


def read_chip(href, lon, lat):
    """Read SIZE_M meters on a side and resample to SIZE_PX at about 1 meter."""
    with rasterio.open(href) as src:
        x, y = warp_transform("EPSG:4326", src.crs, [lon], [lat])
        x, y = x[0], y[0]
        half = SIZE_M / 2.0
        window = from_bounds(x - half, y - half, x + half, y + half, src.transform)
        window = window.round_offsets().round_lengths()
        data = src.read(
            window=window,
            out_shape=(src.count, SIZE_PX, SIZE_PX),
            resampling=Resampling.bilinear,
        )
        left, bottom, right, top = window_bounds(window, src.transform)
        transform = rasterio.transform.from_bounds(left, bottom, right, top, SIZE_PX, SIZE_PX)
        return data, src.crs, transform, (left, bottom, right, top), (src.res, src.dtypes[0])


def predict(model, weights, data, device):
    # NAIP band order on Planetary Computer is R, G, B, NIR.
    # The weight transform is Normalize(mean=0, std=255): divide by 255.
    tensor = torch.from_numpy(data.astype("float32"))
    tensor = weights.transforms(tensor).unsqueeze(0).to(device)
    with torch.inference_mode():
        t0 = time.perf_counter()
        logits = model(tensor)
        if device == "cuda":
            torch.cuda.synchronize()
        elapsed = time.perf_counter() - t0
    pred = logits.argmax(dim=1).squeeze(0).cpu().numpy().astype("uint8")
    return pred, elapsed


def main():
    print("torch", torch.__version__, "cuda", torch.cuda.is_available())
    item, href = find_naip(LON, LAT)
    print("scene", item.id, "date", item.datetime.date(), "gsd_m", item.properties.get("gsd"))

    data, crs, transform, box, src_info = read_chip(href, LON, LAT)
    print("source_res_m", src_info[0], "dtype", src_info[1])
    print("chip", data.shape, "min", int(data.min()), "max", int(data.max()))
    print("crs", crs)
    print("bounds_m", [round(v, 2) for v in box])
    print("pixel_m", round(abs(transform.a), 4), round(abs(transform.e), 4))

    weights = Unet_Weights.NAIP_RGBN_RESNET18_CHESAPEAKERSC
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = unet(weights=weights).to(device).eval()
    pred, elapsed = predict(model, weights, data, device)
    road = int((pred == 1).sum())
    print("device", device, "forward_s", round(elapsed, 2))
    print("road_px", road, "of", pred.size, "frac", round(road / pred.size, 4))

    # Same chip, no divide-by-255, so I can say what that mistake does.
    raw = torch.from_numpy(data.astype("float32")).unsqueeze(0).to(device)
    with torch.inference_mode():
        raw_pred = model(raw).argmax(dim=1).squeeze(0).cpu().numpy()
    print("without_normalize_road_px", int((raw_pred == 1).sum()))

    profile = {
        "driver": "GTiff",
        "dtype": "uint8",
        "count": 1,
        "height": SIZE_PX,
        "width": SIZE_PX,
        "crs": crs,
        "transform": transform,
        "compress": "deflate",
        "tiled": True,
    }
    with rasterio.open("arlington-roads.tif", "w", **profile) as dst:
        dst.write(pred, 1)
        dst.set_band_description(1, "0 background, 1 road")

    rgb_profile = dict(profile)
    rgb_profile["count"] = 4
    with rasterio.open("arlington-naip-1m.tif", "w", **rgb_profile) as dst:
        dst.write(data)
        for i, name in enumerate(("Red", "Green", "Blue", "NIR"), start=1):
            dst.set_band_description(i, name)

    rgb = np.transpose(data[:3], (1, 2, 0))
    gold = np.array([201, 162, 39], dtype=np.float32)
    overlay = rgb.astype(np.float32)
    mask = pred == 1
    overlay[mask] = overlay[mask] * 0.35 + gold * 0.65
    overlay = overlay.astype(np.uint8)
    Image.fromarray(np.concatenate([rgb, overlay], axis=1)).save("before-after.png", optimize=True)
    print("wrote arlington-roads.tif arlington-naip-1m.tif before-after.png")

    # Downtown check, same scene family, same model. Not the figure.
    d_item, d_href = find_naip(*DOWNTOWN)
    d_data, _, _, _, _ = read_chip(d_href, *DOWNTOWN)
    d_pred, _ = predict(model, weights, d_data, device)
    print("downtown_scene", d_item.id, "road_px", int((d_pred == 1).sum()), "of", d_pred.size)


if __name__ == "__main__":
    main()
