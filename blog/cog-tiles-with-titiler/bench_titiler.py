#!/usr/bin/env python3
"""Benchmark TiTiler tile requests against the logging Range server.

For each source file and tile, TiTiler is restarted first, so the first request
is cold (empty TiTiler/GDAL caches). The next REPEAT requests repeat the same
URL and are warm. Every request to the backing Range server is counted.
"""
import json, os, signal, subprocess, sys, time, urllib.request, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
LOG = os.path.join(HERE, "range.log")
FILES = "http://127.0.0.1:18765"
TITILER = "http://127.0.0.1:18766"
TILES = [(12, 1118, 1685), (15, 8951, 13484), (16, 17903, 26968)]
SOURCES = sys.argv[1].split(",") if len(sys.argv) > 1 else ["jacksonville_dem_plain.tif", "cog_deflate_pred3.tif"]
REPEAT = 3
STYLE = "colormap_name=terrain&rescale=-1,12"

def start_titiler():
    p = subprocess.Popen([sys.executable, "-m", "uvicorn", "titiler.application.main:app",
                          "--host", "127.0.0.1", "--port", "18766", "--log-level", "warning"],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True,
                         env=dict(os.environ, GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",
                                  CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif"))
    for _ in range(100):
        try:
            urllib.request.urlopen(TITILER + "/healthz", timeout=2).read(); return p
        except Exception:
            time.sleep(0.2)
    raise RuntimeError("titiler did not start")

def stop_titiler(p):
    os.killpg(p.pid, signal.SIGTERM); p.wait()
    time.sleep(0.5)

def log_len():
    if not os.path.exists(LOG): return 0
    return sum(1 for _ in open(LOG))

def log_since(n):
    lines = open(LOG).readlines()[n:]
    recs = [json.loads(l) for l in lines]
    st = {}
    for r in recs: st[str(r["status"])] = st.get(str(r["status"]), 0) + 1
    return {"range_requests": len(recs), "range_statuses": st,
            "range_bytes": sum(r["bytes_sent"] for r in recs)}

def get(url):
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(url, timeout=600) as r:
            body = r.read(); code = r.status; ctype = r.headers.get("content-type")
    except urllib.error.HTTPError as e:
        body = e.read(); code = e.code; ctype = e.headers.get("content-type")
    return code, ctype, len(body), time.perf_counter() - t0

results = []
for src in SOURCES:
    for (z, x, y) in TILES:
        p = start_titiler()
        q = urllib.parse.urlencode({"url": f"{FILES}/{src}"}) + "&" + STYLE
        url = f"{TITILER}/cog/tiles/WebMercatorQuad/{z}/{x}/{y}.png?{q}"
        for i in range(REPEAT + 1):
            n = log_len()
            code, ctype, size, dt = get(url)
            time.sleep(0.2)
            rec = {"source": src, "tile": f"{z}/{x}/{y}", "pass": "cold" if i == 0 else f"warm{i}",
                   "status": code, "content_type": ctype, "png_bytes": size, "seconds": round(dt, 3)}
            rec.update(log_since(n))
            results.append(rec)
            print(json.dumps(rec), flush=True)
        stop_titiler(p)

with open(os.path.join(HERE, "titiler_bench_" + "_".join(s.replace(".tif", "") for s in SOURCES) + os.environ.get("TAG", "") + ".json"), "w") as f:
    json.dump(results, f, indent=1)
