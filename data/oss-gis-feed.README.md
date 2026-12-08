# Open-Source GIS feed

This file is the maintainer's guide for the curated list on `/open-source-gis/`. GeoKnight GIS keeps the master copy of the data and the page code, and republishes it to this site. The page does not build the projects it lists. Each card credits the project's own maintainers and license.

## Files

| File | Role |
|---|---|
| `data/oss-gis-feed.json` | The only list of categories and projects. Edit this to add or change an entry. |
| `assets/js/oss-gis-feed.js` | Loads the JSON and draws the cards, search box, and category chips. |
| `assets/css/oss-gis-feed.css` | Layout for the feed page. Colors and type come from `styles.css`. |
| `open-source-gis/index.html` | The page shell: header, footer, intro, and a `<noscript>` note. |

The browser asks for `/data/oss-gis-feed.json`. Keep that path. Do not rename the file without updating the script.

## JSON shape

Top-level keys:

- `title` — short name of the feed.
- `updated` — `YYYY-MM-DD` for the last edit of the file.
- `categories` — array, in the order the chips and groups should appear.
- `items` — array of projects. One object per project.

Each category:

| Field | Type | Notes |
|---|---|---|
| `key` | string | Stable id used in items and in links. Lowercase, hyphens. Example: `web-mapping`. |
| `label` | string | Chip and heading text. |
| `description` | string | One sentence shown when that category is selected. |

Each item:

| Field | Type | Notes |
|---|---|---|
| `id` | string | Unique, lowercase, hyphens. Used as the card id. |
| `title` | string | Project name. |
| `category` | string | Exactly one `categories[].key`. |
| `tags` | array of strings | Extra words the search box matches. Shown on the card. |
| `description` | string | One or two plain sentences: what it does, and why it matters. No marketing claims you cannot check. |
| `links` | array of `{label, url}` | Homepage, source repository, and docs when each exists. Add an examples, demo, or workshop link when one exists. Use `https` URLs. |
| `credit.maintainer` | string | Who makes or maintains it, as stated by the project. |
| `credit.license` | string | The license named in the project's repository. Say when parts of the tree use a different license. |
| `added` | string | `YYYY-MM-DD`, the day the entry was added here. |

The feed page reads `?cat=` (for example `?cat=web-mapping`) and `?q=` for search. A hash of a category key, such as `#web-mapping`, also selects that category when `cat` is absent.

## Adding an item

1. Open the project's repository and read the license file. Copy the license the repository states. If GitHub's label and the file disagree, follow the file, including "or later" when the source grant says so.
2. Open every URL you will publish and keep only ones that load. Drop the project if you cannot confirm the license or a working source URL.
3. Copy an existing item in `items`, give it a new `id`, and fill every field. Put the `category` key that already exists. Add a new category only when the list of keys no longer fits, and add that key to `categories` in the same edit.
4. Set `added` to the day you add it, and set top-level `updated` to the same day.
5. Check the JSON still parses (`python3 -m json.tool data/oss-gis-feed.json`).
6. Open `/open-source-gis/` and confirm the card, the category chip, and `?cat=` for that key.

Descriptions stay in plain sentences. Do not invent adoption numbers, version numbers, or a license.

## Page chrome

The homepage hero and the main navigation link to `/open-source-gis/`. The shared footer Company column does too. If you add another site page that copies that header or footer, add the same link there.
