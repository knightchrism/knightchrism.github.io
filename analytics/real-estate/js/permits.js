(async function () {
  renderHeader("permits");
  try {
    const [meta, d] = await Promise.all([fetchJSON("data/meta.json"), fetchJSON("data/permits.json")]);
    await fontsReady();
    renderFooter(meta);
    renderFindings(d.findings);
    const K = d.kpi, Y = d.years.map(String);
    setKpi("kpi-latest", fmt(K.latest), "Homes permitted in " + K.latestYr);
    setKpi("kpi-peak", String(K.peakYr), fmt(K.peak) + " homes permitted at the peak");
    setKpi("kpi-share", fmt(K.share) + "%", "Multifamily share of units, " + K.latestYr);

    /* 1. stacked bars + share + regimes */
    const segCol = ["rgba(201,162,39,.10)", "rgba(232,131,107,.12)", "rgba(106,176,238,.10)", "rgba(201,162,39,.06)"];
    echart("chart-stack").setOption({
      animationDuration: 500,
      legend: legendTop(["Single-family", "Multifamily", "Piecewise trend", "Multifamily share", "Share, LOESS"]),
      tooltip: Object.assign({}, TOOLTIP, { trigger: "axis", formatter(p) {
        const i = p[0].dataIndex;
        return `<b>${Y[i]}</b><br>Single-family: ${fmt(d.sf[i])}<br>Multifamily: ${fmt(d.mf[i])}<br>Total: <b>${fmt(d.sf[i] + d.mf[i])}</b><br>Multifamily share: ${d.share[i]}%`; } }),
      grid: { top: legendRoom(56, 124), left: 12, right: 12, bottom: 30, containLabel: true },
      xAxis: { type: "category", data: Y, axisTick: { show: false }, axisLine: { lineStyle: { color: GK.axis } }, axisLabel: axisText({ interval: isNarrow() ? 4 : 1 }) },
      yAxis: [valueAxis("Units permitted", { nameTextStyle: axisName({ align: "left" }), axisLabel: axisText({ formatter: (v) => (v >= 1000 ? v / 1000 + "k" : v) }) }),
              valueAxis("Multifamily share", { min: 0, max: 100, splitLine: { show: false }, nameTextStyle: axisName({ align: "right" }), axisLabel: axisText({ formatter: "{value}%" }) })],
      series: [
        { name: "Single-family", type: "bar", stack: "u", data: d.sf, itemStyle: { color: GK.gold },
          markArea: { silent: true, label: { show: !isNarrow(), position: "insideTop", color: "#fff", fontFamily: FONT, fontSize: isNarrow() ? 12 : 14, fontWeight: 700, distance: 4 },
            data: d.segs.map((s, k) => [{ name: `${signed(s.rate, 0)}%/yr`, xAxis: String(k === 0 ? s.from : s.from + 1), itemStyle: { color: segCol[k % segCol.length] } }, { xAxis: String(s.to) }]) } },
        { name: "Multifamily", type: "bar", stack: "u", data: d.mf, itemStyle: { color: GK.blue } },
        { name: "Piecewise trend", type: "line", data: d.pw, showSymbol: false, lineStyle: { color: "#fff", width: 2.5, type: "dashed" }, itemStyle: { color: "#fff" }, z: 6 },
        { name: "Multifamily share", type: "line", yAxisIndex: 1, data: d.share, symbolSize: 6, lineStyle: { color: GK.rose, width: 1.2, opacity: 0.7 }, itemStyle: { color: GK.rose } },
        { name: "Share, LOESS", type: "line", yAxisIndex: 1, data: d.shareLoess, showSymbol: false, smooth: true, lineStyle: { color: GK.rose, width: 3 }, itemStyle: { color: GK.rose } }
      ]
    });
    const st = d.shareTrend;
    setText("stack-n", `Trend regimes: ${d.segs.map((s) => `${s.from}–${s.to} ${signed(s.rate)}% a year`).join(" · ")}. Multifamily share trend ${signed(st.slope, 2)} points a year (95% ${signed(st.lo, 2)} to ${signed(st.hi, 2)}, ${pStr(st.p)}).`);
    setMethod("stack-method", [
      "Units are new privately owned housing units authorized by building permits, summed over all 67 Florida counties (Census estimates, including imputation for places that did not report).",
      "Single-family means 1-unit buildings. Multifamily means buildings with 2 or more units.",
      "Building regimes come from a continuous piecewise-linear trend fitted to the log of total units (ruptures library, dynamic programming, minimum segment 3 years). The number of breaks (" + d.bicK + ") was chosen by the Bayesian information criterion. Labels give each segment’s trend growth rate.",
      "The multifamily share is the thin rose line; the thick rose line is its LOESS smooth (35% span). The share trend in the note below is an ordinary least-squares line on share against year."
    ]);

    /* 2. small multiples */
    const box = $("multiples");
    box.innerHTML = d.top.map((a, i) => `<div class="mini"><h3>${escapeHtml(a)}</h3><div class="chart-box" id="mini-${i}" role="img" aria-label="${escapeHtml(a)} permits by year"></div></div>`).join("");
    d.top.forEach((a, i) => {
      const m = d.mult[a];
      echart("mini-" + i).setOption({
        animation: false,
        tooltip: Object.assign({}, TOOLTIP, { trigger: "axis", formatter: (p) => `<b>${escapeHtml(a)}, ${p[0].name}</b><br>Single-family: ${fmt(p[0].value)}<br>Multifamily: ${fmt(p[1].value)}` }),
        grid: { top: 10, left: 4, right: 8, bottom: 4, containLabel: true },
        xAxis: { type: "category", data: Y, axisTick: { show: false }, axisLine: { lineStyle: { color: GK.axis } }, axisLabel: axisText({ fontSize: 13, interval: (k) => k === 0 || k === Y.length - 1, formatter: (v) => "’" + v.slice(2) }) },
        yAxis: { type: "value", splitNumber: 2, axisLabel: axisText({ fontSize: 13, formatter: (v) => (v >= 1000 ? v / 1000 + "k" : v) }), splitLine: { lineStyle: { color: GK.grid } } },
        series: [
          { type: "bar", stack: "u", data: m.sf, itemStyle: { color: GK.gold }, barCategoryGap: "20%" },
          { type: "bar", stack: "u", data: m.mf, itemStyle: { color: GK.blue } }
        ]
      });
    });
    setText("mult-n", `Metro areas by the delineations of July 2023. ${Y[0]}–${Y[Y.length - 1]}.`);

    /* 3. regression scatter with toggle */
    const LBL = { cool: "Price change from post-2021 peak to latest quarter (%)", gr: "Price change, Q4 2019 to post-2021 peak (%)" };
    const HEAD = { cool: "More building, softer prices", gr: "More building, smaller run-ups" };
    function drawSc(key) {
      const S = d.scatter[key], xs = S.line.map((p) => p[0]);
      echart("chart-sc").setOption({
        animationDuration: 400,
        tooltip: Object.assign({}, TOOLTIP, { trigger: "item", formatter: (p) => p.seriesName === "pts" ? `<b>${escapeHtml(p.value[2])}</b><br>${fmt(p.value[0], 1)} homes per 1,000 residents a year<br>Price change: ${signed(p.value[1])}%` : "" }),
        grid: { top: 24, left: 12, right: 28, bottom: 60, containLabel: true },
        xAxis: valueAxis(isNarrow() ? "Homes per 1,000 residents a year" : "Homes permitted per 1,000 residents a year, 2021–" + Y[Y.length - 1], { nameLocation: "middle", nameGap: 36, min: 0, max: Math.ceil((Math.max(...xs) + 2) / 5) * 5, splitLine: { lineStyle: { color: GK.grid } } }),
        yAxis: valueAxis(isNarrow() ? "Price change (%)" : LBL[key], { nameTextStyle: axisName({ align: "left" }), scale: true }),
        series: [
          polyBand(xs, S.lo, S.hi, GK.blue, 0.22),
          { name: "fit", type: "line", data: S.line, showSymbol: false, silent: true, lineStyle: { color: GK.blue, width: 2.5 }, tooltip: { show: false } },
          { name: "pts", type: "scatter", data: S.pts, symbolSize: 13, itemStyle: { color: GK.gold, borderColor: GK.navy, borderWidth: 1 }, z: 5,
            label: { show: !isNarrow(), position: "right", color: GK.soft, fontFamily: FONT, fontSize: 13, formatter: (p) => p.value[2] }, labelLayout: { hideOverlap: true } }
        ]
      }, true);
      setText("sc-headline", S.p < 0.05 ? HEAD[key] : "No clear link between building and prices");
      setText("sc-n", `Least-squares slope ${signed(S.slope, 2)} points per extra home per 1,000 residents, R² = ${S.r2}, ${pStr(S.p)}. Spearman rank correlation ρ = ${signed(S.rho, 2)} (${pStr(S.rhoP)}). n = ${S.n} metro areas.`);
    }
    drawSc("cool");
    seg(["sc-cool", "sc-gr"], (id) => drawSc(id.slice(3)));
    setMethod("sc-method", [
      "Building rate: all units permitted in 2021 onward in a metro’s counties, divided by the sum of their July 1 populations over the same years (Census Vintage 2025 estimates), times 1,000.",
      "Price change uses the FHFA all-transactions index for the same metro area. Peak is the highest quarter since 2021.",
      "The line is an ordinary least-squares fit and the band is its 95% confidence interval for the mean. Spearman’s ρ checks the same link using ranks only, so one outlier cannot drive it.",
      "This is a correlation across metros, not proof that building caused the price change."
    ]);

    /* 4. rank heatmap */
    const RK = d.rank, n = RK.rows.length;
    $("chart-rank").style.height = Math.max(640, n * 26 + 120) + "px";
    echart("chart-rank").setOption({
      animation: false,
      tooltip: Object.assign({}, TOOLTIP, { formatter: (p) => `<b>${escapeHtml(RK.rows[p.value[1]])}, ${RK.years[p.value[0]]}</b><br>Rank ${p.value[2]} of ${n}<br>${fmt(p.value[3], 1)} homes per 1,000 residents` }),
      grid: { top: 10, left: 8, right: 16, bottom: 80, containLabel: true },
      xAxis: { type: "category", data: RK.years.map(String), axisTick: { show: false }, axisLine: { show: false }, axisLabel: axisText() },
      yAxis: { type: "category", data: RK.rows, axisTick: { show: false }, axisLine: { show: false }, axisLabel: axisText({ color: "#fff", fontSize: 13, width: isNarrow() ? 110 : 200, overflow: "truncate" }) },
      visualMap: { min: 1, max: n, dimension: 2, orient: "horizontal", left: "center", bottom: 8, itemWidth: 14, itemHeight: isNarrow() ? 200 : 320, text: isNarrow() ? ["fewer", "more"] : ["fewer per person", "more per person"],
        textStyle: axisText(), inRange: { color: ["#c9a227", "#1a3a66", "#3a74b0"] } },
      series: [{ type: "heatmap", data: RK.cells, label: { show: true, color: "#fff", fontFamily: FONT, fontSize: 13, formatter: (p) => p.value[2] },
        itemStyle: { borderColor: GK.navy, borderWidth: 2 } }]
    });
    setText("rank-n", `${n} metro areas, ${RK.years[0]}–${RK.years[RK.years.length - 1]}. Sorted by the latest year’s rank.`);
    setMethod("rank-method", [
      "For each year, units permitted in a metro were divided by its July 1 population and ranked from most (1) to least.",
      "Population years start in 2020 because that is the first year of the current Census estimates series."
    ]);

    renderNotes([
      "Permits count homes authorized, not homes started or finished. Some permitted homes are never built.",
      "Census annual county totals include imputed figures for places that did not report every month.",
      "Counties outside metro areas are in the statewide totals but not in the metro charts.",
      "Figures are our own analysis of the published data."
    ], meta.sources.filter((s) => /Census|FHFA/.test(s.name)));
  } catch (err) { showError(err); }
})();
