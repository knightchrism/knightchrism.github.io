#!/usr/bin/env python3
"""Build data for the Daily War Update "Manpower losses" page.

Writes <out>/manpower.json. Sources and licences: see LOSSES_NOTES.md.

  python3 build_manpower.py --out ../../analysis/losses/data            # refresh General Staff daily series + rebuild
  python3 build_manpower.py --out ../../analysis/losses/data --refresh-mod   # also re-scan weekly Russian MoD claims

Monthly totals are the primary view. A month is flagged "partial" when the series does not cover every
day (General Staff) or every weekly report (MoD) in it, which always includes the current month.
Only facts are stored: date, number, and a link to the statement it came from.
"""
import argparse, calendar, datetime as dt, json, os, re, subprocess, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
UA = "GeoKnightGIS-war-update/1.0 (+https://geoknightgis.com)"

def get(url, timeout=40):
    r = subprocess.run(["curl", "-sSL", "--max-time", str(timeout), "-A", UA, "-w", "\n%{http_code}", url], capture_output=True, text=True)
    body, _, code = r.stdout.rpartition("\n")
    return int(code or 0), body

# ---------- Ukrainian General Staff daily claim of Russian personnel losses ----------
def genstaff_series():
    """Daily cumulative figures. Primary mirror: russianwarship.rip API (each record links the official
    General Staff / MoD Ukraine post). Fallback: PetroIvaniuk/2022-Ukraine-Russia-War-Dataset (MIT)."""
    recs, off = [], 0
    while True:
        code, body = get(f"https://russianwarship.rip/api/v2/statistics?offset={off}&limit=50")
        if code != 200: break
        d = json.loads(body)["data"]
        rs = d.get("records") or []
        for r in rs:
            recs.append({"date": r["date"], "cum": r["stats"]["personnel_units"], "src": r.get("resource")})
        if len(rs) < 50: break
        off += 50; time.sleep(0.15)
    via = "russianwarship.rip API (mirror of official General Staff posts)"
    if len(recs) < 100:
        code, body = get("https://raw.githubusercontent.com/PetroIvaniuk/2022-Ukraine-Russia-War-Dataset/main/data/russia_losses_personnel.json")
        recs = [{"date": r["date"], "cum": r["personnel"], "src": None} for r in json.loads(body)]
        via = "PetroIvaniuk/2022-Ukraine-Russia-War-Dataset (MIT) - fallback"
    recs = sorted({r["date"]: r for r in recs}.values(), key=lambda r: r["date"])
    return recs, via

def month_key(d): return d[:7]

def genstaff_monthly(recs):
    by = {}
    for r in recs: by.setdefault(month_key(r["date"]), []).append(r)
    months = sorted(by)
    out, prev_last = [], {"cum": 0, "date": "2022-02-23"}
    for m in months:
        rows = by[m]; last = rows[-1]
        y, mo = map(int, m.split("-"))
        ndays = calendar.monthrange(y, mo)[1]
        last_day = dt.date(y, mo, ndays).isoformat()
        partial = last["date"] < last_day
        start = "2022-02-24" if m == "2022-02" else f"{m}-01"
        out.append({"month": m, "value": last["cum"] - prev_last["cum"], "from": prev_last["date"], "to": last["date"],
                    "days": (dt.date.fromisoformat(last["date"]) - dt.date.fromisoformat(max(prev_last["date"], "2022-02-23"))).days,
                    "partial": partial, "cum_end": last["cum"]})
        prev_last = last
    return out

def rolling7(recs):
    out = []
    idx = {r["date"]: r["cum"] for r in recs}
    for r in recs:
        d = dt.date.fromisoformat(r["date"]); d7 = (d - dt.timedelta(days=7)).isoformat()
        if d7 in idx: out.append([r["date"], round((r["cum"] - idx[d7]) / 7, 1)])
    return out

# ---------- Russian MoD weekly claim of Ukrainian losses (as reported by AiF) ----------
RU_MON = ["yanvarya","fevralya","marta","aprelya","maya","iyunya","iyulya","avgusta","sentyabrya","oktyabrya","noyabrya","dekabrya"]
def aif_url(end):
    st = end - dt.timedelta(days=6)
    mid = (f"s-{st.day}-po-{end.day}-{RU_MON[end.month-1]}" if st.month == end.month
           else f"s-{st.day}-{RU_MON[st.month-1]}-po-{end.day}-{RU_MON[end.month-1]}")
    return f"https://aif.ru/politics/world/poteri-vsu-za-nedelyu-{mid}-{end.year}-goda"

NUM = re.compile(r"(?:потерял[аи]?|потери)[^.]{0,80}?(\d[\d \u00a0]{2,8})\s*(?:человек|военнослужащ|боевик|солдат)")
def scan_mod(cache, first=dt.date(2026, 1, 2), today=None):
    today = today or dt.date.today()
    end = first
    while end <= today:
        k = end.isoformat()
        if k not in cache or cache[k].get("value") is None:
            url = aif_url(end); code, body = get(url, 25)
            val = None
            if code == 200:
                t = re.sub(r"<[^>]+>", " ", body).replace("&nbsp;", " ")
                m = re.search(r"Минобороны[^.]{0,200}?" + NUM.pattern, t) or NUM.search(t)
                if m: val = int(re.sub(r"\D", "", m.group(1)))
                # sanity: a whole-front weekly claim is in the thousands; drop sector-only figures
                if val is not None and val < 4000: val = None
            cache[k] = {"start": (end - dt.timedelta(days=6)).isoformat(), "end": k, "value": val,
                        "url": url if val is not None else None, "status": code}
        end += dt.timedelta(days=7)
    return cache

def mod_monthly(cache, today):
    weeks = sorted(cache.values(), key=lambda w: w["end"])
    by = {}
    for w in weeks: by.setdefault(w["end"][:7], []).append(w)
    out = []
    for m in sorted(by):
        ws = by[m]; found = [w for w in ws if w["value"] is not None]
        y, mo = map(int, m.split("-"))
        expected = sum(1 for d in range(1, calendar.monthrange(y, mo)[1] + 1) if dt.date(y, mo, d).weekday() == 4)
        current = (y, mo) == (today.year, today.month)
        out.append({"month": m, "value": sum(w["value"] for w in found), "weeks_found": len(found),
                    "weeks_expected": expected, "partial": current or len(found) < expected, "current": current})
    return out

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--curated", default=os.path.join(HERE, "curated_points.json"))
    ap.add_argument("--mod-cache", default=os.path.join(HERE, "mod_weekly_cache.json"))
    ap.add_argument("--refresh-mod", action="store_true")
    a = ap.parse_args()
    today = dt.date.today()
    recs, via = genstaff_series()
    if len(recs) < 100: sys.exit("General Staff series fetch failed; nothing written")
    cache = json.load(open(a.mod_cache)) if os.path.exists(a.mod_cache) else {}
    if a.refresh_mod or not cache:
        cache = scan_mod(cache, today=today)
        json.dump(cache, open(a.mod_cache, "w"), ensure_ascii=False, indent=1)
    cur = json.load(open(a.curated))
    gm = genstaff_monthly(recs)
    gm[-1]["current"] = gm[-1]["month"] == today.strftime("%Y-%m")
    out = {
        "schema": 1, "generated": dt.datetime.now().astimezone().isoformat(timespec="minutes"),
        "genstaff": {
            "what": "Ukrainian General Staff claim: Russian personnel losses (killed + wounded + captured, as the General Staff reports them). Unverified.",
            "via": via, "latest": recs[-1],
            "daily": [[r["date"], r["cum"]] for r in recs],
            "sources": {r["date"]: r["src"] for r in recs[-60:] if r["src"]},
            "monthly": gm, "rolling7": rolling7(recs)},
        "mod": {
            "what": "Russian MoD weekly claim: Ukrainian losses 'killed and wounded'. Unverified. Monthly = sum of weekly reports whose week ends in that month.",
            "via": "Weekly MoD summary as reported by Argumenty i Fakty (aif.ru); MoD original on its MAX/Telegram channel.",
            "weekly": [w for w in sorted(cache.values(), key=lambda w: w["end"])],
            "monthly": mod_monthly(cache, today)},
        "points": cur["points"], "points_as_of": cur.get("as_of"),
    }
    os.makedirs(a.out, exist_ok=True)
    p = os.path.join(a.out, "manpower.json")
    json.dump(out, open(p, "w"), ensure_ascii=False, separators=(",", ":"))
    print(f"wrote {p}: genstaff {len(recs)} days (latest {recs[-1]['date']} {recs[-1]['cum']:,}), "
          f"mod weeks {sum(1 for w in cache.values() if w['value'])}/{len(cache)}, points {len(cur['points'])}")

if __name__ == "__main__":
    main()
