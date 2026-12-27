# Map Catalog data (map-catalog.html)

The Map Catalog page is an Instagram-style feed for **new** custom maps.
It is built entirely from `assets/data/map-catalog.json`. To add a map, edit only that file.

## Add a post

Add an object to the `posts` array (newest first is the usual order shown):

```json
{
  "posts": [
    {
      "id": "my-new-map",
      "title": "My New Map",
      "series": "Cape Canaveral",
      "caption": "One or two lines describing the map.",
      "tags": ["#custommaps", "#cartography"],
      "image": "/assets/img/map-catalog/my-new-map.webp",
      "link": "/path/to/the/map/",
      "date": "2026-12-08"
    }
  ]
}
```

| Field   | Required | Notes |
|---------|----------|-------|
| id      | yes      | Unique, lowercase letters, numbers and hyphens. Used for the post deep link: `map-catalog.html#my-new-map`. |
| title   | yes      | Shown on hover over the tile and in the post header. |
| series  | no       | Groups posts into story-style highlight circles, which act as filters. Leave empty for no series. Highlights are hidden when no post has a series. |
| caption | no       | Shown in the post modal. |
| tags    | no       | Array of hashtags, factual only. |
| image   | yes      | Path to the image. Square crops best (tiles are square); the modal shows the full image. Keep it under about 150 KB (WebP). |
| link    | no       | Where "View map" goes. If empty, the button is hidden. |
| date    | no       | `YYYY-MM-DD`, shown under the caption. |
| zoom    | no       | Path to a Deep Zoom `.dzi` file (WebP tiles in a `<name>_files/` folder beside it). When set, "View map", "Zoom in" and a click on the post image open the pan/zoom viewer with full-resolution tiles. When missing, the viewer shows the `link` image. |
| howToUrl | no      | Same-site path to a training page for this map (e.g. /training/floridas-airports/). When set, a "How to" button appears in the post modal beside "View map" and "Share". When missing, the button is hidden. |

Rules: public maps only. No login-only apps, no roof layer, no GitHub links, and no made-up stats.
The profile stats ("N maps · N series") are counted from this file automatically.
With no posts, the page shows the empty state: grey placeholder tiles and "New custom maps are on the way. Want one made for you?".

Check the file is valid JSON before committing, for example: `python3 -m json.tool assets/data/map-catalog.json`.

## Deep-zoom tiles

Make a pyramid from a large poster render (PNG) with `tools/make-dzi-tiles.py SOURCE assets/img/map-catalog/zoom POST-ID` (512 px WebP tiles), then add `"zoom": "/assets/img/map-catalog/zoom/POST-ID.dzi"` to the post.
