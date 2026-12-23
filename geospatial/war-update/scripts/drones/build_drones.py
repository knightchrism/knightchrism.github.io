#!/usr/bin/env python3
"""Build data for the Daily War Update "Drone production" page (Analysis section).

Writes <out>/drones.json from:
  - curated_points.json: dated figures (official claims, targets, capacity, independent estimates), edited by hand;
  - launches_daily_snapshot.json: daily sums of Shahed/Geran-type launches extracted from the UA AirDefense
    Tracker CSV (Petro Ivaniuk, aggregated from Ukrainian Air Force daily reports; licence ODC-By 1.0), used
    for the Tier C proxy "Shahed/Geran-type drones launched per month". Refreshed with --refresh.

  python3 build_drones.py --out ../../analysis/drones/data
  python3 build_drones.py --out ../../analysis/drones/data --refresh

Launches are a proxy for long-range drone use, NOT production. A month is flagged partial when the
snapshot does not reach its last day. Only facts are stored: number, period, and the source link.
"""
import argparse, calendar, csv, datetime as dt, json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = "https://ua-air-defense-tracker.org/data/missile_attacks_daily.csv"
UA = "GeoKnightGIS-war-update/1.0 (+https://geoknightgis.com)"

# ISIS monthly "Launches Total UAVs" reporting baseline (Shahed-type incl. decoys), from Ukrainian Air Force
# daily reports. ISIS, "Monthly Analysis of Russian Shahed 136 Deployment Against Ukraine - Updated", 10 Nov 2026.
ISIS_URL = "https://isis-online.org/isis-reports/monthly-analysis-of-russian-shahed-136-deployment-against-ukraine-updated"
ISIS = {"2025": [2629, 3904, 4198, 2422, 4003, 5438, 6297, 4128, 5643, 5298, 5447, 5131],
        "2026": [4442, 5059, 6462, 6583, 8161, 5749, 4981, 5166, 6732, 6148]}

def is_long_range(model):
    return model.startswith("Shahed") or "Geran" in model

def extract(csv_path):
    agg, last = {}, ""
    with open(csv_path, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            d = r["time_start"][:10]
            if not d[:4].isdigit():
                continue
            last = max(last, d)
            m = r["model"]
            if not is_long_range(m):
                continue
            try:
                v = float(r["launched"] or 0)
            except ValueError:
                continue
            a = agg.setdefault(d, [0, 0])
            a[1 if ("Geran-4" in m or "Geran-5" in m) else 0] += v
    return {"source": SRC, "license": "ODC-By 1.0", "snapshot_last_date": last,
            "note": "Daily sums of 'launched' for rows whose model is Shahed-136/131 or a Geran variant. [date, shahed_geran2, geran4_5_jet]",
            "days": [[d, int(v[0]), int(v[1])] for d, v in sorted(agg.items())]}

def launches(path):
    snap = json.load(open(path, encoding="utf-8"))
    last = snap["snapshot_last_date"]
    months, days, jet = {}, {}, {}
    for d, a, b in snap["days"]:
        k = d[:7]
        months[k] = months.get(k, 0) + a + b
        days.setdefault(k, set()).add(d)
        if b:
            jet[k] = jet.get(k, 0) + b
    out = []
    for k in sorted(months):
        y, m = int(k[:4]), int(k[5:])
        partial = last < f"{k}-{calendar.monthrange(y, m)[1]:02d}"
        row = {"month": k, "value": int(round(months[k])), "days_with_reports": len(days[k]), "partial": partial}
        if jet.get(k):
            row["jet_rows"] = int(round(jet[k]))
        if partial:
            row["to"] = last
        out.append(row)
    return out, last

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--curated", default=os.path.join(HERE, "curated_points.json"))
    ap.add_argument("--snapshot", default=os.path.join(HERE, "launches_daily_snapshot.json"))
    ap.add_argument("--refresh", action="store_true", help="download a fresh tracker CSV snapshot first")
    a = ap.parse_args()
    if a.refresh:
        tmp = "/tmp/tracker_missile_attacks_daily.csv"
        rc = subprocess.run(["curl", "-sSL", "--max-time", "60", "-A", UA, "-o", tmp, SRC]).returncode
        if rc != 0 or not os.path.exists(tmp) or os.path.getsize(tmp) < 10000:
            sys.exit("tracker download failed; nothing written")
        snap = extract(tmp)
        os.remove(tmp)
        if len(snap["days"]) < 100:
            sys.exit("tracker snapshot looks wrong; nothing written")
        json.dump(snap, open(a.snapshot, "w"), separators=(",", ":"))
    monthly, last = launches(a.snapshot)
    if len(monthly) < 12:
        sys.exit("launch series too short; nothing written")
    isis = []
    for y, vals in ISIS.items():
        for i, v in enumerate(vals):
            isis.append({"month": f"{y}-{i+1:02d}", "value": v})
    cur = json.load(open(a.curated, encoding="utf-8"))
    annual = {}
    for r in monthly:
        if not r["partial"] and not r["month"].startswith("2022"):  # 2022 starts in late September
            annual[r["month"][:4]] = annual.get(r["month"][:4], 0) + r["value"]
    out = {
        "schema": 1,
        "generated": dt.datetime.now().astimezone().isoformat(timespec="minutes"),
        "points": cur["points"], "points_as_of": cur.get("as_of"),
        "launches": {
            "what": "Shahed/Geran-type attack drones (including decoys counted in the same Air Force category) reported launched at Ukraine, summed per month. Launches, not production.",
            "source": "UA AirDefense Tracker (Petro Ivaniuk), daily records aggregated from Ukrainian Air Force daily reports. Licence ODC-By 1.0.",
            "url": "https://ua-air-defense-tracker.org/",
            "snapshot_last_date": last,
            "monthly": monthly,
            "annual_full_years": annual,
            "isis_monthly": isis,
            "isis_url": ISIS_URL,
            "isis_note": "ISIS monthly reporting baseline of Shahed-type UAVs including decoys, from Air Force daily reports; shown as a cross-check.",
        },
    }
    os.makedirs(a.out, exist_ok=True)
    p = os.path.join(a.out, "drones.json")
    json.dump(out, open(p, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"wrote {p}: points {len(cur['points'])}, launch months {len(monthly)} (to {last}), annual {annual}")

if __name__ == "__main__":
    main()
