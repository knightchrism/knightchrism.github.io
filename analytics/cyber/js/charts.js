/* ECharts helpers. Brand: navy #0b1f3a, gold #c9a227. Minimum axis text is 13px. */
const GK = {
  gold: "#c9a227", blue: "#6ab0ee", text: "#f2f6fc", soft: "#cbd6e8", muted: "#a9b9d1",
  grid: "rgba(255,255,255,.12)", axis: "rgba(255,255,255,.4)", navy: "#0b1f3a", steel: "#8fa4c4", rose: "#e8836b", green: "#6fcf97",
  fs: 14
};
const FONT = "Inter, system-ui, sans-serif";
const echartsBag = {};
function echart(id) {
  const el = $(id);
  if (!el || !window.echarts) return null;
  if (echartsBag[id]) echartsBag[id].dispose();
  echartsBag[id] = echarts.init(el, null, { renderer: "canvas" });
  if (!window.__gkResizeBound) {
    window.__gkResizeBound = true;
    window.addEventListener("resize", () => Object.values(echartsBag).forEach((c) => c.resize()));
  }
  return echartsBag[id];
}
const TOOLTIP = {
  backgroundColor: GK.navy, borderColor: GK.gold, borderWidth: 1,
  textStyle: { color: "#fff", fontFamily: FONT, fontSize: 14 }, confine: true
};
function axisText(extra) { return Object.assign({ color: GK.soft, fontFamily: FONT, fontSize: GK.fs }, extra || {}); }
function axisName(extra) { return Object.assign({ color: GK.soft, fontFamily: FONT, fontSize: GK.fs, fontWeight: 600 }, extra || {}); }
/* Shaded confidence band as two stacked lines (transparent base + coloured band). */
function bandSeries(key, lo, hi, color, opacity) {
  return [
    { name: key + "-lo", type: "line", data: lo, stack: key, symbol: "none", silent: true, lineStyle: { opacity: 0 },
      areaStyle: { color: "rgba(0,0,0,0)" }, tooltip: { show: false }, z: 1 },
    { name: key + "-band", type: "line", data: hi.map((h, i) => (h == null || lo[i] == null ? null : h - lo[i])), stack: key, symbol: "none", silent: true,
      lineStyle: { opacity: 0 }, areaStyle: { color, opacity: opacity == null ? 0.2 : opacity }, tooltip: { show: false }, z: 1 }
  ];
}
function legendTop(items) {
  return { top: 0, data: items, textStyle: axisText({ color: "#fff" }), itemWidth: 22, itemHeight: 5, icon: "roundRect", itemGap: 18 };
}
/* Odds-ratio forest plot. rows: [{label, or, lo, hi, sig}] in display order (top to bottom). */
function forestChart(id, rows, { xName, min = 0.05, max = 100, rowH = 40 } = {}) {
  const el = $(id), chart = echart(id);
  if (!chart) return;
  const data = rows.slice().reverse();               // first row at the top
  const labels = data.map((r) => r.label);
  const narrow = el.clientWidth < 520;
  el.style.height = Math.max(260, data.length * rowH + 120) + "px";
  chart.resize();
  const clamp = (v) => Math.min(max, Math.max(min, v));
  chart.setOption({
    animationDuration: 400,
    tooltip: Object.assign({}, TOOLTIP, {
      trigger: "item",
      formatter(p) {
        const r = data[p.dataIndex]; if (!r) return "";
        const verdict = !r.sig ? "no clear difference" : (r.or > 1 ? "more likely to be listed" : "less likely to be listed");
        return `<b>${escapeHtml(r.label)}</b><br>${verdict}<br>odds ratio ${r.or.toFixed(2)} (95% range ${r.lo.toFixed(2)}–${r.hi.toFixed(2)})<br>n = ${fmt(r.n)} CVEs, ${fmt(r.k)} listed`;
      }
    }),
    grid: { top: 38, left: 8, right: narrow ? 18 : 40, bottom: 66, containLabel: true },
    xAxis: {
      type: "log", min, max, name: xName, nameLocation: "middle", nameGap: 42, nameTextStyle: axisName(),
      axisLine: { lineStyle: { color: GK.axis } },
      axisLabel: axisText({ formatter: (v) => v + "×", showMinLabel: false, showMaxLabel: false }),
      splitLine: { lineStyle: { color: GK.grid } }, minorSplitLine: { show: false }
    },
    yAxis: { type: "category", data: labels, axisTick: { show: false }, axisLine: { show: false },
             axisLabel: axisText({ color: "#fff", width: narrow ? 130 : 250, overflow: "break", interval: 0 }) },
    series: [
      {
        type: "custom", z: 10,
        renderItem(params, api) {
          const i = api.value(0), y = api.coord([1, i])[1];
          const xOr = api.coord([clamp(api.value(1)), i])[0];
          const xLo = api.coord([clamp(api.value(2)), i])[0], xHi = api.coord([clamp(api.value(3)), i])[0];
          const sig = api.value(4) === 1, color = sig ? GK.gold : GK.steel;
          return { type: "group", children: [
            { type: "line", shape: { x1: xLo, y1: y, x2: xHi, y2: y }, style: { stroke: color, lineWidth: 3 } },
            { type: "circle", shape: { cx: xOr, cy: y, r: 7 }, style: { fill: sig ? color : GK.navy, stroke: color, lineWidth: 3 } }
          ] };
        },
        encode: { x: [1, 2, 3], y: 0 },
        data: data.map((r, i) => [i, r.or, r.lo, r.hi, r.sig ? 1 : 0])
      },
      { type: "scatter", data: [], silent: true,
        markLine: { silent: true, symbol: "none", lineStyle: { color: "#fff", width: 2, type: "dashed" },
          label: { show: true, formatter: "no effect", position: "end", color: "#fff", fontFamily: FONT, fontSize: GK.fs, fontWeight: 700, distance: 6 },
          data: [{ xAxis: 1 }] } }
    ]
  });
}
