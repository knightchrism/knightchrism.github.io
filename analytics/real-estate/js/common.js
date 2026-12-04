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
/* Shared helpers for the real estate analytics pages. */
const $ = (id) => document.getElementById(id);
async function fetchJSON(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error("Could not load " + path + " (" + res.status + ")");
  return res.json();
}
function fmt(n, d) {
  if (n == null || Number.isNaN(n)) return "—";
  return Number(n).toLocaleString("en-US", d == null ? {} : { minimumFractionDigits: d, maximumFractionDigits: d });
}
function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function fontsReady() {
  if (!document.fonts || !document.fonts.load) return Promise.resolve();
  return Promise.all([document.fonts.load("400 14px Inter"), document.fonts.load("600 14px Inter"), document.fonts.load("700 14px Inter")]).catch(() => {});
}
function renderHeader(current) {
  const links = [
    ["index.html", "All dashboards", "index"],
    ["prices.html", "Home prices", "prices"],
    ["permits.html", "Building", "permits"],
    ["tax-roll.html", "Property values", "taxroll"],
    ["/solutions/data-analytics.html#real-estate", "Data Analytics", "analytics"]
  ];
  const nav = document.querySelector(".nav nav");
  if (nav) nav.innerHTML = links.map(([href, label, id]) => `<a href="${href}"${id === current ? ' aria-current="page"' : ""}>${label}</a>`).join("");
}
function renderFooter(meta) {
  const el = $("site-footer");
  if (!el || !meta) return;
  el.innerHTML = `
    <div class="wrap">
      <nav class="foot-links" aria-label="Site">
        <a href="https://geoknightgis.com/">Home</a>
        <a href="/solutions/data-analytics.html#real-estate">Data Analytics</a>
        <a href="index.html">All real estate dashboards</a>
        <a href="/request.html?plan=Real%20Estate%20%26%20Property">Start a project</a>
      </nav>
      <p>Sources: ${escapeHtml(meta.sourcesShort)}.</p>
      <p>Example analytics by GeoKnight GIS · data as of ${escapeHtml(meta.asOfLabel)}. Not an official FHFA, Census Bureau or Florida Department of Revenue product. Questions: <a href="mailto:info@geoknightgis.com">info@geoknightgis.com</a></p>
    </div>`;
}
function renderNotes(caveats, sources) {
  const el = $("data-notes");
  if (!el) return;
  const li = (arr) => (arr || []).map((c) => `<li>${escapeHtml(c)}</li>`).join("");
  const src = (sources || []).map((s) =>
    `<li><b>${escapeHtml(s.name)}</b>. ${escapeHtml(s.what)} <a href="${escapeHtml(s.url)}" rel="noopener">${escapeHtml(s.url)}</a>. ${escapeHtml(s.terms)} Retrieved ${escapeHtml(s.retrieved)}.</li>`).join("");
  el.innerHTML = `<summary>Data notes &amp; sources</summary><div class="body"><h3>Caveats</h3><ul>${li(caveats)}</ul><h3>Sources and terms</h3><ul>${src}</ul></div>`;
}
function renderFindings(list) {
  const el = $("findings");
  if (el) el.innerHTML = list.map((f) => `<li>${escapeHtml(f)}</li>`).join("");
}
function setKpi(id, value, label) {
  const el = $(id); if (!el) return;
  const b = el.querySelector("b"); if (b) b.textContent = value;
  if (label != null) { const s = el.querySelector("span"); if (s) s.textContent = label; }
}
function setText(id, text) { const el = $(id); if (el) el.textContent = text; }
function setMethod(id, parts) {
  const el = $(id); if (!el) return;
  el.innerHTML = parts.map((p) => Array.isArray(p) ? "<ul>" + p.map((x) => `<li>${escapeHtml(x)}</li>`).join("") + "</ul>" : `<p>${escapeHtml(p)}</p>`).join("");
}
function showError(err) {
  const box = $("page-error");
  if (box) { box.hidden = false; box.textContent = "Could not load the data files. " + err.message; } else console.error(err);
}
function seg(ids, onPick) {
  ids.forEach((id) => {
    const b = $(id); if (!b) return;
    b.addEventListener("click", () => { ids.forEach((o) => $(o) && $(o).setAttribute("aria-pressed", String(o === id))); onPick(id); });
  });
}
const isNarrow = () => window.innerWidth < 640;
