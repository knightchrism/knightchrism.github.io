# Basemap layers (Natural Earth + Wikidata)

> Country and province **lines** now come from geoBoundaries, see `borders/README.md`. `countries.geojson` and `admin1.geojson` below are superseded and not loaded. `disputed.geojson` (dashed gold) and labels are still Natural Earth.

Static, locally shipped geometry and site points. **Not written by the daily routine** (`data/*.json` is unchanged).

Source: [Natural Earth](https://www.naturalearthdata.com/) 1:10m cultural vectors, **public domain**. The default **de facto** (“who administers it today”) view is used, not a UN-membership or claimant point-of-view shapefile.

| File | What | NE version | Size (approx.) |
|---|---|---|---|
| `countries.geojson` | Solid international land boundaries (`ne_10m_admin_0_boundary_lines_land`), simplified and merged | 5.1.0 | 170 KB |
| `disputed.geojson` | Dashed disputed / breakaway / line-of-control / indefinite boundaries, plus outlines of key disputed areas | lines 5.1.0, areas 5.1.1 | 85 KB |
| `admin1.geojson` | Internal admin-1 borders only (no coasts) for selected countries | 5.1.1 | 56 KB |
| `labels.json` | Country label points (`LABEL_X/Y`), admin-1 centroids, and a trimmed set of populated places | countries 5.1.1, admin-1 5.1.1, places 5.1.2 | 354 KB |
| `sites.json` | Major sites (nuclear, ports, chokepoints, air bases) with **Wikidata CC0** coordinates | P625 retrieved 2026-12-03 | 11 KB |

Rebuild (optional, needs the shapefiles in `$NE_DIR`, default `/tmp/ne`):

```bash
# download from https://naciscdn.org/naturalearth/10m/cultural/
python3 scripts/build_layers.py
```

Admin-1 is included for Ukraine; Russia’s oblasts on the Ukrainian border (Belgorod, Kursk, Bryansk, Voronezh, Rostov, Krasnodar, Adygea) plus Crimea and Sevastopol; Israel and Palestine; Lebanon; Syria; Iran; Estonia; Lithuania. Latvia’s Natural Earth admin-1 layer is municipalities only, which would clutter the map, so Latvia has no admin-1 lines (the country boundary and label still appear). Municipal units (including Kyiv City as a polygon) are omitted from the linework; Kyiv still appears as a capital.

## How disputed areas are shown

This is **not** a legal recognition map, and it is **not** a current front line. Natural Earth’s de facto polygons show who NE codes as administering a place. Dashed gold lines mark boundaries NE classifies as disputed, breakaway, a line of control, or indefinite, plus outlines of the areas listed below. A short note is on the map and in the About tab.

| Area | How the default NE 10m de facto view treats it | What we draw |
|---|---|---|
| **Crimea** | In the countries layer Crimea is attached to Russia (`ADMIN=Russia`, “Admin. by Russia; Claimed by Ukraine”). Ukraine’s country polygon stops at the Perekop isthmus. Admin-1 codes Crimea and Sevastopol under `RUS`. | Dashed outline of the Crimea disputed-area polygon; the Russia–Ukraine isthmus segment is also a disputed land line. Admin-1 label: “Crimea (disputed)”, “Sevastopol (disputed)”. |
| **Donetsk / Luhansk “People’s Republics”** | NE 5.1 still carries 2014-era breakaway polygons and “Donetsk/Donbass/Luhansk claim” lines. Those are **not** a 2026 front line. | **Omitted.** We do not draw them. Link out to ISW / DeepState for current control. |
| **Golan Heights** | Coded as administered by Israel, claimed by Syria (plus a UNDOF overlay). | Dashed Golan outline and the “Syrian claim” / 1974 ceasefire lines. |
| **West Bank and Gaza** | Separate `ADMIN=Palestine` (`SOVEREIGNT=Israel`, type Indeterminate), with East Jerusalem and related pockets as Israeli-administered disputed polygons. | Dashed Israel–Palestine land lines and West Bank / Gaza / East Jerusalem outlines. Country label “Palestine” is shown, as in NE. |
| **Shebaa Farms** | Administered by Israel, claimed by Lebanon. | Dashed outline and the Lebanese claim line. |
| **Kosovo** | Its own `ADMIN=Kosovo` country (type Disputed). | Dashed rather than solid borders. Country label “Kosovo”. |
| **Northern Cyprus** | Separate `ADMIN=Northern Cyprus`, plus the UN buffer zone. | Dashed lines / LoC and the N. Cyprus outline. |
| **Abkhazia, South Ossetia, Transnistria** | Breakaway polygons, “self admin., claimed by Georgia / Moldova”. | Dashed outlines and claim lines. |
| **Taiwan, Western Sahara, Kashmir LoC, etc.** | As in the global NE files. | Included in the global dashed set when NE marks them disputed / LoC / indefinite. |

Solid white/gold lines are ordinary international land boundaries (NE `International boundary`). Coasts are left to the satellite imagery.

## Major sites

Every site has a Wikidata Q-id, a P625 coordinate retrieved on 3 Dec 2026, and a source link. Coordinates were not invented and were not taken from OSM/Nominatim.

- **Nuclear:** Zaporizhzhia NPP, Chernobyl NPP, Chernobyl Exclusion Zone (zone centroid), Bushehr, Natanz, Fordow, Isfahan Nuclear Technology Center, Negev Nuclear Research Center (Dimona).
- **Ports and chokepoints:** Port of Odesa, Sevastopol (city point — no separate port item), Port of Novorossiysk, Crimean / Kerch Bridge, Strait of Hormuz, Bab-el-Mandeb, Suez Canal, Bosporus. Strait and canal coordinates are Wikidata points for the feature (an area or line), not a shoreline pin.
- **Air bases named in recent (Dec 2026) reporting**, only where Wikidata has an air-base item: Borisovsky Khotilovo, Gvardeyskoye / Hvardiiske, Millerovo. **Cape Chauda** is included because Ukrainian reporting named “Chauda” as a launch area, but Wikidata has only the *cape* (Q4507792), not an airfield; the popup says so. Primorsko-Akhtarsk was named as a launch *direction*; there is no Wikidata air-base item, so it is not added as a base.

Capitals and major cities on the labels layer come from Natural Earth populated places (public domain), with Wikidata ids when NE provides them.
