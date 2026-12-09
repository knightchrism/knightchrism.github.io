# scripts/orbat - task organization pilot

    python3 scripts/orbat/validate_orbat.py --input-only   # check sightings.py
    python3 scripts/orbat/build_orbat.py [--as-of YYYY-MM-DD]
    python3 scripts/orbat/validate_orbat.py                # check input + layers/orbat output (guardrails)
    python3 scripts/orbat/build_page.py                    # rewrite orbat/index.html (only when the page shell changes)

* `sightings.py` - SOURCES, UNITS, SIGHTINGS (edit this).
* `places_orbat.json` - gazetteer subset for the place names used (add a name here when a new sighting needs it;
  values from OpenStreetMap place nodes). Coordinates here are only used to pick a sector and are never published.
* Method: `layers/orbat/METHODOLOGY.md`; site copy: `methodology.html#orbat`.
