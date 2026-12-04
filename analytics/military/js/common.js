(() => {
  if (!document.querySelector('.devnote')) {
    const note = document.createElement('div');
    note.className = 'devnote';
    note.setAttribute('role', 'status');
    note.textContent = 'New tools and demos added regularly.';
    const skip = document.querySelector('a.skip');
    const header = document.querySelector('header.nav, .nav');
    if (skip && skip.parentNode) skip.after(note);
    else if (header && header.parentNode) header.parentNode.insertBefore(note, header);
    else if (document.body) document.body.insertBefore(note, document.body.firstChild);
  }
})();
/* Shared helpers for the military dashboards. */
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

function pct(x, digits) {
  if (x == null || Number.isNaN(x)) return "—";
  return (100 * x).toFixed(digits == null ? 0 : digits) + "%";
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/* Make sure the self-hosted fonts are ready before canvas charts measure text. */
function fontsReady() {
  if (!document.fonts || !document.fonts.load) return Promise.resolve();
  return Promise.all([
    document.fonts.load("400 14px Inter"),
    document.fonts.load("600 14px Inter"),
    document.fonts.load("700 14px Inter")
  ]).catch(() => {});
}

function renderHeader(current) {
  const links = [
    ["index.html", "All dashboards", "index"],
    ["overview.html", "Overview", "overview"],
    ["terrain.html", "Terrain", "terrain"],
    ["weather.html", "Weather", "weather"],
    ["takur-ghar.html", "Takur Ghar", "takur"],
    ["/solutions/data-analytics.html#military", "Data Analytics", "analytics"]
  ];
  const nav = document.querySelector(".nav nav");
  if (nav) {
    nav.innerHTML = links.map(([href, label, id]) =>
      `<a href="${href}"${id === current ? ' aria-current="page"' : ""}>${label}</a>`).join("");
  }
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

/* Basemap + controls + Home button, shared by every map. */
function makeMap(containerId, meta, { center, zoom, compass = false, extraAttrib = "" } = {}) {
  const style = (meta.basemap && meta.basemap.style) || "https://tiles.openfreemap.org/styles/dark";
  const attrib = ((meta.basemap && meta.basemap.attribution) || "© OpenFreeMap © OpenStreetMap contributors") + extraAttrib;
  const map = new maplibregl.Map({ container: containerId, style, center, zoom, attributionControl: false });
  map.addControl(new maplibregl.NavigationControl({ showCompass: compass }), "top-right");
  map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: attrib }), "bottom-right");
  addMapHomeButton(containerId);
  map.on("load", () => {   // start with the compact attribution collapsed
    const a = document.querySelector("#" + containerId + " .maplibregl-ctrl-attrib");
    if (a) { a.classList.remove("maplibregl-compact-show"); a.removeAttribute("open"); }
  });
  (window.gkMaps = window.gkMaps || {})[containerId] = map;   // lets tooling reach the map
  return map;
}

/* Short footer line: attribution stays visible. */
function renderFooter(meta, sources) {
  const el = $("site-footer");
  if (!el || !meta) return;
  const basemap = (meta.basemap && meta.basemap.attribution) || "© OpenFreeMap © OpenStreetMap contributors";
  el.innerHTML = `
    <div class="wrap">
      <nav class="foot-links" aria-label="Site">
        <a href="https://geoknightgis.com/">Home</a>
        <a href="/solutions/data-analytics.html#military">Data Analytics</a>
        <a href="index.html">All military dashboards</a>
      </nav>
      <p>Sources: ${escapeHtml(sources || "Wikidata, Copernicus DEM, ESA WorldCover, ERA5 via Open-Meteo")}. Basemap ${escapeHtml(basemap)}.</p>
      <p>Example dashboards by GeoKnight GIS · data as of ${escapeHtml(meta.exportedAtLabel || meta.dataAsOf)}. Not an official U.S. Department of Defense product.</p>
    </div>`;
}

/* Collapsed "Data notes & sources" section at the bottom of a page. */
function renderNotes(meta, caveats, extraHtml) {
  const el = $("data-notes");
  if (!el || !meta) return;
  const li = (arr) => (arr || []).map((c) => `<li>${escapeHtml(c)}</li>`).join("");
  el.innerHTML = `
    <summary>Data notes &amp; sources</summary>
    <div class="body">
      ${extraHtml || ""}
      <h3>Caveats for this analysis</h3>
      <ul>${li(caveats)}</ul>
      <h3>General caveats</h3>
      <ul>${li(meta.caveats)}</ul>
      <h3>Sources and licences</h3>
      <ul>${li(meta.attribution)}</ul>
    </div>`;
}

function setKpi(id, value, label) {
  const el = $(id);
  if (!el) return;
  const b = el.querySelector("b");
  if (b) b.textContent = value;
  if (label != null) { const s = el.querySelector("span"); if (s) s.textContent = label; }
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

/* Plain-language setters */
function setText(id, text) { const el = $(id); if (el) el.textContent = text; }
