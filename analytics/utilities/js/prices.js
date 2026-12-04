(async function () {
  renderHeader("prices");
  try {
    const [meta, d] = await Promise.all([fetchJSON("data/meta.json"), fetchJSON("data/prices.json")]);
    await fontsReady();
    renderFooter(meta);
    renderFindings(d.findings);
    const RX = d.regX, RW = d.regW;
    setKpi("kpi-r", "r = " + signed(RX.r, 2), "Correlation, 2025 price vs outage minutes without major events");
    setKpi("kpi-p", RX.pr < 0.05 ? pStr(RX.pr) : "None", RX.pr < 0.05 ? "Significant at 5%" : `No significant link (${pStr(RX.pr)}, R² = ${fmt(RX.r2 * 100, 1)}%)`);
    setKpi("kpi-fl", fmt(d.fl.price, 2) + "¢", `Florida residential price per kWh, 2025 (U.S. median ${fmt(d.usPrice, 2)}¢)`);

    /* 1. scatter + regression band */
    const scOpt = (k) => {
      const R = k === "x" ? RX : RW, yi = k === "x" ? 2 : 1;
      const lab = new Set(R.outliers.concat(["FL"]));
      const pts = d.pts.map((p) => ({ value: [p[0], p[yi], p[3]], itemStyle: { color: p[3] === "FL" ? GK.blue : GK.gold, borderColor: GK.navy, borderWidth: 1 }, symbolSize: p[3] === "FL" ? 16 : 12,
        label: { show: lab.has(p[3]) || !isNarrow(), fontWeight: lab.has(p[3]) ? 700 : 400, color: lab.has(p[3]) ? "#fff" : GK.muted } }));
      const xs = R.band.map((b) => b[0]);
      return {
        animationDuration: 400,
        legend: legendTop(["States", "Least-squares fit"]),
        tooltip: Object.assign({}, TOOLTIP, { trigger: "item", formatter: (p) => p.seriesName === "States" ? `<b>${p.value[2]}</b><br>${fmt(p.value[0], 2)}¢/kWh residential<br>SAIDI ${fmt(p.value[1], 1)} min${R.outliers.includes(p.value[2]) ? "<br>Outlier" : ""}` : "" }),
        grid: { top: legendRoom(52, 84), left: 12, right: 28, bottom: 44, containLabel: true },
        xAxis: valueAxis(isNarrow() ? "Price, ¢/kWh" : "Residential price, ¢ per kWh, 2025", { nameLocation: "middle", nameGap: 30, min: 10, max: 42, splitLine: { show: false } }),
        yAxis: k === "x" ? valueAxis(isNarrow() ? "Outage minutes" : "Minutes per customer, without major events", { nameTextStyle: axisName({ align: "left" }), min: 0 })
                         : logAxis(isNarrow() ? "Outage minutes (log)" : "Minutes per customer, with major events (log)", { nameTextStyle: axisName({ align: "left" }), min: 30, max: 3000 }),
        series: [
          polyBand(xs, R.band.map((b) => Math.max(b[2], k === "x" ? 0 : 30)), R.band.map((b) => b[3]), GK.blue, 0.2),
          { name: "Least-squares fit", type: "line", data: R.band.map((b) => [b[0], b[1]]), showSymbol: false, silent: true, lineStyle: { color: GK.blue, width: 3, type: "dashed" }, itemStyle: { color: GK.blue }, tooltip: { show: false }, z: 2 },
          { name: "States", type: "scatter", data: pts, itemStyle: { color: GK.gold }, z: 4,
            label: { position: "right", fontFamily: FONT, fontSize: 13, formatter: (p) => p.value[2] }, labelLayout: { hideOverlap: true } }
        ]
      };
    };
    const scText = (k) => {
      const R = k === "x" ? RX : RW;
      setText("sc-n", `Slope ${signed(R.slope, 2)} min per ¢ (95% CI ${signed(R.slopeLo, 2)} to ${signed(R.slopeHi, 2)}), R² = ${fmt(R.r2, 3)}, ${pStr(R.p)}. Pearson r = ${signed(R.r, 2)}; Spearman ρ = ${signed(R.rho, 2)}, ${pStr(R.prho)}. n = ${R.n}. Outliers: ${R.outliers.join(", ")}.`);
      setText("sc-headline", R.p < 0.05 ? (R.slope < 0 ? "Pricier states have fewer outage minutes" : "Pricier states have more outage minutes") : "Paying more does not buy fewer outages");
    };
    echart("chart-sc").setOption(scOpt("x")); scText("x");
    seg(["sc-x", "sc-w"], (id) => { const k = id === "sc-x" ? "x" : "w"; echart("chart-sc").setOption(scOpt(k), true); scText(k); });
    setMethod("sc-method", [
      "Price is the 2025 average residential revenue per kWh for each state, summed from every utility's EIA-861 sales report. SAIDI comes from EIA's 2025 state totals (IEEE standard).",
      "The dashed line is an ordinary least-squares fit; the band is its 95% confidence interval. Spearman's ρ checks the same question by rank, which is less sensitive to Hawaii's very high price.",
      "Outliers are states with an externally studentized residual above 2 or a Cook's distance above 4/n. The with-major-events view uses a log axis for readability; the regression is on raw minutes.",
      "Correlation is not causation. Price reflects fuel costs, taxes, density and policy as well as grid spending."
    ]);

    /* 2. quartiles */
    const Q = d.quart, ql = Q.map((q) => `${fmt(q.pmin, 1)}–${isNarrow() ? "\n" : ""}${fmt(q.pmax, 1)}¢`);
    echart("chart-quart").setOption({
      animationDuration: 500,
      legend: legendTop(["Without major events", "With major events"]),
      tooltip: Object.assign({}, TOOLTIP, { trigger: "axis", formatter: (p) => `<b>Price band ${ql[p[0].dataIndex].replace("\n", "")}</b><br>` + p.map((s) => `${s.marker}${s.seriesName}: <b>${fmt(s.value)}</b> min`).join("<br>") }),
      grid: { top: legendRoom(52, 84), left: 12, right: 20, bottom: 30, containLabel: true },
      xAxis: { type: "category", data: ql, axisLabel: axisText({ interval: 0, fontSize: 13 }), axisLine: { lineStyle: { color: GK.axis } }, axisTick: { show: false } },
      yAxis: valueAxis("Median minutes per customer", { nameTextStyle: axisName({ align: "left" }) }),
      series: [
        { name: "Without major events", type: "bar", data: Q.map((q) => q.medX), itemStyle: { color: GK.gold, borderRadius: [3, 3, 0, 0] }, label: { show: true, position: "top", color: GK.soft, fontFamily: FONT, fontSize: 13 } },
        { name: "With major events", type: "bar", data: Q.map((q) => q.medW), itemStyle: { color: GK.blue, borderRadius: [3, 3, 0, 0] }, label: { show: true, position: "top", color: GK.soft, fontFamily: FONT, fontSize: 13 } }
      ]
    });
    setText("quart-n", `Kruskal-Wallis test across the four price bands (without major events): H = ${fmt(d.kwH, 2)}, ${pStr(d.kwP)}. About 13 states per band.`);
    setMethod("quart-method", ["States were split into four equal-sized groups by 2025 residential price. Kruskal-Wallis tests whether outage minutes differ between the groups without assuming normal data."]);

    /* 3. robustness table */
    const rows = [
      ["2025, without major events", RX], ["2025, with major events", RW],
      ["2025, without major events, excluding Hawaii and Alaska", d.regX48], ["2025, with major events, excluding Hawaii and Alaska", d.regW48],
      ["2023–2025 average, without major events", d.rob3.x], ["2023–2025 average, with major events", d.rob3.w]
    ];
    const pf = (p) => (p < 0.001 ? "< 0.001" : p.toFixed(3));
    document.querySelector("#rob-table tbody").innerHTML = rows.map(([t, R]) => `<tr><td>${escapeHtml(t)}</td><td class="num">${R.n}</td><td class="num">${signed(R.r, 2)}</td><td class="num">${fmt(R.r2, 3)}</td><td class="num">${pf(R.pr)}</td><td class="num">${signed(R.rho, 2)}</td><td class="num">${pf(R.prho)}</td></tr>`).join("");

    renderNotes([
      "EIA computes state average prices from the same EIA-861 sales data. Our method reproduces EIA's published 2020 state averages to within 0.01¢/kWh.",
      "State SAIDI comes from EIA's State Totals table for utilities reporting under the IEEE standard, which covers most but not all customers.",
      "One year of SAIDI with major events mostly measures that year's storms, which is why we also test the 2023–2025 average.",
      "Figures are our own analysis of the published data."
    ], meta.sources.filter((s) => s.key !== "oe417"));
  } catch (err) { showError(err); }
})();
