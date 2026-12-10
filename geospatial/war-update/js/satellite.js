/* Satellite evidence for the front-line pilot: Sentinel-1 radar change, Sentinel-2 imagery (before/after swipe),
   Sentinel-2 dNBR burn signal and NASA FIRMS hotspots. All files same-origin (CSP 'self'). Supporting context only. */
(function (global) {
  'use strict';
  const C = Cesium;
  const BASE = 'layers/satellite/pokrovsk/';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COL = { inc: '#22d3ee', dec: '#f472b6', burn: '#ff5a1f', fire: '#ffe14d' };

  function init(viewer, hooks) {
    const scene = viewer.scene;
    const st = { meta: null, s1: {}, s2: {}, fi: {}, imgMode: 'off' };
    const dsS1 = new C.CustomDataSource('sat-s1'), dsS2 = new C.CustomDataSource('sat-s2'), dsFi = new C.CustomDataSource('sat-firms');
    [dsS1, dsS2, dsFi].forEach((d) => { d.show = false; viewer.dataSources.add(d); });
    const fireDots = [], marks = [];
    const occ = new C.EllipsoidalOccluder(C.Ellipsoid.WGS84, C.Cartesian3.ZERO);
    let layBefore = null, layAfter = null;

    function ringPos(r) { return C.Cartesian3.fromDegreesArray([].concat(...r.map((c) => [c[0], c[1]]))); }
    function addPoly(ds, f, prefix, color, alpha) {
      const g = f.geometry; const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      if (f.properties.near_line || f.properties.area_ha >= 5) {   // a visible marker so small clusters can be seen and clicked from afar
        let best = null, bestA = -1;
        polys.forEach((rings) => { const r = rings[0]; let a = 0, x = 0, y = 0;
          for (let k = 0; k < r.length - 1; k++) { const c = r[k][0] * r[k + 1][1] - r[k + 1][0] * r[k][1]; a += c; x += (r[k][0] + r[k + 1][0]) * c; y += (r[k][1] + r[k + 1][1]) * c; }
          if (Math.abs(a) > bestA && a !== 0) { bestA = Math.abs(a); best = [x / (3 * a), y / (3 * a)]; } });
        if (best) marks.push(ds.entities.add({ id: prefix + f.properties.id + ':c', position: C.Cartesian3.fromDegrees(best[0], best[1]),
          point: { pixelSize: f.properties.near_line ? 7 : 5, color: C.Color.fromCssColorString(color).withAlpha(0.95), outlineColor: C.Color.fromCssColorString('#07152a'), outlineWidth: 1.5,
            heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY, distanceDisplayCondition: new C.DistanceDisplayCondition(0, 400000) } }));
      }
      polys.forEach((rings, i) => ds.entities.add({ id: prefix + f.properties.id + ':' + i, polygon: {
        hierarchy: new C.PolygonHierarchy(ringPos(rings[0]), rings.slice(1).map((h) => new C.PolygonHierarchy(ringPos(h)))),
        material: C.Color.fromCssColorString(color).withAlpha(alpha), classificationType: C.ClassificationType.TERRAIN, zIndex: 15 } }));
    }
    function cull() {
      occ.cameraPosition = viewer.camera.positionWC; const t = viewer.clock.currentTime;
      for (let i = 0; i < fireDots.length; i++) { const e = fireDots[i], p = e.position.getValue(t); e.show = dsFi.show && !!p && occ.isPointVisible(p); }
      for (let i = 0; i < marks.length; i++) { const e = marks[i], p = e.position.getValue(t); e.show = !!p && occ.isPointVisible(p); }
    }
    scene.preRender.addEventListener(cull);

    let imgLoading = null;
    // The two Sentinel-2 JPEGs (about 1 MB) are fetched the first time the imagery is switched on, not at page load.
    function imagery() { return imgLoading || (imgLoading = imageryLoad()); }
    async function imageryLoad() {
      const m = st.meta && st.meta.sentinel2; if (!m || !m.after) return;
      const b = st.meta.bbox, rect = C.Rectangle.fromDegrees(b[0], b[1], b[2], b[3]);
      const credit = new C.Credit('Contains modified Copernicus Sentinel data 2026 (Sentinel-2 L2A)', false);
      const mk = async (file) => viewer.imageryLayers.addImageryProvider(await C.SingleTileImageryProvider.fromUrl(BASE + file, { rectangle: rect, credit: credit }));
      layAfter = await mk('s2_after.jpg'); layAfter.show = false;
      if (m.before) { layBefore = await mk('s2_before.jpg'); layBefore.show = false; }
      setImg(st.imgMode);
    }
    function setImg(mode) {
      st.imgMode = mode; if (mode !== 'off' && !imgLoading) imagery(); const sw = $('satSwipe');
      if (layAfter) { layAfter.show = mode === 'after' || mode === 'swipe'; layAfter.splitDirection = mode === 'swipe' ? C.SplitDirection.RIGHT : C.SplitDirection.NONE; }
      if (layBefore) { layBefore.show = mode === 'before' || mode === 'swipe'; layBefore.splitDirection = mode === 'swipe' ? C.SplitDirection.LEFT : C.SplitDirection.NONE; }
      if (sw) sw.hidden = mode !== 'swipe';
      const lab = $('satSwipeLab');
      if (lab && st.meta && st.meta.sentinel2) lab.innerHTML = '<span>&#9664; ' + esc((st.meta.sentinel2.before || {}).date || '') + '</span><span>' + esc(st.meta.sentinel2.after.date) + ' &#9654;</span>';
    }
    // swipe handle
    (function swipe() {
      const sw = $('satSwipe'); if (!sw) return; let drag = false;
      const move = (x) => { const r = viewer.canvas.getBoundingClientRect(); const f = Math.min(0.98, Math.max(0.02, (x - r.left) / r.width)); scene.splitPosition = f; sw.style.left = (f * 100) + '%'; };
      sw.addEventListener('pointerdown', (e) => { drag = true; sw.setPointerCapture(e.pointerId); e.preventDefault(); });
      sw.addEventListener('pointermove', (e) => { if (drag) move(e.clientX); });
      sw.addEventListener('pointerup', () => { drag = false; });
      scene.splitPosition = 0.5; sw.style.left = '50%';
    })();

    function anyOn() { document.body.classList.toggle('sat-on', dsS1.show || dsS2.show || dsFi.show || st.imgMode !== 'off'); }
    function bind(id, fn) { const el = $(id); if (el) el.onchange = () => { fn(el); anyOn(); }; return el; }
    bind('s1On', (el) => { dsS1.show = el.checked; });
    bind('dnbrOn', (el) => { dsS2.show = el.checked; });
    bind('firmsOn', (el) => { dsFi.show = el.checked; });
    bind('s2Mode', (el) => setImg(el.value));

    function card(html) {
      const c = $('card'); c.innerHTML = '<button class="x" aria-label="Close card" type="button">&times;</button>' + html; c.hidden = false; c.scrollTop = 0;
      c.querySelector('.x').onclick = () => { c.hidden = true; };
    }
    const CAVEAT = '<p class="kicker">Supporting context only, never proof of who controls the ground. 10&ndash;20&nbsp;m pixels: no troops or vehicles are visible. Radar change also comes from rain, frozen or thawing ground, ploughing and harvest. Contains modified Copernicus Sentinel data 2026.</p>';
    function openS1(p) {
      card('<div class="kicker">Sentinel-1 radar change &middot; ' + esc(p.period === 'month' ? 'monthly baseline' : 'recent pair') + '</div><h2>Radar ' + esc(p.direction) + ' ' + esc(p.area_ha) + ' ha</h2>' +
        '<div class="meta"><span class="pill" style="background:' + (p.direction === 'increase' ? COL.inc : COL.dec) + '">' + esc(p.before) + ' &rarr; ' + esc(p.after) + '</span>' +
        '<span>VV ' + (p.d_vv_db > 0 ? '+' : '') + esc(p.d_vv_db) + ' dB</span><span>VH ' + (p.d_vh_db > 0 ? '+' : '') + esc(p.d_vh_db) + ' dB</span>' +
        (p.dist_line_km != null ? '<span>' + esc(p.dist_line_km) + ' km from our line</span>' : '') + '</div>' +
        '<p>Mean log-ratio change of terrain-corrected backscatter on the same orbit track. Both polarisations moved the same way by at least 3 dB.</p>' + CAVEAT +
        '<div class="kicker">' + esc(p.id) + ' &middot; Sentinel-1 RTC via Microsoft Planetary Computer</div>');
    }
    function openS2(p) {
      card('<div class="kicker">Sentinel-2 burn / vegetation-loss signal</div><h2>dNBR ' + esc(p.dnbr) + ' over ' + esc(p.area_ha) + ' ha</h2>' +
        '<div class="meta"><span class="pill" style="background:' + COL.burn + '">' + esc(p.before) + ' &rarr; ' + esc(p.after) + '</span><span>' + esc(p.dist_line_km) + ' km from our line</span></div>' +
        '<p>Drop in the Normalised Burn Ratio between two clear scenes (threshold 0.27). Could be fire, shelling, or harvest and ploughing.</p>' + CAVEAT +
        '<div class="kicker">' + esc(p.id) + ' &middot; Sentinel-2 L2A via Element84 Earth Search</div>');
    }
    function openFi(p) {
      card('<div class="kicker">NASA FIRMS active fire</div><h2>Hotspot ' + esc(p.date) + ' ' + esc(p.time) + ' UTC</h2>' +
        '<div class="meta"><span class="pill" style="background:' + COL.fire + '">' + esc(p.sensor) + '</span><span>Confidence ' + esc(p.confidence) + '</span><span>FRP ' + esc(p.frp) + ' MW</span><span>' + esc(p.dist_line_km) + ' km from our line</span></div>' +
        '<p>A thermal anomaly in a 375&nbsp;m (VIIRS) or 1&nbsp;km (MODIS) pixel. Fires near the front come from strikes, burning vehicles or buildings, and field or grass burning alike.</p>' +
        '<p class="kicker">We acknowledge the use of data and imagery from NASA&rsquo;s Fire Information for Resource Management System (FIRMS), part of NASA&rsquo;s Earth Science Data and Information System (ESDIS).</p>' +
        '<div class="kicker">' + esc(p.id) + '</div>');
    }
    function pick(p) {
      if (!C.defined(p)) return null; const id = p.id && (p.id.id || p.id);
      if (typeof id !== 'string' || id.indexOf('sat:') !== 0) return null;
      const parts = id.split(':'), key = parts[2];
      if (parts[1] === 's1' && dsS1.show) return { kind: 's1', data: st.s1[key] };
      if (parts[1] === 's2' && dsS2.show) return { kind: 's2', data: st.s2[key] };
      if (parts[1] === 'fi' && dsFi.show) return { kind: 'fi', data: st.fi[key] };
      return null;
    }
    function open(h) { if (!h || !h.data) return; if (h.kind === 's1') openS1(h.data); else if (h.kind === 's2') openS2(h.data); else openFi(h.data); }
    function hitKey(h) { return 'sat:' + h.kind + ':' + (h.data && h.data.id); }
    function hitLabel(h) { const p = h.data || {}; return h.kind === 's1' ? 'Radar change ' + p.area_ha + ' ha (' + p.before + '\u2192' + p.after + ')' : h.kind === 's2' ? 'Burn signal ' + p.area_ha + ' ha' : 'FIRMS hotspot ' + p.date; }
    function isBackground(h) { return h.kind === 's1' || h.kind === 's2'; }

    async function load() {
      const get = (f) => fetch(BASE + f, { cache: 'no-cache' }).then((r) => r.ok ? r.json() : null).catch(() => null);
      const [meta, s1, s2, fi] = await Promise.all([get('meta.json'), get('s1_change.geojson'), get('s2_dnbr.geojson'), get('firms.geojson')]);
      st.meta = meta;
      if (s1) s1.features.forEach((f) => { st.s1[f.properties.id] = f.properties; addPoly(dsS1, f, 'sat:s1:', f.properties.direction === 'increase' ? COL.inc : COL.dec, f.properties.near_line ? 0.62 : 0.35); });
      if (s2) s2.features.forEach((f) => { st.s2[f.properties.id] = f.properties; addPoly(dsS2, f, 'sat:s2:', COL.burn, 0.55); });
      if (fi) fi.features.forEach((f) => {
        const p = f.properties; st.fi[p.id] = p; const c = f.geometry.coordinates;
        fireDots.push(dsFi.entities.add({ id: 'sat:fi:' + p.id, position: C.Cartesian3.fromDegrees(c[0], c[1]),
          point: { pixelSize: 8, color: C.Color.fromCssColorString(COL.fire), outlineColor: C.Color.fromCssColorString('#7a1d00'), outlineWidth: 2,
            heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
            distanceDisplayCondition: new C.DistanceDisplayCondition(0, 1500000) } }));
      });
      const info = $('satInfo');
      if (info && meta) {
        const s1m = meta.sentinel1 || {}, s2m = meta.sentinel2 || {};
        info.innerHTML = 'S1: ' + esc((s1m.pairs || []).map((x) => x.before + '\u2192' + s1m.after).join(', ') || 'n/a') +
          ' &middot; S2: ' + esc(s2m.before ? s2m.before.date + ' / ' + s2m.after.date : (s2m.after ? s2m.after.date : 'none clear')) +
          ' &middot; FIRMS 7&nbsp;d: ' + esc((meta.firms || {}).hotspots);
      }
      ['s1On', 'dnbrOn', 'firmsOn'].forEach((id) => { const el = $(id); if (el) el.dispatchEvent(new Event('change')); });
      const m = $('s2Mode'); if (m) setImg(m.value);
    }
    const ready = load().catch((e) => { console.warn('satellite layers failed', e); if (hooks && hooks.toast) hooks.toast('Satellite layers failed to load.'); });
    return { pick, open, hitKey, hitLabel, isBackground, setImg, ready, debug: () => ({ s1: Object.keys(st.s1).length, s2: Object.keys(st.s2).length, fi: Object.keys(st.fi).length, shownFire: fireDots.filter((d) => d.show).length, marks: marks.length, shownMarks: marks.filter((d) => d.show && d.entityCollection.owner.show).length, img: st.imgMode, meta: !!st.meta }) };
  }
  global.WarSat = { init: init };
})(window);
