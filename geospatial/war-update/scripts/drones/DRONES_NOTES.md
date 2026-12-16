# Drone production page: sources, licensing, refresh

Page: /geospatial/war-update/analysis/drones/ (under the Analysis hub /geospatial/war-update/analysis/)
Files: index.html, drones.css, drones.js, data/drones.json (hub card numbers are read from the same JSON by analysis.js)
Build: geospatial/war-update/scripts/drones/build_drones.py (stdlib Python + curl). Research date: 2026-12-15.

## Refresh
From geospatial/war-update/scripts/drones/:

    python3 build_drones.py --out ../../analysis/drones/data              # rebuild from curated points + launch snapshot
    python3 build_drones.py --out ../../analysis/drones/data --refresh    # also download a fresh tracker CSV and re-extract daily sums

Dated figures (official statements, targets, capacity, estimates) live in curated_points.json and are edited by hand
when a source publishes a new figure (record value, period, speaker, publication date, URL).
launches_daily_snapshot.json holds daily sums only (date, Shahed/Geran-2 rows, Geran-4/5 rows), not the raw tracker file.
Not added to the daily routine.

## Evidence tiers
- A: official claims, statements, targets and capacity figures, with speaker and date.
- B: independent estimates and media compilations; also Ukrainian intelligence estimates of Russian production (DIU, HUR, SZRU).
- C: proxy, Shahed/Geran-type drones launched per month as reported by Ukraine's Air Force. Launches, not production.
Kinds kept apart: achieved output/deliveries, contracted, target/plan/procurement plan, planned delivery, capacity, rate, growth without a count.

## Licensing verdicts
| Source | Used for | Terms found | Verdict |
|---|---|---|---|
| UA AirDefense Tracker (ua-air-defense-tracker.org), Petro Ivaniuk, daily CSV from Ukrainian Air Force reports | Tier C launch proxy | schema.org metadata: ODC-By 1.0 | OK commercially with attribution. Store daily/monthly sums only. |
| Kaggle "Massive Missile Attacks on Ukraine" (piterfm) | same data | Kaggle API: CC BY-NC-SA 4.0 | NOT used (non-commercial). |
| PetroIvaniuk/2022-Ukraine-Russia-War-Dataset (GitHub) | – | MIT | Does not contain the missile/drone attack data. |
| ISIS (Institute for Science and International Security) reports | Alabuga rates; monthly launch cross-check | Copyright | Facts cited with links. |
| MoD Ukraine (mod.gov.ua) | Umerov 2024 FPV figure, procurement plan | CC BY 4.0 | OK with attribution. |
| NSDC (rnbo.gov.ua) | 100,000 interceptors in 2025 | No licence stated | Fact cited with link. |
| News outlets (Ukrinform, Interfax, Kyiv Independent, Euromaidan Press, Ukrainska Pravda, RBC-Ukraine, Militarnyi, Defense Express, TSN, LIGA.net, Focus, 112.ua, RIA, Interfax RU, Izvestia, Lenta, TASS) | statements and figures | Copyright | Facts cited with links only; no text or images copied. |
| KSE Institute / Brave1 drone industry study (Oct 2024) | 2022 and 2023 output estimates | No licence stated | Facts cited with link. |
No images are copied. Not used: ACLED, DeepState/ISW geometry.

## Gaps
- No official Ukrainian total for 2023 output (KSE ~300,000; Euromaidan 800,000; Fedorov >300,000 contracted).
- No official Ukrainian total for 2025 output; Shmyhal's ~3 million is FPV received by the army; Euromaidan says at least 4 million.
- No 2026 achieved total for either side.
- Russia: only yearly official figure found is Putin's ">1.5 million drones of various types delivered in 2024". No 2025/2026 totals.
- Ukraine long-range: no national unit counts; only the 2025 target (30,000) and Fire Point's own monthly rates.
- Russia interceptors: no output count; HUR capacity "up to 60,000/month" for Sokol-I.
- Reconnaissance drones: no unit counts for either side.
- Launch snapshot ends 6 Nov 2026; November 2026 is partial; December 2026 not covered.
