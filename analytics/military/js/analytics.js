/* ECharts helpers for the advanced analytics pages. Brand: navy #0b1f3a, gold #c9a227. */
const ECHARTS_THEME = {
  color: ["#c9a227", "#4aa3e8", "#d62728", "#5dce6a", "#c08ae0", "#ff7f0e"],
  backgroundColor: "transparent",
  textStyle: { color: "#dbe4f3", fontFamily: "Inter, system-ui, sans-serif" },
  title: { textStyle: { color: "#fff", fontFamily: "Space Grotesk, Inter, sans-serif", fontWeight: 700 } },
  legend: { textStyle: { color: "#dbe4f3" } },
  tooltip: {
    backgroundColor: "#0b1f3a",
    borderColor: "rgba(201,162,39,.45)",
    textStyle: { color: "#e8eef8" }
  },
  categoryAxis: {
    axisLine: { lineStyle: { color: "rgba(255,255,255,.2)" } },
    axisLabel: { color: "#aab8cc" },
    splitLine: { lineStyle: { color: "rgba(255,255,255,.06)" } }
  },
  valueAxis: {
    axisLine: { lineStyle: { color: "rgba(255,255,255,.2)" } },
    axisLabel: { color: "#aab8cc" },
    splitLine: { lineStyle: { color: "rgba(255,255,255,.06)" } }
  }
};

const echartsBag = {};
function echart(id) {
  const el = $(id);
  if (!el || !window.echarts) return null;
  if (echartsBag[id]) echartsBag[id].dispose();
  echartsBag[id] = echarts.init(el, null, { renderer: "canvas" });
  return echartsBag[id];
}

function pct(x, digits) {
  if (x == null || Number.isNaN(x)) return "—";
  return (100 * x).toFixed(digits == null ? 1 : digits) + "%";
}

function urbanTrendChart(id, series) {
  const chart = echart(id);
  if (!chart) return;
  const decades = series.all.map((d) => d.decade + "s");
  function line(name, rows, color) {
    return {
      name,
      type: "line",
      data: rows.map((d) => d.share),
      smooth: false,
      symbol: "circle",
      symbolSize: 8,
      lineStyle: { width: 2.5, color },
      itemStyle: { color },
    };
  }
  function band(name, rows, color) {
    return {
      name: name + " 95% band",
      type: "line",
      data: rows.map((d) => [d.ciLow, d.ciHigh]),
      symbol: "none",
      lineStyle: { opacity: 0 },
      tooltip: { show: false },
      areaStyle: { color, opacity: 0.16 },
      // custom: use two lines
    };
  }
  // ECharts does not take [low,high] on a line natively; use stacked area.
  function bandPair(rows, color, name) {
    return [
      {
        name: name + " CI floor",
        type: "line",
        data: rows.map((d) => d.ciLow),
        lineStyle: { opacity: 0 },
        stack: name + "band",
        symbol: "none",
        tooltip: { show: false },
        areaStyle: { color: "rgba(0,0,0,0)" }
      },
      {
        name: name + " 95% CI",
        type: "line",
        data: rows.map((d) => d.ciHigh - d.ciLow),
        lineStyle: { opacity: 0 },
        stack: name + "band",
        symbol: "none",
        tooltip: { show: false },
        areaStyle: { color, opacity: 0.22 }
      }
    ];
  }
  const colors = { all: "#c9a227", precise: "#4aa3e8", coarse: "#d6d04a" };
  const seriesOpt = [
    ...bandPair(series.all, "rgba(201,162,39,1)", "All"),
    ...bandPair(series.precise, "rgba(74,163,232,1)", "Precise"),
    ...bandPair(series.coarse, "rgba(214,208,74,1)", "Coarse"),
    line("All points", series.all, colors.all),
    line("Precise (battlefield / exact)", series.precise, colors.precise),
    line("Coarse (locality / country)", series.coarse, colors.coarse)
  ];
  chart.setOption({
    color: Object.values(colors),
    tooltip: {
      trigger: "axis",
      formatter(params) {
        const i = params[0].dataIndex;
        const bits = ["<b>" + decades[i] + "</b>"];
        for (const [label, rows] of [["All", series.all], ["Precise", series.precise], ["Coarse", series.coarse]]) {
          const r = rows[i];
          if (!r) continue;
          bits.push(`${label}: ${pct(r.share)} (95% CI ${pct(r.ciLow)}–${pct(r.ciHigh)}, n=${fmt(r.n)})`);
        }
        return bits.join("<br>");
      }
    },
    legend: { top: 0, data: ["All points", "Precise (battlefield / exact)", "Coarse (locality / country)"] },
    grid: { top: 40, left: 50, right: 16, bottom: 36 },
    xAxis: { type: "category", data: decades, axisLabel: { color: "#aab8cc" } },
    yAxis: {
      type: "value", min: 0, max: 0.7,
      axisLabel: { color: "#aab8cc", formatter: (v) => Math.round(100 * v) + "%" },
      splitLine: { lineStyle: { color: "rgba(255,255,255,.06)" } }
    },
    series: seriesOpt
  });
  window.addEventListener("resize", () => chart.resize());
}

function forestChart(id, rows, { title, filterTerm } = {}) {
  const chart = echart(id);
  if (!chart) return;
  const data = rows.filter((r) => r.term !== "const" && r.or != null && r.ciLow != null && r.ciHigh != null);
  data.sort((a, b) => a.or - b.or);
  const labels = data.map((r) => {
    const term = r.term.replace(/^type_/, "").replace(/^precision_c_/, "precision: ").replace(/^region_c_/, "region: ").replace(/^decade_c_/, "decade: ").replace(/^lc_/, "land cover: ").replace(/_z$/, " (per 1 SD)");
    return (r.outcome && !r.outcome.startsWith("event") ? r.outcome.replace(" vs battle", "") + " · " : "") + term;
  });
  chart.setOption({
    tooltip: {
      trigger: "item",
      formatter(p) {
        const r = data[p.dataIndex];
        return `${labels[p.dataIndex]}<br>OR ${r.or.toFixed(2)} (95% CI ${r.ciLow.toFixed(2)}–${r.ciHigh.toFixed(2)})<br>p = ${r.p == null ? "—" : r.p.toExponential ? r.p.toExponential(2) : r.p}`;
      }
    },
    grid: { top: 16, left: 220, right: 40, bottom: 40 },
    xAxis: {
      type: "log", name: "Odds ratio", nameLocation: "middle", nameGap: 28,
      axisLabel: { color: "#aab8cc" },
      splitLine: { lineStyle: { color: "rgba(255,255,255,.06)" } },
      min: 0.05, max: 20
    },
    yAxis: { type: "category", data: labels, axisLabel: { color: "#dbe4f3", width: 210, overflow: "truncate", fontSize: 11 } },
    series: [{
      type: "custom",
      renderItem(params, api) {
        const y = api.coord([1, api.value(0)])[1];
        const orX = api.coord([api.value(1), api.value(0)])[0];
        const loX = api.coord([api.value(2), api.value(0)])[0];
        const hiX = api.coord([api.value(3), api.value(0)])[0];
        const refX = api.coord([1, api.value(0)])[0];
        return {
          type: "group",
          children: [
            { type: "line", shape: { x1: refX, y1: params.coordSys.y, x2: refX, y2: params.coordSys.y + params.coordSys.height }, silent: true, style: { stroke: "rgba(255,255,255,.2)", lineDash: [4, 4] } },
            { type: "line", shape: { x1: loX, y1: y, x2: hiX, y2: y }, style: { stroke: "#c9a227", lineWidth: 2 } },
            { type: "circle", shape: { cx: orX, cy: y, r: 5 }, style: { fill: "#c9a227", stroke: "#0b1f3a", lineWidth: 1 } }
          ]
        };
      },
      encode: { x: [1, 2, 3], y: 0 },
      data: data.map((r, i) => [i, r.or, r.ciLow, r.ciHigh]),
      z: 10
    }]
  });
  // Draw a single reference line via graphic instead of per-item
  chart.setOption({
    graphic: []
  });
  window.addEventListener("resize", () => chart.resize());
}

function histogramChart(id, values, { title, color = "#c9a227", bins = 17, xName } = {}) {
  const chart = echart(id);
  if (!chart || !values.length) return;
  const min = Math.min(-3, ...values);
  const max = Math.max(3, ...values);
  const step = (max - min) / bins;
  const counts = Array(bins).fill(0);
  const labels = [];
  for (let i = 0; i < bins; i++) {
    const a = min + i * step;
    labels.push((a + step / 2).toFixed(1));
  }
  values.forEach((v) => {
    let i = Math.floor((v - min) / step);
    if (i < 0) i = 0;
    if (i >= bins) i = bins - 1;
    counts[i]++;
  });
  chart.setOption({
    tooltip: { trigger: "axis" },
    grid: { top: 24, left: 44, right: 12, bottom: 40 },
    xAxis: { type: "category", data: labels, name: xName || "z-score", nameGap: 24, nameLocation: "middle", axisLabel: { color: "#aab8cc" } },
    yAxis: { type: "value", name: "Events", axisLabel: { color: "#aab8cc" }, splitLine: { lineStyle: { color: "rgba(255,255,255,.06)" } } },
    series: [{ type: "bar", data: counts, itemStyle: { color, borderRadius: [3, 3, 0, 0] }, barMaxWidth: 28 }]
  });
  window.addEventListener("resize", () => chart.resize());
}

function losProfileChart(id, points, { title, targetLabel } = {}) {
  const chart = echart(id);
  if (!chart) return;
  chart.setOption({
    tooltip: { trigger: "axis", valueFormatter: (v) => (v == null ? "—" : Number(v).toFixed(0) + " m") },
    legend: { top: 0 },
    grid: { top: 36, left: 52, right: 16, bottom: 40 },
    xAxis: { type: "value", name: "Distance (m)", nameLocation: "middle", nameGap: 26, axisLabel: { color: "#aab8cc" }, splitLine: { lineStyle: { color: "rgba(255,255,255,.06)" } } },
    yAxis: { type: "value", name: "Elevation (m)", axisLabel: { color: "#aab8cc" }, splitLine: { lineStyle: { color: "rgba(255,255,255,.06)" } } },
    series: [
      { name: "Ground (GLO-30)", type: "line", showSymbol: false, data: points.map((p) => [p.dist_m, p.elev_m]), lineStyle: { color: "#c9a227", width: 2 }, areaStyle: { color: "rgba(201,162,39,.18)" } },
      { name: "Straight-line LOS", type: "line", showSymbol: false, data: points.map((p) => [p.dist_m, p.los_m]), lineStyle: { color: "#4aa3e8", width: 2, type: "dashed" } }
    ]
  });
  window.addEventListener("resize", () => chart.resize());
}
