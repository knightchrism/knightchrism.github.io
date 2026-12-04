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
  const n = window.innerWidth < 640;
  return { top: 0, data: items, textStyle: axisText({ color: "#fff", fontSize: n ? 13 : GK.fs }), itemWidth: n ? 16 : 22, itemHeight: 5, icon: "roundRect", itemGap: n ? 10 : 18 };
}
/* Extra top room when the legend wraps on phones. */
const legendRoom = (desktop, phone) => (window.innerWidth < 640 ? phone : desktop);
/* Quarter-label axis: show the year at Q1 of every Nth year. */
function quarterAxis(labels, every) {
  return { type: "category", data: labels, boundaryGap: false, axisLine: { lineStyle: { color: GK.axis } }, axisTick: { show: false },
    axisLabel: axisText({ interval: (i, v) => /^Q1 /.test(v) && (+v.slice(3)) % every === 0, formatter: (v) => v.slice(3) }) };
}
function valueAxis(name, extra) {
  return Object.assign({ type: "value", name, nameTextStyle: axisName(), nameGap: 14, axisLine: { show: false, onZero: false },
    axisLabel: axisText(), splitLine: { lineStyle: { color: GK.grid } } }, extra || {});
}
/* Simple linear fit for drawing a regression line from slope/intercept. */
function fitLine(slope, icpt, x0, x1) { return [[x0, icpt + slope * x0], [x1, icpt + slope * x1]]; }
/* Diverging navy-blue → navy → gold ramp for z-scores. */
const Z_RAMP = ["#8cc4f5", "#3a74b0", "#1a3a66", "#c9a227"];
/* Shaded band on a value x-axis, drawn as one polygon. */
function polyBand(xs, lo, hi, color, opacity) {
  const pts = xs.map((x, i) => [x, hi[i]]).concat(xs.map((x, i) => [x, lo[i]]).reverse());
  return { type: "custom", silent: true, z: 1, tooltip: { show: false }, data: [[0]],
    renderItem: (params, api) => ({ type: "polygon", shape: { points: pts.map((p) => api.coord(p)) }, style: { fill: color, opacity: opacity == null ? 0.2 : opacity } }) };
}
/* Year category axis. */
function yearAxis(years, every, gap) {
  return { type: "category", data: years.map(String), boundaryGap: gap !== false, axisLine: { lineStyle: { color: GK.axis } }, axisTick: { show: false },
    axisLabel: axisText({ interval: (i, v) => (+v) % every === 0 }) };
}
/* Log-10 value axis with plain-number labels. */
function logAxis(name, extra) {
  return valueAxis(name, Object.assign({ type: "log", logBase: 10, axisLabel: axisText({ formatter: (v) => compact(v) }) }, extra || {}));
}
const compact = (v) => (v >= 1e6 ? fmt(v / 1e6, v % 1e6 ? 1 : 0) + "M" : v >= 1e3 ? fmt(v / 1e3, v % 1e3 ? 1 : 0) + "k" : v >= 1 ? fmt(v) : String(+v.toPrecision(2)));
