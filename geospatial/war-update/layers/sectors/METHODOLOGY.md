# GeoKnight GIS - military sectors (approximate): methodology

As of 9 Dec 2026. Files: `sectors_<date>.geojson` (built), `sectors_latest.json` (pointer).
Build: `scripts/sectors/build_sectors.py` from the claims in `scripts/sectors/claims_sectors.py`.

## What is shown

* **Russia - Groups of Forces.** The six groupings the Russian Ministry of Defence names in every daily summary:
  Sever, Zapad, Yug ("Yuzhnaya" in the MoD's English channel), Tsentr, Vostok, Dnepr. For each: the villages the MoD
  credits to it (25 Nov - 9 Dec 2026), its commander where officially or credibly reported, and the main armies/corps
  reported in it (ISW text, OSINT researchers, MoD unit claims).
* **Ukraine - General Staff directions.** The named directions used in every General Staff update in Dec 2026:
  North Slobozhanskyi & Kursk, South Slobozhanskyi, Kupiansk, Lyman, Sloviansk, Kramatorsk, Kostiantynivka,
  Pokrovsk (incl. Dobropillia), Oleksandrivka, Huliaipole, Orikhiv, Prydniprovske. (Volyn and Polissia on the Belarus
  border are quiet and not drawn.) For each: the force grouping above the corps (North, Joint Forces Task Force,
  Center, Azov, the temporary Air Assault Forces strike group, South), its commander, and the corps reported there.

The two sides' sectors are independent: each is drawn on its own side of the line with its own seams.

## Geometry (our own; nothing traced)

1. Take the GeoKnight front line (`layers/frontline/`), merge it into one chain from the Sumy border (north) to the
   Kinburn spit (south). The Rai-Oleksandrivka pocket loop is ignored.
2. **Seams.** Each sector boundary is a point placed from text: between the last place a source credits to one sector
   and the first it credits to the next (e.g. the MoD lists Kolodiazne under Sever and Dvorichna-area villages under
   Zapad; ISW splits the 8th Army east of the Kazennyi Torets from the 51st Army west of it). The point is snapped to
   the front line (the build refuses seams >15 km from the line or out of north-to-south order).
3. **Bands.** A single-sided buffer 28 km deep on each side of the line (simplified to 2.5 km). The Russian side is
   the side holding most Russian-held settlements. The depth is a display choice, not a claimed rear boundary.
4. **Split.** Each band is divided among the stretches between seams by nearest stretch (Voronoi cells of points
   every 1 km along the line), so boundaries run roughly perpendicular to the front.
5. **Clip** to land: geoBoundaries ADM1 (Ukraine; Russia's Bryansk, Kursk, Belgorod, Voronezh, Rostov oblasts)
   intersected with the Natural Earth 10 m land polygon (public domain; `scripts/sectors/ne_land_ua.geojson`).
6. Outputs per sector: the zone polygon, the front stretch (used by the globe to name the sector at any front-line
   point), a label point, and dashed seam lines between neighbours.

Never used: ISW/CTP map geometry, DeepState geometry, ACLED, COW, GTD, or any third-party map. DeepState and ISW
*text* may be cited as claims.

## Grades

* **B** - official sources on both sides agree, or an official source plus an independent outlet or analyst.
* **C** - a single official claim, or consistent analyst/press reporting without official confirmation.
* **D** - inferred: no source names this boundary or assignment directly; placed between the nearest named places.

Each sector, commander, formation and seam carries its own grade, the sources' IDs and the claimant group
("Claimed by" vocabulary: `russia_official`, `ukraine_official`, `ukraine_milblogger`, `independent`, ...).

## Known weak spots (Dec 2026)

* Seams graded D: Zapad|Yug near Kryva Luka (no source names it), South Slobozhanskyi|Kupiansk north of Dvorichna,
  Sloviansk|Kramatorsk, Pokrovsk|Oleksandrivka.
* Ukrainian corps HQ and their brigades are often in different sectors (Syrskyi, May 2026; Unit Observer, Oct 2026):
  the corps named are the HQs reported in charge, not a full order of battle.
* Northern corps (15th, 18th, 14th) and some southern assignments (9th, 17th, 20th) rest on OSINT summaries.
* Orikhiv: the MoD claims the Dnepr group took it on 9 Dec; Ukraine denies it; our line keeps it Ukrainian-held.

## Refresh

Edit `claims_sectors.py` (dates, seams, commanders, sources), then
`BOUNDARY_CACHE=<dir with gb_UKR.geojson, gb_RUS.geojson> python3 build_sectors.py ../../layers/sectors <date>`.
The build reads the current front line via `front_latest.json`, so re-running after a front-line rebuild keeps the
zones attached to the new line. Every cited source ID must exist in `SOURCES` or the build stops.

(c) GeoKnight GIS 2026. Front line (c) GeoKnight GIS; settlements (c) OpenStreetMap contributors (ODbL);
boundaries geoBoundaries (Ukraine ADM1 ODbL, Russia ADM1 CC BY 4.0); coastline Natural Earth (public domain).
