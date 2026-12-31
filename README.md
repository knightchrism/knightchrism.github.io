<p align="center"><a href="https://geoknightgis.com"><img src="assets/img/logo-512.png" width="96" alt="GeoKnight GIS logo"></a></p>

<h1 align="center">GeoKnight GIS</h1>
<p align="center"><b>Checked, documented geospatial data at small-business rates.</b><br>
<a href="https://geoknightgis.com">geoknightgis.com</a> · Veteran-owned · Serving clients anywhere</p>


GeoKnight GIS builds custom GIS web applications: interactive web maps, dashboards and map-based tools for businesses, anywhere. Services are quoted before work begins. Veteran-owned. Serving clients anywhere.

Website: https://knightchrism.github.io · info@geoknightgis.com · [X @GeoKnightGIS](https://x.com/GeoKnightGIS)

## Services
Quoted before work begins. GeoKnight GIS keeps its code; the client receives the finished deliverable and a license to use it.

| Service | Quote |
|---|---|
| Custom maps & dashboards | By project |
| Data preparation & automation | By project. |
| Managed hosting & maintenance | Custom quote, based on scope |

## Work samples
| Project | Description | Demo |
|---|---|---|
| [Nearest Hospital by Real Roads](https://github.com/knightchrism/nearest-hospital-demo) | Straight-line vs. drive-time nearest hospital across the St. Johns River; drop a pin and an agent ranks 11 hospitals by real road travel time (OSM, OSRM, Leaflet). | [Live demo](https://knightchrism.github.io/nearest-hospital-demo/) |
| [jax-property-intelligence](https://github.com/knightchrism/jax-property-intelligence) | Duval County parcels, assessor records, addresses and FEMA flood zones in PostGIS, on an interactive map. | [Live map](https://knightchrism.github.io/jax-property-intelligence/) |
| [Water-Monitoring Data Quality Check](https://github.com/knightchrism/sjrwmd-geodata-qc) | Automatic quality checks on publicly available SJRWMD groundwater-station open data. Not affiliated with or endorsed by SJRWMD. | [Dashboard](https://knightchrism.github.io/sjrwmd-geodata-qc/) |
| [census-pipeline](https://github.com/knightchrism/census-pipeline) | Florida market-analysis pipeline: Census ACS → DuckDB → tested dbt models → governed metrics. | |

## Site
Plain static HTML/CSS served by GitHub Pages from `main` (root).

## Hero (Oct 30, 2026)
The home hero is the 3D night globe restored from the live site (MapLibre GL 5.24.0, vendored in `assets/globe/vendor/`; NASA GIBS Blue/Black Marble with a sun-based day/night blend, USGS imagery and live USGS feeds). Selected layers from the animated Florida hero are blended on top, geo-registered to the globe (`assets/globe/overlay.js`): Gulf Stream particles, flights, Cape launches, city-light twinkle and a gold scan sweep (illustrative). On screens under 640px a static poster image is shown instead. The previous animated Florida hero is shelved, unreferenced, in `shelved/florida-hero/`.

## Request form (request.html)
`request.html` posts to [Web3Forms](https://web3forms.com) (plain HTML POST, no inline JS; the CSP on that page allows `https://api.web3forms.com` for form-action/connect-src only). The Web3Forms public access key (tied to info@geoknightgis.com, where submissions are emailed) is set in `request.html`; it is designed to be public in HTML. To change it, create a new key at web3forms.com and replace the `access_key` value. Successful submissions redirect to `request-thanks.html`. Pricing buttons link to `request.html?plan=...`; `assets/js/request.js` preselects the plan.

## Open-Source GIS feed
`/open-source-gis/` is a curated list of open-source GIS projects. Entries live in `data/oss-gis-feed.json`. How to add one is in `data/oss-gis-feed.README.md`. The page credits each project's maintainers and license. GeoKnight GIS keeps the master copy and republishes it here.

## Change log

- 2026-12-31: Blog post, which Jacksonville bridges would cut off a hurricane evacuation, with PostGIS and city2graph. AI-assisted; no secrets.
- 2026-12-29: Blog post, drone preflight planner with PostGIS, xarray-spatial, and QGroundControl. AI-assisted; no secrets.
- 2026-12-29: Added 15 open-source GIS projects to the Open-Source GIS feed. AI-assisted; no secrets.
- 2026-12-28: Blog post, fire and EMS road-network drive times in Duval County with PostGIS and Python. AI-assisted; no secrets.
- 2026-12-27: About page, founder quote and headshot at the bottom of the Experience section. AI-assisted; no secrets.
- 2026-12-27: Blog post, traffic crash hotspot clustering in Duval County with PostGIS ST_ClusterDBSCAN and Python. AI-assisted; no secrets.
- 2026-12-23: Blog post, spatial QA/QC of 1.53 million Duval County features with Python and PostGIS. AI-assisted; no secrets.
- 2026-12-22: Blog post, Jacksonville elevation tiles from a Cloud-Optimized GeoTIFF with rio-cogeo and TiTiler. AI-assisted; no secrets.
- 2026-12-21: Blog post, grocery access across Duval County with Overture Maps Places and DuckDB. AI-assisted; no secrets.
- 2026-12-18: Blog post, tree canopy over Avondale and Riverside in Jacksonville from USGS lidar with PDAL. AI-assisted; no secrets.
- 2026-12-17: Blog post, straight-line distance from each Duval tract to the nearest hospital, with Apache Sedona. AI-assisted; no secrets.
- 2026-12-16: Blog post, which Jacksonville hexes have the most buildings in flood zones, with H3. AI-assisted; no secrets.
- 2026-12-16: Blog post, which Duval County buildings sit in a FEMA flood zone, with DuckDB spatial. AI-assisted; no secrets.
- 2026-12-10: Rewrote the opening of the TorchGeo NAIP roads post so it says why a GIS reader would run it. AI-assisted; no secrets.
- 2026-12-10: Blog post, Mark roads on a NAIP tile with TorchGeo (Arlington Hills, Jacksonville). AI-assisted; no secrets.
- 2026-12-09: Blog post, Host a vector map with no server (PMTiles, Florida counties). AI-assisted; no secrets.
- 2026-12-08: Added GeoLibre to the Open-Source GIS feed. AI-assisted; no secrets.
- 2026-12-08: Added RustGIS to the Open-Source GIS feed. AI-assisted; no secrets.
- 2026-12-08: Added the Open-Source GIS feed (`/open-source-gis/`, `data/oss-gis-feed.json`). AI-assisted; no secrets.
- 2026-11-01: Added roof-permit globe card to homepage and work page, plus README row. AI-assisted; no secrets.
- 2026-11-02: Removed public links to the roof-permit globe (now behind login); More work grid set to 2 columns. AI-assisted; no secrets.
