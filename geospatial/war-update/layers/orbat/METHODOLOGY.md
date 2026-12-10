# Task organization (order of battle) pilot - method

Files: `orbat_latest.json` (index) and `orbat_<sector>.json` (one per enabled sector), built by
`scripts/orbat/build_orbat.py` from `scripts/orbat/sightings.py`; checked by `scripts/orbat/validate_orbat.py`.

## Sightings
Each row in `sightings.py` is one dated claim that a unit operated in a place or direction, from a page that was
opened and read. Fields: unit (catalogue entry with official name, aliases, echelon, symbol type, default parent),
place (settlement as reported, with an optional `near` to disambiguate) or direction, date, claimant group (one of
the globe's 11 groups: the claimant, not the outlet that relays it), source (publisher, title, date, URL, claimant),
grade, the parent as reported by that source, and a note quoting or paraphrasing the source.

Grades: **A** geolocated footage by a named geolocator; **B** both sides or an independent source confirm (computed
per unit when sightings come from at least two of: Ukrainian side, Russian side, independent); **C** a single official
claim, including the unit's own channel; **D** a single unverified report (analysts, milbloggers, monitoring projects).

Sources used: Russian MoD briefings and capture/award stories, the Ukrainian General Staff, corps and unit statements,
Kostiantyn Mashovets' reviews, ISW text (never its maps), Ukrainian and Russian media, war correspondents.

## Sectors
An ORBAT sector is a Ukrainian General Staff direction from `layers/sectors` (its front stretch, buffered 30 km).
A sighting with a place is geocoded with `scripts/orbat/places_orbat.json` (OpenStreetMap place nodes, ODbL) and goes to
the nearest UA direction stretch within 30 km; if that direction is not enabled, the sighting is left out. A sighting
with only a direction goes to that direction. Each sector also lists the `sector_ids` (both sides) that cover at least
15% of its buffer, so the globe's Tsentr and Vostok cards show the matching tab. Enable more sectors in
`ORBAT_SECTORS` to expand front-wide.

## Guardrails (enforced by the validator)
* Sector-level only: no coordinates or geometry in the output; units are never plotted at a place. Settlement names
  appear only inside `note` text as reported.
* Brigade/regiment is the minimum echelon; battalions are mentioned only in the parent brigade's note.
* 72-hour hold: sightings dated less than three full days before the build date are held back (counted in `held`).
* Every shown sighting links to a source with an http(s) URL; every node is reachable from a root; a parent is shown
  only when a child is placed or it is directly reported.

## Status and roll-up
current = last reported <= 30 days before the build date; likely = 31-90 days; historical = more than 90 days.
A parent's last-reported date is the newest of its own and its children's. Parent attributions that differ between
sources, and curated hedges ("and/or", "likely", either/or identities), are listed under `disagreements` with the
sightings involved so the page can show them side by side. `gaps` lists known holes in coverage.
