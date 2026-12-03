(async function () {
  renderHeader("breaches");
  try {
    const [meta, d] = await Promise.all([fetchJSON("data/meta.json"), fetchJSON("data/breach.json")]);
    await fontsReady();
    renderFooter(meta);
    const D = d.data, T = d.typeShares, S = d.season;
    setKpi("kpi-n", fmt(D.n));
    setKpi("kpi-med", fmt(Math.round(D.median)));
    setKpi("kpi-big", (D.max / 1e6).toFixed(0) + "M");

    /* ---------- size distribution (CCDF) ---------- */
    const F = d.fullFit, TF = d.tailFit, C = d.ccdf;
    const tailMin = TF.xmin;
    const emp = C.empirical;
    function drawTail(mode) {
      const chart = echart("chart-tail");
      const isTail = mode === "tail";
      const xmin = isTail ? tailMin : 500;
      const pts = emp.filter((p) => p[0] >= xmin);
      const series = [
        { name: "Reported breaches", type: "scatter", symbolSize: 7, z: 5, itemStyle: { color: GK.gold, borderColor: GK.navy, borderWidth: 1 }, data: pts },
        { name: "Lognormal fit", type: "line", showSymbol: false, z: 4, lineStyle: { width: 3.5, color: GK.blue }, itemStyle: { color: GK.blue },
          data: (isTail ? C.lognormal_tail : C.lognormal_all) },
        { name: "Power-law fit", type: "line", showSymbol: false, z: 3, lineStyle: { width: 3, color: "#fff", type: "dashed" }, itemStyle: { color: "#fff" },
          data: (isTail ? C.powerlaw_tail : C.powerlaw_all) }
      ];
      chart.setOption({
        animationDuration: 400,
        tooltip: Object.assign({}, TOOLTIP, { trigger: "axis", axisPointer: { type: "line" },
          formatter(p) {
            const x = p[0].value[0];
            const rows = p.map((q) => `${escapeHtml(q.seriesName)}: <b>${(100 * q.value[1]).toPrecision(2)}%</b>`);
            return `<b>At least ${fmt(Math.round(x))} people</b><br>` + rows.join("<br>");
          } }),
        legend: legendTop(["Reported breaches", "Lognormal fit", "Power-law fit"]),
        grid: { top: 56, left: 40, right: 24, bottom: 66, containLabel: true },
        xAxis: { type: "log", min: xmin, max: 3e8, name: "People affected in one breach (log scale)", nameLocation: "middle", nameGap: 44, nameTextStyle: axisName(),
                 axisLine: { lineStyle: { color: GK.axis } }, axisLabel: axisText({ formatter: (v) => v >= 1e6 ? (v / 1e6) + "M" : v >= 1e3 ? (v / 1e3) + "K" : v }),
                 splitLine: { lineStyle: { color: GK.grid } }, minorSplitLine: { show: false } },
        yAxis: { type: "log", min: isTail ? 1e-4 : 1e-4, max: 1, name: "Share of breaches this big or bigger (log scale)", nameLocation: "middle", nameGap: 62, nameTextStyle: axisName(),
                 axisLine: { show: true, lineStyle: { color: GK.axis } }, axisLabel: axisText({ formatter: (v) => (v >= 0.01 ? (100 * v) + "%" : (100 * v).toPrecision(1).replace(/0+$/, "") + "%") }),
                 splitLine: { lineStyle: { color: GK.grid } }, minorSplitLine: { show: false } },
        series
      });
      const lnWins = F.R_ln_vs_pl > 0 && F.p_ln_vs_pl < 0.05;
      const lnWinsTail = TF.R_ln_vs_pl > 0 && TF.p_ln_vs_pl < 0.05;
      setText("tail-headline", isTail
        ? (lnWinsTail ? "Even the biggest breaches are not a clean power law" : "The biggest breaches follow a power law")
        : (lnWins ? "Most breaches are small, a few are enormous" : "Breach sizes follow a power law"));
      setText("tail-n", isTail
        ? `n = ${fmt(TF.n_tail)} breaches of ${fmt(Math.round(tailMin))} people or more (of ${fmt(D.n)} in total). Power-law exponent α = ${TF.alpha.toFixed(2)} ± ${TF.sigma_alpha.toFixed(2)}. Lognormal preferred over power law: likelihood ratio ${TF.R_ln_vs_pl.toFixed(1)}, p ${TF.p_ln_vs_pl < 0.001 ? "< 0.001" : "= " + TF.p_ln_vs_pl.toFixed(3)}. Data as of ${meta.asOfLabel}.`
        : `n = ${fmt(D.n)} breaches, ${D.first} to ${D.last}. Median ${fmt(Math.round(D.median))} people; ${fmt(d.conc.n_ge_1m)} breaches affected 1 million or more. The largest 1% of breaches account for ${pct(d.conc.top1pct_share)} of all people affected. Lognormal preferred over power law: likelihood ratio ${F.R_ln_vs_pl.toFixed(1)}, p < 0.001. Data as of ${meta.asOfLabel}.`);
      $("tail-all").setAttribute("aria-pressed", String(!isTail));
      $("tail-tail").setAttribute("aria-pressed", String(isTail));
      setText("tail-sub", isTail
        ? `Only breaches of ${fmt(Math.round(tailMin))} people or more, the point where a power law fits best. Even here, a lognormal curve fits better.`
        : "How many breaches are at least this big? Both axes are logarithmic, so each gridline is ten times the last. Gold dots are real breaches.");
    }
    $("tail-all").addEventListener("click", () => drawTail("all"));
    $("tail-tail").addEventListener("click", () => drawTail("tail"));
    drawTail("all");
    $("tail-method").innerHTML = methodHtml([
      `We combined the archive and the cases under investigation from the HHS portal (${fmt(D.n)} breaches of 500 or more people, after removing 5 exact duplicates). Counts are people affected as reported by each organisation.`,
      `We fitted a power law and a lognormal curve by maximum likelihood with the Python powerlaw package (Alstott, Bullmore and Plenz, 2014), treating sizes as continuous. For the whole range the lower cut-off is 500, the portal’s reporting threshold. For the “large breaches” view the cut-off was chosen by minimising the Kolmogorov–Smirnov distance (Clauset, Shalizi and Newman, 2009).`,
      `Curves were compared with a normalised log-likelihood-ratio test (Vuong). Whole range: lognormal beats power law (ratio ${F.R_ln_vs_pl.toFixed(1)}, p < 0.001) and the KS distance is ${F.ks_ln.toFixed(3)} against ${F.ks_pl.toFixed(3)}. A lognormal also beats a power law with an exponential cut-off (ratio ${F.R_ln_vs_tpl.toFixed(1)}, p = ${F.p_ln_vs_tpl.toFixed(3)}). Above ${fmt(Math.round(tailMin))} people (n = ${fmt(TF.n_tail)}), the lognormal still wins (ratio ${TF.R_ln_vs_pl.toFixed(1)}, p < 0.001), so we do not claim a true power law.`,
      `The fitted curves on the chart are drawn from these fits and scaled to the share of breaches above the cut-off.`
    ]);

    /* ---------- breach type over time ---------- */
    const yrs = T.years.map((y) => (y === 2026 ? "2026*" : String(y)));
    const colors = [GK.gold, GK.blue, GK.rose, GK.steel];
    const names = ["Hacking / IT incident", "Unauthorized access or disclosure", "Theft", "Loss, disposal, other or multiple"];
    const mainSeries = [], bands = [];
    T.cats.forEach((c, i) => {
      const sh = T.shares[c];
      bands.push(...bandSeries("b" + i, sh.map((r) => r.lo), sh.map((r) => r.hi), colors[i], 0.18));
      mainSeries.push({ name: c, type: "line", z: 5, symbol: "circle", symbolSize: 7, lineStyle: { width: 3.5, color: colors[i] },
        itemStyle: { color: colors[i], borderColor: GK.navy, borderWidth: 2 }, data: sh.map((r) => r.p) });
    });
    const hk = T.shares[T.cats[0]];
    echart("chart-types").setOption({
      animationDuration: 500,
      tooltip: Object.assign({}, TOOLTIP, { trigger: "axis",
        formatter(p) {
          const i = p[0].dataIndex;
          const out = [`<b>${yrs[i]}</b> · ${fmt(T.n[i])} breaches`];
          T.cats.forEach((c, k) => { const r = T.shares[c][i]; out.push(`${escapeHtml(c)}: <b>${pct(r.p)}</b> (${pct(r.lo)}–${pct(r.hi)})`); });
          return out.join("<br>");
        } }),
      legend: legendTop(names),
      grid: { top: 64, left: 8, right: 24, bottom: 30, containLabel: true },
      xAxis: { type: "category", data: yrs, boundaryGap: false, axisLine: { lineStyle: { color: GK.axis } }, axisTick: { show: false }, axisLabel: axisText({ margin: 12 }) },
      yAxis: { type: "value", min: 0, max: 1, interval: 0.2, axisLabel: axisText({ formatter: (v) => Math.round(100 * v) + "%" }), splitLine: { lineStyle: { color: GK.grid } } },
      series: [...bands, ...mainSeries]
    });
    const first = hk[0], last = hk[hk.length - 1], tr = T.trend;
    setText("types-headline", `Hacking went from ${pct(first.p)} of breaches in ${T.years[0]} to ${pct(last.p)} in 2026`);
    setText("types-n", `n = ${fmt(T.n.reduce((a, b) => a + b, 0))} breaches, ${T.years[0]}–2026. *2026 runs to ${D.last} only. Hacking share per year: ${pct(first.p)} (${pct(first.lo)}–${pct(first.hi)}) in ${T.years[0]}, ${pct(last.p)} (${pct(last.lo)}–${pct(last.hi)}) in 2026. Each year rises about ${((tr.OR - 1) * 100).toFixed(0)}% in odds (odds ratio ${tr.OR.toFixed(2)}, 95% range ${tr.lo.toFixed(2)}–${tr.hi.toFixed(2)}, 2010–2025, n = ${fmt(tr.n)}). Data as of ${meta.asOfLabel}.`);
    $("types-method").innerHTML = methodHtml([
      "Each breach was assigned one type from the portal’s “Type of Breach” field. Reports that list more than one type, plus Loss, Improper Disposal, Other and Unknown, are grouped in the last category.",
      "For each year we resampled that year’s breaches with replacement 2,000 times and took the 2.5th and 97.5th percentiles of each type’s share (a percentile bootstrap, random seed fixed at 20261203). Bands are wide for 2010–2012, when there were only about 200 reports a year.",
      `The trend is a logistic regression of “hacking / IT incident” on year (2010–2025): odds ratio ${tr.OR.toFixed(2)} per year, 95% range ${tr.lo.toFixed(2)}–${tr.hi.toFixed(2)}.`,
      "Shares count breaches, not people. A change in how often breaches are reported, or in how the portal labels them, would also move these shares."
    ]);

    /* ---------- seasonality ---------- */
    const MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const boxData = S.box.map((b) => [b.lo, b.q1, b.med, b.q3, b.hi]);
    const outl = [];
    S.box.forEach((b, i) => b.out.forEach((v) => outl.push([i, v])));
    echart("chart-season").setOption({
      animationDuration: 500,
      tooltip: Object.assign({}, TOOLTIP, { trigger: "item",
        formatter(p) {
          const b = S.box[p.dataIndex != null && p.seriesType !== "scatter" ? p.dataIndex : p.value[0]];
          if (!b) return "";
          return `<b>${MN[b.m - 1]}</b> · ${b.n} years<br>Typical month: <b>${b.med.toFixed(2)}×</b> trend<br>Middle half: ${b.q1.toFixed(2)}–${b.q3.toFixed(2)}×<br>Seasonal estimate (STL): ${b.stl.toFixed(2)}×`;
        } }),
      legend: legendTop(["Middle half of years", "Seasonal estimate (STL)"]),
      grid: { top: 56, left: 28, right: 24, bottom: 30, containLabel: true },
      xAxis: { type: "category", data: MN, axisLine: { lineStyle: { color: GK.axis } }, axisTick: { show: false }, axisLabel: axisText({ margin: 12 }) },
      yAxis: { type: "value", min: 0.4, max: 1.8, interval: 0.2, name: "Reports vs trend (1.0 = typical)", nameLocation: "middle", nameGap: 44, nameTextStyle: axisName(),
               axisLabel: axisText({ formatter: (v) => v.toFixed(1) + "×" }), splitLine: { lineStyle: { color: GK.grid } } },
      series: [
        { name: "Middle half of years", type: "boxplot", data: boxData, boxWidth: [14, 46],
          itemStyle: { color: "rgba(201,162,39,.28)", borderColor: GK.gold, borderWidth: 2.5 } },
        { name: "Outlier years", type: "scatter", data: outl, symbolSize: 6, itemStyle: { color: GK.gold, opacity: 0.7 }, tooltip: { show: false } },
        { name: "Seasonal estimate (STL)", type: "line", z: 6, symbol: "diamond", symbolSize: 11, lineStyle: { width: 3, color: GK.blue }, itemStyle: { color: GK.blue, borderColor: GK.navy, borderWidth: 2 }, data: S.box.map((b) => b.stl) },
        { type: "scatter", data: [], silent: true, markLine: { silent: true, symbol: "none", lineStyle: { color: "#fff", width: 2, type: "dashed" }, label: { show: false }, data: [{ yAxis: 1 }] } }
      ]
    });
    const hi = S.box.reduce((a, b) => (b.stl > a.stl ? b : a)), lo = S.box.reduce((a, b) => (b.stl < a.stl ? b : a));
    const sig = S.kw_p < 0.05;
    setText("season-headline", sig ? `Breach reports peak in ${MN[hi.m - 1]} and dip in ${MN[lo.m - 1]}` : "No reliable seasonal pattern in breach reports");
    setText("season-n", `n = ${fmt(S.months)} months (${S.from} to ${S.to}). Strongest month: ${MN[hi.m - 1]} at ${hi.stl.toFixed(2)}× trend; weakest: ${MN[lo.m - 1]} at ${lo.stl.toFixed(2)}×. Month effects are ${sig ? "statistically significant" : "not statistically significant"} (Kruskal–Wallis H = ${S.kw_H.toFixed(1)}, 11 df, p = ${S.kw_p.toFixed(2)}). Seasonal share of variation: ${pct(S.strength)}. Data as of ${meta.asOfLabel}.`);
    $("season-method").innerHTML = methodHtml([
      `We counted breach submissions per month from January 2010 to September 2026 (${fmt(S.months)} months). October 2026 is left out because the portal posts reports with a delay, so the month is incomplete.`,
      "A robust STL decomposition (seasonal and trend decomposition using LOESS, period 12) was fitted to the log of the monthly counts. The blue diamonds are the seasonal part, converted back to a multiplier on the trend.",
      "Each box shows, for one calendar month, the ratio of that month’s count to the STL trend across years: the middle line is the median year, the box is the middle half, the whiskers reach 1.5 times the box width, and dots are outlier years. A Kruskal–Wallis test checks whether any month differs.",
      "These are dates reports were submitted, which can come well after the incident (the HIPAA Breach Notification Rule allows up to 60 days from discovery to notify HHS for breaches of 500 or more), so they are not dates the breaches happened."
    ]);
    renderNotes(d.caveats, meta.sources.filter((s) => s.id === "hhs"));
  } catch (err) { showError(err); }
})();
