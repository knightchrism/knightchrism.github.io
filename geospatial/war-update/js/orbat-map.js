/* GeoKnight GIS - Daily War Update: unit symbols on the globe (task organization layer).
   Data: layers/orbat/orbat_map.json (scripts/orbat/build_orbat.py). Each unit is drawn once, at the grid cell (~5 km,
   0.05 x 0.075 deg) of its most recent reported locality, or the middle of its reported direction ("axis" level, dashed
   frame). Only reports at least 72 hours old; brigade/regiment and above. Symbols: APP-6 / MIL-STD-2525 via self-hosted
   milsymbol; neutral frame for both sides, fill colour = side identity (UA blue, RU red), never friend/hostile.
   Declutter: units sharing a cell fan out in screen space (UA left, RU right); at mid zoom only the senior few per cell
   and side show, with a "+N more" tag; zoomed out, each cell shows one symbol per side with a count; hidden when the
   camera is very high. Horizon-culled each frame; paints on demand (requestRender). */
(function (global) {
  'use strict';
  const FAN_H = 160000;    // camera height (m) below which every unit in a cell is drawn
  const MID_H = 600000;    // between FAN_H and this: the MID_K senior units per cell and side, plus a "+N more" tag
  const MID_K = 3;
  const HIDE_H = 3200000;  // above this the layer hides entirely
  const COL_N = 6, ROW_H = 30, COL_W = 104;
  const $ = (id) => document.getElementById(id);

  function init(viewer, hooks) {
    const C = global.Cesium, scene = viewer.scene, O = global.WarOrbat;
    if (!O) return null;
    const U = O.util, esc = U.esc;
    const ds = new C.CustomDataSource('orbat-units');
    viewer.dataSources.add(ds);
    ds.show = false;
    const occ = new C.EllipsoidalOccluder(C.Ellipsoid.WGS84, C.Cartesian3.ZERO);
    const st = { on: false, data: null, loading: null, mode: 'fan', units: [], aggs: [], mores: [], cells: {} };
    const paint = (ms) => { if (global.__boostRender) global.__boostRender(ms || 600); else scene.requestRender(); };
    const ECH_RANK = { regiment: 0, brigade: 1, division: 2, corps: 3, army: 4, group: 5 };

    function canvasFor(sy, label, extra) {
      const opts = O.symOpts(sy, Object.assign({ size: 20, uniqueDesignation: label, infoColor: '#ffffff', infoSize: 46, outlineWidth: 4, outlineColor: 'rgba(6,16,31,0.92)', frameColor: '#06101f' }, extra || {}));
      const m = new global.ms.Symbol(O.sidc(sy, sy.map.precision === 'axis' ? 'A' : 'P'), opts);
      return { canvas: m.asCanvas(Math.min(2, global.devicePixelRatio || 1)), anchor: m.getAnchor(), size: m.getSize() };
    }

    function build(d) {
      ds.entities.suspendEvents();
      ds.entities.removeAll();
      st.units = []; st.aggs = []; st.mores = []; st.cells = {};
      d.symbols.forEach((sy) => { const k = sy.map.pos.join(','); (st.cells[k] = st.cells[k] || []).push(sy); });
      Object.keys(st.cells).sort().forEach((k) => {
        const list = st.cells[k];
        const [lon, lat] = list[0].map.pos;
        const pos = C.Cartesian3.fromDegrees(lon, lat, 0);
        ['ua', 'ru'].forEach((side) => {
          const mine = list.filter((s) => s.side === side).sort((a, b) => (ECH_RANK[b.echelon] - ECH_RANK[a.echelon]) || a.short.localeCompare(b.short, 'en', { numeric: true }));
          if (!mine.length) return;
          const dir = side === 'ua' ? -1 : 1;
          mine.forEach((sy, i) => {
            const col = Math.floor(i / COL_N), row = i % COL_N;
            const r = canvasFor(sy, sy.short);
            const rows = Math.min(COL_N, mine.length);
            const ox = dir * (COL_W / 2 + col * COL_W) - r.anchor.x + (dir < 0 ? -10 : 18);
            const oy = (row - (rows - 1) / 2) * ROW_H - r.anchor.y;
            const e = ds.entities.add({
              position: pos,
              billboard: { image: r.canvas, width: r.size.width, height: r.size.height, horizontalOrigin: C.HorizontalOrigin.LEFT, verticalOrigin: C.VerticalOrigin.TOP,
                pixelOffset: new C.Cartesian2(ox, oy), disableDepthTestDistance: Number.POSITIVE_INFINITY,
                scaleByDistance: new C.NearFarScalar(6e4, 1.1, 1.2e6, 0.75), pixelOffsetScaleByDistance: new C.NearFarScalar(6e4, 1.1, 1.2e6, 0.75) }
            });
            e.__orbat = { kind: 'unit', sym: sy };
            e.__rank = i;
            st.units.push(e);
          });
          if (mine.length > MID_K) {
            const rows = Math.min(COL_N, mine.length);
            const m = ds.entities.add({
              position: pos,
              label: { text: '+' + (mine.length - MID_K) + ' more', font: '600 12px system-ui, sans-serif', fillColor: C.Color.WHITE, outlineColor: C.Color.fromCssColorString('#06101f'), outlineWidth: 3,
                style: C.LabelStyle.FILL_AND_OUTLINE, horizontalOrigin: dir < 0 ? C.HorizontalOrigin.RIGHT : C.HorizontalOrigin.LEFT, verticalOrigin: C.VerticalOrigin.CENTER,
                pixelOffset: new C.Cartesian2(dir * (COL_W / 2 + 4), (MID_K - (rows - 1) / 2) * ROW_H), disableDepthTestDistance: Number.POSITIVE_INFINITY,
                scaleByDistance: new C.NearFarScalar(6e4, 1.1, 1.2e6, 0.75), pixelOffsetScaleByDistance: new C.NearFarScalar(6e4, 1.1, 1.2e6, 0.75) }
            });
            m.__orbat = { kind: 'cell', side: side, list: mine, sym: mine[0] };
            st.mores.push(m);
          }
          // zoomed-out stand-in: the senior unit plus a count
          const top = mine[0];
          const r = canvasFor(top, mine.length > 1 ? top.short + ' +' + (mine.length - 1) : top.short);
          const e = ds.entities.add({
            position: pos,
            billboard: { image: r.canvas, width: r.size.width, height: r.size.height, horizontalOrigin: C.HorizontalOrigin.LEFT, verticalOrigin: C.VerticalOrigin.TOP,
              pixelOffset: new C.Cartesian2((dir < 0 ? -r.size.width - 6 : 6) + (dir < 0 ? 0 : 0), -r.anchor.y), disableDepthTestDistance: Number.POSITIVE_INFINITY,
              scaleByDistance: new C.NearFarScalar(4e5, 1.0, 3e6, 0.7) }
          });
          e.__orbat = { kind: 'cell', side: side, list: mine, sym: top };
          st.aggs.push(e);
        });
      });
      ds.entities.resumeEvents();
      cull();
    }

    function camH() { return scene.globe.ellipsoid.cartesianToCartographic(viewer.camera.positionWC).height; }
    function cull() {
      if (!st.on || !st.data) return;
      const h = camH();
      ds.show = h < HIDE_H;
      if (!ds.show) return;
      const mode = h < FAN_H ? 'fan' : h < MID_H ? 'mid' : 'agg';
      st.mode = mode;
      occ.cameraPosition = viewer.camera.positionWC;
      const t = viewer.clock.currentTime;
      for (const e of st.units) e.show = (mode === 'fan' || (mode === 'mid' && e.__rank < MID_K)) && occ.isPointVisible(e.position.getValue(t));
      for (const e of st.mores) e.show = mode === 'mid' && occ.isPointVisible(e.position.getValue(t));
      for (const e of st.aggs) e.show = mode === 'agg' && occ.isPointVisible(e.position.getValue(t));
    }
    scene.preRender.addEventListener(() => { if (st.on && st.data) cull(); });

    function load() {
      if (st.loading) return st.loading;
      st.loading = Promise.all([O.getJSON('orbat_map.json'), O.loadMs()]).then(([d]) => { st.data = d; build(d); paint(800); setLegend(d); return d; })
        .catch((e) => { st.loading = null; if (hooks && hooks.toast) hooks.toast('Unit symbols failed to load'); throw e; });
      return st.loading;
    }
    function setOn(v) {
      st.on = !!v;
      const leg = $('obLegend'); if (leg) leg.hidden = !st.on;
      if (st.on) load().then(() => { cull(); paint(600); }).catch(() => {});
      else { ds.show = false; paint(300); }
    }
    function setLegend(d) {
      const leg = $('obLegend'); if (!leg) return;
      const ex = (side, prec) => {
        const sy = { side: side, type: 'mech', echelon: 'brigade', map: { precision: prec } };
        try { return '<img alt="" class="obleg-sym" src="' + new global.ms.Symbol(O.sidc(sy, prec === 'axis' ? 'A' : 'P'), O.symOpts(sy, { size: 16, frameColor: '#06101f' })).toDataURL() + '">'; } catch (e) { return ''; }
      };
      const n = d.symbols.length, loc = d.symbols.filter((s) => s.map.precision === 'locality').length;
      leg.innerHTML = '<div class="obleg-row">' + ex('ua', 'locality') + 'Ukraine ' + ex('ru', 'locality') + 'Russia</div>' +
        '<div class="obleg-row">' + ex('ru', 'axis') + 'dashed = direction only (axis-level)</div>' +
        '<div class="kicker">Colour shows which side a unit belongs to, not a judgment; same neutral frame for both. ' + n + ' units (' + loc + ' at a named locality). ' +
        'Approximate (~5 km cell) and delayed (reports &ge;72 h old). As of ' + esc(U.fmtDate(d.as_of)) + '. <a href="methodology.html#orbat-map">How symbols are placed</a></div>';
    }

    // ---- card ----
    function symImg(sy) {
      try { return '<img class="ob-sym obc-sym" alt="" src="' + new global.ms.Symbol(O.sidc(sy, sy.map.precision === 'axis' ? 'A' : 'P'), O.symOpts(sy, { size: 30 })).toDataURL() + '">'; } catch (e) { return ''; }
    }
    function open(hit) {
      const card = $('card'); if (!card) return;
      if (hit.kind === 'cell') {
        const head = hit.list.length + (hit.side === 'ua' ? ' Ukrainian' : ' Russian') + ' unit' + (hit.list.length > 1 ? 's' : '') + ' here';
        card.innerHTML = '<button class="x" aria-label="Close card" type="button">&times;</button><div class="kicker">Unit symbols &middot; ' + esc(hit.sym.sector_name) + '</div><h2>' + esc(head) + '</h2>' +
          '<ul class="obc-list">' + hit.list.map((sy, i) => '<li><button type="button" class="obc-pick" data-i="' + i + '">' + symImg(sy) + '<span><b>' + esc(sy.short) + '</b> ' + esc(sy.name) + '</span></button></li>').join('') + '</ul>' +
          '<p class="kicker">Zoom in to see each unit separately.</p>';
        card.hidden = false; card.scrollTop = 0;
        card.querySelector('.x').onclick = () => { card.hidden = true; };
        card.querySelectorAll('.obc-pick').forEach((b) => { b.onclick = () => open({ kind: 'unit', sym: hit.list[+b.dataset.i] }); });
        if (hooks && hooks.onOpen) hooks.onOpen();
        return;
      }
      const sy = hit.sym, m = sy.map;
      const where = m.precision === 'locality'
        ? 'Near <b>' + esc(m.area) + '</b> (named locality, reported ' + esc(U.fmtDate(m.date)) + ')'
        : '<b>' + esc(m.area) + '</b> (direction only; drawn at the middle of that stretch of front, dashed frame)';
      const srcLi = sy.sightings.map((s) => {
        const src = sy.sources[s.source] || {};
        return '<li><span class="ob-sdate">' + esc(U.fmtDate(s.date)) + '</span>' + U.sg(s.group) + U.gradeTag(s.grade) +
          '<p class="ob-note">' + esc(s.note) + '</p><a href="' + esc(U.safeUrl(src.url)) + '" target="_blank" rel="noopener noreferrer">' + esc(src.publisher || s.source) + ': ' + esc(src.title || '') + '</a></li>';
      }).join('');
      card.innerHTML = '<button class="x" aria-label="Close card" type="button">&times;</button>' +
        '<div class="kicker">Unit symbol &middot; ' + esc(U.SIDE[sy.side]) + ' &middot; ' + esc(sy.sector_name) + '</div>' +
        '<div class="obc-head">' + symImg(sy) + '<h2>' + esc(sy.name) + ' <span class="obc-short">' + esc(sy.short) + '</span></h2></div>' +
        '<dl class="obc-dl"><dt>Side</dt><dd>' + esc(U.SIDE[sy.side]) + '</dd><dt>Echelon</dt><dd>' + esc(U.ECH[sy.echelon] || sy.echelon) + '</dd>' +
        '<dt>Parent</dt><dd>' + esc(sy.parent_name || 'not stated in the sources') + '</dd>' +
        '<dt>Last reported</dt><dd>' + esc(U.fmtDate(sy.last_reported)) + ' <span class="ob-status ob-' + esc(sy.status) + '">' + esc(U.STATUS[sy.status] || sy.status) + '</span></dd>' +
        '<dt>Area</dt><dd>' + where + '</dd><dt>Confidence</dt><dd>' + U.gradeTag(sy.grade) + ' ' + esc((U.GRADE[sy.grade] || '').replace(/^[A-D] - /, '')) + '</dd></dl>' +
        '<p class="kicker ob-guard">Position is approximate (snapped to a ~5 km grid cell) and delayed (only reports at least 72 hours old). It marks where sources last placed the unit, not its current location or strength. Colour = side, not a judgment.</p>' +
        '<h3>Sources (' + sy.sightings.length + ')</h3><ul class="obc-src">' + srcLi + '</ul>' +
        '<p class="kicker">Whole tree for this direction: <a href="orbat/?sector=' + encodeURIComponent(sy.sector) + '&amp;side=' + esc(sy.side) + '">Task organization page</a> &middot; <a href="methodology.html#orbat-map">Method</a></p>';
      card.hidden = false; card.scrollTop = 0;
      card.querySelector('.x').onclick = () => { card.hidden = true; };
      if (hooks && hooks.onOpen) hooks.onOpen();
    }
    function pick(p) { const e = p && p.id; return e && e.__orbat ? e.__orbat : null; }
    const hitKey = (h) => 'ob:' + (h.kind === 'cell' ? 'cell:' + h.side + ':' + h.sym.map.pos.join(',') : h.sym.id);
    const hitLabel = (h) => h.kind === 'cell' ? h.list.length + ' ' + (h.side === 'ua' ? 'Ukrainian' : 'Russian') + ' unit(s) here' : 'Unit: ' + h.sym.short + ' (' + U.SIDE[h.sym.side] + ')';

    const cb = $('orbatOn');
    if (cb) { cb.addEventListener('change', () => setOn(cb.checked)); if (cb.checked) setTimeout(() => setOn(true), 1200); }
    return { pick: pick, open: open, hitKey: hitKey, hitLabel: hitLabel, setOn: setOn, state: () => st, ready: () => st.loading };
  }
  global.WarOrbatMap = { init: init };
})(window);
