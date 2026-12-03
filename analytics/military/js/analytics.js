/* ECharts helpers. Brand: navy #0b1f3a, gold #c9a227. Minimum axis text is 13px. */
const GK = {
  gold: "#c9a227", blue: "#6ab0ee", text: "#f2f6fc", soft: "#cbd6e8", muted: "#a9b9d1",
  grid: "rgba(255,255,255,.12)", axis: "rgba(255,255,255,.4)", navy: "#0b1f3a",
  fs: Math.max(13, Number(window.GK_FS) || 14)   // chart font size (px)
};
const FONT = "Inter, system-ui, sans-serif";

const echartsBag = {};
function echart(id) {
  const el = $(id);
  if (!el || !window.echarts) return null;
  if (echartsBag[id]) echartsBag[id].dispose();
  echartsBag[id] = echarts.init(el, null, { renderer: "canvas" });
  const chart = echartsBag[id];
  if (!window.__gkResizeBound) {
    window.__gkResizeBound = true;
    window.addEventListener("resize", () => Object.values(echartsBag).forEach((c) => c.resize()));
  }
  return chart;
}

const TOOLTIP = {
  backgroundColor: GK.navy, borderColor: GK.gold, borderWidth: 1,
  textStyle: { color: "#fff", fontFamily: FONT, fontSize: 14 }, confine: true
};
function axisText(extra) { return Object.assign({ color: GK.soft, fontFamily: FONT, fontSize: GK.fs }, extra || {}); }

/* ---------- Urban share by decade ---------- */
function urbanTrendChart(id, series, mode) {
  const chart = echart(id);
  if (!chart) return;
  const decades = series.all.map((d) => d.decade + "s");
  const last = decades.indexOf("2010s") >= 0 ? decades.indexOf("2010s") : decades.length - 1;
  function bandPair(rows, color, key) {
    return [
      { name: key + "-lo", type: "line", data: rows.map((d) => d.ciLow), stack: key, symbol: "none", silent: true,
        lineStyle: { opacity: 0 }, areaStyle: { color: "rgba(0,0,0,0)" }, tooltip: { show: false } },
      { name: key + "-band", type: "line", data: rows.map((d) => d.ciHigh - d.ciLow), stack: key, symbol: "none", silent: true,
        lineStyle: { opacity: 0 }, areaStyle: { color, opacity: 0.2 }, tooltip: { show: false } }
    ];
  }
  function line(name, rows, color, labelPos) {
    return {
      name, type: "line", z: 5, symbol: "circle", symbolSize: 9,
      lineStyle: { width: 3.5, color }, itemStyle: { color, borderColor: GK.navy, borderWidth: 2 },
      data: rows.map((d, i) => ({
        value: d.share,
        label: { show: i === 0 || i === last, position: labelPos, offset: i === 0 ? [GK.fs * 1.4, 0] : [0, 0], color: "#fff", fontFamily: FONT, fontSize: GK.fs + 2, fontWeight: 700,
                 formatter: () => pct(d.share) }
      }))
    };
  }
  const rowsFor = mode === "split"
    ? [["Located precisely", series.precise, GK.gold, "top"], ["Located only to a town or country", series.coarse, GK.blue, "bottom"]]
    : [["All events", series.all, GK.gold, "top"]];
  const bands = [];
  rowsFor.forEach(([n, rows, c], i) => bands.push(...bandPair(rows, c, "b" + i)));
  const lines = rowsFor.map(([n, rows, c, pos]) => line(n, rows, c, pos));
  chart.setOption({
    animationDuration: 500,
    tooltip: Object.assign({}, TOOLTIP, {
      trigger: "axis",
      formatter(params) {
        const i = params[0].dataIndex;
        const out = ["<b>" + decades[i] + "</b>"];
        rowsFor.forEach(([n, rows]) => {
          const r = rows[i];
          out.push(`${n}: <b>${pct(r.share)}</b> of ${fmt(r.n)} events (range ${pct(r.ciLow)}–${pct(r.ciHigh)})`);
        });
        return out.join("<br>");
      }
    }),
    legend: mode === "split"
      ? { top: 0, data: rowsFor.map((r) => r[0]), textStyle: axisText({ color: "#fff" }), itemWidth: 22, itemHeight: 5, icon: "roundRect" }
      : { show: false },
    grid: { top: mode === "split" ? 56 : 40, left: 8, right: 44, bottom: 20, containLabel: true },
    xAxis: { type: "category", data: decades, boundaryGap: false, axisLine: { lineStyle: { color: GK.axis } }, axisTick: { show: false }, axisLabel: axisText({ margin: 14 }) },
    yAxis: {
      type: "value", min: 0, max: 0.6, interval: 0.1,
      axisLabel: axisText({ formatter: (v) => Math.round(100 * v) + "%" }),
      splitLine: { lineStyle: { color: GK.grid } }
    },
    series: [...bands, ...lines]
  });
}

/* ---------- Forest plot (odds ratios) ---------- */
function forestChart(id, rows, { labelFn, xName, min = 0.05, max = 30, rowH = 40 } = {}) {
  const el = $(id);
  const chart = echart(id);
  if (!chart) return;
  const data = rows.filter((r) => r.term !== "const" && r.or != null && r.ciLow != null && r.ciHigh != null);
  data.sort((a, b) => a.or - b.or);                       // largest effect at the top
  const labels = data.map((r) => labelFn(r));
  const clear = (r) => r.ciLow > 1 || r.ciHigh < 1;
  const narrow = el.clientWidth < 520;
  el.style.height = Math.max(260, data.length * rowH + 110) + "px";
  chart.resize();
  const clamp = (v) => Math.min(max, Math.max(min, v));
  chart.setOption({
    animationDuration: 400,
    tooltip: Object.assign({}, TOOLTIP, {
      trigger: "item",
      formatter(p) {
        const r = data[p.dataIndex];
        if (!r) return "";
        const verdict = !clear(r) ? "no clear difference" : (r.or > 1 ? "more likely" : "less likely");
        return `<b>${labels[p.dataIndex]}</b><br>${verdict}<br>odds ratio ${r.or.toFixed(2)} (95% range ${r.ciLow.toFixed(2)}–${r.ciHigh.toFixed(2)})`;
      }
    }),
    grid: { top: 38, left: 8, right: narrow ? 18 : 36, bottom: 62, containLabel: true },
    xAxis: {
      type: "log", min, max, name: xName, nameLocation: "middle", nameGap: 40,
      nameTextStyle: { color: GK.soft, fontFamily: FONT, fontSize: GK.fs, fontWeight: 600 },
      axisLine: { lineStyle: { color: GK.axis } },
      axisLabel: axisText({ formatter: (v) => (v >= 1 ? v : v) + "×" , showMinLabel: false, showMaxLabel: false }),
      splitLine: { lineStyle: { color: GK.grid } },
      minorSplitLine: { show: false }
    },
    yAxis: {
      type: "category", data: labels, axisTick: { show: false }, axisLine: { show: false },
      axisLabel: axisText({ color: "#fff", width: narrow ? 130 : 230, overflow: "break", interval: 0 })
    },
    series: [
      {
        type: "custom", z: 10, silent: false,
        renderItem(params, api) {
          const i = api.value(0);
          const y = api.coord([1, i])[1];
          const xOr = api.coord([clamp(api.value(1)), i])[0];
          const xLo = api.coord([clamp(api.value(2)), i])[0];
          const xHi = api.coord([clamp(api.value(3)), i])[0];
          const sig = api.value(4) === 1;
          const color = sig ? GK.gold : "#8fa4c4";
          return { type: "group", children: [
            { type: "line", shape: { x1: xLo, y1: y, x2: xHi, y2: y }, style: { stroke: color, lineWidth: 3 } },
            { type: "circle", shape: { cx: xOr, cy: y, r: 7 }, style: { fill: sig ? color : GK.navy, stroke: color, lineWidth: 3 } }
          ] };
        },
        encode: { x: [1, 2, 3], y: 0 },
        data: data.map((r, i) => [i, r.or, r.ciLow, r.ciHigh, clear(r) ? 1 : 0])
      },
      {
        type: "scatter", data: [], silent: true,
        markLine: {
          silent: true, symbol: "none",
          lineStyle: { color: "#fff", width: 2, type: "dashed" },
          label: { show: true, formatter: "no effect", position: "end", color: "#fff", fontFamily: FONT, fontSize: GK.fs, fontWeight: 700, distance: 6 },
          data: [{ xAxis: 1 }]
        }
      }
    ]
  });
}

/* ---------- Five-band bar chart for z-scores ---------- */
function zBandsChart(id, values, names, { color = GK.gold } = {}) {
  const chart = echart(id);
  if (!chart || !values.length) return null;
  const edges = [-Infinity, -2, -1, 1, 2, Infinity];
  const counts = [0, 0, 0, 0, 0];
  values.forEach((v) => { for (let i = 0; i < 5; i++) if (v >= edges[i] && v < edges[i + 1]) { counts[i]++; break; } });
  const total = values.length;
  const colors = [GK.blue, "#8fa4c4", color, "#8fa4c4", GK.blue];
  chart.setOption({
    animationDuration: 500,
    tooltip: Object.assign({}, TOOLTIP, {
      trigger: "axis", axisPointer: { type: "none" },
      formatter: (p) => `<b>${names[p[0].dataIndex].replace(/\n/g, " ")}</b><br>${counts[p[0].dataIndex]} of ${total} events (${pct(counts[p[0].dataIndex] / total)})`
    }),
    grid: { top: 40, left: 8, right: 12, bottom: 20, containLabel: true },
    xAxis: { type: "category", data: names, axisTick: { show: false }, axisLine: { lineStyle: { color: GK.axis } },
             axisLabel: axisText({ interval: 0, margin: 12, lineHeight: GK.fs + 4 }) },
    yAxis: { type: "value", axisLabel: { show: false }, axisLine: { show: false }, axisTick: { show: false }, splitLine: { show: false }, max: (v) => v.max * 1.12 },
    series: [{
      type: "bar", barMaxWidth: 72,
      data: counts.map((c, i) => ({ value: c, itemStyle: { color: colors[i], borderRadius: [6, 6, 0, 0] } })),
      label: { show: true, position: "top", color: "#fff", fontFamily: FONT, fontSize: GK.fs, fontWeight: 700, formatter: (p) => pct(p.value / total) }
    }]
  });
  return { counts, total };
}

/* ---------- Elevation profile ---------- */
function losProfileChart(id, points) {
  const chart = echart(id);
  if (!chart) return;
  chart.setOption({
    animationDuration: 500,
    tooltip: Object.assign({}, TOOLTIP, { trigger: "axis", valueFormatter: (v) => (v == null ? "—" : Number(v).toFixed(0) + " m") }),
    legend: { top: 0, textStyle: axisText({ color: "#fff" }), itemWidth: 24, itemHeight: 5, icon: "roundRect" },
    grid: { top: 44, left: 8, right: 24, bottom: 52, containLabel: true },
    xAxis: { type: "value", name: "Distance from the peak (m)", nameLocation: "middle", nameGap: 34,
             nameTextStyle: { color: GK.soft, fontFamily: FONT, fontSize: GK.fs, fontWeight: 600 },
             axisLine: { lineStyle: { color: GK.axis } }, axisLabel: axisText(), splitLine: { show: false } },
    yAxis: { type: "value", scale: true,
             axisLabel: axisText({ formatter: (v) => fmt(v) + " m" }), splitLine: { lineStyle: { color: GK.grid } } },
    series: [
      { name: "Ground", type: "line", showSymbol: false, data: points.map((p) => [p.dist_m, p.elev_m]), lineStyle: { color: GK.gold, width: 3 }, itemStyle: { color: GK.gold }, areaStyle: { color: "rgba(201,162,39,.2)" } },
      { name: "Straight line of sight", type: "line", showSymbol: false, data: points.map((p) => [p.dist_m, p.los_m]), lineStyle: { color: "#fff", width: 2.5, type: "dashed" }, itemStyle: { color: "#fff" } }
    ]
  });
}
