/* GeoKnight GIS - Daily War Update: task organization (order of battle), front-wide.
   Renders layers/orbat/*.json (built by scripts/orbat/build_orbat.py) as unit trees with APP-6 / MIL-STD-2525 symbols
   (milsymbol, MIT, self-hosted under vendor/, loaded only when needed).
   Symbols use the NEUTRAL frame for both sides; fill colour is identity only (Ukraine blue, Russia red), not friend/hostile.
   Guardrails: brigade/regiment minimum echelon and nothing newer than 72 hours. The globe layer (js/orbat-map.js) shows
   each unit on a ~5 km grid cell only. Used by the sector card ("Task organization" tab), the globe and orbat/index.html. */
(function (global) {
  'use strict';
  const MS_SRC = 'vendor/milsymbol-3.0.6/milsymbol.js';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => /^https?:\/\//i.test(u || '') ? u : '#';
  const fmtDate = (d) => { const t = Date.parse(d + 'T00:00:00Z'); return isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : (d || ''); };
  const ECH = { regiment: 'Regiment', brigade: 'Brigade', division: 'Division', corps: 'Corps', army: 'Army', group: 'Group of Forces' };
  const ECH_CODE = { regiment: 'G', brigade: 'H', division: 'I', corps: 'J', army: 'K', group: 'L' };
  const FN = { mot: 'UCIM--', mech: 'UCIZ--', armor: 'UCA---', art: 'UCF---', sp_art: 'UCFHE-', rocket: 'UCFR--', airassault: 'UCIA--', naval: 'UCIN--', uav: 'UCVU--', inf: 'UCI---', combat: 'UC----' };
  const SIDE = { ru: 'Russia', ua: 'Ukraine' };
  const STATUS = { current: 'Current', likely: 'Likely', historical: 'Historical' };
  const STATUS_TIP = { current: 'last reported 30 days ago or less', likely: 'last reported 31-90 days ago', historical: 'last reported more than 90 days ago' };
  const GRADE = {
    A: 'A - geolocated footage by a named geolocator', B: 'B - both sides, or an independent source, confirm',
    C: 'C - a single official claim (including the unit\u2019s own channel)', D: 'D - a single unverified report'
  };
  const GROUP = {
    ukraine_official: ['UA official', 'Ukraine (official)'], ukraine_milblogger: ['UA milblogger', 'Ukrainian milbloggers / OSINT'],
    russia_official: ['RU official', 'Russia (official)'], russia_milblogger: ['RU milblogger', 'Russian milbloggers'],
    independent: ['Independent', 'Independent media & analysts'], western_official: ['US/NATO/EU', 'US / NATO / Europe (official)'],
    other_official: ['Other govt', 'Other governments'], israel_official: ['Israel', 'Israel (official)'], iran_official: ['Iran', 'Iran (official)'],
    houthi_official: ['Houthis', 'Houthis (Ansar Allah)'], armed_group: ['Armed group', 'Other armed groups']
  };
  const sg = (g) => '<span class="ob-sg ob-sg-' + esc(g) + '" title="Claimed by: ' + esc((GROUP[g] || [g, g])[1]) + '">' + esc((GROUP[g] || [g])[0]) + '</span>';
  const gradeTag = (g) => g ? '<span class="ob-grade ob-g' + esc(g) + '" title="' + esc(GRADE[g] || '') + '">' + esc(g) + '</span>' : '';

  let base = 'layers/orbat/', root = '';
  const cache = {};
  function configure(opts) { if (opts && opts.base) base = opts.base; if (opts && opts.root != null) root = opts.root; }
  function getJSON(fn) { if (!cache[fn]) cache[fn] = fetch(base + fn, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(fn + ' ' + r.status); return r.json(); }); return cache[fn]; }
  const index = () => getJSON('orbat_latest.json');
  const sector = (id) => index().then((ix) => { const s = ix.sectors.find((x) => x.id === id); if (!s) throw new Error('no sector ' + id); return getJSON(s.file); });

  let msReady = null;
  function loadMs() {
    if (global.ms) return Promise.resolve(global.ms);
    if (!msReady) msReady = new Promise((res, rej) => { const s = document.createElement('script'); s.src = root + MS_SRC; s.onload = () => res(global.ms); s.onerror = rej; document.head.appendChild(s); });
    return msReady;
  }
  // Identity colours (not friend/hostile): neutral frame 'N' for both sides, fill by side.
  const SIDE_FILL = { ua: '#2f6fd6', ru: '#c62f32' };
  function sidc(n, status) {   // 2525C letter SIDC; status 'A' draws a dashed frame (used for axis-level placement)
    const st = status || 'P', e = ECH_CODE[n.echelon] || '-';
    return n.type === 'sof' ? 'SNF' + st + 'G-----' + '-' + e + '---' : 'SNG' + st + (FN[n.type] || 'UC----') + '-' + e + '---';
  }
  function symOpts(n, extra) { return Object.assign({ size: 22, fillColor: SIDE_FILL[n.side] || '#888', frameColor: '#0b1f3a', iconColor: '#ffffff', fillOpacity: 1 }, extra || {}); }
  const symCache = {};
  function symbol(n) {
    const key = n.side + n.type + n.echelon;
    if (symCache[key]) return symCache[key];
    const M = global.ms; if (!M) return '';
    try { symCache[key] = new M.Symbol(sidc(n), symOpts(n)).toDataURL(); } catch (e) { symCache[key] = ''; }
    return symCache[key];
  }

  // ---- tree ----
  function visible(d, id, opt, memo) {
    const mk = id + '|' + opt.q;
    if (mk in memo) return memo[mk];
    const n = d.units[id];
    const q = opt.q;
    const self = opt.status.has(n.status) && (n.direct || n.children.length) &&
      (!q || (n.name + ' ' + (n.aliases || []).join(' ')).toLowerCase().indexOf(q) >= 0);
    let kid = false; n.children.forEach((c) => { if (visible(d, c, opt, memo)) kid = true; });
    return (memo[mk] = self || kid);
  }
  function srcList(d, n) {
    if (!n.sightings.length) return '<p class="ob-inferred">Not reported directly: shown because a subordinate unit is reported here.</p>';
    return '<details class="ob-src"><summary>' + n.sightings.length + ' report' + (n.sightings.length > 1 ? 's' : '') + ' &middot; ' + n.groups.map(sg).join('') + '</summary><ul>' +
      n.sightings.map((s) => {
        const S = d.sources[s.source] || {};
        const cp = s.claimed_parent && d.units[s.claimed_parent] ? d.units[s.claimed_parent].name : (s.claimed_parent || '');
        return '<li><span class="ob-sdate">' + esc(fmtDate(s.date)) + '</span> ' + sg(s.group) + gradeTag(s.grade) +
          '<div class="ob-note">' + esc(s.note) + '</div>' + (cp ? '<div class="kicker">Parent as reported: ' + esc(cp) + '</div>' : '') +
          '<div class="kicker"><a href="' + esc(safeUrl(S.url)) + '" target="_blank" rel="noopener noreferrer">' + esc(S.publisher || s.source) + '</a> &middot; ' + esc(S.title || '') + ' &middot; ' + esc(S.date || '') + '</div></li>';
      }).join('') + '</ul></details>';
  }
  function nodeHtml(d, id, opt, memo) {
    const n = d.units[id];
    if (!visible(d, id, opt, memo)) return '';
    const hit = opt.q && (n.name + ' ' + (n.aliases || []).join(' ')).toLowerCase().indexOf(opt.q) >= 0;
    const kopt = hit ? { status: opt.status, q: '' } : opt;
    const kids = n.children.map((c) => nodeHtml(d, c, kopt, memo)).join('');
    const sym = symbol(n);
    const echLabel = n.echelon === 'group' && n.side === 'ua' ? 'Grouping' : ECH[n.echelon];
    return '<li class="ob-node ob-ech-' + esc(n.echelon) + '"><div class="ob-row">' +
      (sym ? '<img class="ob-sym" src="' + sym + '" alt="" width="34" height="26">' : '<span class="ob-sym ob-nosym"></span>') +
      '<div class="ob-main"><div class="ob-name">' + esc(n.name) + '</div><div class="ob-meta"><span class="ob-echl">' + esc(echLabel) + '</span>' +
      '<span class="ob-status ob-' + esc(n.status) + '" title="' + esc(STATUS_TIP[n.status]) + '">' + esc(STATUS[n.status]) + '</span>' +
      '<span class="ob-last">last reported ' + esc(fmtDate(n.last_reported)) + '</span>' + gradeTag(n.grade) + '</div>' + srcList(d, n) + '</div></div>' +
      (kids ? '<ul class="ob-kids">' + kids + '</ul>' : '') + '</li>';
  }
  function treeHtml(d, side, opt) {
    const memo = {};
    const roots = (d.roots[side] || []).map((r) => nodeHtml(d, r, opt, memo)).join('');
    return roots ? '<ul class="ob-tree ob-side-' + side + '">' + roots + '</ul>' : '<p class="kicker">No ' + esc(SIDE[side]) + ' units match these filters.</p>';
  }
  function disagreeHtml(d, side) {
    const list = d.disagreements.filter((x) => !side || (d.units[x.unit] && d.units[x.unit].side === side));
    if (!list.length) return '';
    const sOf = (sid) => { for (const k in d.units) { const s = d.units[k].sightings.find((y) => y.id === sid); if (s) return [d.units[k], s]; } return null; };
    return '<h3>Where sources disagree</h3><div class="ob-dis">' + list.map((x) => '<div class="ob-disrow"><p>' + esc(x.text) + '</p><div class="ob-sbs">' +
      x.sightings.map(sOf).filter(Boolean).map(([u, s]) => { const S = d.sources[s.source] || {}; return '<div class="ob-sbsc"><b>' + esc(u.name) + '</b> ' + sg(s.group) + gradeTag(s.grade) + '<div class="ob-note">' + esc(s.note) + '</div><div class="kicker"><a href="' + esc(safeUrl(S.url)) + '" target="_blank" rel="noopener noreferrer">' + esc(S.publisher || s.source) + '</a> &middot; ' + esc(fmtDate(s.date)) + '</div></div>'; }).join('') +
      '</div></div>').join('') + '</div>';
  }
  function statusBar(prefix, status) {
    return '<fieldset class="ob-filter"><legend>Status</legend>' + Object.keys(STATUS).map((k) =>
      '<label class="ob-chk"><input type="checkbox" data-st="' + k + '"' + (status.has(k) ? ' checked' : '') + '> <span class="ob-status ob-' + k + '">' + STATUS[k] + '</span></label>').join('') + '</fieldset>';
  }
  function heldNote(d, side) {
    const h = d.held || {}; const n = side ? (h[side] || 0) : (h.ru || 0) + (h.ua || 0);
    return n ? '<p class="kicker ob-held">' + n + ' newer report' + (n > 1 ? 's are' : ' is') + ' held back until 72 hours have passed (no real-time positions).</p>' : '';
  }
  const GUARD = 'Units are listed for the whole direction. On the globe each unit is drawn at a schematic spot on its own side of the front within its direction, deeper for higher echelons; its last reported area is only generalized to ~5 km: approximate and delayed, never exact. Minimum echelon is brigade/regiment. Nothing newer than 72 hours is shown. Symbol colour shows which side a unit belongs to, not a judgment.';

  // ---- sector card tab (globe) ----
  async function decorate(card, sectorId, side) {
    const h2 = card.querySelector('h2');
    let ix; try { ix = await index(); } catch (e) { return; }
    const hits = ix.sectors.filter((s) => (s.sector_ids || []).indexOf(sectorId) >= 0);
    if (!hits.length || !card.isConnected || !h2 || !card.contains(h2) || card.querySelector('.ob-tabs')) return;
    const x = card.querySelector('.x');
    const ov = document.createElement('div'); ov.className = 'ob-pane'; ov.dataset.pane = 'ov';
    [...card.childNodes].forEach((c) => { if (c !== x) ov.appendChild(c); });
    const tabs = document.createElement('div'); tabs.className = 'ob-tabs'; tabs.setAttribute('role', 'tablist');
    tabs.innerHTML = '<button type="button" role="tab" class="ob-tab" data-tab="ov" aria-selected="true">Overview</button><button type="button" role="tab" class="ob-tab" data-tab="to" aria-selected="false">Task organization</button>';
    const to = document.createElement('div'); to.className = 'ob-pane'; to.dataset.pane = 'to'; to.hidden = true;
    card.appendChild(tabs); card.appendChild(ov); card.appendChild(to);
    const st = { side: (side || 'UA').toLowerCase(), sec: hits[0].id, status: new Set(['current', 'likely']) };
    let built = false;
    async function render() {
      to.innerHTML = '<p class="kicker">Loading task organization&hellip;</p>';
      let d; try { [d] = await Promise.all([sector(st.sec), loadMs().catch(() => null)]); } catch (e) { to.innerHTML = '<p class="kicker">Task organization failed to load.</p>'; return; }
      to.innerHTML = '<div class="kicker">Task organization &middot; ' + esc(d.name) + ' &middot; as of ' + esc(fmtDate(d.as_of)) + '</div>' +
        (hits.length > 1 ? '<label class="ob-sel">Sector <select data-k="sec">' + hits.map((h) => '<option value="' + esc(h.id) + '"' + (h.id === st.sec ? ' selected' : '') + '>' + esc(h.name) + '</option>').join('') + '</select></label>' : '') +
        '<div class="ob-sidesw" role="group" aria-label="Side">' + ['ru', 'ua'].map((s) => '<button type="button" data-side="' + s + '" aria-pressed="' + (st.side === s) + '" class="ob-sbtn ob-sb-' + s + '">' + SIDE[s] + '</button>').join('') + '</div>' +
        statusBar('c', st.status) + '<p class="kicker ob-guard">' + esc(GUARD) + '</p>' + heldNote(d, st.side) +
        treeHtml(d, st.side, { status: st.status, q: '' }) + disagreeHtml(d, st.side) +
        '<p class="kicker">Full tree, search and both sides: <a href="orbat/?sector=' + encodeURIComponent(st.sec) + '&amp;side=' + st.side + '">Task organization page</a> &middot; Method: <a href="methodology.html#orbat">methodology</a>.</p>';
      to.querySelectorAll('[data-side]').forEach((b) => { b.onclick = () => { st.side = b.dataset.side; render(); }; });
      to.querySelectorAll('[data-st]').forEach((c) => { c.onchange = () => { c.checked ? st.status.add(c.dataset.st) : st.status.delete(c.dataset.st); render(); }; });
      const sel = to.querySelector('[data-k="sec"]'); if (sel) sel.onchange = () => { st.sec = sel.value; render(); };
    }
    tabs.querySelectorAll('.ob-tab').forEach((b) => {
      b.onclick = () => {
        const t = b.dataset.tab;
        tabs.querySelectorAll('.ob-tab').forEach((o) => o.setAttribute('aria-selected', String(o === b)));
        ov.hidden = t !== 'ov'; to.hidden = t !== 'to';
        if (t === 'to' && !built) { built = true; render(); }
        card.scrollTop = 0;
      };
    });
  }

  // ---- standalone page ----
  async function mountPage(el) {
    const qs = new URLSearchParams(location.search);
    let ix; try { ix = await index(); } catch (e) { el.innerHTML = '<p>Task organization data failed to load.</p>'; return; }
    const st = { sec: ix.sectors.some((s) => s.id === qs.get('sector')) ? qs.get('sector') : ix.sectors[0].id,
      side: ['ru', 'ua', 'both'].indexOf(qs.get('side')) >= 0 ? qs.get('side') : 'both', status: new Set(['current', 'likely']), q: '' };
    el.innerHTML = '<div class="ob-controls">' +
      '<label class="ob-sel">Sector <select id="obSec">' + ix.sectors.map((s) => '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>').join('') + '</select></label>' +
      '<div class="ob-sidesw" role="group" aria-label="Side">' + [['ru', 'Russia'], ['ua', 'Ukraine'], ['both', 'Both']].map(([k, l]) => '<button type="button" data-side="' + k + '" class="ob-sbtn ob-sb-' + k + '">' + l + '</button>').join('') + '</div>' +
      '<label class="ob-sel ob-search">Search <input id="obQ" type="search" placeholder="Unit name or number" autocomplete="off"></label>' +
      statusBar('p', st.status) + '</div><div id="obOut" aria-live="polite"></div>';
    const out = el.querySelector('#obOut');
    el.querySelector('#obSec').value = st.sec;
    async function render() {
      el.querySelectorAll('[data-side]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.side === st.side)));
      let d; try { [d] = await Promise.all([sector(st.sec), loadMs().catch(() => null)]); } catch (e) { out.innerHTML = '<p>Failed to load this sector.</p>'; return; }
      const sides = st.side === 'both' ? ['ru', 'ua'] : [st.side];
      const opt = { status: st.status, q: st.q.trim().toLowerCase() };
      const cnt = (s) => Object.values(d.units).filter((n) => n.side === s && n.direct).length;
      out.innerHTML = '<p class="ob-asof">As of <b>' + esc(fmtDate(d.as_of)) + '</b> &middot; newest report shown ' + esc(fmtDate(d.newest_shown)) +
        ' &middot; reports from ' + esc(Object.keys(d.sources).length) + ' sources</p>' + heldNote(d, st.side === 'both' ? null : st.side) +
        '<div class="ob-cols ob-n' + sides.length + '">' + sides.map((s) => '<section class="ob-col"><h2 class="ob-colh ob-colh-' + s + '">' + SIDE[s] + ' <span class="kicker">' + cnt(s) + ' units reported</span></h2>' + treeHtml(d, s, opt) + '</section>').join('') + '</div>' +
        disagreeHtml(d, st.side === 'both' ? null : st.side) +
        '<h3>Claims by claimant group</h3><p>' + Object.entries(d.counts_by_group).map(([g, n]) => sg(g) + ' ' + n).join(' &nbsp; ') + '</p>' +
        (d.gaps && d.gaps.length ? '<h3>Known gaps</h3><ul class="ob-gaps">' + d.gaps.map((g) => '<li>' + esc(g) + '</li>').join('') + '</ul>' : '');
      const u = new URL(location.href); u.searchParams.set('sector', st.sec); u.searchParams.set('side', st.side); history.replaceState(null, '', u);
    }
    el.querySelector('#obSec').onchange = (e) => { st.sec = e.target.value; render(); };
    el.querySelectorAll('[data-side]').forEach((b) => { b.onclick = () => { st.side = b.dataset.side; render(); }; });
    el.querySelectorAll('[data-st]').forEach((c) => { c.onchange = () => { c.checked ? st.status.add(c.dataset.st) : st.status.delete(c.dataset.st); render(); }; });
    let t = null; el.querySelector('#obQ').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value; render(); }, 150); };
    await render();
    global.__ready = true;
  }

  global.WarOrbat = { configure: configure, decorate: decorate, mountPage: mountPage, index: index,
    getJSON: getJSON, loadMs: loadMs, sidc: sidc, symOpts: symOpts, SIDE_FILL: SIDE_FILL,
    util: { esc: esc, safeUrl: safeUrl, fmtDate: fmtDate, sg: sg, gradeTag: gradeTag, ECH: ECH, SIDE: SIDE, STATUS: STATUS, GRADE: GRADE, GROUP: GROUP } };
  const me = document.currentScript;
  if (me && me.dataset.page) {
    configure({ base: me.dataset.base || '../layers/orbat/', root: me.dataset.root || '../' });
    const go = () => { const el = document.getElementById('orbatApp'); if (el) mountPage(el); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
  }
})(window);
