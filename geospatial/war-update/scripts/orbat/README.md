# scripts/orbat - task organization (front-wide)

    python3 scripts/orbat/validate_orbat.py --input-only   # check sightings.py
    python3 scripts/orbat/build_orbat.py [--as-of YYYY-MM-DD]
    python3 scripts/orbat/validate_orbat.py                # check input + layers/orbat output (guardrails)
    python3 scripts/orbat/build_page.py                    # rewrite orbat/index.html (only when the page shell changes)

* `sightings.py` - SOURCES, UNITS, SIGHTINGS (edit this).
* `places_orbat.json` - gazetteer subset for the place names used (add a name here when a new sighting needs it;
  values from OpenStreetMap place nodes). Coordinates here pick the direction and, snapped to the 0.05 x 0.075 deg grid
  (~5 km), the globe symbol point; nothing finer is ever published (orbat_map.json).
* Method: `layers/orbat/METHODOLOGY.md`; site copy: `methodology.html#orbat`.
