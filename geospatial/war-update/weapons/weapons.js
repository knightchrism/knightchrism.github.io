/* Weapons & Capabilities index: search + chip filters (no dependencies). */
(function () {
  const q = document.getElementById('wq'), cards = [...document.querySelectorAll('.wcard')], cnt = document.getElementById('wcount'), none = document.getElementById('wnone');
  if (!q || !cards.length) return;
  const f = { cat: '', side: '', theater: '' };
  const p = new URLSearchParams(location.hash.slice(1));
  ['cat', 'side', 'theater'].forEach((k) => { if (p.get(k)) f[k] = p.get(k); });
  if (p.get('q')) q.value = p.get('q');
  function apply() {
    const s = q.value.trim().toLowerCase(); let n = 0;
    cards.forEach((c) => {
      const ok = (!f.cat || c.dataset.cat === f.cat) && (!f.side || c.dataset.sides.split(' ').includes(f.side)) &&
        (!f.theater || c.dataset.theaters.split(' ').includes(f.theater)) && (!s || c.dataset.search.includes(s));
      c.hidden = !ok; if (ok) n++;
    });
    cnt.textContent = n + ' shown' + (n === cards.length ? ' \u00b7 sorted by how often they appear in the reports' : ' of ' + cards.length);
    none.hidden = n > 0;
    document.querySelectorAll('.wchips').forEach((g) => g.querySelectorAll('button').forEach((b) => { const on = b.dataset.v === f[g.dataset.f]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }));
    const h = new URLSearchParams(); Object.entries(f).forEach(([k, v]) => { if (v) h.set(k, v); }); if (s) h.set('q', s);
    history.replaceState(null, '', h.toString() ? '#' + h.toString() : location.pathname);
  }
  document.querySelectorAll('.wchips').forEach((g) => g.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; f[g.dataset.f] = b.dataset.v; apply(); }));
  q.addEventListener('input', apply);
  document.getElementById('wfilters').addEventListener('submit', (e) => e.preventDefault());
  apply();
})();
