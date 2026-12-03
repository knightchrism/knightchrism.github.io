(async function () {
  renderHeader("vendors");
  try {
    const [meta, d] = await Promise.all([fetchJSON("data/meta.json"), fetchJSON("data/vendors.json")]);
    await fontsReady();
    renderFooter(meta);
    const C = d.cohort, V = d.vendors, T = d.trend, A = d.all;
    setKpi("kpi-n", fmt(C.within365));
    setKpi("kpi-med", Math.round(A.median) + " days");
    setKpi("kpi-w30", pct(A.within30));
    const vsorted = V.slice().sort((a, b) => a.median - b.median);
    const names = vsorted.map((v) => v.vendor);
    const clampY = (v) => Math.max(1, v);

    /* ---------- violins ---------- */
    echart("chart-vend").setOption({
      animationDuration: 500,
      tooltip: Object.assign({}, TOOLTIP, { trigger: "item",
        formatter(p) {
          const v = vsorted[p.value[0]]; if (!v) return "";
          return `<b>${escapeHtml(v.vendor)}</b> · ${fmt(v.n)} CVEs<br>Median <b>${Math.round(v.median)} days</b> (middle half ${Math.round(v.q1)}–${Math.round(v.q3)})<br>Within a week: ${pct(v.within7)} · within a month: ${pct(v.within30)}`;
        } }),
      grid: { top: 24, left: 30, right: 24, bottom: 48, containLabel: true },
      xAxis: { type: "category", data: names, axisTick: { show: false }, axisLine: { lineStyle: { color: GK.axis } },
               axisLabel: axisText({ color: "#fff", interval: 0, rotate: window.innerWidth < 700 ? 45 : 0, margin: 12, width: 96, overflow: "break" }) },
      yAxis: { type: "log", min: 1, max: 400, name: "Days to listing (log scale)", nameLocation: "middle", nameGap: 54, nameTextStyle: axisName(),
               axisLabel: axisText({ formatter: (v) => fmt(v), showMaxLabel: false }), splitLine: { lineStyle: { color: GK.grid } }, minorSplitLine: { show: false } },
      series: [{
        type: "custom", z: 4,
        renderItem(params, api) {
          const i = api.value(0), v = vsorted[i];
          const half = api.size([1, 0])[0] * 0.42;
          const L = [], R = [];
          v.ys.forEach((y, k) => {
            const c = api.coord([i, clampY(y)]); const w = v.dens[k] * half;
            L.push([c[0] - w, c[1]]); R.push([c[0] + w, c[1]]);
          });
          const poly = L.concat(R.reverse());
          const cx = api.coord([i, 1])[0];
          const yq1 = api.coord([i, clampY(v.q1)])[1], yq3 = api.coord([i, clampY(v.q3)])[1], ym = api.coord([i, clampY(v.median)])[1];
          const ylo = api.coord([i, clampY(v.lo)])[1], yhi = api.coord([i, clampY(v.hi)])[1];
          return { type: "group", children: [
            { type: "polygon", shape: { points: poly, smooth: 0 }, style: { fill: "rgba(201,162,39,.30)", stroke: GK.gold, lineWidth: 2 } },
            ...v.days.map((dd, k) => ({ type: "circle", shape: { cx: cx + (((k * 37) % 100) / 100 - 0.5) * half * 1.3, cy: api.coord([i, clampY(dd)])[1], r: 2.8 }, style: { fill: "rgba(255,255,255,.55)" } })),
            { type: "line", shape: { x1: cx, y1: ylo, x2: cx, y2: yhi }, style: { stroke: "#fff", lineWidth: 1.5 } },
            { type: "rect", shape: { x: cx - 7, y: yq3, width: 14, height: Math.max(2, yq1 - yq3) }, style: { fill: GK.navy, stroke: "#fff", lineWidth: 2 } },
            { type: "line", shape: { x1: cx - 7, y1: ym, x2: cx + 7, y2: ym }, style: { stroke: GK.gold, lineWidth: 3.5 } }
          ] };
        },
        encode: { x: 0, y: [1] },
        data: vsorted.map((v, i) => [i, v.median])
      }]
    });
    const slow = vsorted[vsorted.length - 1], fastMed = vsorted[0].median;
    const fastNames = vsorted.filter((v) => v.median === fastMed).map((v) => v.vendor);
    const kwSig = d.kw.p < 0.05;
    const list = (a) => (a.length > 2 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a.join(" and "));
    setText("vend-headline", kwSig ? `Typical wait runs from ${Math.round(fastMed)} days (${list(fastNames)}) to ${Math.round(slow.median)} days (${slow.vendor})` : "Vendors look alike on time to known exploitation");
    setText("vend-n", `n = ${fmt(d.kw.n)} exploited CVEs from the ${V.length} vendors with 13 or more listings (of ${fmt(C.within365)} in total). Vendors differ: Kruskal–Wallis H = ${d.kw.H.toFixed(0)}, ${d.kw.k - 1} df, p ${d.kw.p < 0.001 ? "< 0.001" : "= " + d.kw.p.toFixed(3)}. Boxes show the middle half and the gold bar is the median. Same-day listings (0 days) sit on the bottom line. KEV as of ${meta.kevAsOf}; NVD as of ${meta.nvdAsOf}.`);
    $("vend-method").innerHTML = methodHtml([
      `This measures time to known exploitation, not time to patch. Public data has no reliable date a vendor shipped a fix, so we use two dates we can verify: the NVD publication date of the CVE, and the date CISA added it to its Known Exploited Vulnerabilities (KEV) catalogue.`,
      `Cohort: KEV entries whose CVE was published from ${C.pubFrom} to ${C.pubTo}. To make vendors comparable, every CVE gets the same one-year window: we keep those listed within ${C.window} days of publication (${fmt(C.within365)} of ${fmt(C.kevSincePublished)}); ${fmt(C.later)} listed later are excluded. A listing dated before publication counts as day 0.`,
      "Each violin is a kernel density estimate of the log of days; the box inside shows the quartiles and the whiskers reach 1.5 times the box width. The vertical axis is logarithmic. Vendor names are CISA’s own “vendor/project” field. A Kruskal–Wallis test compares the vendors.",
      "A short time can mean a flaw was exploited quickly, or that it was exploited before it was published (a zero-day). It does not mean the vendor was slow or fast to fix it. Grey dots are individual CVEs, nudged sideways so they do not overlap."
    ]);

    /* ---------- trend ---------- */
    const mk = T.mk, q = T.qr50;
    const months = T.months;
    echart("chart-trend").setOption({
      animationDuration: 500,
      tooltip: Object.assign({}, TOOLTIP, { trigger: "item",
        formatter(p) {
          const m = months[p.dataIndex]; if (!m || p.seriesType !== "scatter") return "";
          return `<b>CVEs published ${escapeHtml(m.m)}</b><br>${fmt(m.n)} later listed<br>Median ${Math.round(m.med)} days (middle half ${Math.round(m.q1)}–${Math.round(m.q3)})`;
        } }),
      legend: legendTop(["Median for each month’s CVEs", "Trend in the median"]),
      grid: { top: 56, left: 30, right: 24, bottom: 36, containLabel: true },
      xAxis: { type: "time", axisLine: { lineStyle: { color: GK.axis } }, axisLabel: axisText({ margin: 12 }), splitLine: { show: false } },
      yAxis: { type: "log", min: 1, max: 400, name: "Median days (log scale)", nameLocation: "middle", nameGap: 54, nameTextStyle: axisName(),
               axisLabel: axisText({ formatter: (v) => fmt(v), showMaxLabel: false }), splitLine: { lineStyle: { color: GK.grid } }, minorSplitLine: { show: false } },
      series: [
        { name: "Median for each month’s CVEs", type: "scatter", z: 5, data: months.map((m) => [m.m + "-15", clampY(m.med)]),
          symbolSize: (val, p) => 7 + 2.2 * Math.sqrt(months[p.dataIndex].n), itemStyle: { color: GK.gold, opacity: 0.85, borderColor: GK.navy, borderWidth: 1.5 } },
        { name: "Trend in the median", type: "line", z: 6, showSymbol: false, lineStyle: { width: 3.5, color: GK.blue }, itemStyle: { color: GK.blue }, data: T.qrLine.map((r) => [r[0], clampY(r[1])]) }
      ]
    });
    const mkSig = mk.p < 0.05;
    setText("trend-headline", mkSig ? (mk.tau < 0 ? "Listings are getting faster" : "Listings are getting slower") : "No clear trend in how fast flaws are listed");
    setText("trend-n", `n = ${fmt(q.n)} CVEs in ${T.nMonths} monthly groups (each CVE listed within ${C.window} days). Mann–Kendall on the monthly medians: τ = ${mk.tau.toFixed(2)}, p = ${mk.p.toFixed(3)} (${mkSig ? "significant" : "not significant"}). Median regression across all ${fmt(q.n)} CVEs: ${q.slopePerYear >= 0 ? "+" : ""}${q.slopePerYear.toFixed(1)} days per year (95% range ${q.lo.toFixed(1)} to ${q.hi.toFixed(1)}, p = ${q.p.toFixed(3)}). Dot size grows with the number of CVEs; months with a median of 0 days sit on the bottom line.`);
    $("trend-method").innerHTML = methodHtml([
      "Newer CVEs have had less time to be listed, so comparing them with older ones would flatter recent years. To avoid that, every CVE gets the same window: only CVEs listed within one year of publication count, and only CVEs published at least a year before the data date are included.",
      "Two tests are shown. The Mann–Kendall test checks for a steady rise or fall in the monthly medians without assuming a straight line (tau is the strength). Quantile (median) regression fits a line to every CVE’s days against publication date, which is less affected by a few very long delays; the blue line is that fit.",
      `The monthly medians come from small groups (typically ${fmt(Math.round(q.n / T.nMonths))} CVEs), so single dots are noisy. Treat the trend tests, not any one month, as the evidence.`
    ]);
    renderNotes(d.caveats, meta.sources.filter((s) => s.id === "kev" || s.id === "nvd"));
  } catch (err) { showError(err); }
})();
