# Manpower losses page: sources, licensing, refresh

Page: /geospatial/war-update/analysis/losses/ (under the Analysis hub /geospatial/war-update/analysis/) (index.html, losses.css, losses.js, data/manpower.json)
Build: geospatial/war-update/scripts/losses/build_manpower.py (stdlib Python + curl). Research date: 2026-12-15.

## Refresh (for the daily-war-update-globe-data routine later; routine NOT edited)
From geospatial/war-update/scripts/losses/:

    python3 build_manpower.py --out ../../analysis/losses/data              # daily: General Staff series + rebuild
    python3 build_manpower.py --out ../../analysis/losses/data --refresh-mod  # Fridays/Saturdays: also scan new weekly MoD claims

It exits non-zero and writes nothing if the General Staff fetch fails. Dated points (named-death totals, statements,
estimates) live in curated_points.json and are edited by hand when a source publishes a new total (open the source,
record value, date, URL). Only the output JSON would need to be added to the publish allowlist.

## Evidence tiers and licensing verdicts
| Source | Used for | Terms found | Verdict |
|---|---|---|---|
| Mediazona (with BBC Russian) named list, en.zona.media casualties page | RU named dead, dated totals | Page footer: Creative Commons BY-SA 4.0 | OK commercially with attribution (share-alike applies to our derived numbers: we credit and link). We copy only occasional published totals; no bulk copy of 200.zona.media. |
| Mediazona/Meduza probate & registry estimate (2026-05-09; 2026-11-23) | RU excess-death range | Mediazona CC BY-SA 4.0; Meduza: no open licence | OK: we cite the published totals as facts with links. |
| UALosses (ualosses.org) | UA named dead (one dated total) | "UALosses © 2025", no licence stated | Unclear -> only the published aggregate total, read from the statistics page, with link. No rows, names or dataset copied. |
| Ukrainian General Staff daily claim | Monthly/cumulative/7-day RU casualties claimed | Official statements of a state body; figures are facts (official documents are excluded from copyright under Ukrainian copyright law) | OK. Read via russianwarship.rip API (each record links the official GS/MoD post; API has no stated terms, we store only date + number + official link). Fallback: PetroIvaniuk/2022-Ukraine-Russia-War-Dataset, MIT licence. |
| Russian MoD weekly claim | Monthly/weekly UA casualties claimed | Official statements (official documents excluded from copyright under Russian Civil Code art. 1259(6)); read from AiF reports of the summary | OK: facts with link. AiF text not copied. |
| Kremlin.ru (Belousov, 17 Dec 2025) | Sporadic RU claim total | CC BY 4.0 (site footer) | OK with attribution. |
| TASS tally (24 Feb 2026) | Sporadic claim total | TASS copyright | Fact cited with link only. |
| Zelensky statements (BBC, Kyiv Independent), Shoigu 2022 (RIA) | Own-side statements | News copyright | Facts cited with links only. |
| UK Defence Intelligence (via Kyiv Post), UK CDS (LA Times/AP), MI6 chief speech (UK Defence Journal) | Western estimates | UK DI/government material: OGL v3.0; outlets: copyright | Facts cited with links. |
| CSIS "Russian Blood and Treasure" (June 2026; UA figures via The Guardian) | Independent estimate ranges | CSIS copyright | Facts cited with links. |
| CIA Director Ratcliffe (via Militarnyi) | US official estimate | Public remarks | Fact cited with link. |
| Apache ECharts 5.6.0 | Charts (vendored at geospatial/war-update/vendor/echarts-5.6.0/) | Apache-2.0 (LICENSE + NOTICE kept) | OK. |
No images are copied. Not used: ACLED, COW, GTD, Open-Meteo.

## Dropped / limits
- UALosses history: wanted archived totals from the Wayback Machine, but archive.org was not reachable from the build box (curl returned nothing). Only the current total is plotted.
- UALosses' statistics page also lists "Missing 105,786" and "POW 12,824" next to "Killed 106,285", while its About page says missing soldiers are not counted. We plot Killed only and mention the others.
- Kyiv Independent (14 Dec 2026) says Zelensky "disclosed in July that 50,000 ... had been killed"; that conflicts with his 55,000 figure of 4 Feb 2026 and could not be confirmed, so it is not plotted.
- MoD weekly: 11 of 50 weeks in 2026 had no AiF report found or matched (404 or different wording): weeks ending 2026-01-02, 01-09, 01-16, 02-06, 02-27, 05-01, 05-08, 06-05, 06-12, 10-09, 11-13. Those months are marked partial. Weeks crossing a month boundary are counted in the month the week ends in.
- General Staff monthly = change in the running total between month-end reports; the GS figure is casualties, not deaths.
- Mediazona's named count jumped from 158,143 (Dec 2025) to 217,808 (May 2026) to 291,929 (Dec 2026). The gap between points is "names found", not deaths in that period (said on the page).
