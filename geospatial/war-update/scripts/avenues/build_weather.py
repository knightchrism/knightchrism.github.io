#!/usr/bin/env python3
"""Time and weather windows for the Orikhiv sector -> analysis/avenues-orikhiv/data/weather.json
Inputs (cached): NOAA NCEI Global Hourly (ISD) CSVs for Zaporizhzhia Intl (WMO 34601, USAF-WBAN 34601099999), 2012-2021,
fetched from https://www.ncei.noaa.gov/access/services/data/v1?dataset=global-hourly&stations=34601099999&...&dataTypes=VIS,CIG,REPORT_TYPE&format=csv
NASA POWER monthly climatology (2001-2025) for 47.55N 35.55E, fetched live from power.larc.nasa.gov.
Night length is computed astronomically (civil twilight, sun 6 degrees below the horizon) for the 15th of each month.
"""
import csv, glob, json, math, sys, urllib.request, collections, datetime
cache, out = sys.argv[1], sys.argv[2]
LAT, LON = 47.55, 35.55
vis = collections.defaultdict(lambda: [0, 0, 0]); yrs = set()
for f in sorted(glob.glob(f"{cache}/isd/*.csv")):
    for row in csv.DictReader(open(f)):
        if row.get("REPORT_TYPE", "").strip() != "FM-12": continue   # 3-hourly SYNOP only, avoids METAR duplicates
        m = int(row["DATE"][5:7]); yrs.add(row["DATE"][:4])
        v = row.get("VIS", "").split(",")
        if not (v and v[0] and v[0] != "999999" and len(v) > 1 and v[1] in "01459"): continue
        vis[m][1] += 1; vis[m][0] += int(v[0]) < 1000
        c = row.get("CIG", "").split(",")
        vis[m][2] += bool(c and c[0] and c[0] not in ("99999",) and len(c) > 1 and c[1] in "01459" and int(c[0]) < 300)
p = json.load(urllib.request.urlopen("https://power.larc.nasa.gov/api/temporal/climatology/point?parameters=CLOUD_AMT,PRECTOTCORR,WS10M,RH2M,T2M&community=AG&longitude=35.55&latitude=47.55&format=JSON", timeout=60))
P = p["properties"]["parameter"]; MON = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"]
def night_hours(month):
    d = datetime.date(2026, month, 15); n = d.timetuple().tm_yday
    decl = math.radians(23.44) * math.sin(math.radians(360 / 365 * (n - 81)))
    phi = math.radians(LAT); h0 = math.radians(-6)
    cosH = (math.sin(h0) - math.sin(phi) * math.sin(decl)) / (math.cos(phi) * math.cos(decl))
    H = math.degrees(math.acos(max(-1, min(1, cosH))))
    return round(24 - 2 * H / 15, 1)
months = []
for i, m in enumerate(range(1, 13)):
    months.append(dict(month=m, name=MON[i].title(), night_h=night_hours(m),
                       fog_pct=round(100 * vis[m][0] / vis[m][1], 1) if vis[m][1] else None,
                       low_ceiling_pct=round(100 * vis[m][2] / vis[m][1], 1) if vis[m][1] else None, n_reports=vis[m][1],
                       cloud_pct=P["CLOUD_AMT"][MON[i]], wind_ms=P["WS10M"][MON[i]], precip_mm_day=P["PRECTOTCORR"][MON[i]], rh_pct=P["RH2M"][MON[i]], t2m_c=P["T2M"][MON[i]]))
res = dict(station=dict(name="Zaporizhzhia International (UKDE)", wmo="34601", ncei_id="34601099999", lat=47.867, lon=35.316, years=sorted(yrs),
                        note="Airport station about 30-35 km north of the sector centre; reports stop after Feb 2022. Fog = share of 3-hourly SYNOP reports with visibility under 1 km; low ceiling = share of all reports with cloud ceiling under 300 m (reports without a ceiling counted as not low)."),
           power=dict(point=[LON, LAT], period=p["header"].get("range"), sources=p["header"].get("sources"), api=p["header"]["api"]),
           night=dict(definition="Civil dusk to civil dawn (sun more than 6 degrees below the horizon), 15th of each month, computed for 47.55N 35.55E."),
           months=months, generated=datetime.date.today().isoformat())
json.dump(res, open(out, "w"), indent=1)
print(json.dumps(months[0]), json.dumps(months[6]))
