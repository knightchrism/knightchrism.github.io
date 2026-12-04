(async function () {
  renderHeader("reliability");
  try {
    const [meta, d] = await Promise.all([fetchJSON("data/meta.json"), fetchJSON("data/reliability.json")]);
    await fontsReady();
    renderFooter(meta);
    renderFindings(d.findings);
    const Y = d.years, N = d.nat, F = d.fl, TX = d.trendX, TF = d.trendFlX, last = Y.length - 1;
    setKpi("kpi-us", fmt(N.x[last], 1) + " min");
    setKpi("kpi-fl", fmt(F.x[last], 1) + " min");
    setKpi("kpi-utils", fmt(d.kpi.utilities2025), `Utilities compared in 2025 (${d.kpi.flUtilities2025} in Florida)`);

    /* 1. trends without major events */
    echart("chart-trend").setOption({
      animationDuration: 500,
      legend: legendTop(["United States", "U.S. trend", "Florida", "Florida trend"]),
      tooltip: Object.assign({}, TOOLTIP, { trigger: "axis", formatter(p) {
        const i = p[0].dataIndex;
        return `<b>${Y[i]}</b><br>U.S.: <b>${fmt(N.x[i], 1)}</b> min (trend ${fmt(TX.fit[i], 1)}, 95% ${fmt(TX.lo[i], 1)}–${fmt(TX.hi[i], 1)})<br>Florida: <b>${fmt(F.x[i], 1)}</b> min (trend ${fmt(TF.fit[i], 1)})<br>Utilities: ${N.n[i]} U.S., ${F.n[i]} Florida`; } }),
      grid: { top: legendRoom(52, 84), left: 12, right: 20, bottom: 30, containLabel: true },
      xAxis: yearAxis(Y, isNarrow() ? 3 : 1, false),
      yAxis: valueAxis("Minutes per customer per year", { nameTextStyle: axisName({ align: "left" }), min: 40 }),
      series: [
        ...bandSeries("us", TX.lo, TX.hi, GK.gold, 0.18),
        ...bandSeries("fl", TF.lo, TF.hi, GK.blue, 0.2),
        { name: "U.S. trend", type: "line", data: TX.fit, showSymbol: false, lineStyle: { color: GK.gold, width: 2, type: "dashed" }, itemStyle: { color: GK.gold }, z: 3 },
        { name: "Florida trend", type: "line", data: TF.fit, showSymbol: false, lineStyle: { color: GK.blue, width: 2, type: "dashed" }, itemStyle: { color: GK.blue }, z: 3 },
        { name: "United States", type: "line", data: N.x, symbolSize: 8, lineStyle: { color: GK.gold, width: 3.5 }, itemStyle: { color: GK.gold }, z: 5 },
        { name: "Florida", type: "line", data: F.x, symbolSize: 8, lineStyle: { color: GK.blue, width: 3.5 }, itemStyle: { color: GK.blue }, z: 5 }
      ]
    });
    setText("trend-n", `U.S.: ${signed(TX.slope, 2)} min a year (95% CI ${signed(TX.slopeLo, 2)} to ${signed(TX.slopeHi, 2)}), R² = ${TX.r2}, ${pStr(TX.p)}; Kendall τ = ${fmt(d.tauX[0], 2)}. Florida: ${signed(TF.slope, 2)} min a year (95% CI ${signed(TF.slopeLo, 2)} to ${signed(TF.slopeHi, 2)}), ${pStr(TF.p)}. n = ${Y.length} years.`);
    setMethod("trend-method", [
      "SAIDI is the average number of minutes a customer is without power in a year. 'Without major event days' removes days of extreme outage under the IEEE 1366 method, leaving everyday reliability.",
      "Each year we averaged every utility's SAIDI weighted by its customers, using only utilities that report under the IEEE standard with both measures.",
      "Lines are ordinary least-squares fits on year; the bands are 95% confidence intervals for the trend. Kendall's τ is a rank-based check that does not assume a straight line."
    ]);

    /* 2. with major events, log scale */
    const ms = d.medShare;
    echart("chart-med").setOption({
      animationDuration: 500,
      legend: legendTop(["United States", "Florida"]),
      tooltip: Object.assign({}, TOOLTIP, { trigger: "axis", formatter(p) {
        const i = p[0].dataIndex;
        return `<b>${Y[i]}</b><br>U.S.: <b>${fmt(N.w[i], 0)}</b> min (${fmt(ms.nat[i], 0)}% from major events)<br>Florida: <b>${fmt(F.w[i], 0)}</b> min (${fmt(ms.fl[i], 0)}% from major events)`; } }),
      grid: { top: legendRoom(52, 84), left: 12, right: 20, bottom: 30, containLabel: true },
      xAxis: yearAxis(Y, isNarrow() ? 3 : 1, false),
      yAxis: logAxis("Minutes per customer, log scale", { nameTextStyle: axisName({ align: "left" }), min: 50, max: 4000 }),
      series: [
        { name: "United States", type: "line", data: N.w, symbolSize: 8, lineStyle: { color: GK.gold, width: 3.5 }, itemStyle: { color: GK.gold }, z: 4 },
        { name: "Florida", type: "line", data: F.w, symbolSize: 8, lineStyle: { color: GK.blue, width: 3.5 }, itemStyle: { color: GK.blue }, z: 5,
          label: { show: !isNarrow(), position: "top", color: GK.soft, fontFamily: FONT, fontSize: 13, formatter: (p) => (p.value > 900 ? fmt(p.value, 0) : "") } }
      ]
    });
    const iMax = F.w.indexOf(Math.max(...F.w));
    setText("med-n", `Florida's worst year: ${Y[iMax]}, ${fmt(F.w[iMax], 0)} minutes, ${fmt(ms.fl[iMax], 1)}% from major event days. U.S. trend with major events: ${signed(d.trendW.slope, 1)} min a year, ${pStr(d.trendW.p)} (not significant at 5%).`);
    setMethod("med-method", [
      "Same customer-weighted average, now including major event days, so hurricanes, ice storms and wildfires count in full.",
      "A log scale keeps quiet years and storm years readable on one chart. The share from major events is (with − without) ÷ with."
    ]);

    /* 3. distribution: boxes + density */
    const D = d.dist;
    const distOpt = (k) => {
      const fl = D["boxFl" + k], us = D["boxUs" + k], kf = D["kdeFl" + k], ku = D["kdeUs" + k];
      const tick = (v) => compact(Math.round(10 ** v));
      return {
        animationDuration: 400,
        legend: legendTop(["Florida", "Rest of U.S."]),
        tooltip: Object.assign({}, TOOLTIP, { trigger: "item", formatter: (p) => p.seriesType === "boxplot" ? (() => { const v = p.value.slice(-5).map((x) => fmt(Math.round(10 ** x))); return `<b>${p.name}</b><br>Median ${v[2]} min<br>Middle half ${v[1]}–${v[3]} min`; })() : `${p.seriesName}<br>${tick(p.value[0])} min` }),
        grid: [{ top: legendRoom(44, 70), height: 110, left: 12, right: 24, containLabel: true }, { top: legendRoom(190, 216), bottom: 44, left: 12, right: 24, containLabel: true }],
        xAxis: [
          valueAxis("", { gridIndex: 0, min: 0.8, max: 3.6, axisLabel: { show: false }, splitLine: { show: false } }),
          valueAxis("Minutes per customer, 2025 (log scale)", { gridIndex: 1, min: 0.8, max: 3.6, nameLocation: "middle", nameGap: 30, axisLabel: axisText({ formatter: tick }) })
        ],
        yAxis: [
          { type: "category", gridIndex: 0, data: ["Rest of U.S.", "Florida"], axisLabel: axisText({ color: "#fff" }), axisLine: { lineStyle: { color: GK.axis } }, axisTick: { show: false } },
          valueAxis("Density", { gridIndex: 1, nameTextStyle: axisName({ align: "left" }), axisLabel: { show: false } })
        ],
        series: [
          { name: "box", type: "boxplot", xAxisIndex: 0, yAxisIndex: 0, data: [{ name: "Rest of U.S.", value: us, itemStyle: { color: "rgba(201,162,39,.2)", borderColor: GK.gold } }, { name: "Florida", value: fl, itemStyle: { color: "rgba(106,176,238,.2)", borderColor: GK.blue } }], itemStyle: { borderWidth: 2 }, boxWidth: [18, 34] },
          { name: "Rest of U.S.", type: "line", xAxisIndex: 1, yAxisIndex: 1, data: ku, showSymbol: false, smooth: true, lineStyle: { color: GK.gold, width: 3 }, itemStyle: { color: GK.gold }, areaStyle: { color: GK.gold, opacity: 0.15 } },
          { name: "Florida", type: "line", xAxisIndex: 1, yAxisIndex: 1, data: kf, showSymbol: false, smooth: true, lineStyle: { color: GK.blue, width: 3 }, itemStyle: { color: GK.blue }, areaStyle: { color: GK.blue, opacity: 0.18 } }
        ]
      };
    };
    const distText = (k) => setText("dist-n", `Median utility: Florida ${fmt(D["medFl" + k], 0)} min, rest of U.S. ${fmt(D["medUs" + k], 0)} min. Mann-Whitney ${pStr(D["p" + k])}: ${D["p" + k] < 0.05 ? "a significant difference" : "not a significant difference"}. n = ${D.nFl} Florida and ${fmt(D.n - D.nFl)} other utilities.`);
    echart("chart-dist").setOption(distOpt("X")); distText("X");
    seg(["dist-x", "dist-w"], (id) => { const k = id === "dist-x" ? "X" : "W"; echart("chart-dist").setOption(distOpt(k)); distText(k); });
    setMethod("dist-method", [
      "Each utility counts once per state, whatever its size, so this compares utilities, not customers. Big utilities like Florida Power & Light pull the customer-weighted average down even though the typical Florida utility, often a small co-op, is not better than average.",
      "SAIDI is very skewed, so the boxes and the Gaussian kernel density curves use the log of minutes.",
      "The Mann-Whitney U test asks whether a randomly picked Florida utility tends to score higher or lower than a randomly picked utility elsewhere."
    ]);

    /* 4. z-scores per Florida utility */
    const Z = d.z.slice().sort((a, b) => a.zx - b.zx);
    const short = (s) => s.replace(/,? Inc\.?$/i, "").replace(/ - \(FL\)/, "").replace(/, LLC$/, "").replace(/ Co$/, "").replace(/ Coop(erative)?/i, " Co-op").replace(/ Elec(tric)? /, " Electric ").replace(/ El /, " Electric ").replace(/ Assn/, "");
    echart("chart-z").setOption({
      animationDuration: 500,
      tooltip: Object.assign({}, TOOLTIP, { trigger: "item", formatter: (p) => { const u = Z[p.dataIndex]; return `<b>${escapeHtml(u.name)}</b><br>z = ${signed(u.zx, 2)}<br>SAIDI ${fmt(u.saidiX)} min without major events, ${fmt(u.saidi)} with<br>${fmt(u.cust)} customers`; } }),
      grid: { top: 10, left: 12, right: 40, bottom: 40, containLabel: true },
      yAxis: { type: "category", data: Z.map((u) => short(u.name)), axisLabel: axisText({ color: "#fff", fontSize: isNarrow() ? 13 : 14, width: isNarrow() ? 150 : 320, overflow: "truncate" }), axisLine: { lineStyle: { color: GK.axis } }, axisTick: { show: false } },
      xAxis: valueAxis("z-score (log SAIDI vs all U.S. utilities)", { nameLocation: "middle", nameGap: 28 }),
      series: [{ type: "bar", data: Z.map((u) => ({ value: u.zx, itemStyle: { color: u.zx > 0 ? GK.gold : GK.blue } })), barWidth: "60%",
        label: { show: true, position: "right", color: GK.soft, fontFamily: FONT, fontSize: 13, formatter: (p) => signed(p.value, 2) } }]
    });
    const better = Z.filter((u) => u.zx < 0).length;
    setText("z-n", `${better} of ${Z.length} Florida utilities beat the U.S. average in 2025. Florida Power & Light, the largest, scored ${signed(d.z[0].zx, 2)} (${fmt(d.z[0].saidiX)} min).`);
    setMethod("z-method", [
      "z = (log SAIDI of the utility − mean log SAIDI of all U.S. utilities) ÷ standard deviation, for 2025 without major event days.",
      "Blue bars are better (fewer minutes) than the national average, gold bars worse. ±1 covers roughly two thirds of utilities."
    ]);

    /* 5. heatmap */
    const H = d.heat, nm = H.names.map(short);
    echart("chart-heat").setOption({
      animationDuration: 400,
      tooltip: Object.assign({}, TOOLTIP, { trigger: "item", formatter: (p) => `<b>${escapeHtml(H.names[p.value[1]])}</b>, ${Y[p.value[0]]}<br>SAIDI with major events: <b>${fmt(p.value[3])}</b> min<br>z = ${signed(p.value[2], 2)}` }),
      grid: { top: 10, left: 12, right: 20, bottom: isNarrow() ? 90 : 70, containLabel: true },
      xAxis: { type: "category", data: Y.map(String), axisLabel: axisText({ interval: isNarrow() ? 2 : 0 }), axisLine: { lineStyle: { color: GK.axis } }, axisTick: { show: false }, splitArea: { show: false } },
      yAxis: { type: "category", data: nm, inverse: true, axisLabel: axisText({ color: "#fff", width: isNarrow() ? 120 : 300, overflow: "truncate", fontSize: 13 }), axisLine: { lineStyle: { color: GK.axis } }, axisTick: { show: false } },
      visualMap: { min: -2, max: 2, dimension: 2, calculable: false, orient: "horizontal", left: "center", bottom: 0, itemWidth: 14, itemHeight: isNarrow() ? 180 : 260,
        text: ["Worse", "Better"], textStyle: axisText({ color: "#fff" }), inRange: { color: Z_RAMP } },
      series: [{ type: "heatmap", data: H.cells, itemStyle: { borderColor: GK.navy, borderWidth: 2 }, emphasis: { itemStyle: { borderColor: "#fff" } } }]
    });
    setText("heat-n", `${H.names.length} largest Florida utilities by 2025 customers, ${Y[0]}–${Y[last]}. Blank cells: no IEEE-standard report that year.`);
    setMethod("heat-method", [
      "Each cell is the utility's log SAIDI with major event days, as a z-score against every U.S. utility that year.",
      "Storm years show up as gold columns running down many rows at once; quiet years turn the same utilities blue."
    ]);

    renderNotes([
      "EIA-861 reliability data are self-reported by utilities. Not every utility reports, and the set changes a little each year.",
      "We used only the IEEE 1366 standard columns so utilities are measured the same way. Rows where SAIDI without major events exceeded SAIDI with them were dropped as inconsistent.",
      "Utilities serving several states appear once per state. Puerto Rico and other territories are excluded.",
      "The 2019 file adds a 'Short Form' column, which we handled when reading it.",
      "Figures are our own analysis of the published data."
    ], meta.sources.filter((s) => s.key === "rel"));
  } catch (err) { showError(err); }
})();
