(async function () {
  renderHeader("prices");
  try {
    const [meta, d] = await Promise.all([fetchJSON("data/meta.json"), fetchJSON("data/prices.json")]);
    await fontsReady();
    renderFooter(meta);
    renderFindings(d.findings);
    const S = d.state, T = d.trendStats;
    setKpi("kpi-growth", "+" + fmt(d.kpi.growth) + "%");
    setKpi("kpi-gap", signed(T.gap) + "%", "Price index against the 2012–2019 trend, " + d.asOf);
    setKpi("kpi-down", d.kpi.areasDown + " of " + d.kpi.areas);

    /* 1. trend with prediction band */
    const off = S.lab.indexOf(S.trend.lab[0]);
    const pad = (arr) => S.lab.map((_, i) => (i < off ? null : arr[i - off]));
    const lo = pad(S.trend.lo), hi = pad(S.trend.hi);
    echart("chart-trend").setOption({
      animationDuration: 500,
      legend: legendTop(["Florida price index", "LOESS smooth", "2012–2019 trend"]),
      tooltip: Object.assign({}, TOOLTIP, { trigger: "axis", formatter(p) {
        const i = p[0].dataIndex, f = pad(S.trend.fit)[i];
        let s = `<b>${S.lab[i]}</b><br>Index: <b>${fmt(S.reb[i], 1)}</b><br>LOESS: ${fmt(S.loess[i], 1)}`;
        if (f != null) s += `<br>Trend: ${fmt(f, 1)} (95% ${fmt(lo[i], 1)}–${fmt(hi[i], 1)})`;
        return s; } }),
      grid: { top: legendRoom(48, 84), left: 12, right: 24, bottom: 36, containLabel: true },
      xAxis: quarterAxis(S.lab, isNarrow() ? 8 : 4),
      yAxis: valueAxis("Index, Q1 2000 = 100", { nameTextStyle: axisName({ align: "left" }) }),
      series: [
        ...bandSeries("pi", lo, hi, GK.blue, 0.22),
        { name: "2012–2019 trend", type: "line", data: pad(S.trend.fit), showSymbol: false, lineStyle: { color: GK.blue, width: 2.5, type: "dashed" }, itemStyle: { color: GK.blue }, z: 3 },
        { name: "LOESS smooth", type: "line", data: S.loess, showSymbol: false, smooth: true, lineStyle: { color: "#fff", width: 1.5, opacity: 0.8 }, itemStyle: { color: "#fff" }, z: 4 },
        { name: "Florida price index", type: "line", data: S.reb, showSymbol: false, lineStyle: { color: GK.gold, width: 3.5 }, itemStyle: { color: GK.gold }, z: 5,
          markArea: { silent: true, itemStyle: { color: "rgba(106,176,238,.06)" }, label: { color: GK.soft, fontFamily: FONT, fontSize: 13 }, data: [[{ name: "Trend fitted here", xAxis: "Q1 2012" }, { xAxis: "Q4 2019" }]] } }
      ]
    });
    setText("trend-n", `n = ${T.n} quarters fitted (Q1 2012 to Q4 2019), R² = ${T.r2}. Latest quarter ${d.asOf}.`);
    setMethod("trend-method", [
      "We rebased the FHFA all-transactions index for Florida to 100 in Q1 2000.",
      "An ordinary least-squares line was fitted to the log of the index for Q1 2012 to Q4 2019, the recovery years before the pandemic. Its slope gives the trend growth rate.",
      "The line was projected forward with a 95% prediction interval, so the band shows where a single quarter would fall if the trend had held.",
      "The white line is a LOESS smooth (locally weighted regression, 12% span) of the log index."
    ]);

    /* 2. change points */
    const segCol = ["rgba(201,162,39,.16)", "rgba(232,131,107,.16)", "rgba(106,176,238,.14)", "rgba(201,162,39,.10)"];
    echart("chart-cp").setOption({
      animationDuration: 500,
      tooltip: Object.assign({}, TOOLTIP, { trigger: "axis", formatter: (p) => `<b>${p[0].name}</b><br>Year-over-year change: <b>${signed(p[0].value)}%</b>` }),
      grid: { top: 30, left: 12, right: 24, bottom: 36, containLabel: true },
      xAxis: quarterAxis(S.yoyLab, isNarrow() ? 8 : 4),
      yAxis: valueAxis("% change from a year earlier", { nameTextStyle: axisName({ align: "left" }) }),
      series: [{ type: "line", data: S.yoy, showSymbol: false, lineStyle: { color: GK.gold, width: 3 }, itemStyle: { color: GK.gold },
        areaStyle: { color: "rgba(201,162,39,.10)" },
        markLine: { silent: true, symbol: "none", lineStyle: { color: "#fff", type: "dashed", width: 1.5 }, label: { show: false }, data: [{ yAxis: 0 }] },
        markArea: { silent: true, label: { show: !isNarrow(), position: "insideTop", color: "#fff", fontFamily: FONT, fontSize: isNarrow() ? 12 : 14, fontWeight: 700 },
          data: S.segs.map((s, k) => [{ name: `avg ${signed(s.mean)}%`, xAxis: s.from, itemStyle: { color: segCol[k % segCol.length] } }, { xAxis: s.to }]) } }]
    });
    const W = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"];
    setText("cp-headline", (W[S.segs.length] || S.segs.length) + " price regimes since 2000");
    setText("cp-n", "Regimes: " + S.segs.map((s) => `${s.from}–${s.to} (avg ${signed(s.mean)}%)`).join(" · "));
    setMethod("cp-method", [
      "Year-over-year growth is the change in the index from the same quarter a year earlier.",
      "Change points were found with the PELT algorithm (ruptures library, least-squares cost), minimum segment 6 quarters, penalty 1 × log(n) × variance. The method picks the split points that best explain shifts in the average growth rate.",
      "Labels show the mean growth inside each regime."
    ]);

    /* 3. drawdowns */
    const dd = d.drawdowns.slice().reverse();
    const ddEl = $("chart-dd"); ddEl.style.height = Math.max(520, dd.length * (isNarrow() ? 36 : 34) + 110) + "px";
    echart("chart-dd").setOption({
      animationDuration: 500,
      legend: legendTop(["Housing bust, peak to trough", "Since post-2021 peak"]),
      tooltip: Object.assign({}, TOOLTIP, { trigger: "axis", axisPointer: { type: "shadow" }, formatter(p) {
        const r = dd[p[0].dataIndex];
        return `<b>${escapeHtml(r.area)}</b><br>Bust: <b>${r.bust}%</b> (${r.peak} to ${r.trough})<br>` +
          (r.recYears != null ? `Back to the old peak after ${r.recYears} years<br>` : "Not back to the old peak<br>") +
          `Since ${r.rpeak} peak: <b>${r.cool}%</b>`; } }),
      grid: { top: legendRoom(44, 64), left: 8, right: 30, bottom: 50, containLabel: true },
      xAxis: valueAxis("% change", { nameLocation: "middle", nameGap: 32, max: 0, axisLabel: axisText({ formatter: (v) => v + "%" }) }),
      yAxis: { type: "category", data: dd.map((r) => r.area), axisTick: { show: false }, axisLine: { show: false }, axisLabel: axisText({ color: "#fff", width: isNarrow() ? 110 : 200, overflow: "truncate" }) },
      series: [
        { name: "Housing bust, peak to trough", type: "bar", data: dd.map((r) => r.bust), itemStyle: { color: GK.rose, borderRadius: [4, 0, 0, 4] }, barGap: "10%", barWidth: isNarrow() ? 10 : 12 },
        { name: "Since post-2021 peak", type: "bar", data: dd.map((r) => r.cool), itemStyle: { color: GK.gold, borderRadius: [4, 0, 0, 4] }, barWidth: isNarrow() ? 10 : 12,
          label: { show: !isNarrow(), position: "left", color: "#fff", fontFamily: FONT, fontSize: 13, formatter: (p) => (p.value < 0 ? p.value + "%" : "") } }
      ]
    });
    setText("dd-n", `${dd.length} metro areas and metropolitan divisions. Bust peak searched in 2004–2008 and trough up to 2015. Latest quarter ${d.asOf}.`);
    setMethod("dd-method", [
      "For each metro we took the highest index value between 2004 and 2008 as the boom peak and the lowest value after it (up to 2015) as the trough. The drawdown is the percentage fall between them.",
      "The cool-down compares the latest quarter with the highest quarter since 2021.",
      "Hover a row to see the dates and how many years each metro took to get back to its boom peak."
    ]);

    /* 4. heatmap */
    const H = d.heat, zMax = 2;
    const heEl = $("chart-heat"); heEl.style.height = Math.max(640, H.rows.length * 26 + 140) + "px";
    echart("chart-heat").setOption({
      animation: false,
      tooltip: Object.assign({}, TOOLTIP, { formatter(p) {
        const [j, i, v, z] = p.value;
        return `<b>${escapeHtml(H.rows[i])}</b>, Q3 ${H.years[j] - 1} to Q3 ${H.years[j]}<br>Change: <b>${v == null ? "n/a" : signed(v) + "%"}</b><br>z-score: ${z == null ? "n/a" : signed(z, 2)}`; } }),
      grid: { top: 10, left: 8, right: 16, bottom: 92, containLabel: true },
      xAxis: { type: "category", data: H.years.map(String), splitArea: { show: false }, axisTick: { show: false }, axisLine: { show: false },
        axisLabel: axisText({ interval: isNarrow() ? 4 : 1, rotate: isNarrow() ? 0 : 0 }) },
      yAxis: { type: "category", data: H.rows, axisTick: { show: false }, axisLine: { show: false }, axisLabel: axisText({ color: "#fff", fontSize: 13, width: isNarrow() ? 100 : 190, overflow: "truncate" }) },
      visualMap: { min: -zMax, max: zMax, dimension: 3, calculable: false, orient: "horizontal", left: "center", bottom: 8, itemWidth: 14, itemHeight: isNarrow() ? 200 : 320,
        text: isNarrow() ? ["above", "below"] : ["above the pack", "below the pack"], textStyle: axisText(), inRange: { color: Z_RAMP } },
      series: [{ type: "heatmap", data: H.cells.filter((c) => c[3] != null).map((c) => [c[0], c[1], c[2], Math.max(-zMax, Math.min(zMax, c[3]))]),
        itemStyle: { borderColor: GK.navy, borderWidth: 1 }, emphasis: { itemStyle: { borderColor: "#fff", borderWidth: 2 } } }]
    });
    setText("heat-n", `Rows sorted by the latest year’s change. ${H.rows.length} metro areas, ${H.years[0]}–${H.years[H.years.length - 1]}. The Villages starts in Q4 2000, so its 2001 cell is blank.`);
    setMethod("heat-method", [
      "Each cell is the percentage change in the index from Q3 of one year to Q3 of the next, so the latest year (to Q3 2026) is comparable with the rest.",
      "The colour is a z-score: the metro’s change minus the average of all metros that year, divided by their standard deviation. It shows who led and who lagged, not just who rose.",
      "Colours are capped at ±2."
    ]);

    /* 5. risk vs return */
    const RR = d.riskReturn, xs = RR.pts.map((p) => p[0]);
    const x0 = Math.min(...xs) - 0.3, x1 = Math.max(...xs) + 0.3;
    echart("chart-rr").setOption({
      animationDuration: 500,
      tooltip: Object.assign({}, TOOLTIP, { trigger: "item", formatter: (p) => p.seriesType === "scatter" ? `<b>${escapeHtml(p.value[2])}</b><br>Volatility: ${p.value[0]}%<br>Growth: ${p.value[1]}% a year` : "" }),
      grid: { top: 24, left: 12, right: 28, bottom: 58, containLabel: true },
      xAxis: valueAxis(isNarrow() ? "Volatility (annualised %)" : "Volatility of quarterly price changes (annualised %, std. dev.)", { nameLocation: "middle", nameGap: 36, min: Math.floor(x0), max: Math.ceil(x1), splitLine: { lineStyle: { color: GK.grid } } }),
      yAxis: valueAxis("Growth since 2000, % a year", { nameTextStyle: axisName({ align: "left" }), scale: true }),
      series: [
        { type: "line", data: fitLine(RR.slope, RR.icpt, Math.floor(x0), Math.ceil(x1)), showSymbol: false, silent: true, lineStyle: { color: GK.blue, width: 2.5, type: "dashed" }, tooltip: { show: false } },
        { type: "scatter", data: RR.pts, symbolSize: 13, itemStyle: { color: GK.gold, borderColor: GK.navy, borderWidth: 1 },
          label: { show: !isNarrow(), position: "right", color: GK.soft, fontFamily: FONT, fontSize: 13, formatter: (p) => p.value[2] }, labelLayout: { hideOverlap: true } }
      ]
    });
    setText("rr-headline", RR.p < 0.05 ? "Riskier metros grew faster" : "Volatility has not paid off");
    setText("rr-n", `Least-squares fit: slope ${signed(RR.slope, 2)} points of growth per point of volatility, R² = ${RR.r2}, ${pStr(RR.p)}, n = ${RR.pts.length}. ${RR.p < 0.05 ? "" : "Not a significant link."}`);
    setMethod("rr-method", [
      "Growth is the compound annual growth rate of each metro’s index from its first 2000 quarter to " + d.asOf + ".",
      "Volatility is the standard deviation of quarterly log changes, scaled to a yearly figure (× 2, the square root of 4 quarters).",
      "The dashed line is an ordinary least-squares fit. A low R² means volatility explains little of the difference in growth."
    ]);

    renderNotes([
      "The FHFA all-transactions index uses repeat sales and refinance appraisals of the same homes, so it tracks price change, not typical prices. It is not seasonally adjusted.",
      "Metro areas use the July 2023 OMB delineations FHFA now publishes, including the four metropolitan divisions in the Miami and Tampa areas.",
      "The trend projection is a statistical baseline, not a forecast or valuation.",
      "Figures are our own analysis of the published data and may change when FHFA revises past quarters."
    ], meta.sources.filter((s) => /FHFA/.test(s.name)));
  } catch (err) { showError(err); }
})();
