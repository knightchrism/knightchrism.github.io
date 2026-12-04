(async function () {
  renderHeader("outages");
  try {
    const [meta, d] = await Promise.all([fetchJSON("data/meta.json"), fetchJSON("data/outages.json")]);
    await fontsReady();
    renderFooter(meta);
    renderFindings(d.findings);
    const Y = d.years, nb = d.nb, T = d.tail, C = d.cause;
    setKpi("kpi-events", fmt(d.kpi.events));
    setKpi("kpi-rate", fmt(d.kpi.last5, 0), `Reports a year, 2021–2025 (${fmt(d.kpi.first5, 0)} in 2002–2006)`);
    setKpi("kpi-weather", fmt(C.weatherShare, 1) + "%");

    /* 1. counts with negative binomial trend */
    echart("chart-freq").setOption({
      animationDuration: 500,
      legend: legendTop(["Reports, 50,000+ customers", "Negative binomial trend"]),
      tooltip: Object.assign({}, TOOLTIP, { trigger: "axis", formatter(p) {
        const i = p[0].dataIndex;
        return `<b>${Y[i]}</b><br>Major outage reports: <b>${d.count50k[i]}</b><br>Trend: ${fmt(nb.fit[i], 1)} (95% ${fmt(nb.lo[i], 1)}–${fmt(nb.hi[i], 1)})<br>All OE-417 reports: ${d.allReports[i]}`; } }),
      grid: { top: legendRoom(52, 84), left: 12, right: 20, bottom: 30, containLabel: true },
      xAxis: yearAxis(Y, isNarrow() ? 5 : 2),
      yAxis: valueAxis("Reports per year", { nameTextStyle: axisName({ align: "left" }) }),
      series: [
        { name: "Reports, 50,000+ customers", type: "bar", data: d.count50k, itemStyle: { color: GK.gold, borderRadius: [3, 3, 0, 0] }, barCategoryGap: "28%", z: 2 },
        ...bandSeries("nb", nb.lo, nb.hi, GK.blue, 0.25),
        { name: "Negative binomial trend", type: "line", data: nb.fit, showSymbol: false, lineStyle: { color: GK.blue, width: 3 }, itemStyle: { color: GK.blue }, z: 4 }
      ]
    });
    setText("freq-headline", nb.p < 0.05 ? "Major outages are becoming more common" : "No clear trend in major outages");
    setText("freq-n", `Negative binomial GLM: ${signed(pct(nb.irr), 1)}% a year (95% CI ${signed(pct(nb.irrLo), 1)}% to ${signed(pct(nb.irrHi), 1)}%), ${pStr(nb.p)}, n = ${Y.length} years. Fitted from 2003: ${signed(pct(d.rob03.irr), 1)}% a year, ${pStr(d.rob03.p)}.`);
    setMethod("freq-method", [
      "We counted every OE-417 report with 50,000 or more customers affected, the long-standing reporting threshold for loss of service. One storm can produce several reports from different utilities.",
      `A Poisson regression on year is badly overdispersed (Pearson dispersion ${fmt(d.pois.disp, 2)}; likelihood-ratio test for extra variance ${pStr(d.overdisp.p)}), which would make its p-value (${pStr(d.pois.p)}) far too confident.`,
      `So we used a negative binomial GLM (log link, dispersion α = ${fmt(nb.alpha, 3)}; AIC ${fmt(nb.aic, 1)} against ${fmt(d.pois.aic, 1)} for Poisson). The band is the 95% confidence interval for the expected count.`,
      `The 2002 file lists far fewer events than later years. Refitting from 2003 shrinks the trend to ${signed(pct(d.rob03.irr), 1)}% a year (${pStr(d.rob03.p)}), so the rise is suggestive, not proven.`
    ]);

    /* 2. heavy tail, log-log CCDF */
    const tailOpt = () => ({
      animationDuration: 500,
      legend: legendTop(["Reported events", "Power law fit", "Lognormal fit"]),
      tooltip: Object.assign({}, TOOLTIP, { trigger: "item", formatter: (p) => p.seriesName === "Reported events" ? `<b>${fmt(p.value[0])}</b> customers or more<br>${fmt(p.value[1] * 100, 2)}% of major outages` : `${p.seriesName}<br>${fmt(p.value[0])} customers: ${fmt(p.value[1] * 100, 2)}%` }),
      grid: { top: legendRoom(52, 84), left: 12, right: 28, bottom: 44, containLabel: true },
      xAxis: logAxis("Customers affected", { nameLocation: "middle", nameGap: 32, min: 50000, splitLine: { show: false } }),
      yAxis: logAxis("Share of events this big or bigger", { nameTextStyle: axisName({ align: "left" }), min: 0.0004, max: 1, axisLabel: axisText({ formatter: (v) => (v * 100 >= 1 ? fmt(v * 100) : String(+(v * 100).toPrecision(1))) + "%" }) }),
      series: [
        { name: "Reported events", type: "scatter", data: T.pts, symbolSize: 7, itemStyle: { color: GK.gold, opacity: 0.9 }, z: 3 },
        { name: "Power law fit", type: "line", data: T.pl, showSymbol: false, lineStyle: { color: GK.rose, width: 2.5, type: "dashed" }, itemStyle: { color: GK.rose }, z: 2 },
        { name: "Lognormal fit", type: "line", data: T.ln, showSymbol: false, smooth: true, lineStyle: { color: GK.blue, width: 3 }, itemStyle: { color: GK.blue }, z: 2 }
      ]
    });
    echart("chart-tail").setOption(tailOpt());
    setText("tail-n", `n = ${fmt(T.n)} events of 50,000+ customers. Median ${fmt(T.median)}, largest ${fmt(T.max)}. ${T.n1m} events (${fmt(T.p1m, 1)}%) reached 1 million. Vuong test ${signed(T.vuong, 2)}, ${pStr(T.p)}: lognormal preferred.`);
    setMethod("tail-method", [
      "Each dot shows the share of major outages at least as large as that size (the complementary cumulative distribution), on log scales so a power law would be a straight line.",
      `Power law: continuous maximum-likelihood fit above 50,000 customers, exponent α = ${fmt(T.alpha, 2)} ± ${fmt(T.alphaSe, 2)}. Lognormal: maximum-likelihood fit truncated at the same threshold (μ = ${fmt(T.mu, 2)}, σ = ${fmt(T.sigma, 2)} on the natural log).`,
      `We compared them with Vuong's normalised likelihood-ratio test (log-likelihood ratio R = ${fmt(T.R, 1)}). Negative favours the lognormal. Kolmogorov–Smirnov distance: ${fmt(T.ksLn, 3)} lognormal against ${fmt(T.ksPl, 3)} power law.`,
      `Either way the tail is heavy: the largest 10% of events account for ${fmt(T.top10share, 1)}% of all customers affected.`,
      `Excluded: ${d.excluded.map((e) => `${e.area} (${e.year}, ${fmt(e.customers)})`).join("; ")}. Two are outside the U.S. and one is an obvious entry error.`
    ]);

    /* 3. cause breakdown */
    const cols = { "Weather": GK.gold, "Equipment & operations": GK.blue, "Other": GK.steel };
    echart("chart-cause").setOption({
      animationDuration: 500,
      legend: legendTop(Object.keys(cols)),
      tooltip: Object.assign({}, TOOLTIP, { trigger: "axis", formatter(p) {
        const i = p[0].dataIndex, tot = d.count50k[i];
        return `<b>${Y[i]}</b><br>` + p.map((s) => `${s.marker}${s.seriesName}: <b>${s.value}</b> (${fmt(tot ? s.value / tot * 100 : 0, 0)}%)`).join("<br>"); } }),
      grid: { top: legendRoom(52, 84), left: 12, right: 20, bottom: 30, containLabel: true },
      xAxis: yearAxis(Y, isNarrow() ? 5 : 2),
      yAxis: valueAxis("Reports per year", { nameTextStyle: axisName({ align: "left" }) }),
      series: Object.keys(cols).map((k) => ({ name: k, type: "bar", stack: "c", data: d.causes[k], itemStyle: { color: cols[k] }, barCategoryGap: "28%" }))
    });
    setText("cause-n", `Weather share across all years: ${fmt(C.weatherShare, 1)}%. Binomial GLM: odds of a weather cause ${signed(pct(C.or), 1)}% a year (95% CI ${signed(pct(C.orLo), 1)}% to ${signed(pct(C.orHi), 1)}%), ${pStr(C.p)}.`);
    setMethod("cause-method", [
      "DOE event types are free text before 2011, so we grouped them by keyword:",
      ["Weather: storms, hurricanes, wind, ice, snow, heat, lightning, wildfire, floods and other natural hazards.", "Equipment & operations: transmission or distribution failures, generator loss, load shedding, voltage reduction, islanding and fuel supply.", "Other: physical attacks, vandalism, cyber events and unknown causes."],
      "Events listing weather and an equipment failure together count as weather. The trend in the weather share is a binomial (logistic) regression on year."
    ]);

    /* 4. size by cause */
    const B = C.box, names = ["Equipment & operations", "Weather"];
    echart("chart-size").setOption({
      animationDuration: 500,
      tooltip: Object.assign({}, TOOLTIP, { trigger: "item", formatter: (p) => { const v = p.value.slice(-5).map((x) => fmt(Math.round(10 ** x))); return `<b>${p.name}</b><br>Median ${v[2]}<br>Middle half ${v[1]}–${v[3]}<br>Whiskers ${v[0]}–${v[4]}`; } }),
      grid: { top: 10, left: 12, right: 28, bottom: 44, containLabel: true },
      yAxis: { type: "category", data: names, axisLabel: axisText({ color: "#fff", formatter: (v) => (isNarrow() && v.length > 10 ? "Equipment" : v) }), axisLine: { lineStyle: { color: GK.axis } }, axisTick: { show: false } },
      xAxis: valueAxis("Customers affected (log scale)", { nameLocation: "middle", nameGap: 32, min: 4.6, max: 6.2, axisLabel: axisText({ formatter: (v) => compact(Math.round(10 ** v / 1000) * 1000) }) }),
      series: [{ type: "boxplot", data: names.map((n) => B[n]), itemStyle: { color: "rgba(201,162,39,.25)", borderColor: GK.gold, borderWidth: 2 }, boxWidth: [20, 46] }]
    });
    setText("size-headline", C.mwP < 0.05 ? (C.medE > C.medW ? "Equipment failures are rarer but bigger" : "Weather outages are bigger") : "Equipment and weather outages are a similar size");
    setText("size-n", `Median customers: ${fmt(C.medE)} equipment and operations (n = ${C.nE}) against ${fmt(C.medW)} weather (n = ${fmt(C.nW)}). Mann-Whitney U = ${fmt(C.mwU, 0)}, ${pStr(C.mwP)}.`);
    setMethod("size-method", [
      "Boxes show the middle half of events, the line is the median and whiskers reach 1.5 times the box width. Sizes are on a log scale.",
      "Mann-Whitney U compares the two groups without assuming a distribution. Equipment events often hit whole systems at once (load shedding, islanding), while weather damage is spread across many separate reports."
    ]);

    renderNotes([
      "OE-417 is an emergency alert form, not a full outage census. Utilities file when an event meets DOE's criteria, so counts reflect reporting as well as the grid.",
      "Reporting rules were revised in 2011 and the form moved to DOE-417 in 2024. Customer counts are as reported, often as an estimate or a peak.",
      "Before 2011 the customer field is sometimes free text. We took the first figure (millions converted), treated ranges as midpoints, and left 'under 50,000' and similar as unknown.",
      "The 2000 and 2001 annual summaries could not be downloaded from DOE, so the series starts in 2002.",
      "Figures are our own analysis of the published reports."
    ], meta.sources.filter((s) => s.key === "oe417"));
  } catch (err) { showError(err); }
})();
