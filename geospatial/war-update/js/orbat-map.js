/* GeoKnight GIS - Daily War Update: unit symbols on the globe (task organization layer).
   Data: layers/orbat/orbat_map.json (scripts/orbat/build_orbat.py). Each unit is drawn once at a SCHEMATIC position: its last
   reported area (named locality, else the middle of its direction), generalized to a ~5 km grid cell, then placed inside its
   own side's rear area of its direction (0-40 km behind the front line, never across it or in the gray zone), deeper for higher
   echelons, and pushed back/sideways when symbols would overlap. Only reports at least 72 hours old; brigade/regiment and above.
   Symbols: APP-6 / MIL-STD-2525 via self-hosted milsymbol; neutral frame for both sides, fill colour = side identity (UA blue,
   RU red), never friend/hostile. Solid frame = anchored to a named locality, dashed = direction level.
   Declutter on screen: units are shown highest echelon first and a symbol is hidden while it would overlap one already shown,
   so zooming in reveals more; horizon-culled each frame; paints on demand (requestRender). */
(function (global) {
  'use strict';
  const HIDE_H = 3200000;  // above this camera height the layer hides entirely
  const $ = (id) => document.getElementById(id);

  function init(viewer, hooks) {
    const C = global.Cesium, scene = viewer.scene, O = global.WarOrbat;
    if (!O) return null;
    const U = O.util, esc = U.esc;
    const ds = new C.CustomDataSource('orbat-units');
    viewer.dataSources.add(ds);
    ds.show = false;
    const occ = new C.EllipsoidalOccluder(C.Ellipsoid.WGS84, C.Cartesian3.ZERO);
    const st = { on: false, data: null, loading: null, units: [], shown: 0 };
    const paint = (ms) => { if (global.__boostRender) global.__boostRender(ms || 600); else scene.requestRender(); };
    const ECH_RANK = { regiment: 0, brigade: 0, division: 1, corps: 2, army: 3, group: 4 };

    function canvasFor(sy) {
      const opts = O.symOpts(sy, { size: 20, uniqueDesignation: sy.short, infoColor: '#ffffff', infoSize: 46, outlineWidth: 4, outlineColor: 'rgba(6,16,31,0.92)', frameColor: '#06101f' });
      const m = new global.ms.Symbol(O.sidc(sy, sy.map.precision === 'axis' ? 'A' : 'P'), opts);
      return { canvas: m.asCanvas(Math.min(2, global.devicePixelRatio || 1)), anchor: m.getAnchor(), size: m.getSize() };
    }

    function build(d) {
      ds.entities.suspendEvents();
      ds.entities.removeAll();
      st.units = [];
      d.symbols.forEach((sy) => {
        const r = canvasFor(sy);
        const e = ds.entities.add({
          position: C.Cartesian3.fromDegrees(sy.map.pos[0], sy.map.pos[1], 0),
          billboard: { image: r.canvas, width: r.size.width, height: r.size.height, horizontalOrigin: C.HorizontalOrigin.LEFT, verticalOrigin: C.VerticalOrigin.TOP,
            pixelOffset: new C.Cartesian2(-r.anchor.x, -r.anchor.y), disableDepthTestDistance: Number.POSITIVE_INFINITY,
            scaleByDistance: new C.NearFarScalar(6e4, 1.0, 1.2e6, 0.7), pixelOffsetScaleByDistance: new C.NearFarScalar(6e4, 1.0, 1.2e6, 0.7) }
        });
        e.__orbat = { kind: 'unit', sym: sy };
        e.__box = { w: r.size.width, h: r.size.height, ax: r.anchor.x, ay: r.anchor.y };
        e.__prio = (ECH_RANK[sy.echelon] || 0) * 10 + (sy.side === 'ua' ? 1 : 0);   // higher echelon first; UA/RU alternate at equal rank
        st.units.push(e);
      });
      st.order = st.units.slice().sort((a, b) => b.__prio - a.__prio || a.__orbat.sym.id.localeCompare(b.__orbat.sym.id));
      ds.entities.resumeEvents();
      cull();
    }

    function camH() { return scene.globe.ellipsoid.cartesianToCartographic(viewer.camera.positionWC).height; }
    // Horizon cull + screen-space declutter (greedy: senior units first, hide what would overlap a symbol already shown).
    function cull() {
      if (!st.on || !st.data) return;
      const h = camH();
      ds.show = h < HIDE_H;
      if (!ds.show) return;
      occ.cameraPosition = viewer.camera.positionWC;
      const t = viewer.clock.currentTime, sc = h < 6e4 ? 1.0 : h > 1.2e6 ? 0.7 : 1.0 - 0.3 * (h - 6e4) / 1.14e6;
      const boxes = [];
      let n = 0;
      for (const e of st.order) {
        let vis = false;
        const pos = e.position.getValue(t);
        if (pos && occ.isPointVisible(pos)) {
          const w = C.SceneTransforms.worldToWindowCoordinates(scene, pos);
          if (w) {
            const b = e.__box, x0 = w.x - b.ax * sc, y0 = w.y - b.ay * sc, x1 = x0 + b.w * sc, y1 = y0 + b.h * sc;
            vis = true;
            for (let i = 0; i < boxes.length; i++) { const q = boxes[i]; if (x0 < q[2] && x1 > q[0] && y0 < q[3] && y1 > q[1]) { vis = false; break; } }
            if (vis) boxes.push([x0 - 1, y0 - 1, x1 + 1, y1 + 1]);
          }
        }
        e.show = vis; if (vis) n++;
      }
      st.shown = n;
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
        '<div class="obleg-row">' + ex('ru', 'axis') + 'dashed = direction level (no village named)</div>' +
        '<div class="kicker">Colour shows which side a unit belongs to, not a judgment; same neutral frame for both. ' + n + ' units (' + loc + ' tied to a named locality). ' +
        'Symbol position is schematic within its direction: on its own side of the front, deeper for higher echelons and spread so symbols do not overlap; the last reported area is generalized to ~5 km. ' +
        'Reports are delayed (at least 72 h old). Zoom in to show more units. As of ' + esc(U.fmtDate(d.as_of)) + '. <a href="methodology.html#orbat-map">How symbols are placed</a></div>';
    }

    // ---- card ----
    function symImg(sy) {
      try { return '<img class="ob-sym obc-sym" alt="" src="' + new global.ms.Symbol(O.sidc(sy, sy.map.precision === 'axis' ? 'A' : 'P'), O.symOpts(sy, { size: 30 })).toDataURL() + '">'; } catch (e) { return ''; }
    }
    function open(hit) {
      const card = $('card'); if (!card) return;
      const sy = hit.sym, m = sy.map;
      const where = m.precision === 'locality'
        ? 'Near <b>' + esc(m.area) + '</b> (named locality, reported ' + esc(U.fmtDate(m.date)) + ')'
        : '<b>' + esc(m.area) + '</b> (direction only; schematic spot in that sector, dashed frame)';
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
        '<dt>Reported area</dt><dd>' + where + '</dd><dt>Confidence</dt><dd>' + U.gradeTag(sy.grade) + ' ' + esc((U.GRADE[sy.grade] || '').replace(/^[A-D] - /, '')) + '</dd></dl>' +
        '<p class="kicker ob-guard">Symbol position is schematic within the sector: it is placed on this side of the front, deeper for higher echelons and moved so symbols do not overlap, so it is displaced on purpose (here ' + esc(String(m.shift_km || 0)) + ' km from its preferred spot, ' + esc(String(m.depth_km)) + ' km behind the line). The last reported area it starts from is only generalized to ~5 km, and reports are delayed (at least 72 hours old). It is not the unit\u2019s current location or strength. Colour = side, not a judgment.</p>' +
        '<h3>Sources (' + sy.sightings.length + ')</h3><ul class="obc-src">' + srcLi + '</ul>' +
        '<p class="kicker">Whole tree for this direction: <a href="orbat/?sector=' + encodeURIComponent(sy.sector) + '&amp;side=' + esc(sy.side) + '">Task organization page</a> &middot; <a href="methodology.html#orbat-map">Method</a></p>';
      card.hidden = false; card.scrollTop = 0;
      card.querySelector('.x').onclick = () => { card.hidden = true; };
      if (hooks && hooks.onOpen) hooks.onOpen();
    }
    function pick(p) { const e = p && p.id; return e && e.__orbat ? e.__orbat : null; }
    const hitKey = (h) => 'ob:' + h.sym.id;
    const hitLabel = (h) => 'Unit: ' + h.sym.short + ' (' + U.SIDE[h.sym.side] + ')';

    const cb = $('orbatOn');
    if (cb) { cb.addEventListener('change', () => setOn(cb.checked)); if (cb.checked) setTimeout(() => setOn(true), 1200); }
    return { pick: pick, open: open, hitKey: hitKey, hitLabel: hitLabel, setOn: setOn, state: () => st, ready: () => st.loading };
  }
  global.WarOrbatMap = { init: init };
})(window);
