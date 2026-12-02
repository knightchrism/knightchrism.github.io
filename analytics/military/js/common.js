/* Shared shell, filters, map and charts for the milhist example dashboards. */
const TYPE_COLORS = {
  battle: "#d62728",
  operation: "#4aa3e8",
  offensive: "#ff7f0e",
  siege: "#c08ae0",
  campaign: "#5dce6a",
  raid: "#e377c2",
  ambush: "#c49a6c",
  air: "#d6d04a",
  naval: "#3ec9d6"
};
const TYPE_ORDER = ["battle","operation","offensive","siege","campaign","raid","ambush","air","naval"];
const SEASON_LABEL = { DJF: "Dec–Feb (DJF)", MAM: "Mar–May (MAM)", JJA: "Jun–Aug (JJA)", SON: "Sep–Nov (SON)" };

const $ = (id) => document.getElementById(id);

async function fetchJSON(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error("Could not load " + path + " (" + res.status + ")");
  return res.json();
}

function fmt(n) {
  if (n == null || Number.isNaN(n)) return "—";
  return Number(n).toLocaleString("en-US");
}

function typeColor(t) { return TYPE_COLORS[t] || "#7f7f7f"; }

function titleCase(s) {
  if (s == null || s === "") return "Unspecified";
  return String(s);
}

function renderNav(current) {
  const links = [
    ["https://geoknightgis.com/", "Home", "site"],
    ["/solutions/data-analytics.html", "Data Analytics", "analytics"],
    ["index.html", "Military events", "index"],
    ["overview.html", "Overview", "overview"],
    ["terrain.html", "Terrain", "terrain"],
    ["weather.html", "Weather", "weather"],
    ["takur-ghar.html", "Takur Ghar", "takur"]
  ];
  return links.map(([href, label, id]) =>
    `<a href="${href}"${id === current ? ' aria-current="page"' : ""}>${label}</a>`
  ).join("");
}

function renderHeader(current) {
  const brand = document.querySelector(".nav .brand");
  if (brand) brand.setAttribute("href", "https://geoknightgis.com/");
  const nav = document.querySelector(".nav nav");
  if (nav) nav.innerHTML = renderNav(current);
}

function addMapHomeButton(containerId) {
  const el = typeof containerId === "string" ? document.getElementById(containerId) : containerId;
  if (!el || el.querySelector(".gk-home")) return;
  const a = document.createElement("a");
  a.className = "gk-home";
  a.href = "https://geoknightgis.com/";
  a.title = "Home";
  a.setAttribute("aria-label", "Home");
  a.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="M3 11.5 12 4l9 7.5M5.5 10v10h4.5v-5.5h4V20h4.5V10" fill="none" stroke="#c9a227" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  el.appendChild(a);
}

function renderFooter(meta) {
  const el = $("site-footer");
  if (!el || !meta) return;
  const caveats = (meta.caveats || []).map((c) => `<li>${escapeHtml(c)}</li>`).join("");
  const attrib = (meta.attribution || []).map((c) => `<li>${escapeHtml(c)}</li>`).join("");
  el.innerHTML = `
    <div class="wrap">
      <nav class="foot-links" aria-label="Site">
        <a href="https://geoknightgis.com/">Home</a>
        <a href="/solutions/data-analytics.html">Data Analytics</a>
        <a href="index.html">Military events</a>
      </nav>
      <p class="meta">Data as of ${escapeHtml(meta.exportedAtLabel || meta.dataAsOf)} · commercial-safe sources only · example dashboards</p>
      <h2>Attribution</h2>
      <ul>${attrib}</ul>
      <h2>Caveats</h2>
      <ul>${caveats}</ul>
      <p class="small muted">GeoKnight GIS · basemap ${escapeHtml((meta.basemap && meta.basemap.attribution) || "© OpenFreeMap © OpenStreetMap contributors")}. These pages are not an official U.S. Department of Defense product.</p>
    </div>`;
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function applyFilters(features, { decade, type, conflict } = {}) {
  return features.filter((f) => {
    const p = f.properties || {};
    if (decade && String(p.decade) !== String(decade)) return false;
    if (type && p.type !== type) return false;
    if (conflict === "Unspecified") {
      if (p.conflictPrimary) return false;
    } else if (conflict && p.conflictPrimary !== conflict) return false;
    return true;
  });
}

function uniqueValues(features, key, { sortByCount = true, limit } = {}) {
  const c = new Map();
  for (const f of features) {
    const v = f.properties[key] || "Unspecified";
    c.set(v, (c.get(v) || 0) + 1);
  }
  let entries = [...c.entries()];
  if (sortByCount) entries.sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
  else entries.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  if (limit) entries = entries.slice(0, limit);
  return entries;
}

function fillSelect(sel, entries, allLabel) {
  const cur = sel.value;
  sel.innerHTML = "";
  const all = document.createElement("option");
  all.value = "";
  all.textContent = allLabel;
  sel.appendChild(all);
  for (const [key, n] of entries) {
    const o = document.createElement("option");
    o.value = key;
    o.textContent = `${key} (${fmt(n)})`;
    sel.appendChild(o);
  }
  if ([...sel.options].some((o) => o.value === cur)) sel.value = cur;
}

function countBy(features, key, empty = "Unspecified") {
  const c = new Map();
  for (const f of features) {
    const v = f.properties[key] ?? empty;
    const k = v == null || v === "" ? empty : v;
    c.set(k, (c.get(k) || 0) + 1);
  }
  return [...c.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
}

function chartDefaults() {
  if (window.Chart) {
    Chart.defaults.color = "#aab8cc";
    Chart.defaults.borderColor = "rgba(255,255,255,.08)";
    Chart.defaults.font.family = "Inter, system-ui, sans-serif";
    Chart.defaults.plugins.legend.labels.boxWidth = 10;
    Chart.defaults.plugins.legend.labels.color = "#dbe4f3";
    Chart.defaults.plugins.tooltip.backgroundColor = "#0b1f3a";
    Chart.defaults.plugins.tooltip.borderColor = "rgba(230,195,92,.35)";
    Chart.defaults.plugins.tooltip.borderWidth = 1;
    Chart.defaults.plugins.tooltip.titleColor = "#e6c35c";
    Chart.defaults.plugins.tooltip.bodyColor = "#e8eef8";
  }
}

const charts = {};
function upsertChart(id, config) {
  chartDefaults();
  const canvas = $(id);
  if (!canvas) return null;
  if (charts[id]) charts[id].destroy();
  charts[id] = new Chart(canvas, config);
  return charts[id];
}

function barChart(id, labels, values, { color = "#c9a227", horizontal = false } = {}) {
  const colors = Array.isArray(color) ? color : labels.map(() => color);
  return upsertChart(id, {
    type: horizontal ? "bar" : "bar",
    data: {
      labels,
      datasets: [{ data: values, backgroundColor: colors, borderWidth: 0, borderRadius: 4, maxBarThickness: 36 }]
    },
    options: {
      indexAxis: horizontal ? "y" : "x",
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { color: "rgba(255,255,255,.06)" }, ticks: { color: "#aab8cc", maxRotation: labels.length > 6 ? 40 : 0, autoSkip: labels.length > 10 } },
        y: { grid: { color: "rgba(255,255,255,.06)" }, ticks: { color: "#aab8cc", precision: 0, autoSkip: false }, beginAtZero: true }
      }
    }
  });
}

function doughnutChart(id, labels, values, colors) {
  return upsertChart(id, {
    type: "doughnut",
    data: { labels, datasets: [{ data: values, backgroundColor: colors, borderWidth: 0 }] },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "58%",
      plugins: { legend: { position: "right", labels: { boxWidth: 10 } } }
    }
  });
}

function popupHtml(p) {
  const bits = [
    `<strong>${escapeHtml(p.name || "Event")}</strong>`,
    p.type ? `<div>${escapeHtml(p.type)}${p.decade ? " · " + p.decade + "s" : ""}</div>` : "",
    (p.start || p.end) ? `<div>${escapeHtml(p.start || "?")} – ${escapeHtml(p.end || p.start || "")}</div>` : "",
    p.conflictPrimary ? `<div>${escapeHtml(p.conflictPrimary)}</div>` : "",
    p.terrain ? `<div>${escapeHtml(p.terrain)}${p.landcover ? " · " + escapeHtml(p.landcover) : ""}</div>` : "",
    p.precision ? `<div class="muted">Location: ${escapeHtml(p.precision)}</div>` : ""
  ];
  return bits.filter(Boolean).join("");
}

function initEventsMap(containerId, features, meta) {
  const style = (meta && meta.basemap && meta.basemap.style) || "https://tiles.openfreemap.org/styles/dark";
  const attrib = (meta && meta.basemap && meta.basemap.attribution) || "© OpenFreeMap © OpenStreetMap contributors";
  const map = new maplibregl.Map({
    container: containerId,
    style,
    center: [20, 20],
    zoom: 1.3,
    attributionControl: false
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: attrib }), "bottom-right");
  addMapHomeButton(containerId);

  const colorMatch = ["match", ["get", "type"]];
  for (const [k, v] of Object.entries(TYPE_COLORS)) colorMatch.push(k, v);
  colorMatch.push("#7f7f7f");

  let popup = new maplibregl.Popup({ closeButton: false, maxWidth: "240px" });

  map.on("load", () => {
    map.addSource("events", {
      type: "geojson",
      data: { type: "FeatureCollection", features },
      cluster: true,
      clusterMaxZoom: 7,
      clusterRadius: 42
    });
    map.addLayer({
      id: "clusters",
      type: "circle",
      source: "events",
      filter: ["has", "point_count"],
      paint: {
        "circle-color": "#c9a227",
        "circle-opacity": 0.85,
        "circle-radius": ["step", ["get", "point_count"], 14, 25, 18, 100, 24, 400, 30],
        "circle-stroke-width": 1,
        "circle-stroke-color": "#0b1f3a"
      }
    });
    map.addLayer({
      id: "cluster-count",
      type: "symbol",
      source: "events",
      filter: ["has", "point_count"],
      layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 11, "text-font": ["Noto Sans Regular"] },
      paint: { "text-color": "#0b1f3a" }
    });
    map.addLayer({
      id: "points",
      type: "circle",
      source: "events",
      filter: ["!", ["has", "point_count"]],
      paint: {
        "circle-color": colorMatch,
        "circle-radius": 5,
        "circle-stroke-width": 0.8,
        "circle-stroke-color": "#08172c",
        "circle-opacity": 0.92
      }
    });
  });

  map.on("click", "clusters", (e) => {
    const feats = map.queryRenderedFeatures(e.point, { layers: ["clusters"] });
    const clusterId = feats[0].properties.cluster_id;
    map.getSource("events").getClusterExpansionZoom(clusterId).then((zoom) => {
      map.easeTo({ center: feats[0].geometry.coordinates, zoom });
    });
  });
  map.on("click", "points", (e) => {
    const f = e.features[0];
    popup.setLngLat(f.geometry.coordinates).setHTML(popupHtml(f.properties)).addTo(map);
  });
  map.on("mouseenter", "points", () => { map.getCanvas().style.cursor = "pointer"; });
  map.on("mouseleave", "points", () => { map.getCanvas().style.cursor = ""; });
  map.on("mouseenter", "clusters", () => { map.getCanvas().style.cursor = "pointer"; });
  map.on("mouseleave", "clusters", () => { map.getCanvas().style.cursor = ""; });

  function setData(next) {
    const src = map.getSource("events");
    if (src) src.setData({ type: "FeatureCollection", features: next });
  }
  return { map, setData };
}

async function loadEventsAndMeta() {
  const [meta, geojson] = await Promise.all([
    fetchJSON("data/metadata.json"),
    fetchJSON("data/events.geojson")
  ]);
  return { meta, features: geojson.features || [] };
}

function setKpi(id, value, detail) {
  const el = $(id);
  if (!el) return;
  const b = el.querySelector("b");
  const small = el.querySelector("small");
  if (b) b.textContent = value;
  if (small && detail != null) small.textContent = detail;
}

function showError(err) {
  const box = $("page-error");
  if (box) {
    box.hidden = false;
    box.textContent = "Could not load the data files. Serve this folder over HTTP (not as a file:// page). " + err.message;
  } else {
    console.error(err);
  }
}
