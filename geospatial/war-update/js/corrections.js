/* Renders the Daily War Update corrections log from corrections.json (same origin). */
(function () {
  'use strict';
  const box = document.getElementById('corrections-log'); if (!box) return;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safe = (u) => /^(https?:)?\/\//i.test(u) || /^\/[^/]/.test(u) || /^#/.test(u) ? u : '#';
  fetch('/geospatial/war-update/corrections.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((d) => {
    const rows = (d.entries || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    let h = '<p class="corr-note">' + esc(d.note) + '</p>';
    if (!rows.length) h += '<p class="muted">No corrections logged yet.</p>';
    else h += '<table><thead><tr><th scope="col">Date</th><th scope="col">Item</th><th scope="col">What changed</th></tr></thead><tbody>' +
      rows.map((e) => '<tr><td>' + esc(e.date) + '</td><td>' + (e.link ? '<a href="' + esc(safe(e.link)) + '">' + esc(e.item) + '</a>' : esc(e.item)) + '</td><td>' + esc(e.change) + '</td></tr>').join('') + '</tbody></table>';
    box.innerHTML = h;
  }).catch((e) => { box.innerHTML = '<p class="muted">The corrections log could not be loaded (' + esc(e.message) + ').</p>'; });
})();
