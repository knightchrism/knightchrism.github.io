(async function () {
  renderHeader("taxroll");
  try {
    const [meta, d] = await Promise.all([fetchJSON("data/meta.json"), fetchJSON("data/taxroll.json")]);
    await fontsReady();
    renderFooter(meta);
    renderFindings(d.findings);
    const K = d.kpi, Y = d.years.map(String), last = Y.length - 1;
    setKpi("kpi-just", "$" + fmt(K.just, 2) + "T", "Real property just value, " + d.final + " roll");
    setKpi("kpi-tax", "$" + fmt(K.taxable, 2) + "T", "Real property taxable value, " + d.final + " roll");
    setKpi("kpi-ratio", fmt(K.ratio) + "%", "Share of just value that is taxable, " + d.final);

    /* 1. values + ratio */
    const prelimBar = (arr, color) => arr.map((v, i) => (Y[i] === String(d.prelim) ? { value: v, itemStyle: { color, opacity: 0.45 } } : v));
    echart("chart-val").setOption({
      animationDuration: 500,
      legend: legendTop(["Just value", "Taxable value", "Taxable share", "Share, LOESS"]),
      tooltip: Object.assign({}, TOOLTIP, { trigger: "axis", formatter(p) {
        const i = p[0].dataIndex;
        return `<b>${Y[i]}${Y[i] === String(d.prelim) ? " (preliminary)" : ""}</b><br>Just value: $${fmt(d.just[i], 0)} billion<br>Taxable value: $${fmt(d.taxable[i], 0)} billion<br>Taxable share: ${d.ratio[i]}%`; } }),
      grid: { top: legendRoom(56, 124), left: 12, right: 12, bottom: 30, containLabel: true },
      xAxis: { type: "category", data: Y, axisTick: { show: false }, axisLine: { lineStyle: { color: GK.axis } }, axisLabel: axisText({ interval: isNarrow() ? 5 : 2 }) },
      yAxis: [valueAxis("$ billions", { nameTextStyle: axisName({ align: "left" }), axisLabel: axisText({ formatter: (v) => fmt(v) }) }),
              valueAxis("Taxable share", { min: 50, max: 80, splitLine: { show: false }, nameTextStyle: axisName({ align: "right" }), axisLabel: axisText({ formatter: "{value}%" }) })],
      series: [
        { name: "Just value", type: "bar", data: prelimBar(d.just, GK.gold), itemStyle: { color: GK.gold }, barGap: "8%" },
        { name: "Taxable value", type: "bar", data: prelimBar(d.taxable, GK.blue), itemStyle: { color: GK.blue } },
        { name: "Taxable share", type: "line", yAxisIndex: 1, data: d.ratio, symbolSize: 6, lineStyle: { color: "#fff", width: 1.5 }, itemStyle: { color: "#fff" } },
        { name: "Share, LOESS", type: "line", yAxisIndex: 1, data: d.ratioLoess, showSymbol: false, smooth: true, lineStyle: { color: GK.rose, width: 3 }, itemStyle: { color: GK.rose } }
      ]
    });
    setText("val-n", `Real property only, all 67 counties. ${Y[0]}–${Y[last]}; ${d.prelim} (faded bars) is the July ${d.prelim} preliminary roll.`);
    setMethod("val-method", [
      "Just value is the Department of Revenue’s term for market value. Taxable value is what is left after assessment limits such as Save Our Homes and after exemptions such as the homestead exemption.",
      "Each year uses the most recent Department of Revenue report that includes it, so earlier years reflect later revisions.",
      "The rose line is a LOESS smooth (40% span) of the taxable share."
    ]);

    /* 2. CAGR distributions: box + jittered dots */
    const B = d.boxes, cats = B.map((b) => b.name);
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const dots = []; B.forEach((b, k) => b.pts.forEach((p) => dots.push([p[0], k + (rnd() - 0.5) * 0.5, p[1]])));
    echart("chart-box").setOption({
      animationDuration: 500,
      tooltip: Object.assign({}, TOOLTIP, { trigger: "item", formatter(p) {
        if (p.seriesType === "boxplot") { const v = p.value; return `<b>${escapeHtml(cats[p.dataIndex])}</b><br>Median ${v[3]}% a year<br>Middle half ${v[2]}% to ${v[4]}%`; }
        return `<b>${escapeHtml(p.value[2])}</b><br>${escapeHtml(cats[Math.round(p.value[1])])}: ${p.value[0]}% a year`; } }),
      grid: { top: 8, left: 12, right: 24, bottom: 56, containLabel: true },
      xAxis: valueAxis("Compound annual growth rate (% a year)", { nameLocation: "middle", nameGap: 34, axisLabel: axisText({ formatter: "{value}%" }) }),
      yAxis: { type: "value", min: -0.8, max: cats.length - 0.4, inverse: true, show: false },
      series: [
        { type: "custom", z: 2, renderItem(params, api) {
            const k = api.value(0), b = B[k].box, y = api.coord([0, k])[1], h = isNarrow() ? 26 : 36;
            const X = (v) => api.coord([v, k])[0];
            return { type: "group", children: [
              { type: "line", shape: { x1: X(b[0]), y1: y, x2: X(b[1]), y2: y }, style: { stroke: GK.soft, lineWidth: 2 } },
              { type: "line", shape: { x1: X(b[3]), y1: y, x2: X(b[4]), y2: y }, style: { stroke: GK.soft, lineWidth: 2 } },
              { type: "rect", shape: { x: X(b[1]), y: y - h / 2, width: X(b[3]) - X(b[1]), height: h }, style: { fill: "rgba(201,162,39,.18)", stroke: GK.gold, lineWidth: 2 } },
              { type: "line", shape: { x1: X(b[2]), y1: y - h / 2, x2: X(b[2]), y2: y + h / 2 }, style: { stroke: "#fff", lineWidth: 3 } },
              { type: "text", style: { text: `${B[k].name} · median ${b[2]}%`, x: params.coordSys.x, y: y - h / 2 - 14, fill: "#fff", font: `700 ${isNarrow() ? 13 : 15}px Inter, sans-serif`, textVerticalAlign: "bottom" } }
            ] };
          }, data: B.map((_, k) => [k]), tooltip: { show: false } },
        { type: "scatter", z: 3, data: dots, symbolSize: 8, itemStyle: { color: GK.blue, opacity: 0.8, borderColor: GK.navy, borderWidth: 0.5 } }
      ]
    });
    setText("box-n", B.map((b) => `${b.name}: median ${b.box[2]}% (middle half ${b.box[1]}% to ${b.box[3]}%)`).join(" · ") + ". n = 67 counties each.");
    setMethod("box-method", [
      "Compound annual growth rate = (end value ÷ start value)^(1 ÷ years) − 1, for each county’s real property total.",
      "Boxes run from the 25th to the 75th percentile with the median in white. Whiskers reach the furthest county within 1.5 times the box width. Dots are jittered up and down so they do not overlap.",
      "The finding on taxable versus just value uses a Wilcoxon signed-rank test on each county’s pair of growth rates."
    ]);

    /* 3. bust depth vs years to recover */
    const pts = d.bust.filter((r) => r.yrs != null).map((r) => [r.bust, r.yrs, r.county, r.peak, r.trough, r.rec]);
    const notRec = d.bust.filter((r) => r.yrs == null);
    const BR = d.bustReg, xmin = Math.min(...pts.map((p) => p[0])), xmax = Math.max(...pts.map((p) => p[0]));
    echart("chart-bust").setOption({
      animationDuration: 500,
      tooltip: Object.assign({}, TOOLTIP, { trigger: "item", formatter: (p) => p.seriesType === "scatter" ? `<b>${escapeHtml(p.value[2])}</b><br>Fell ${Math.abs(p.value[0])}% (${p.value[3]} to ${p.value[4]})<br>Back to the ${p.value[3]} peak in ${p.value[5]}: ${p.value[1]} years` : "" }),
      grid: { top: 24, left: 12, right: 28, bottom: 58, containLabel: true },
      xAxis: valueAxis("Fall in just value, peak to trough (%)", { nameLocation: "middle", nameGap: 36, max: 0, axisLabel: axisText({ formatter: "{value}%" }) }),
      yAxis: valueAxis(isNarrow() ? "Years to recover" : "Years from peak to full recovery", { nameTextStyle: axisName({ align: "left" }), min: 0, max: 20 }),
      series: [
        { type: "line", data: fitLine(BR.slope, BR.icpt, Math.floor(xmin), Math.ceil(xmax)), showSymbol: false, silent: true, lineStyle: { color: GK.blue, width: 2.5, type: "dashed" }, tooltip: { show: false } },
        { type: "scatter", data: pts, symbolSize: 11, itemStyle: { color: GK.gold, opacity: 0.9, borderColor: GK.navy, borderWidth: 1 },
          label: { show: !isNarrow(), position: "right", color: GK.soft, fontFamily: FONT, fontSize: 13, formatter: (p) => (p.value[1] >= 16 || p.value[0] <= -52 ? p.value[2] : "") }, labelLayout: { hideOverlap: true } }
      ]
    });
    setText("bust-n", `Least-squares fit: ${fmt(Math.abs(BR.slope * 10), 1)} more years to recover for each extra 10 points of decline (R² = ${BR.r2}, ${pStr(BR.p)}, n = ${BR.n}). ` +
      (notRec.length ? `Not yet back to its peak and left out: ${notRec.map((r) => r.county).join(", ")}.` : ""));
    setMethod("bust-method", [
      "Peak is each county’s highest real property just value from 2002 to 2009. Trough is the lowest value after the peak, up to 2015.",
      "Recovery is the first year the just value was back at or above the peak, in nominal dollars.",
      "The dashed line is an ordinary least-squares fit of years to recover on the size of the fall."
    ]);

    /* 4. z-score heatmap, 67 counties */
    const H = d.heat, zMax = 2;
    $("chart-heat").style.height = Math.max(1200, H.rows.length * (isNarrow() ? 20 : 21) + 130) + "px";
    echart("chart-heat").setOption({
      animation: false,
      tooltip: Object.assign({}, TOOLTIP, { formatter(p) {
        const [j, i, v, z] = p.value;
        return `<b>${escapeHtml(H.rows[i])}, ${H.years[j]}${H.years[j] === d.prelim ? " (preliminary)" : ""}</b><br>Just value change: <b>${signed(v)}%</b><br>z-score: ${signed(z, 2)}`; } }),
      grid: { top: 10, left: 8, right: 16, bottom: 86, containLabel: true },
      xAxis: { type: "category", data: H.years.map(String), axisTick: { show: false }, axisLine: { show: false }, axisLabel: axisText({ interval: isNarrow() ? 5 : 2 }) },
      yAxis: { type: "category", data: H.rows, axisTick: { show: false }, axisLine: { show: false }, axisLabel: axisText({ color: "#fff", fontSize: 13, interval: 0 }) },
      visualMap: { min: -zMax, max: zMax, dimension: 3, orient: "horizontal", left: "center", bottom: 8, itemWidth: 14, itemHeight: isNarrow() ? 200 : 320,
        text: isNarrow() ? ["above", "below"] : ["above other counties", "below other counties"], textStyle: axisText(), inRange: { color: Z_RAMP } },
      series: [{ type: "heatmap", data: H.cells.map((c) => [c[0], c[1], c[2], Math.max(-zMax, Math.min(zMax, c[3]))]), itemStyle: { borderColor: GK.navy, borderWidth: 1 } }]
    });
    setText("heat-n", `67 counties, ${H.years[0]}–${H.years[H.years.length - 1]} (${d.prelim} preliminary). Rows sorted by the ${d.prelim} change, highest at the top.`);
    setMethod("heat-method", [
      "Each cell is the percentage change in a county’s real property just value from the year before.",
      "The colour is a z-score against all 67 counties that year: (county change − state average) ÷ standard deviation, capped at ±2.",
      "Hover any cell for the exact change."
    ]);

    renderNotes([
      "County totals only. No owner names, parcels or addresses are used or shown.",
      "Just and taxable values are for real property (land and buildings). Personal and centrally assessed property are left out.",
      "Tax roll values are set as of January 1 each year, so they trail market prices.",
      "The 2026 values are preliminary and will change in the final roll.",
      "Values for 2002 to 2007 come from the Department’s 2005 and 2009 PDF data books and were read from the tables by our own scripts.",
      "Figures are our own analysis of the published data."
    ], meta.sources.filter((s) => /Revenue/.test(s.name)));
  } catch (err) { showError(err); }
})();
