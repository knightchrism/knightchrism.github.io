# GeoKnight GIS front line — Pokrovsk–Myrnohrad sector (PILOT)

**As of:** 4 December 2026 · **Status:** pilot, not reviewed for publication · **Not for operational use.**

© GeoKnight GIS 2026. Settlement points © OpenStreetMap contributors (ODbL).

## What this is

Our own contact line and gray zone for one sector, built from dated, sourced claims about individual settlements. Each settlement and each line segment carries its sources and a confidence grade. The line is computed from those points; it is not traced from anyone else's map.

**Not used, for geometry or otherwise:** DeepState map/feed geometry, ISW/CTP maps or shapefiles, Military Summary, ACLED, or any other non-commercial or unlicensed map. Text reports (ISW daily assessment text, Ukrainian General Staff, Russian MoD, news outlets, named OSINT geolocators, Kostyantyn Mashovets) are cited as sources for *claims*. Where a news article quotes a DeepState *text* statement ("Russia captured X"), that statement is cited as a claim by DeepState; no DeepState geometry is used.

## Area of interest

* Centre 37.15° E, 48.29° N (between Pokrovsk and Myrnohrad), radius 35 km.
* Bounding box (lon/lat): 36.6761, 47.9747 → 37.6239, 48.6053 (Overpass query used 36.6748–37.6252 E, 47.9747–48.6053 N, then clipped to the circle).
* Covers Dobropillia and the Kostiantynivka–Pokrovsk road approaches to the north and east, Selydove/Kurakhove side to the south, and the M30 / Dnipropetrovsk-border flank to the west.
* Note: since Pokrovsk (Jan 2026) and Myrnohrad (Dec 2025) fell, the active contact zone in this circle is 10–25 km north and west of the two towns (Dobropillia, Bilytske, Novyi Donbas, Shakhove–Toretske, and the Serhiivka–Molodetske flank). The southern half of the circle is deep Russian-held rear.

## Settlements

* 255 OSM `place=city|town|village|hamlet|suburb` nodes inside the circle (Overpass API, 4 Dec 2026), with Ukrainian (`name:uk`) and English (`name:en`) names.
* No `highway=motorway_junction` nodes are tagged in the AOI, so no junction points are included in this pilot.
* 46 settlements nearest the contact zone were researched individually.

## Status and evidence ladder

Status: `UA-held`, `RU-held`, `contested`, `infiltrated` (the holder keeps control while small enemy groups are present), `unknown`.

| Grade | Meaning |
| --- | --- |
| A | Geolocated footage verified by a named geolocator (e.g. @Bielitzling, @moklasen, @99Dominik_, as cited in ISW text) |
| B | Both sides agree, an independent outlet confirms, **or the opposing side concedes** (e.g. a Ukrainian source saying Russia holds a village) |
| C | A single official claim (e.g. the Ukrainian General Staff's "attacked toward X") |
| D | A single unverified report |

Rules:

1. **Infiltration is never control.** An infiltrated settlement stays with its holder and gets a gray-zone buffer.
2. **A lone capture claim makes a place contested, not captured.** (e.g. Russian MoD's Dec 3 "Yurivka" claim, Nov 11 Shylivka claim.)
3. General Staff wording: "toward X" means X is not held by the attacker; "near X" means fighting at X.
4. When sources conflict, the settlement is contested and the note says why (e.g. Vodianske).
5. Unresearched settlements more than 5 km behind our line, where the evidence score is clearly one-sided (|score| > 0.5), are drawn as faded **inferred rear-area** points; everything else is `unknown`. Inferred points are not used to draw the line.

## Line and gray zone

1. Each researched settlement gets a value: UA-held +1, UA-held but infiltrated +0.6, contested 0, RU-held −1.
2. A 250 m grid is scored by inverse-distance weighting (power 2) of the 5 nearest researched points, then Gaussian-smoothed (σ ≈ 0.75 km).
3. The grid is drawn **only where both a Ukrainian-held and a Russian-held sourced point lie within 8 km**, so the line never extrapolates into areas with one-sided or no evidence.
4. The **contact line** is the zero contour, clipped to the AOI and split into ~2 km segments. Each segment lists the nearest Ukrainian-held, Russian-held and contested settlements within 9 km that drive it, and their sources. Segment confidence = the **weakest** grade among its closest driver on each side. Solid = A/B, dashed = C/D.
   On the globe the line is drawn with Chaikin corner-cutting (2 passes, segment ends fixed). On the 2026-12-04 line this moves it by at most ~14 m, well under the 300 m limit we set. Sector labels name each run of segments after the settlements that drive it most often. A small gold triangle marks settlements whose status changed in the last 7 days.
5. The **gray zone** is the band where |score| < 0.25 (inside the two-sided mask), plus 1.2 km around contested and 0.8 km around infiltrated settlements.

Pilot output: 33 segments (~65 km): 7 B (solid), 19 C and 7 D (dashed); gray zone ≈ 180 km².

## Satellite evidence (supporting context only)

Satellite layers are **context, never proof of control**. They cannot show troops, vehicles, or who holds a building. A settlement or segment gets an **"S"** (satellite-supported) note when a Sentinel-1 change cluster, a Sentinel-2 burn signal or a FIRMS hotspot lies within 1.5 km of it. The note lists what was seen, the dates and the distance. It never changes a status or a confidence grade.

**Run of 2026-12-04** (`scripts/satellite_update.py pokrovsk`; dates and scene IDs are in `layers/satellite/pokrovsk/meta.json`):

| Layer | Data | Dates used |
|---|---|---|
| Sentinel-1 radar change | Sentinel-1 RTC (terrain-corrected backscatter, VV+VH), Microsoft Planetary Computer STAC, public | ascending track 43: **2026-11-17 → 2026-11-23** (recent pair) and **2026-10-30 → 2026-11-23** (monthly baseline) |
| Sentinel-2 imagery and dNBR | Sentinel-2 L2A, Element84 Earth Search (AWS Open Data), public | **2026-10-26** (before, 77% clear) and **2026-12-01** (after, 99.8% clear, tiles 36UYU/36UYV/37UCP) |
| Active fires | NASA FIRMS VIIRS (NOAA-20, NOAA-21) and MODIS near-real-time, public 7-day "Russia_Asia" regional files (no key) | 2026-11-27 → 2026-12-04 |

**Method.**
* *Sentinel-1:* both dates are resampled to a 20 m UTM grid (EPSG:32637), with a 5×5 boxcar speckle filter. Change = 10·log10(after/before) in dB. The regional background change is removed: the ~2 km moving mean is subtracted, because rain, frost and the crop cycle shifted the whole monthly scene by +2.5 dB. A pixel counts as change only where **both VV and VH** moved the same way by **≥ 3 dB**. Clusters are kept if they cover ≥ 2 ha, or ≥ 0.5 ha within 3 km of our line or of a contested or infiltrated settlement. Result: the recent pair has 3 clusters (one, 0.7 ha, within 3 km of a contested or infiltrated settlement); the monthly pair has 189 clusters, 26 of them near the line or those settlements.
* *Sentinel-2:* NBR = (B8A − B12)/(B8A + B12), with the SCL mask (vegetation, bare soil, water and snow count as clear for imagery). Snow and cloud are removed for NBR. dNBR = NBR(before) − NBR(after). A pixel counts only where both dNBR **and** its local anomaly (dNBR minus the 2 km mean) are **≥ 0.27**. Clusters ≥ 2 ha are kept: 66, of which 7 are within 3 km of the line or of contested/infiltrated settlements.
* *FIRMS:* hotspots inside the AOI bounding box. This week there was **one** low-power night detection (VIIRS NOAA-20, 2026-12-01 00:09 UTC, FRP 4.9 MW), about 29 km behind our line. That is normal for cloudy early winter and says nothing about how much fighting there was.

**Limits.**
* 10–20 m pixels: no troops, vehicles or small positions. Trench lines are only sometimes visible in imagery.
* Radar backscatter changes with soil moisture, rain, freezing and thawing, snow, ploughing and harvest. This is why the monthly pair shows far more change than the 6-day pair. We remove the regional trend, but local farm work can still pass the threshold.
* dNBR also drops with harvest, ploughing and seasonal senescence, not only with fire or shelling. The Dec 1 scene has light snow or frost in the south of the AOI, and the Oct 26 scene has thin cloud and haze in the west.
* The public Sentinel-1 RTC catalog lags by about 10 days: the newest pair ends 2026-11-23.
* FIRMS pixels are 375 m (VIIRS) or 1 km (MODIS). Fires come from strikes and burning buildings, but also from field burning. Clouds hide fires.
* A cluster near a contested village fits fighting there, but it does not tell you who holds it.

**Attribution.** Contains modified Copernicus Sentinel data 2026, processed by GeoKnight GIS. Sentinel-1 RTC accessed through Microsoft Planetary Computer; Sentinel-2 L2A through Element84 Earth Search on AWS Open Data. We acknowledge the use of data and imagery from NASA's Fire Information for Resource Management System (FIRMS), part of NASA's Earth Science Data and Information System (ESDIS).

## Files

* `pokrovsk_2026-12-04.geojson` — contact-line segments (`kind=contact_line`), gray zone (`kind=gray_zone`), AOI; top-level `sources` table.
* `settlements_pokrovsk.geojson` — all 255 settlements with status, confidence, last change date, note and full source records.
* `../satellite/pokrovsk/` — `s1_change.geojson`, `s2_dnbr.geojson`, `firms.geojson`, `s2_before.jpg`, `s2_after.jpg`, `meta.json`, made by `scripts/satellite_update.py <sector>`. Run it after `build_frontline.py`, because that script rewrites the settlement and line files and wipes the S notes. Safe to run weekly.
* Build inputs and scripts (not published): `frontline_work/claims.py`, `frontline_work/build_frontline.py`, `frontline_work/osm_places.json`.

## Known limits

* Evidence on the Ukrainian side is often General Staff wording (grade C), so much of the line is dashed.
* Ukrainian-side analysts (Mashovets, DeepState text) dominate the sourcing for Russian gains; Russian milbloggers were not systematically logged.
* The western UA rear (Mezhova direction) and the eastern edge (Torske–Hruzke) were not researched, so the line stops where the two-sided mask ends.
* Settlement points are centroids; the line can cut through a village's built-up area.
