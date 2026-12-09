/* GeoKnight GIS - military sectors layer (Russia: Groups of Forces; Ukraine: General Staff directions + groupings/corps).
   Approximate zones built by scripts/sectors/build_sectors.py from sourced TEXT claims (layers/sectors/METHODOLOGY.md):
   bands behind our own front line, split at seams named in official briefings and reporting. Not traced from any map.
   Drawn as canvas imagery tiles (js/linetiles.js) like the front line, so fills stay continuous on exaggerated terrain;
   clicks use pickAt() by position. Same-origin data only. */
(function (global) {
  'use strict';
  const C = Cesium, WL = global.WarLines;
  const BASE = 'layers/sectors/';
  const SIDE = {
    RU: { label: 'Russia', pill: '#e5383b', fills: ['229,56,59', '255,140,66'], seam: 'rgba(255,190,180,0.9)', text: '#ffb3a8', group: 'Group of Forces' },
    UA: { label: 'Ukraine', pill: '#3f8cff', fills: ['63,140,255', '77,208,225'], seam: 'rgba(185,215,255,0.9)', text: '#a9cbff', group: 'direction' }
  };
  const CONF = {
    B: 'B - official sources on both sides agree, or an official source plus an independent outlet or analyst',
    C: 'C - a single official claim, or consistent analyst/press reporting without official confirmation',
    D: 'D - inferred: no source names this directly; placed between the nearest named places'
  };
  const MODES = [['off', 'Off'], ['RU', 'Russia'], ['UA', 'Ukraine'], ['both', 'Both']];
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => /^https?:\/\//i.test(u) ? u : '#';
  const D2R = Math.PI / 180;
  const fmtDate = (d) => { const t = Date.parse(d + 'T00:00:00Z'); return isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : d; };

  function init(viewer, hooks) {
    hooks = hooks || {};
    const scene = viewer.scene;
    const ds = new C.CustomDataSource('sectors'); viewer.dataSources.add(ds); ds.show = false;
    const st = { mode: 'off', ready: false, secs: {}, sources: {}, meta: null, layers: {}, sets: { RU: [], UA: [] }, stretch: {}, labels: [] };
    const occ = new C.EllipsoidalOccluder(C.Ellipsoid.WGS84, C.Cartesian3.ZERO);
    const on = (side) => st.mode === 'both' || st.mode === side;

    function build(fc) {
      const rings = {}, seams = { RU: [], UA: [] }, str = { RU: [], UA: [] };
      fc.features.forEach((f) => {
        const p = f.properties, g = f.geometry;
        if (p.kind === 'sector') {
          st.secs[p.id] = p;
          const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
          rings[p.id] = []; polys.forEach((rs) => rs.forEach((r) => rings[p.id].push({ c: r, id: p.id })));
        } else if (p.kind === 'seam') seams[p.side].push({ c: g.coordinates, id: p.id });
        else if (p.kind === 'stretch') str[p.side].push({ c: g.coordinates, id: p.id });
        else if (p.kind === 'label') st.secs['_lab:' + p.id] = g.coordinates;
      });
      ['RU', 'UA'].forEach((side) => {
        const S = SIDE[side], sets = [];
        Object.values(st.secs).filter((p) => p && p.side === side && p.kind === 'sector').sort((a, b) => a.order - b.order).forEach((p) => {
          const rgb = S.fills[p.order % 2];
          const s = WL.makeSet({ id: 'sec-' + p.id, fill: true, style: (l) => ({ fill: 'rgba(' + rgb + ',' + (l >= 9 ? 0.12 : l >= 7 ? 0.15 : 0.18) + ')', width: 0 }) });
          s.setParts(rings[p.id]); s.secId = p.id; sets.push(s);
        });
        const seam = WL.makeSet({ id: 'sec-seam-' + side, dash: true, style: (l) => ({ color: S.seam, width: l >= 8 ? 2.6 : 2, dash: [9, 6], casing: null }) });
        seam.setParts(seams[side]);
        const stretch = WL.makeSet({ id: 'sec-str-' + side }); stretch.setParts(str[side]);
        st.sets[side] = sets; st.stretch[side] = stretch;
        const r = WL.addLayer(viewer, sets.concat([seam]), { maxLevel: 14, tileSize: 256 });
        r.layer.show = false; st.layers[side] = r.layer;
      });
      Object.values(st.secs).forEach((p) => { if (p && p.kind === 'sector') addLabel(p); });
    }
    function addLabel(p) {
      const c = st.secs['_lab:' + p.id]; if (!c) return;
      const S = SIDE[p.side];
      const txt = p.side === 'RU' ? p.short + '\n' + S.group : p.short + ' ' + S.group + (p.grouping ? '\n' + shortGrouping(p.grouping.name) : '');
      // near: full two-line label; far: one short word so the overview stays readable
      [[txt, 0, 850000, 'italic 700 12px Inter, sans-serif'], [p.side === 'RU' ? p.short.toUpperCase() : p.short, 850000, 3000000, 'italic 800 11px Inter, sans-serif']].forEach((L, i) => {
        const e = ds.entities.add({ id: 'sec:lab:' + i + ':' + p.id, position: C.Cartesian3.fromDegrees(c[0], c[1]),
          label: { text: L[0], font: L[3], fillColor: C.Color.fromCssColorString(S.text),
            outlineColor: C.Color.fromCssColorString('#07152a'), outlineWidth: 4, style: C.LabelStyle.FILL_AND_OUTLINE,
            horizontalOrigin: C.HorizontalOrigin.CENTER, verticalOrigin: C.VerticalOrigin.CENTER,
            heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
            distanceDisplayCondition: new C.DistanceDisplayCondition(L[1], L[2]) } });
        e._side = p.side; st.labels.push(e);
      });
    }
    const shortGrouping = (n) => String(n || '').replace('Grouping of Forces ', '').replace(/"/g, '') + (/Grouping of Forces/.test(n) ? ' grouping' : '');

    function cull() {
      if (!st.ready || st.mode === 'off') return;
      occ.cameraPosition = viewer.camera.positionWC;
      const t = viewer.clock.currentTime;
      for (let i = 0; i < st.labels.length; i++) { const e = st.labels[i], pos = e.position.getValue(t); e.show = on(e._side) && !!pos && occ.isPointVisible(pos); }
    }
    scene.preRender.addEventListener(cull);

    function setMode(m) {
      st.mode = m;
      ['RU', 'UA'].forEach((s) => { if (st.layers[s]) st.layers[s].show = on(s); });
      ds.show = m !== 'off';
      if (m === 'off') st.labels.forEach((e) => { e.show = false; });
      syncChip();
      const card = $('card'); if (m === 'off' && card && !card.hidden && card.querySelector('.copylink[data-ev^="sec:"]')) card.hidden = true;
      scene.requestRender();
    }

    // ---- chip + mode panel in the map chip row ----
    function mountChip() {
      const box = $('filters'); if (!box || $('secBtn')) return;
      const b = document.createElement('button'); b.type = 'button'; b.id = 'secBtn'; b.className = 'chip secchip'; b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'secPanel');
      b.title = 'Military sectors of each side (approximate)';
      const pn = document.createElement('div'); pn.id = 'secPanel'; pn.className = 'sgpanel secpanel'; pn.hidden = true; pn.setAttribute('role', 'group'); pn.setAttribute('aria-label', 'Sectors');
      pn.innerHTML = '<div class="sgp-h"><b>Military sectors</b><button type="button" class="sgp-x" aria-label="Close">&times;</button></div>' +
        '<div class="secmodes" role="radiogroup" aria-label="Show sectors for">' + MODES.map((m) => '<label><input type="radio" name="secMode" value="' + m[0] + '"> ' + m[1] + '</label>').join('') + '</div>' +
        '<p class="kicker"><i class="secsw ru"></i>Russia: the six Groups of Forces named in every Russian MoD briefing. <i class="secsw ua"></i>Ukraine: the General Staff&rsquo;s named directions, with the force grouping and corps reported there.</p>' +
        '<p class="kicker">Approximate zones drawn by GeoKnight from text sources behind our own front line (dashed = boundary between sectors). Not official boundaries and not traced from any map. Click a zone for its sources. <a href="methodology.html#sectors">How it&rsquo;s built</a></p>';
      const sg = $('sgBtn'); if (sg && sg.nextSibling) box.insertBefore(b, sg.nextSibling); else box.appendChild(b);
      box.appendChild(pn);
      b.onclick = (e) => { e.stopPropagation(); setPanel(pn.hidden); };
      pn.querySelector('.sgp-x').onclick = () => setPanel(false);
      pn.addEventListener('change', (e) => { if (e.target.name === 'secMode') setMode(e.target.value); });
      document.addEventListener('click', (e) => { if (!pn.hidden && !e.target.closest('#secPanel') && !e.target.closest('#secBtn')) setPanel(false); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pn.hidden) { setPanel(false); b.focus(); } });
      syncChip();
    }
    function setPanel(open) { const pn = $('secPanel'), b = $('secBtn'); if (!pn) return; pn.hidden = !open; $('filters').classList.toggle('sg-open', !!open); b.setAttribute('aria-expanded', String(!!open)); }
    function syncChip() {
      const b = $('secBtn'), pn = $('secPanel'); if (!b) return;
      const lab = (MODES.find((m) => m[0] === st.mode) || MODES[0])[1];
      b.setAttribute('aria-pressed', String(st.mode !== 'off'));
      b.innerHTML = '<span class="secdots" aria-hidden="true"><i class="ru"></i><i class="ua"></i></span>Sectors: ' + esc(lab.toLowerCase()) + ' <span aria-hidden="true">&#9662;</span>';
      if (pn) pn.querySelectorAll('input[name=secMode]').forEach((i) => { i.checked = i.value === st.mode; });
    }

    // ---- picking ----
    function xy(pos) {
      const ray = viewer.camera.getPickRay(pos); if (!ray) return null;
      const cart = scene.globe.pick(ray, scene); if (!cart) return null;
      const cg = C.Cartographic.fromCartesian(cart);
      return { X: WL.mx(cg.longitude / D2R), Y: WL.my(cg.latitude / D2R) };
    }
    function pickAt(pos) {
      if (!st.ready || st.mode === 'off') return [];
      try {
        const q = xy(pos); if (!q) return [];
        const out = [];
        ['RU', 'UA'].forEach((side) => { if (!on(side)) return; st.sets[side].forEach((s) => { if (s.inside(q.X, q.Y)) out.push({ kind: 'sector', id: s.secId }); }); });
        return out;
      } catch (e) { return []; }
    }
    // nearest sector of each side for a lon/lat on or near the front line (via the per-sector front stretches)
    function sectorAt(lon, lat) {
      if (!st.ready) return null;
      const X = WL.mx(lon), Y = WL.my(lat), tol = 70000 / Math.max(0.2, Math.cos(lat * D2R));
      const r = {};
      ['RU', 'UA'].forEach((side) => { const h = st.stretch[side] && st.stretch[side].pickNear(X, Y, tol); if (h) r[side] = st.secs[h.id]; });
      return r;
    }
    function uaUnit(p) {
      const g = p.grouping ? shortGrouping(p.grouping.name) : '';
      const c = (p.corps || [])[0];
      return [g, c ? c.name : ''].filter(Boolean).join(' \u00b7 ');
    }
    function lineHtml(lon, lat) {
      const r = sectorAt(lon, lat); if (!r || (!r.RU && !r.UA)) return '';
      const btn = (p, txt) => '<button type="button" class="linkbtn" data-sector="' + esc(p.id) + '">' + esc(txt) + '</button>';
      const parts = [];
      if (r.RU) parts.push('Russia &mdash; ' + btn(r.RU, r.RU.name));
      if (r.UA) parts.push('Ukraine &mdash; ' + btn(r.UA, r.UA.name) + (uaUnit(r.UA) ? ' <span class="kicker">(' + esc(uaUnit(r.UA)) + ')</span>' : ''));
      return '<p class="secline"><b>Sector</b> <span class="kicker">(approximate)</span>: ' + parts.join('; ') + '</p>';
    }

    // ---- card ----
    function srcRef(ids) { return (ids || []).map((k) => '<a href="#sec-src-' + esc(k) + '" class="srcref" data-ref="' + esc(k) + '">' + esc(k) + '</a>').join(' '); }
    function confTag(c) { return c ? '<span class="secconf c' + esc(c) + '" title="' + esc(CONF[c] || '') + '">' + esc(c) + '</span>' : ''; }
    function seamTxt(s, dir) { return s ? '<li><b>' + dir + ':</b> ' + esc(s.why) + ' ' + confTag(s.conf) + ' ' + srcRef(s.src) + '</li>' : ''; }
    function open(hit) {
      const p = hit && st.secs[hit.id]; if (!p) return;
      const S = SIDE[p.side], SG = global.WarSG;
      let h = '<div class="kicker">GeoKnight sectors (approximate) &middot; as of ' + esc(fmtDate(p.as_of)) + '</div>' +
        '<h2>' + esc(p.name) + (p.native ? ' <span class="kicker">' + esc(p.native) + '</span>' : '') + '</h2>' +
        '<div class="meta"><span class="pill" style="background:' + S.pill + ';color:#fff">' + esc(S.label) + '</span><span>Confidence <b>' + esc(p.confidence) + '</b></span>' +
        '<span>~' + esc(p.front_km) + ' km of front</span></div>' +
        '<p class="kicker">' + esc(CONF[p.confidence] || '') + '</p>' +
        (SG && p.source_groups && p.source_groups.length ? '<div class="sgrow sgcard"><span class="kicker">Claimed by:&nbsp;</span>' + SG.tags(p.source_groups, true) + '</div>' : '') +
        '<p>' + esc(p.area) + '</p>';
      if (p.side === 'RU') {
        h += '<h3>Commander</h3><ul class="secl">' + (p.commanders || []).map((c) => '<li>' + esc(c.name) + ' <span class="kicker">' + esc(c.role) + '</span> ' + confTag(c.conf) + ' ' + srcRef(c.src) + '</li>').join('') + '</ul>';
        h += '<h3>Main formations reported</h3><ul class="secl">' + (p.formations || []).map((c) => '<li>' + esc(c.name) + (c.note ? ' <span class="kicker">' + esc(c.note) + '</span>' : '') + ' ' + confTag(c.conf) + ' ' + srcRef(c.src) + '</li>').join('') + '</ul>';
        h += '<h3>Villages the Russian MoD names for this group</h3><p class="kicker">' + esc(p.places) + ' ' + srcRef(['R1', 'R2']) + '</p>';
      } else {
        const g = p.grouping || {};
        h += '<h3>Force grouping</h3><ul class="secl"><li>' + esc(g.name) + (g.commander ? ' <span class="kicker">' + esc(g.commander) + '</span>' : '') + ' ' + confTag(g.conf) + ' ' + srcRef(g.src) + '</li></ul>';
        h += '<h3>Corps / formations reported</h3><ul class="secl">' + (p.corps || []).map((c) => '<li>' + esc(c.name) + (c.note ? ' <span class="kicker">' + esc(c.note) + '</span>' : '') + ' ' + confTag(c.conf) + ' ' + srcRef(c.src) + '</li>').join('') + '</ul>';
        h += '<h3>Places the General Staff reports under this direction</h3><p class="kicker">' + esc(p.places) + ' ' + srcRef(['U2']) + '</p>';
      }
      if (p.seam_north || p.seam_south) h += '<h3>Boundaries (dashed)</h3><ul class="secl">' + seamTxt(p.seam_north, 'Northern edge') + seamTxt(p.seam_south, 'Southern edge') + '</ul>';
      if (p.disagreements && p.disagreements.length) h += '<h3>Where sources disagree</h3><ul class="secl">' + p.disagreements.map((d) => '<li>' + esc(d.text) + ' ' + srcRef(d.src) + '</li>').join('') + '</ul>';
      const ids = new Set(p.sources);
      (p.commanders || []).concat(p.formations || [], p.corps || [], p.grouping ? [p.grouping] : []).forEach((c) => (c.src || []).forEach((k) => ids.add(k)));
      [p.seam_north, p.seam_south].forEach((s) => s && s.src.forEach((k) => ids.add(k)));
      (p.disagreements || []).forEach((d) => d.src.forEach((k) => ids.add(k)));
      if (p.side === 'RU') { ids.add('R1'); ids.add('R2'); } else ids.add('U2');
      h += '<h3>Sources</h3><ol class="flsrc">' + [...ids].sort().map((k) => {
        const s = st.sources[k] || {};
        return '<li id="sec-src-' + esc(k) + '"><b>' + esc(k) + '</b> <a href="' + esc(safeUrl(s.url)) + '" target="_blank" rel="noopener noreferrer">' + esc(s.publisher || k) + '</a> <span class="kicker">' + esc(s.date || '') + ' &middot; ' + esc(s.title || '') + '</span>' +
          (s.claimant ? '<div class="kicker">Claimant: ' + esc(s.claimant) + '</div>' : '') + (SG && s.groups ? '<div class="sgrow">' + SG.tags(s.groups) + '</div>' : '') + '</li>';
      }).join('') + '</ol>';
      h += '<p class="kicker">Zones are GeoKnight approximations: a ' + esc(st.meta ? st.meta.depth_km : 28) + ' km band behind our own front line, split where sources place the seams. The depth is a display choice, not a claimed rear boundary. Not official, not traced from any map. Method: <a href="methodology.html#sectors">methodology</a>.</p>';
      h += '<button type="button" class="copylink" data-ev="sec:' + esc(p.id) + '">Copy link</button>';
      const card = $('card'); card.innerHTML = '<button class="x" aria-label="Close card" type="button">&times;</button>' + h;
      card.hidden = false; card.scrollTop = 0;
      card.querySelector('.x').onclick = () => { card.hidden = true; };
      if (global.WarOrbat) global.WarOrbat.decorate(card, p.id, p.side);
      card.querySelectorAll('.srcref').forEach((a) => { a.onclick = (e) => { e.preventDefault(); const t = card.querySelector('#sec-src-' + a.dataset.ref); if (t) { t.scrollIntoView({ block: 'nearest' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1200); } }; });
      if (hooks.onOpen) hooks.onOpen();
    }
    // sector links on any card (front-line cards add "Sector: ...")
    document.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-sector]'); if (!b) return;
      e.preventDefault(); const id = b.dataset.sector; if (!st.secs[id]) return;
      if (st.mode === 'off') setMode(st.secs[id].side === 'RU' ? 'RU' : 'UA');
      else if (!on(st.secs[id].side)) setMode('both');
      open({ kind: 'sector', id: id });
    });

    async function load() {
      const idx = await fetch(BASE + 'sectors_latest.json', { cache: 'no-cache' }).then((r) => r.json());
      const fc = await fetch(BASE + idx.file).then((r) => r.json());
      st.sources = fc.sources || {}; st.meta = fc.metadata;
      if (hooks.frontReady) { try { await hooks.frontReady(); } catch (e) { /* keep going */ } }
      build(fc);
      // keep the fills under the front line (and its gray zone)
      const fl = hooks.frontLayer && hooks.frontLayer(), il = viewer.imageryLayers;
      if (fl && il.contains(fl)) ['RU', 'UA'].forEach((s) => { const L = st.layers[s]; let guard = 50; while (guard-- > 0 && il.indexOf(L) > il.indexOf(fl)) il.lower(L); });
      st.ready = true;
      setMode(st.mode);
    }
    mountChip();
    const ready = load().catch((e) => { console.warn('sectors failed', e); if (hooks.toast) hooks.toast('Sectors layer failed to load.'); });

    return { pickAt: pickAt, open: open, ready: ready, setMode: setMode, mode: () => st.mode, sectorAt: sectorAt, lineHtml: lineHtml,
      hitKey: (h) => 'sec:' + h.id, hitLabel: (h) => { const p = st.secs[h.id]; return p ? 'Sector: ' + p.name + ' (' + SIDE[p.side].label + ')' : 'Sector'; },
      openById: async (id) => { await ready; const p = st.secs[id]; if (!p) return; if (!on(p.side)) setMode(st.mode === 'off' ? p.side : 'both'); open({ kind: 'sector', id: id }); },
      debug: () => ({ ready: st.ready, mode: st.mode, n: Object.values(st.secs).filter((p) => p && p.kind === 'sector').length,
        layers: ['RU', 'UA'].map((s) => st.layers[s] ? viewer.imageryLayers.indexOf(st.layers[s]) : -1), front: hooks.frontLayer && hooks.frontLayer() ? viewer.imageryLayers.indexOf(hooks.frontLayer()) : -1 }) };
  }
  global.WarSectors = { init: init };
})(window);
