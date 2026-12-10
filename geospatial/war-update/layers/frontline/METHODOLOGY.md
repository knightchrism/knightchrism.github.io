# GeoKnight GIS front line — whole front (coarse) + detailed sectors

**As of:** 9 December 2026 · **Not for operational use.**

© GeoKnight GIS 2026. Settlement points and the Dnipro river © OpenStreetMap contributors (ODbL). International border: geoBoundaries (CC BY 4.0).

## What this is

Our own contact line and gray zone for the whole active front, from the Kinburn spit and the Dnipro river (Kherson) through Zaporizhzhia, the Dnipropetrovsk border area, Pokrovsk, Kostiantynivka–Toretsk–Chasiv Yar, Siversk, Lyman, Kupiansk/Oskil and Vovchansk to the Kharkiv and Sumy border areas. It is computed from dated, sourced claims about individual settlements. Each settlement and each stretch of line carries its sources and a confidence grade. It is not traced from anyone else's map.

**Not used, for geometry or otherwise:** DeepState map/feed geometry, ISW/CTP maps or shapefiles, Military Summary, ACLED, or any other non-commercial or unlicensed map. Text reports (ISW daily assessment text, Ukrainian General Staff, Russian MoD, news outlets, named OSINT geolocators and mappers, Kostyantyn Mashovets) are cited as sources for *claims*. Where a news article quotes a DeepState *text* statement ("Russia captured X"), that statement is cited as a claim by DeepState; no DeepState geometry is used. No API keys and no Cesium ion.

## Coverage (build of 9 Dec 2026)

* **1,548 km** of line: 413 km grade B (solid), 1,057 km grade C (dashed), 79 km grade D or interpolated (faded). About 378 km of the B is the Dnipro river and estuary.
* **1,525 km of line:** grade B 489 km, C 945 km, D (faded/interpolated) 90 km.
* **1,003 settlements** published (those within 12 km of the line plus every researched place): 654 Ukrainian-held, 259 Russian-held, 71 contested, 19 infiltrated. 781 come from the official list, 184 from dated text claims, 38 from the Pokrovsk pilot.
* **Coarse vs detailed.** Coarse: key settlements every ~5–15 km, mostly from the official list plus the latest text claims. Detailed (village-level research, see *Detailed sectors* below): Pokrovsk–Myrnohrad (pilot of 4 Dec, refreshed 9 Dec), Kostiantynivka–Toretsk, Huliaipole–Velyka Novosilka, **Lyman–Siversk** and **Kupiansk–Oskil–Borova** (9 Dec 2026). Detailed sectors use the same field as the coarse front, so the line has no gaps at the joins.
* **Oldest source used:** the pilot's ISW text of 25 Feb 2026 (Pokrovsk fell in January). In the detailed sectors the text claims are dated 30 Oct–9 Dec 2026, almost all 11 Nov or later (Lyman–Siversk: Ukrainian Operation Vivaldi results of 14–15 Oct and AMK Mapping's 31 Oct and 15 Nov texts are the oldest) (Toretsk and Stupochky, long Russian-held, rest on the list's 24 Oct concession); older texts (DeepState on Huliaipole, 29 Jun; Real-Vin on Pleshchiivka/Ivanopillia, 17 Jul) are kept only as supporting history next to fresh confirmation. The official list is the order of 24 Oct 2026 (in force 13 Nov 2026).

## Points

1. **Base layer: the official Ukrainian List of territories** ("List of territories where hostilities are (were) conducted or temporarily occupied by the Russian Federation", Order No. 376 as amended, latest Order No. 2291 of 24 Oct 2026, in force 13 Nov 2026; English PDF from the Ministry for Development of Communities and Territories). It is an official text table with one row per settlement (KATOTTG code, status, start/end date). We read the current rows (no end date) and geocode them to OSM place nodes by oblast and transliterated name, using the hromada centroid to resolve duplicate names. 6,044 of 7,149 rows in the front oblasts were matched.
   * *Temporarily occupied* → **Russian-held, grade B** (the defending side concedes it).
   * *Territory of active / possible hostilities* → **Ukrainian-held, grade C** (a single official claim that it is not occupied).
2. **Text claims override the list** (`scripts/frontline/claims_front.py`): Ukrainian General Staff reports of 4–8 Dec, ISW daily text (20 Nov–8 Dec), the Commander-in-Chief, the Joint Forces spokesperson, named mappers (AMK Mapping) and Ukrainian outlets. List points within **4 km** of a newer claim with a different status are dropped, because the list lags: many places it calls "active hostilities" are now contested.
3. **Pokrovsk pilot points** (35 km circle around 37.15 E, 48.29 N). The circle no longer drops the list's rows wholesale: a list row is replaced only by the same village in the pilot (if the list agrees it is added as a source), superseded by a newer claim within 4 km, or removed by the list-lag rule (3a).
3a. **Detailed sectors: the list-lag rule.** Inside the Pokrovsk, Kostiantynivka–Toretsk and Huliaipole–Velyka Novosilka circles, a list row that says *active/possible hostilities* (shown Ukrainian-held) is not used if it lies within **6 km** (9 km at Pokrovsk, where the pilot found the southern half of the circle to be deep Russian rear) of a Russian-held place, or if its four nearest neighbours are all Russian-held. In the Lyman–Siversk and Kupiansk circles, where Ukraine has been *gaining* ground, only the second test (enclosed by Russian-held places) is used. The list (24 Oct) still calls many villages "active" that Russia has since taken (Chasiv Yar, Pleshchiivka, Ivanopillia, Pryluky, Tsvitkove, Staroukrainka, Zaliznychne, Bahatyr); fresh Nov–Dec claims carry the Ukrainian side there instead.
4. **Russia-side anchors:** points 3 km inside Russia along the Sumy and Kharkiv sections of the international border (geoBoundaries), every 2.5 km, value Russian-held, grade B. So the line follows the border except where claims show an incursion.
5. **Kherson: the Dnipro is the line.** From the Kinburn spit through the Dnipro–Bug estuary and up the Dnipro (OSM `waterway=river`, name Дніпро) and the former Kakhovka reservoir to the point where the land front leaves it near Kamianske–Stepnohirsk. The right bank is listed Ukrainian and the left bank occupied (grade B); ISW reports no ground activity in the Kherson direction. Islands in the delta are not modelled. The ~22 km join across the former reservoir bed is drawn faded (interpolated).

Rules (as in the pilot): infiltration is never control; a lone capture claim makes a place contested; General Staff "toward X" means X is not held by the attacker and "near X" means fighting at X; conflicting sources make a place contested and the note says why.

## Line and gray zone

1. Values: Ukrainian-held +1, infiltrated (holder Ukraine) +0.6, contested 0, Russian-held −1.
2. A **250 m** grid (Lambert azimuthal equal-area, centre 35.5 E 48.5 N) is scored by inverse-distance weighting (power 2) of the 6 nearest points, then Gaussian-smoothed (σ = 1.5 km on the coarse front, **0.75 km inside detailed sectors**, blended over ~3 km so there is no kink at the seam). Cells more than 15 km from any point are dropped.
3. The grid is used where both a Ukrainian-held and a Russian-held point lie within **25 km**. Stretches where either side's nearest point is more than **10 km** away are **interpolated**: grade D, drawn faded.
4. The **contact line** is the zero contour, Chaikin-smoothed (2 passes) and split into ~4 km pieces; consecutive pieces with the same grade are merged (up to ~20 km). Each stretch lists the nearest Ukrainian-held and Russian-held settlements that drive it and their sources. Grade = the **weaker** of the two drivers. **Solid = A/B, dashed = C, faded dotted = D / interpolated.**
5. The **gray zone** is the band where |score| < 0.25, only where both sides have a point within 10 km and within 4 km of the line, plus 1.5 km around contested and 1 km around infiltrated settlements.
6. Sector labels: each stretch is assigned to the nearest of 18 named sectors; the label sits on that sector's longest stretch. A gold triangle marks settlements whose status changed in the 7 days before the as-of date (e.g. the Operation Whale results announced by Ukraine on 4 Dec).

On the globe the line and gray zone are drawn into canvas imagery tiles (`js/linetiles.js`), so they stay continuous on exaggerated terrain and the globe hides them on the far side. Clicks are matched by position.

## Files

* `front_latest.json` — points to the current line and settlement files.
* `front_2026-12-09.geojson` — contact-line stretches (`kind=contact_line`: `detail` = detailed-sector name or null, `confidence`, `style`, `basis` = settlement_field / interpolated / river, `sector`, `driving_names`, `sources`, `nearest_evidence_km`, `length_km`) and the gray zone (`kind=gray_zone`); `metadata` has coverage stats and `detailed_sectors` (name, centre, radius, as-of).
* `settlements_front.geojson` — published settlements (`status`, `confidence`, `basis` = official_list / claim / pilot, `date`, `last_change`, `sources`, `note`, `distance_to_line_km`) and the top-level `sources` table.
* Build scripts: `../../scripts/frontline/` (`parse_tot.py`, `geocode_tot.py`, `claims_front.py`, `build_front.py`, README).

## Known limits (whole front)

* The official list is six weeks old. Where no newer claim exists, the coarse line follows it, so recent small advances by either side are missed. This matters most on the Siversk–Sloviansk axis south of Yampil and in the north-east (Velykyi Burluk, Vovchansk, Sumy border), which are still coarse. Only five sectors are detailed.
* Much of the Ukrainian side is grade C (official wording), so most of the coarse line is dashed.
* **Thin claims:** the Sumy and Kharkiv border (the line is the border, plus single-source Kordon.Media reports of Russian troops in border villages, grade D), Velykyi Burluk (one Ukrainian regiment's claims), and the Kupiansk east bank (AMK Mapping text only).
* One pocket is drawn as a closed loop where a Russian-held claim sits among Ukrainian-listed places (Rai-Oleksandrivka, east of Sloviansk). It may in fact connect to the main Russian-held area.
* Three claim villages were not found in OSM (Ivashkyne, Anyskyne, Pershotravneve in Dnipropetrovsk) and are not drawn. (Bezimenne is OSM's "Bezimiane", north of Kostiantynivka.)
* Settlement points are centroids; the line can cut through a village.

## Detailed sectors (phase 2, 9 Dec 2026)

Each detailed sector is a circle (`claims_front.py: DETAIL`). Inside it: every front-line village we could find a fresh (Nov–Dec 2026) claim for is placed individually, the list-lag rule above applies, the grid smoothing is halved, and line stretches carry `detail=<sector>` (shown on the click card).

| Sector | Centre, radius | As of | Settlements by status (claims + list) | Oldest place evidence |
|---|---|---|---|---|
| Kostiantynivka – Toretsk | 37.70 E 48.52 N, 22 km | 9 Dec 2026 | claims: 11 Russian-held, 12 contested, 1 infiltrated, 4 Ukrainian-held; list: 9 occupied, 12 active | 24 Oct (Stupochky and Toretsk: Russian-held, conceded by the official list; no fresher text needed); other claims 11 Nov–9 Dec |
| Huliaipole – Velyka Novosilka | 36.45 E 47.85 N, 45 km | 9 Dec 2026 | claims: 13 Russian-held, 16 contested, 4 infiltrated, 21 Ukrainian-held; list: 26 occupied, 33 active | list rows 24 Oct; oldest claim 30 Oct (Sviatopetrivka, Mashovets), the rest 11 Nov–9 Dec |

Sources added in phase 2 (text only; no map geometry is used): Ukrainian General Staff 08:00 9 Dec; Southern Defence Forces 8 Dec; ISW daily text 29 Nov, 2 Dec, 5–8 Dec; Mashovets via Politcom (1 Dec); AMK Mapping text post (7 Dec, Velyka Novosilka–Bahatyr–Novopavlivka); Apostrophe (11 Nov), Ukrainskyi Pohliad (13 Nov), Antikor (21 Nov), 1dnews (30 Nov), zi.ua (3 Dec), my.ua (8 Dec); Real-Vin (17 Jul, history only).

* **Kostiantynivka – Toretsk:** Kostiantynivka contested (geolocated fighting in the town, A). Russian-held: Toretsk, Chasiv Yar, Mykolaivka, Stupochky, Predtechyne, Oleksandro-Shultyne, Ivanopillia, Pleshchiivka, Berestok. Contested: Stinky, Podilske, Popasne, Osykove, Rusyn Yar, Illinivka, Bezimiane and others. Ukrainian-held: Druzhkivka, Kurivka, Hruzke.
* **Huliaipole – Velyka Novosilka:** Huliaipole and the villages west and north of it (Pryluky, Tsvitkove, Staroukrainka, Zaliznychne, Sviatopetrivka, Myrne, Luhivske) are Russian-held; Verkhnia Tersa, Hirke, Vozdvyzhivka and Kopani contested; Rizdvianka, Huliaipilske and Charivne infiltrated. East of it, after Operation Whale, Ukrainian-held Komar, Perebudova, Novopavlivka, Voskresenka, Berezove; contested Novohryhorivka, Zaporizke, Novomykolaivka, Komyshuvakha, Dachne, Zaporizhzhia, Zelenyi Kut, Horikhove; Russian-held Skudne, Velyka Novosilka, Bahatyr, Novoukrainka, Oleksiivka, Troitske, Kotliarivka.
* **Velyka Novosilka–Oleksandrivka stretch:** previously faded (nearest evidence 15 km) because the pilot circle had removed all list rows there. Now driven by the 7 Dec claims; the false Ukrainian pocket at Bahatyr (a stale "active" list row) is gone. A short D stretch remains between Novopavlivka and Molodetske (nearest evidence 7 km), where only "toward" claims exist.
* Contested places with no Ukrainian-held neighbour on the far side (Horikhove, Zelenyi Kut, Novohryhorivka) show as gray-zone islands rather than bending the line.
* **Unchanged by design:** the Kakhovka-reservoir join stays faded/interpolated; the Rai-Oleksandrivka pocket stays a closed loop (no claim connects it).

### Phase 3 (9 Dec 2026): Lyman–Siversk, Kupiansk–Oskil–Borova, Pokrovsk refresh

| Sector | Centre, radius | Claims (Russian-held / contested / infiltrated / Ukrainian-held) | List rows kept (occupied / active) | Oldest evidence |
|---|---|---|---|---|
| Lyman – Siversk | 37.95 E 49.03 N, 38 km | 2 / 7 / 1 / 9 | 30 / 35 | list 24 Oct; oldest claim 31 Oct (AMK Mapping on Terny, Novosadove) |
| Kupiansk – Oskil – Borova | 37.65 E 49.62 N, 45 km | 2 / 10 / 3 / 13 | 40 / 41 | list 24 Oct; oldest claim 25 Nov (AMK Mapping, Borova) |
| Pokrovsk – Myrnohrad (refresh) | 37.15 E 48.29 N, 35 km | claims 3 / 5 / 1 / 6; pilot 16 / 8 / 5 / 9 | 5 / 11 | pilot places Nov–Dec 3; **oldest Udachne (Jul) and Kotlyne (Sep), no newer text found** |

* **Lyman–Siversk.** After Operation Vivaldi (Ukrainian 3rd Army Corps, announced complete 14 Oct: 277 km², 16 settlements) Lyman and Kolodiazi are Ukrainian-held (grade B). Zarichne and Yampil are contested (Ukrainian groups hold the centre of each, Russian attacks continue there, General Staff 8 Dec). Torske, Terny and Novosadove east of the Zherebets are contested with Ukrainian footholds (C/D, single mapper). Yampolivka is Russian-held (D). Siversk and the villages east of the Zherebets stay Russian-held on the official list (occupied since January 2026). Zakitne and similar list rows stay as the list has them. One stretch east of Zarichne–Torske is faded (nearest evidence ~10 km) because only D claims exist there. The Rai-Oleksandrivka pocket is unchanged (closed loop).
* **Kupiansk–Oskil–Borova.** Kupiansk stays "infiltrated" (C-in-C, 7 Dec: about 100 Russian troops remain, none entered in two weeks; AMK Mapping, 8 Dec: they hold part of the west and centre). Russia has improved its position north of the city (Holubivka cleared of Ukrainian infiltrators, grey zone widening toward Kindrashivka and Mala Shapkivka). Four villages north of Kupiansk (Pleskachivka, Putnykove, Dovhenke, Kasianivka) rest only on Russian milblogger claims that ISW has not confirmed: contested, grade D. East of Borova Ukraine has retaken Kruhliakivka, Zahryzove, Vyshneve, Borivska Andriivka and Stepy (AMK Mapping 25 Nov; ISW 5–6 Dec); Kolisnykivka is Ukrainian-held (C); Lozova and Dzherelne are contested; Raihorodka is Russian-held.
* **Pokrovsk refresh.** The list-lag rule replaces the pilot circle's wholesale drop: list rows are merged into pilot points when they agree (adding the list as a source), and stale "active" list rows deep in the Russian rear are dropped. Dobropillia (city) stays "infiltrated" with fresher support (AMK Mapping 4 Dec: largely cleared, residual Russian groups; C-in-C 7 Dec). Novyi Donbas stays contested (grey zone; AMK 4 Dec). General Staff 8 Dec adds Molodetske (contested), Kucheriv Yar (not held by Russia); the Russian MoD claim to have taken Petrivske (8 Dec) is shown as contested, D.
* **Source fix.** The 9 Dec build had cited a source (AMK Mapping, 7 Dec, key AM) that was missing from the published sources table. It is now included and the build refuses to run if a cited source is missing.

## Pokrovsk–Myrnohrad pilot (detailed sector, as of 4 Dec 2026)

The pilot points are used inside the whole-front build (they replace the official list within the pilot circle). The pilot line file below is kept for reference; the globe now draws the whole-front line.

### Area of interest

* Centre 37.15° E, 48.29° N (between Pokrovsk and Myrnohrad), radius 35 km.
* Bounding box (lon/lat): 36.6761, 47.9747 → 37.6239, 48.6053 (Overpass query used 36.6748–37.6252 E, 47.9747–48.6053 N, then clipped to the circle).
* Covers Dobropillia and the Kostiantynivka–Pokrovsk road approaches to the north and east, Selydove/Kurakhove side to the south, and the M30 / Dnipropetrovsk-border flank to the west.
* Note: since Pokrovsk (Jan 2026) and Myrnohrad (Dec 2025) fell, the active contact zone in this circle is 10–25 km north and west of the two towns (Dobropillia, Bilytske, Novyi Donbas, Shakhove–Toretske, and the Serhiivka–Molodetske flank). The southern half of the circle is deep Russian-held rear.

### Settlements

* 255 OSM `place=city|town|village|hamlet|suburb` nodes inside the circle (Overpass API, 4 Dec 2026), with Ukrainian (`name:uk`) and English (`name:en`) names.
* No `highway=motorway_junction` nodes are tagged in the AOI, so no junction points are included in this pilot.
* 46 settlements nearest the contact zone were researched individually.

### Status and evidence ladder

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

### Line and gray zone

1. Each researched settlement gets a value: UA-held +1, UA-held but infiltrated +0.6, contested 0, RU-held −1.
2. A 250 m grid is scored by inverse-distance weighting (power 2) of the 5 nearest researched points, then Gaussian-smoothed (σ ≈ 0.75 km).
3. The grid is drawn **only where both a Ukrainian-held and a Russian-held sourced point lie within 8 km**, so the line never extrapolates into areas with one-sided or no evidence.
4. The **contact line** is the zero contour, clipped to the AOI and split into ~2 km segments. Each segment lists the nearest Ukrainian-held, Russian-held and contested settlements within 9 km that drive it, and their sources. Segment confidence = the **weakest** grade among its closest driver on each side. Solid = A/B, dashed = C/D.
   On the globe the line is drawn with Chaikin corner-cutting (2 passes, segment ends fixed). On the 2026-12-04 line this moves it by at most ~14 m, well under the 300 m limit we set. Sector labels name each run of segments after the settlements that drive it most often. A small gold triangle marks settlements whose status changed in the last 7 days.
5. The **gray zone** is the band where |score| < 0.25 (inside the two-sided mask), plus 1.2 km around contested and 0.8 km around infiltrated settlements.

Pilot output: 33 segments (~65 km): 7 B (solid), 19 C and 7 D (dashed); gray zone ≈ 180 km².

### Satellite evidence (supporting context only)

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

### Files

* `pokrovsk_2026-12-04.geojson` — contact-line segments (`kind=contact_line`), gray zone (`kind=gray_zone`), AOI; top-level `sources` table.
* `settlements_pokrovsk.geojson` — all 255 settlements with status, confidence, last change date, note and full source records.
* `../satellite/pokrovsk/` — `s1_change.geojson`, `s2_dnbr.geojson`, `firms.geojson`, `s2_before.jpg`, `s2_after.jpg`, `meta.json`, made by `scripts/satellite_update.py <sector>`. Run it after `build_frontline.py`, because that script rewrites the settlement and line files and wipes the S notes. Safe to run weekly.
* Build inputs and scripts (not published): `frontline_work/claims.py`, `frontline_work/build_frontline.py`, `frontline_work/osm_places.json`.

### Known limits

* Evidence on the Ukrainian side is often General Staff wording (grade C), so much of the line is dashed.
* Ukrainian-side analysts (Mashovets, DeepState text) dominate the sourcing for Russian gains; Russian milbloggers were not systematically logged.
* The western UA rear (Mezhova direction) and the eastern edge (Torske–Hruzke) were not researched, so the line stops where the two-sided mask ends.
* Settlement points are centroids; the line can cut through a village's built-up area.
