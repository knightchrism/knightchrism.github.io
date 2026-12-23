/* GeoKnight GIS - Ukraine oil, gas and ammonia transmission pipelines (Open Source: (c) OpenStreetMap contributors, ODbL 1.0).
   OFF by default; the GeoJSON files are fetched only on the first toggle-on (lazy). Lines are drawn into imagery tiles
   (js/linetiles.js) so they drape on terrain like the other line layers. Front-line crossings (Dec 21, 2026) are optional points. */
(function (global) {
  'use strict';
  const C = Cesium;
  const WL = global.WarLines, D2R_ = Math.PI / 180;
  const BASE = 'layers/pipelines/';
  const COLOR = { gas: '#f5c542', oil: '#ff6b35', ammonia: '#2ec4b6', other: '#cbd5e1' };
  const WIDTH = { gas: 2.6, oil: 2.6, ammonia: 3.0, other: 2.0 };
  const SUB_LABEL = { gas: 'Gas', oil: 'Oil', ammonia: 'Ammonia', other: 'Other' };
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const boost = () => { if (window.__boostRender) window.__boostRender(1200); };

  function init(viewer, hooks) {
    const scene = viewer.scene;
    const st = { on: false, loaded: false, loading: null, sets: {}, layers: {}, feats: [], crossings: [], bills: null, selected: null, selLayer: null, credit: false, loadMs: null };

    function addCredit() {
      if (st.credit) return; st.credit = true;
      try { const cd = viewer.creditDisplay; (cd.addStaticCredit || cd.addDefaultCredit).call(cd, new C.Credit('Ukraine pipelines: &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL).', true)); } catch (e) { /* ignore */ }
    }
    function makeLineLayer(id, parts, color, width) {
      const css = C.Color.fromCssColorString(color).withAlpha(0.95).toCssColorString();
      const s = WL.makeSet({ id: id, minLevel: 0, style: function () { return { color: css, width: width }; } });
      s.setParts(parts);
      const r = WL.addLayer(viewer, [s], { maxLevel: 15, tileSize: 512 });
      r.layer.show = false;
      return { set: s, layer: r.layer };
    }
    function linesOf(g) {
      if (!g) return [];
      if (g.type === 'LineString') return [g.coordinates];
      if (g.type === 'MultiLineString') return g.coordinates;
      if (g.type === 'GeometryCollection') return g.geometries.reduce((a, x) => a.concat(linesOf(x)), []);
      return [];
    }
    function build(pipes, cross) {
      const bySub = { gas: [], oil: [], ammonia: [], other: [] };
      pipes.features.forEach((f, i) => {
        const p = f.properties || {}; p._i = i;
        const sub = bySub[p.substance] ? p.substance : 'other'; p._sub = sub;
        const lines = linesOf(f.geometry).filter((c) => c && c.length > 1);
        p._lines = lines; st.feats.push(p);
        lines.forEach((c) => bySub[sub].push({ id: 'pl:' + i, c: c }));
      });
      ['other', 'oil', 'gas', 'ammonia'].forEach((sub) => {
        if (!bySub[sub].length) return;
        const x = makeLineLayer('pipelines-' + sub, bySub[sub], COLOR[sub], WIDTH[sub]);
        st.sets[sub] = x.set; st.layers[sub] = x.layer;
      });
      if (cross && cross.features) {
        st.bills = new C.BillboardCollection({ scene: scene }); scene.primitives.add(st.bills);
        const cv = document.createElement('canvas'); cv.width = cv.height = 28; const g = cv.getContext('2d');
        g.beginPath(); g.arc(14, 14, 8, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = 3.5; g.strokeStyle = '#ff4a4a'; g.stroke();
        const img = cv.toDataURL();
        cross.features.forEach((f) => {
          const p = f.properties || {};
          if (p.feature_type !== 'front_line_crossing' || !f.geometry || f.geometry.type !== 'Point') return;
          const c = f.geometry.coordinates; p._pt = c;
          const b = st.bills.add({ position: C.Cartesian3.fromDegrees(c[0], c[1], 0), image: img, width: 16, height: 16,
            heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY, show: false, id: 'plx:' + p.crossing_id });
          st.crossings.push({ p: p, b: b });
        });
      }
      st.loaded = true;
    }
    async function load() {
      if (st.loaded) return;
      if (st.loading) return st.loading;
      const t0 = performance.now();
      const get = (f) => fetch(BASE + f).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + f); return r.json(); });
      st.loading = Promise.all([get('ukraine_pipelines.geojson'), get('front_crossings.geojson').catch(() => null)]).then(([pipes, cross]) => {
        build(pipes, cross); st.loadMs = Math.round(performance.now() - t0); addCredit(); apply();
      }).catch((e) => { st.loading = null; console.warn('Ukraine pipelines layer failed', e); if (hooks && hooks.toast) hooks.toast('Ukraine pipelines layer failed to load.'); throw e; });
      return st.loading;
    }
    const occ = new C.EllipsoidalOccluder(C.Ellipsoid.WGS84, C.Cartesian3.ZERO);
    function apply() {
      Object.keys(st.layers).forEach((k) => { st.layers[k].show = st.on; });
      if (st.bills) { occ.cameraPosition = viewer.camera.positionWC; st.crossings.forEach((x) => { x.b.show = st.on && occ.isPointVisible(x.b.position); }); }
      const lg = $('pipeLegend'); if (lg) lg.hidden = !st.on;
      boost();
    }
    scene.preRender.addEventListener(function () {
      if (!st.on || !st.bills) return;
      occ.cameraPosition = viewer.camera.positionWC;
      st.crossings.forEach((x) => { x.b.show = occ.isPointVisible(x.b.position); });
    });
    async function set(on) {
      st.on = !!on;
      const el = $('pipelinesOn'); if (el && el.checked !== st.on) el.checked = st.on;
      if (st.on) { try { await load(); } catch (e) { st.on = false; if (el) el.checked = false; } }
      if (!st.on) clear();
      apply();
    }

    // click picking: imagery lines are not pickable, so find the nearest pipeline within ~8 px of the clicked ground point
    function groundAt(pos) {
      const ray = viewer.camera.getPickRay(pos); if (!ray) return null;
      const cart = scene.globe.pick(ray, scene); if (!cart) return null;
      const mpp = viewer.camera.getPixelSize(new C.BoundingSphere(cart, 1), scene.drawingBufferWidth, scene.drawingBufferHeight);
      const cg = C.Cartographic.fromCartesian(cart);
      return { X: WL.mx(cg.longitude / D2R_), Y: WL.my(cg.latitude / D2R_), tol: Math.max(30, mpp * 8) / Math.max(0.05, Math.cos(cg.latitude)), lon: cg.longitude / D2R_, lat: cg.latitude / D2R_, mpp: mpp };
    }
    function pickAt(pos) {
      const out = [];
      if (!st.on || !st.loaded) return out;
      try {
        const g = groundAt(pos); if (!g) return out;
        let bestX = null;
        st.crossings.forEach((x) => {
          const dx = (x.p._pt[0] - g.lon) * 111320 * Math.cos(g.lat * D2R_), dy = (x.p._pt[1] - g.lat) * 110540;
          const d = Math.hypot(dx, dy);
          if (d <= Math.max(40, g.mpp * 10) && (!bestX || d < bestX.d)) bestX = { d: d, x: x };
        });
        if (bestX) out.push({ kind: 'crossing', p: bestX.x.p });
        let best = null;
        Object.keys(st.sets).forEach((sub) => { const r = st.sets[sub].pickNear(g.X, g.Y, g.tol); if (r && (!best || r.d < best.d)) best = r; });
        if (best) { const f = st.feats[+String(best.id).slice(3)]; if (f) out.push({ kind: 'pipe', p: f }); }
      } catch (e) { }
      return out;
    }
    const hitKey = (h) => h.kind === 'crossing' ? 'plx:' + h.p.crossing_id : 'pl:' + h.p._i;
    function title(p) {
      if (p.trunkline) return p.trunkline;
      if (p.name && p.name !== 'Pipeline') return p.name;
      return 'Unnamed transmission line';
    }
    function hitLabel(h) {
      if (h.kind === 'crossing') return 'Pipeline crosses front line ' + h.p.crossing_id + ': ' + (h.p.trunkline || h.p.pipeline_name || 'Unnamed transmission line');
      return (SUB_LABEL[h.p._sub] || 'Pipeline') + ' pipeline: ' + title(h.p);
    }
    function row(k, v) { return v == null || v === '' ? '' : '<tr><th>' + esc(k) + '</th><td>' + v + '</td></tr>'; }
    function highlight(lines) {
      if (st.selLayer) { viewer.imageryLayers.remove(st.selLayer, true); st.selLayer = null; }
      if (!lines || !lines.length) return;
      const parts = lines.map((c) => ({ id: 'plsel', c: c }));
      const x = makeLineLayer('pipelines-selected', parts, '#ffffff', 6); x.layer.show = true; st.selLayer = x.layer;
    }
    function osmLinks(p) {
      const w = p.osm_way_id ? '<a class="srcbtn" href="https://www.openstreetmap.org/way/' + esc(p.osm_way_id) + '" target="_blank" rel="noopener noreferrer">OpenStreetMap way ' + esc(p.osm_way_id) + ' &#8599;</a>' : '';
      return w;
    }
    function open(h) {
      const card = $('card'); if (!card) return;
      st.selected = h;
      let html = '';
      if (h.kind === 'crossing') {
        const p = h.p, f = st.feats.find((x) => x.osm_way_id === p.osm_way_id);
        highlight(f ? f._lines : null);
        const rows = row('Pipeline', esc(p.trunkline || p.pipeline_name || 'Unnamed transmission line')) +
          row('Substance', esc(SUB_LABEL[p.substance] || p.substance)) +
          row('Diameter', p.diameter_mm ? esc(p.diameter_mm) + ' mm' : null) + row('Operator', p.operator ? esc(p.operator) : null) +
          row('Front-line sector', esc(p.sector)) + row('Nearest settlements', esc(p.nearest_settlements)) +
          row('Coordinates', esc(p.lat) + ', ' + esc(p.lon));
        html = '<h2>' + esc(p.crossing_id) + ' &middot; Pipeline crosses the front line</h2>' +
          '<div class="meta"><span class="pill" style="background:' + (COLOR[p.substance] || COLOR.other) + ';color:#0b1f3a">' + esc(SUB_LABEL[p.substance] || p.substance) + '</span><span>Front line as of ' + esc(p.front_as_of || '2026-12-21') + '</span></div>' +
          '<table class="loctab">' + rows + '</table>' +
          '<div class="cardfoot">' + osmLinks(p) + '</div>' +
          '<div class="kicker"><b>Open Source</b> &middot; Pipeline geometry &copy; OpenStreetMap contributors (ODbL). Crossing computed against the GeoKnight GIS front line. Mapped routes may be incomplete; not for operational use.</div>';
      } else {
        const p = h.p;
        highlight(p._lines);
        const inferred = p.trunkline_inferred ? ' <span class="kicker">(inferred from a shared endpoint)</span>' : '';
        const rows = row('Trunkline', p.trunkline ? esc(p.trunkline) + inferred : null) +
          row('OSM name', p.name && p.name !== p.trunkline ? esc(p.name) : null) +
          row('Substance', esc(SUB_LABEL[p._sub] || p.substance)) +
          row('Diameter', p.diameter_mm ? esc(p.diameter_mm) + ' mm' : null) +
          row('Operator', p.operator ? esc(p.operator) : null) +
          row('Placement', p.location ? esc(p.location) : null) +
          row('Oblast(s)', p.oblasts ? esc(p.oblasts) : null) +
          row('Mapped length', p.length_km != null ? (+p.length_km).toFixed(1) + ' km (this mapped segment)' : null);
        html = '<h2>' + esc(title(p)) + '</h2>' +
          '<div class="meta"><span class="pill" style="background:' + (COLOR[p._sub] || COLOR.other) + ';color:#0b1f3a">' + esc(SUB_LABEL[p._sub] || p.substance) + ' pipeline</span><span>Ukraine transmission pipelines</span></div>' +
          '<table class="loctab">' + rows + '</table>' +
          '<div class="cardfoot">' + osmLinks(p) + '</div>' +
          '<div class="kicker"><b>Open Source</b> &middot; &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL 1.0). Routes as mapped in OSM; coverage of underground lines is partial.</div>';
      }
      card.innerHTML = '<button class="x" aria-label="Close card" type="button">&times;</button>' + html;
      card.hidden = false; card.scrollTop = 0;
      card.querySelector('.x').onclick = function () { card.hidden = true; clear(); };
      if (hooks && hooks.onOpen) hooks.onOpen(h);
      boost();
    }
    function clear() {
      if (st.selLayer) { viewer.imageryLayers.remove(st.selLayer, true); st.selLayer = null; }
      if (st.selected && $('card') && !$('card').hidden && $('card').querySelector('.x') && st.selected._owner !== false) {
        // leave card handling to caller; only drop highlight
      }
      st.selected = null;
    }
    const el = $('pipelinesOn');
    if (el) { el.checked = false; el.onchange = () => set(el.checked); }

    return { set: set, pickAt: pickAt, open: open, clear: clear, hitKey: hitKey, hitLabel: hitLabel,
      debug: () => ({ on: st.on, loaded: st.loaded, features: st.feats.length, crossings: st.crossings.length, loadMs: st.loadMs,
        shown: Object.keys(st.layers).reduce((o, k) => (o[k] = st.layers[k].show, o), {}) }) };
  }
  global.WarPipelines = { init: init };
})(window);
