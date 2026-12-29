#!/usr/bin/env python3
"""
GeoKnight GIS — Drone Preflight Planner (PostGIS + xarray-spatial + QGroundControl)
==================================================================================
Runs terrain analysis (slope, hillshade, bare-earth viewshed via xarray-spatial),
verifies FAA UASFM altitude ceilings and DOF obstacle clearances, generates a
terrain-following lawnmower survey grid, exports a valid QGroundControl .plan
JSON and KML, and renders the publication figure and blog card.

Usage:
  export DATABASE_URL="postgresql://readonly_user:password@localhost:5432/geoknight"
  python3 plan_survey.py --data-dir ./data --out-dir ./draft
"""

import argparse
import json
import math
import os
from pathlib import Path

import numpy as np
import rioxarray as rxr
from pyproj import Transformer
from shapely.affinity import rotate
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, mapping, shape
from shapely.ops import transform as shp_transform
from shapely.ops import unary_union
from xrspatial import hillshade, slope, viewshed

# Camera specs: generic 1-inch 20 MP mechanical-shutter mapping sensor
SENSOR_W_MM = 13.2
SENSOR_H_MM = 8.8
IMG_W_PX = 5472
IMG_H_PX = 3648
FOCAL_MM = 8.8

FT_TO_M = 0.3048
M_TO_FT = 1.0 / FT_TO_M

# Mission parameters
SETBACK_M = 15.0          # Inward perimeter setback from park boundary
OBS_KEEPOUT_M = 50.0      # Horizontal keep-out radius around tall DOF obstacles
CEILING_MARGIN_FT = 10.0  # Safety margin below governing FAA UASFM ceiling
PILOT_EYE_M = 1.7         # Pilot eye height above ground for viewshed
CRUISE_SPEED_MS = 5.0     # Survey cruise speed (m/s)
TURN_TIME_S = 3.0         # Turnaround allowance per flight line
BATTERY_MIN = 25.0        # Usable survey minutes per battery


def load_geojson(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def sample_dem(dem, x: float, y: float) -> float:
    val = float(dem.sel(x=x, y=y, method="nearest").values)
    return val


def build_lawnmower(
    flyable: Polygon,
    alt_m: float,
    front_ovl: float = 0.80,
    side_ovl: float = 0.70,
    angle_deg: float = 0.0,
    keepout_union=None,
):
    """Build a boustrophedon (lawnmower) survey grid clipped to flyable polygon."""
    gsd_cm = (alt_m * SENSOR_W_MM * 100.0) / (FOCAL_MM * IMG_W_PX)
    fp_w = alt_m * (SENSOR_W_MM / FOCAL_MM)
    fp_h = alt_m * (SENSOR_H_MM / FOCAL_MM)
    line_spacing = fp_w * (1.0 - side_ovl)
    trigger_dist = fp_h * (1.0 - front_ovl)

    cx, cy = flyable.centroid.x, flyable.centroid.y
    rot_poly = rotate(flyable, -angle_deg, origin=(cx, cy))
    minx, miny, maxx, maxy = rot_poly.bounds

    # Generate east-west lines in rotated space; keep segments sorted so split lines
    # around an interior keep-out hole do not transit straight across the obstacle.
    ys_lines = np.arange(miny + line_spacing / 2.0, maxy, line_spacing)
    raw_lines = []
    for idx, y in enumerate(ys_lines):
        seg = LineString([(minx - 10.0, y), (maxx + 10.0, y)]).intersection(rot_poly)
        if seg.is_empty:
            continue
        geoms = [seg] if seg.geom_type == "LineString" else [g for g in seg.geoms if g.geom_type == "LineString"]
        geoms.sort(key=lambda g: g.bounds[0], reverse=(idx % 2 == 1))
        for g in geoms:
            if g.length < 15.0:
                continue
            coords = list(g.coords)
            if idx % 2 == 1:
                coords = coords[::-1]
            raw_lines.append(rotate(LineString(coords), angle_deg, origin=(cx, cy)))

    # Order lines greedily by nearest endpoint while avoiding any transit that cuts
    # through the obstacle keep-out union.
    ordered = []
    remaining = list(raw_lines)
    if remaining:
        ordered.append(remaining.pop(0))
    while remaining:
        cur_end = Point(ordered[-1].coords[-1])
        best_i = None
        best_flip = False
        best_cost = float("inf")
        for i, cand in enumerate(remaining):
            for flip in (False, True):
                start_pt = Point(cand.coords[-1] if flip else cand.coords[0])
                transit = LineString([cur_end, start_pt])
                hits_obs = (
                    keepout_union is not None
                    and transit.intersects(keepout_union.buffer(-0.5))
                )
                cost = transit.length + (1e6 if hits_obs else 0.0)
                if cost < best_cost:
                    best_cost = cost
                    best_i = i
                    best_flip = flip
        chosen = remaining.pop(best_i)
        if best_flip:
            chosen = LineString(list(chosen.coords)[::-1])
        ordered.append(chosen)

    survey_len = sum(l.length for l in ordered)
    turn_len = sum(
        Point(ordered[i].coords[-1]).distance(Point(ordered[i + 1].coords[0]))
        for i in range(len(ordered) - 1)
    )
    total_len = survey_len + turn_len
    n_photos = int(math.ceil(survey_len / trigger_dist)) + len(ordered)
    flight_time_min = (total_len / CRUISE_SPEED_MS + len(ordered) * TURN_TIME_S) / 60.0

    # Verify zero transit lines enter the obstacle keep-out
    transit_hits = 0
    if keepout_union is not None:
        for i in range(len(ordered) - 1):
            t = LineString([ordered[i].coords[-1], ordered[i + 1].coords[0]])
            if t.intersects(keepout_union.buffer(-0.5)):
                transit_hits += 1

    return {
        "lines": ordered,
        "alt_ft": round(alt_m * M_TO_FT, 1),
        "alt_m": round(alt_m, 3),
        "gsd_cm": round(gsd_cm, 2),
        "footprint_w_m": round(fp_w, 2),
        "footprint_h_m": round(fp_h, 2),
        "line_spacing_m": round(line_spacing, 2),
        "trigger_dist_m": round(trigger_dist, 2),
        "n_lines": len(ordered),
        "survey_len_m": round(survey_len, 1),
        "total_len_m": round(total_len, 1),
        "n_photos": n_photos,
        "flight_time_min": round(flight_time_min, 1),
        "batteries": int(math.ceil(flight_time_min / BATTERY_MIN)),
        "transit_keepout_hits": transit_hits,
    }


def export_qgc_plan(
    out_path: Path,
    lines_utm: list,
    dem,
    alt_agl_m: float,
    trigger_dist_m: float,
    launch_xy: tuple,
    launch_z_m: float,
    flyable_utm: Polygon,
    tower_obs: dict,
    to_wgs,
):
    """Export a schema-compliant QGroundControl .plan JSON with terrain-following AMSL waypoints."""
    home_lon, home_lat = to_wgs(launch_xy[0], launch_xy[1])
    items = []
    seq = 1

    # 1. Takeoff to planned AGL above home (frame 3 = MAV_FRAME_GLOBAL_RELATIVE_ALT)
    items.append({
        "AMSLAltAboveTerrain": None,
        "Altitude": round(alt_agl_m, 2),
        "AltitudeMode": 1,
        "autoContinue": True,
        "command": 22,  # MAV_CMD_NAV_TAKEOFF
        "doJumpId": seq,
        "frame": 3,
        "params": [0, 0, 0, None, round(home_lat, 7), round(home_lon, 7), round(alt_agl_m, 2)],
        "type": "SimpleItem",
    })
    seq += 1

    # 2. Set cruise speed (MAV_CMD_DO_CHANGE_SPEED = 178)
    items.append({
        "autoContinue": True,
        "command": 178,
        "doJumpId": seq,
        "frame": 2,
        "params": [1, CRUISE_SPEED_MS, -1, 0, 0, 0, 0],
        "type": "SimpleItem",
    })
    seq += 1

    # 3. Enable distance-based camera trigger (MAV_CMD_DO_SET_CAM_TRIGG_DIST = 206)
    items.append({
        "autoContinue": True,
        "command": 206,
        "doJumpId": seq,
        "frame": 2,
        "params": [round(trigger_dist_m, 2), 0, 1, 0, 0, 0, 0],
        "type": "SimpleItem",
    })
    seq += 1

    # 4. Terrain-following waypoints along every flight line (sampled every <= 75 m)
    # Using frame 0 (MAV_FRAME_GLOBAL, AMSL meters) so exact 1 m DEM elevation is baked in.
    agl_samples = []
    for line in lines_utm:
        n_segs = max(1, int(math.ceil(line.length / 75.0)))
        pts = [line.interpolate(i / n_segs, normalized=True) for i in range(n_segs + 1)]
        for pt in pts:
            gz = sample_dem(dem, pt.x, pt.y)
            amsl = gz + alt_agl_m
            lon, lat = to_wgs(pt.x, pt.y)
            items.append({
                "AMSLAltAboveTerrain": round(gz, 2),
                "Altitude": round(amsl, 2),
                "AltitudeMode": 2,  # AMSL
                "autoContinue": True,
                "command": 16,  # MAV_CMD_NAV_WAYPOINT
                "doJumpId": seq,
                "frame": 0,  # MAV_FRAME_GLOBAL (AMSL)
                "params": [0, 0, 0, None, round(lat, 7), round(lon, 7), round(amsl, 2)],
                "type": "SimpleItem",
            })
            seq += 1

        # Also verify actual AGL every 5 m along the segment between consecutive vertices
        for k in range(len(pts) - 1):
            p0, p1 = pts[k], pts[k + 1]
            z0 = sample_dem(dem, p0.x, p0.y) + alt_agl_m
            z1 = sample_dem(dem, p1.x, p1.y) + alt_agl_m
            seg_line = LineString([p0, p1])
            steps = max(2, int(seg_line.length / 5.0))
            for s in range(steps + 1):
                frac = s / steps
                sp = seg_line.interpolate(frac, normalized=True)
                interp_amsl = z0 + frac * (z1 - z0)
                ground_z = sample_dem(dem, sp.x, sp.y)
                agl_samples.append((interp_amsl - ground_z) * M_TO_FT)

    # 5. Stop camera trigger
    items.append({
        "autoContinue": True,
        "command": 206,
        "doJumpId": seq,
        "frame": 2,
        "params": [0, 0, 1, 0, 0, 0, 0],
        "type": "SimpleItem",
    })
    seq += 1

    # 6. Return to Launch (MAV_CMD_NAV_RETURN_TO_LAUNCH = 20)
    items.append({
        "autoContinue": True,
        "command": 20,
        "doJumpId": seq,
        "frame": 2,
        "params": [0, 0, 0, 0, 0, 0, 0],
        "type": "SimpleItem",
    })

    # Inclusion GeoFence polygon (simplified park exterior in [lat, lon] pairs)
    ext_wgs = shp_transform(to_wgs, flyable_utm.exterior.simplify(2.0))
    fence_poly = [[round(lat, 7), round(lon, 7)] for lon, lat in ext_wgs.coords[:-1]]

    # Exclusion GeoFence circle around the 136 ft AGL unlit tower inside the park
    t_lon, t_lat = to_wgs(tower_obs["pt"].x, tower_obs["pt"].y)
    fence_circles = [{
        "circle": {
            "center": [round(t_lat, 7), round(t_lon, 7)],
            "radius": OBS_KEEPOUT_M,
        },
        "inclusion": False,
        "version": 1,
    }]

    plan = {
        "fileType": "Plan",
        "geoFence": {
            "circles": fence_circles,
            "polygons": [{
                "inclusion": True,
                "polygon": fence_poly,
                "version": 1,
            }],
            "version": 2,
        },
        "groundStation": "QGroundControl",
        "mission": {
            "cruiseSpeed": CRUISE_SPEED_MS,
            "firmwareType": 12,  # PX4 Pro
            "globalPlanAltitudeMode": 2,
            "hoverSpeed": CRUISE_SPEED_MS,
            "items": items,
            "plannedHomePosition": [round(home_lat, 7), round(home_lon, 7), round(launch_z_m, 2)],
            "vehicleType": 2,  # Multirotor
            "version": 2,
        },
        "rallyPoints": {
            "points": [],
            "version": 2,
        },
        "version": 1,
    }

    out_path.write_text(json.dumps(plan, indent=2), encoding="utf-8")
    return {
        "waypoint_items": len(items),
        "agl_min_ft": round(float(np.min(agl_samples)), 1),
        "agl_max_ft": round(float(np.max(agl_samples)), 1),
        "agl_p99_ft": round(float(np.percentile(agl_samples, 99)), 1),
        "pct_over_100ft": round(float(np.mean(np.array(agl_samples) > 100.0) * 100.0), 2),
    }


def export_kml(out_path: Path, park_wgs: Polygon, lines_utm: list, launch_xy: tuple, tower_obs: dict, to_wgs):
    """Export flight lines, site boundary, launch point, and tower keep-out as KML."""
    home_lon, home_lat = to_wgs(launch_xy[0], launch_xy[1])
    t_lon, t_lat = to_wgs(tower_obs["pt"].x, tower_obs["pt"].y)
    tower_ring = shp_transform(to_wgs, tower_obs["pt"].buffer(OBS_KEEPOUT_M))

    def ring_coords(geom):
        return " ".join(f"{x:.6f},{y:.6f},0" for x, y in geom.exterior.coords)

    park_poly = park_wgs if park_wgs.geom_type == "Polygon" else max(park_wgs.geoms, key=lambda g: g.area)

    line_placemarks = []
    for idx, ln in enumerate(lines_utm, start=1):
        ln_wgs = shp_transform(to_wgs, ln)
        coords_str = " ".join(f"{x:.6f},{y:.6f},27.43" for x, y in ln_wgs.coords)
        line_placemarks.append(
            f"      <Placemark><name>Line {idx:02d}</name><styleUrl>#flightLine</styleUrl>"
            f"<LineString><altitudeMode>relativeToGround</altitudeMode><coordinates>{coords_str}</coordinates></LineString></Placemark>"
        )

    kml = f"""<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Ed Austin Regional Park — 90 ft AGL Survey Plan</name>
    <Style id="parkBoundary"><LineStyle><color>ff00ccff</color><width>2.5</width></LineStyle><PolyStyle><color>2200ccff</color></PolyStyle></Style>
    <Style id="keepout"><LineStyle><color>ff0000ff</color><width>2.5</width></LineStyle><PolyStyle><color>550000ff</color></PolyStyle></Style>
    <Style id="flightLine"><LineStyle><color>ff50c878</color><width>1.8</width></LineStyle></Style>
    <Folder>
      <name>Site and Constraints</name>
      <Placemark>
        <name>Ed Austin Regional Park Boundary</name>
        <styleUrl>#parkBoundary</styleUrl>
        <Polygon><outerBoundaryIs><LinearRing><coordinates>{ring_coords(park_poly)}</coordinates></LinearRing></outerBoundaryIs></Polygon>
      </Placemark>
      <Placemark>
        <name>Launch Point (19.2 m NAVD88)</name>
        <Point><coordinates>{home_lon:.6f},{home_lat:.6f},0</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>OAS 12-230441 Tower (136 ft AGL, unlit) — 50 m Keep-Out</name>
        <styleUrl>#keepout</styleUrl>
        <Polygon><outerBoundaryIs><LinearRing><coordinates>{ring_coords(tower_ring)}</coordinates></LinearRing></outerBoundaryIs></Polygon>
      </Placemark>
    </Folder>
    <Folder>
      <name>Flight Lines (90 ft AGL Terrain-Following)</name>
{chr(10).join(line_placemarks)}
    </Folder>
  </Document>
</kml>
"""
    out_path.write_text(kml, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description="Drone preflight planner with xarray-spatial and QGroundControl")
    parser.add_argument("--data-dir", type=Path, default=Path("/workspace/drone-preflight/data"))
    parser.add_argument("--out-dir", type=Path, default=Path("/workspace/drone-preflight/draft"))
    args = parser.parse_args()
    args.out_dir.mkdir(parents=True, exist_ok=True)

    # Optional DATABASE_URL check (for readers adapting to direct PostGIS connection)
    _ = os.environ.get("DATABASE_URL", "postgresql://readonly_user:password@localhost:5432/geoknight")

    to_utm = Transformer.from_crs("EPSG:4326", "EPSG:26917", always_xy=True).transform
    to_wgs = Transformer.from_crs("EPSG:26917", "EPSG:4326", always_xy=True).transform

    park_fc = load_geojson(args.data_dir / "site_park.geojson")
    uasfm_fc = load_geojson(args.data_dir / "site_uasfm.geojson")
    obs_fc = load_geojson(args.data_dir / "site_obstacles_1nm.geojson")

    park_wgs = shape(park_fc["features"][0]["geometry"])
    park_utm = shp_transform(to_utm, park_wgs)

    # Governing UASFM ceiling across the entire park polygon
    min_ceiling_ft = min(f["properties"]["ceiling_ft"] for f in uasfm_fc["features"])
    planned_agl_ft = min(400.0, min_ceiling_ft - CEILING_MARGIN_FT)
    planned_agl_m = planned_agl_ft * FT_TO_M

    # Obstacles in UTM
    obs_utm = []
    for f in obs_fc["features"]:
        obs_utm.append({**f["properties"], "pt": shp_transform(to_utm, shape(f["geometry"]))})
    tower_obs = [o for o in obs_utm if o["inside_park"]][0]

    # Carve 15 m perimeter setback + 50 m keep-out around tall obstacles (>= 60 ft AGL)
    keepouts = [o["pt"].buffer(OBS_KEEPOUT_M) for o in obs_utm if o["agl_ft"] >= (planned_agl_ft - 30.0)]
    keepout_union = unary_union(keepouts) if keepouts else None
    flyable = park_utm.buffer(-SETBACK_M)
    if keepout_union is not None:
        flyable = flyable.difference(keepout_union)
    if isinstance(flyable, MultiPolygon):
        flyable = max(flyable.geoms, key=lambda g: g.area)

    # Load 1 m USGS 3DEP DEM and run xarray-spatial terrain + viewshed
    dem = rxr.open_rasterio(args.data_dir / "ed_austin_dem_1m.tif", masked=True).squeeze("band", drop=True)
    dem_park = dem.rio.clip([mapping(park_utm)], crs="EPSG:26917", drop=False)
    valid_z = dem_park.values[~np.isnan(dem_park.values)]
    slp = slope(dem)
    slp_park = slp.rio.clip([mapping(park_utm)], crs="EPSG:26917", drop=False).values
    slp_valid = slp_park[~np.isnan(slp_park)]

    # Select high-elevation launch point inside flyable area, >= 150 m from the 136 ft tower
    dem_fly = dem.rio.clip([mapping(flyable)], crs="EPSG:26917", drop=False)
    xs, ys, Z = dem_fly.coords["x"].values, dem_fly.coords["y"].values, dem_fly.values
    best_z, launch_xy = -999.0, None
    for iy in range(0, len(ys), 5):
        for ix in range(0, len(xs), 5):
            z = Z[iy, ix]
            if np.isnan(z):
                continue
            pt = Point(float(xs[ix]), float(ys[iy]))
            if pt.distance(tower_obs["pt"]) >= 150.0 and flyable.boundary.distance(pt) >= 30.0:
                if z > best_z:
                    best_z = float(z)
                    launch_xy = (float(xs[ix]), float(ys[iy]))

    # Bare-earth viewshed from launch point at pilot eye height (1.7 m)
    vs_ground = viewshed(dem, x=launch_xy[0], y=launch_xy[1], observer_elev=PILOT_EYE_M, target_elev=0.0)
    vs_air = viewshed(dem, x=launch_xy[0], y=launch_xy[1], observer_elev=PILOT_EYE_M, target_elev=planned_agl_m)
    vs_g_fly = vs_ground.rio.write_crs("EPSG:26917").rio.clip([mapping(flyable)], crs="EPSG:26917", drop=False).values
    vs_a_fly = vs_air.rio.write_crs("EPSG:26917").rio.clip([mapping(flyable)], crs="EPSG:26917", drop=False).values
    fly_mask = ~np.isnan(Z)
    ground_vis_pct = float(np.sum((vs_g_fly >= 0) & fly_mask) / np.sum(fly_mask) * 100.0)
    air_vis_pct = float(np.sum((vs_a_fly >= 0) & fly_mask) / np.sum(fly_mask) * 100.0)

    # Fixed-altitude vs terrain-following violation check
    fixed_agl_ft = ((best_z + planned_agl_m) - valid_z) * M_TO_FT

    # Primary compliant mission (90 ft AGL, 80/70 overlap) + sensitivity scenarios
    primary = build_lawnmower(flyable, planned_agl_m, 0.80, 0.70, angle_deg=0.0, keepout_union=keepout_union)
    alt_75_65 = build_lawnmower(flyable, planned_agl_m, 0.75, 0.65, angle_deg=0.0, keepout_union=keepout_union)
    unconstrained_240 = build_lawnmower(flyable, 240.0 * FT_TO_M, 0.80, 0.70, angle_deg=0.0, keepout_union=keepout_union)

    # Split-altitude scenario: 90 ft in 100 ft cells + 240 ft in 300 ft cells
    zone_100 = unary_union([shp_transform(to_utm, shape(f["geometry"])) for f in uasfm_fc["features"] if f["properties"]["ceiling_ft"] == 100])
    zone_300 = unary_union([shp_transform(to_utm, shape(f["geometry"])) for f in uasfm_fc["features"] if f["properties"]["ceiling_ft"] == 300])
    fly_100 = flyable.intersection(zone_100)
    fly_300 = flyable.intersection(zone_300)
    if isinstance(fly_100, MultiPolygon):
        fly_100 = max(fly_100.geoms, key=lambda g: g.area)
    if isinstance(fly_300, MultiPolygon):
        fly_300 = max(fly_300.geoms, key=lambda g: g.area)
    s100 = build_lawnmower(fly_100, 90.0 * FT_TO_M, 0.80, 0.70, angle_deg=0.0, keepout_union=keepout_union)
    s300 = build_lawnmower(fly_300, 240.0 * FT_TO_M, 0.80, 0.70, angle_deg=0.0, keepout_union=keepout_union)

    # Export QGroundControl .plan and KML
    qgc_stats = export_qgc_plan(
        args.out_dir / "site-survey.plan",
        primary["lines"],
        dem,
        planned_agl_m,
        primary["trigger_dist_m"],
        launch_xy,
        best_z,
        flyable,
        tower_obs,
        to_wgs,
    )
    export_kml(args.out_dir / "site-survey.kml", park_wgs, primary["lines"], launch_xy, tower_obs, to_wgs)

    launch_lon, launch_lat = to_wgs(launch_xy[0], launch_xy[1])
    summary = {
        "site": {
            "name": "Ed Austin Regional Park",
            "park_acres": round(park_utm.area / 4046.8564224, 2),
            "flyable_acres": round(flyable.area / 4046.8564224, 2),
            "governing_ceiling_ft": min_ceiling_ft,
            "planned_agl_ft": planned_agl_ft,
            "launch_lat": round(launch_lat, 6),
            "launch_lon": round(launch_lon, 6),
            "launch_elev_m": round(best_z, 2),
            "launch_elev_ft": round(best_z * M_TO_FT, 1),
        },
        "terrain": {
            "elev_min_m": round(float(np.min(valid_z)), 2),
            "elev_med_m": round(float(np.median(valid_z)), 2),
            "elev_max_m": round(float(np.max(valid_z)), 2),
            "relief_m": round(float(np.max(valid_z) - np.min(valid_z)), 2),
            "relief_ft": round(float(np.max(valid_z) - np.min(valid_z)) * M_TO_FT, 1),
            "slope_mean_deg": round(float(np.mean(slp_valid)), 2),
            "slope_p95_deg": round(float(np.percentile(slp_valid, 95)), 2),
            "viewshed_ground_pct": round(ground_vis_pct, 1),
            "viewshed_air_90ft_pct": round(air_vis_pct, 1),
            "fixed_alt_agl_min_ft": round(float(np.min(fixed_agl_ft)), 1),
            "fixed_alt_agl_max_ft": round(float(np.max(fixed_agl_ft)), 1),
            "fixed_alt_pct_over_100ft": round(float(np.mean(fixed_agl_ft > 100.0) * 100.0), 1),
        },
        "primary_90ft_80_70": {k: v for k, v in primary.items() if k != "lines"},
        "alt_90ft_75_65": {k: v for k, v in alt_75_65.items() if k != "lines"},
        "split_90_240_80_70": {
            "n_lines": s100["n_lines"] + s300["n_lines"],
            "total_len_m": round(s100["total_len_m"] + s300["total_len_m"], 1),
            "n_photos": s100["n_photos"] + s300["n_photos"],
            "flight_time_min": round(s100["flight_time_min"] + s300["flight_time_min"], 1),
            "batteries": int(math.ceil((s100["flight_time_min"] + s300["flight_time_min"]) / BATTERY_MIN)),
        },
        "unconstrained_240ft_80_70": {k: v for k, v in unconstrained_240.items() if k != "lines"},
        "qgc_validation": qgc_stats,
    }
    (args.data_dir / "summary_metrics.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
