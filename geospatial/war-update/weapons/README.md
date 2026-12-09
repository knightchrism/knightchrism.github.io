# Weapons & Capabilities library (Daily War Update)

Live at `/geospatial/war-update/weapons/`. One static brief per entry at `weapons/<id>/`.
Every spec is a **reported claim** with its claimant and source; where sources disagree,
the values are kept side by side (we don't pick a winner).

## Files
| path | what | edit? |
|---|---|---|
| `weapons/weapons.json` | **source of truth** (all entries) | yes |
| `weapons/img/<id>.webp`, `<id>-480.webp` | self-hosted photos (~1200 px and 480 px) | via the image step below |
| `weapons/img/icon-*.svg` | category icons for entries with no free photo | generated |
| `weapons/aliases.json` | compact alias index for auto-linking on the globe | generated |
| `weapons/mentions.json` | which events/briefs mention which weapon | generated |
| `weapons/index.html`, `weapons/<id>/index.html` | pages (Jekyll, `layout: null`) | generated |
| `weapons/weapons.css`, `weapons/weapons.js` | page style; grid search/filter | by hand |
| `js/weapons-link.js` | client-side auto-linker loaded by the globe | by hand |
| `scripts/weapons/validate_weapons.py` | validator | |
| `scripts/weapons/build_weapons.py` | validates, then writes everything marked generated | |
| `scripts/weapons/seed_weapons.py` | one-time seed of weapons.json (don't re-run after hand edits) | no |

Update loop: edit `weapons.json` → `python3 scripts/weapons/build_weapons.py` (it validates first and
refuses to build on errors) → commit `weapons/`. Re-run the build after each new `data/*.json` day so
"seen in reports" and "recent uses" stay current (the globe's auto-links need no rebuild unless aliases change).

## Schema (`weapons.json`)
Top level: `schema_version` (1), `as_of` (YYYY-MM-DD), `title`, `note`, `entries` [ ... ].

Entry:
| field | type | notes |
|---|---|---|
| `id` | string | lowercase-hyphen, also the URL slug |
| `name` | string | display name, e.g. "Shahed-136 / Geran-2" |
| `aliases` | string[] | case-**insensitive** names for auto-linking, incl. Russian/Ukrainian spellings and transliterations |
| `aliases_case_sensitive` | string[] | names that are also ordinary words or people's names (Patriot, Grad, Sting, Shahed, KAB) – matched only with this exact case |
| `family` | string | groups variants, e.g. "Shahed / Geran one-way attack drones" |
| `category` | enum | drone, cruise missile, ballistic missile, glide bomb, air defense, artillery/rocket, aircraft, naval drone, EW, loitering munition, other |
| `users` | {side,label}[] | side ∈ russia, ukraine, iran, houthis, israel, us_nato, hezbollah, other |
| `origin` | string | country and maker |
| `first_combat_use` | string | short, cautious text |
| `theaters` | string[] | ukraine, middle_east, europe (the globe's theaters) |
| `specs` | object | keys: range, payload, speed, altitude, guidance, length, wingspan, weight, launch_platform, unit_cost. **Each key is a list of claims** (below); two or more claims with different values render as "sources differ" |
| `variants` | {name,note}[] | |
| `countermeasures` | string[] | reported countermeasures |
| `summary` | string | neutral, wire style |
| `notable_uses` | {event_id or url, note}[] | optional curated uses; automatic uses come from `mentions.json` |
| `images` | image[] | may be empty (an icon is shown with "No openly licensed photo found") |
| `last_updated` | YYYY-MM-DD | |

Claim (`specs.<key>[i]`): `value` (string, as reported), `unit` ("" if in value), `claimant_group` (one of the 11
groups in `js/sourcegroups.js`), `claimant` (who exactly; manufacturers labelled "(manufacturer)" and grouped with
their country's side), `source_name`, `url` (required), `date` (source date, or the access date when undated),
`accessed`, `confidence` (high / medium / low), optional `note`.

Confidence grades the **claim**: high = basic checkable facts from official/manufacturer fact sheets; medium =
analyst estimates or plausible unverified official figures; low = performance claims by an interested party that
independent sources dispute or cannot check (e.g. "hypersonic", "cannot be intercepted").

Image: `src`, `thumb` (relative to `weapons/`, self-hosted), `width`, `height`, `license` (allowlist: Public domain,
PD-*, CC0, CC BY x.y, CC BY-SA x.y), `license_url`, `credit` (author), `source_url` (the Commons file page),
`caption`, `host`. **No** press-agency, Telegram/X, fair-use or "unknown author" images. US-government PD and
Ukrainian MoD/General Staff images only when the file page states the licence. Credit shows on card and brief.

## Validator
`python3 scripts/weapons/validate_weapons.py [weapons.json]` – exit 1 on errors. Checks required fields, id format,
enums, claimant groups, that every spec claim has a source URL, date and confidence, image licences in the
allowlist, images self-hosted and on disk, and alias collisions between entries.

## Adding an image
Find an openly licensed file on Wikimedia Commons, then (box helper, not in repo)
`/workspace/war_update_globe/weapons_work/fetch_images.py` downloads it via the Commons API, resizes to 1200/480 px
webp and records licence/author/file page in `credits.json`; copy the two webp files to `weapons/img/` and add the
`images` object to the entry.

## Auto-linking (globe)
`js/weapons-link.js` fetches `weapons/aliases.json` and watches `#card`, `#pane-brief` and the full-brief dialog.
On each render it links the **first** mention of each weapon per container: longest alias first, word boundaries,
case-insensitive except `aliases_case_sensitive`, text nodes only (never inside links, buttons, headings, source
lists or URLs). Event-list rows are buttons, so they are not linked. Links open the brief in a new tab.
