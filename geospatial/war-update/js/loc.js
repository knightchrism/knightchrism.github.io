/* GeoKnight GIS - Lines of communication (railways, major roads, bridges, airfields, seaports).
   Data: (c) OpenStreetMap contributors, ODbL 1.0, built by scripts/build_loc.py. Same-origin files only, lazy-loaded per layer. */
(function (global) {
  'use strict';
  const C = Cesium;
  const WL = global.WarLines, D2R_ = Math.PI / 180;
  const BASE = 'layers/loc/';
  const OSM_CREDIT = 'Lines of communication: &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL).';
  const LAYERS = {
    rail:     { file: 'rail.geojson',     label: 'Railways',     el: 'locRail' },
    roads:    { file: 'roads.geojson',    label: 'Major roads',  el: 'locRoads' },
    bridges:  { file: 'bridges.geojson',  label: 'Bridges',      el: 'locBridges' },
    airports: { file: 'airports.geojson', label: 'Airfields',    el: 'locAir' },
    ports:    { file: 'ports.geojson',    label: 'Seaports',     el: 'locPorts' }
  };
  const PREFIX = { rw: 'rail', rd: 'roads', br: 'bridges', ap: 'airports', pt: 'ports' };
  // muted styling: should not compete with event markers (bright) or the yellow front line
  const STYLE = {
    rail1: { color: '#c7aef5', gap: '#2e2250', width: 2.4, alpha: 0.9 },
    rail2: { color: '#b39fe0', gap: '#2e2250', width: 1.6, alpha: 0.7 },
    road1: { color: '#e39a63', width: 2.4, alpha: 0.85 },
    road2: { color: '#d8b98f', width: 1.4, alpha: 0.6 },
    bridge: { color: '#5fe3ea', width: 4.5, alpha: 0.95 },
    sel: { color: '#ffffff', width: 6, alpha: 1 }
  };
  const AIR = { civil: '#a9c8ff', military: '#c5db6e', joint: '#e6d47a' };
  const PORT = '#43d1c1';
  const LV = { t1: 3, t2: 7 };   // imagery tile levels at which tier-1 / tier-2 lines appear
  const H_TIER2_LINES = 900000, H_TIER1_LINES = 7000000;
  const DDC = { bridges: [350000, 1200000], airports: [700000, 3000000], ports: [1300000, 5000000] };   // [tier2 max, tier1 max] camera distance

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function icon(kind, color, big) {
    const S = big ? 30 : 24, m = S / 2, r = big ? 9 : 7;
    const cv = document.createElement('canvas'); cv.width = cv.height = S;
    const g = cv.getContext('2d'); g.translate(m, m); g.lineJoin = 'round'; g.lineCap = 'round';
    g.fillStyle = 'rgba(7,21,42,0.92)'; g.strokeStyle = color; g.lineWidth = 2;
    if (kind === 'bridge') {                      // arch over a deck
      g.beginPath(); g.rect(-r, -r * 0.75, r * 2, r * 1.5); g.fill();
      g.beginPath(); g.moveTo(-r * 0.95, r * 0.35); g.lineTo(r * 0.95, r * 0.35); g.moveTo(-r * 0.8, r * 0.35); g.quadraticCurveTo(0, -r * 1.05, r * 0.8, r * 0.35);
      g.moveTo(-r * 0.4, r * 0.35); g.lineTo(-r * 0.4, -r * 0.12); g.moveTo(r * 0.4, r * 0.35); g.lineTo(r * 0.4, -r * 0.12); g.stroke();
    } else if (kind === 'air') {                  // ring + runway cross
      g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(-r * 0.55, r * 0.55); g.lineTo(r * 0.55, -r * 0.55); g.moveTo(-r * 0.55, -r * 0.2); g.lineTo(r * 0.2, r * 0.55); g.lineWidth = 2.2; g.stroke();
    } else {                                      // anchor in a rounded square
      g.beginPath(); g.rect(-r, -r, r * 2, r * 2); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(0, -r * 0.6); g.lineTo(0, r * 0.6); g.moveTo(-r * 0.4, -r * 0.3); g.lineTo(r * 0.4, -r * 0.3);
      g.moveTo(-r * 0.6, r * 0.15); g.quadraticCurveTo(-r * 0.5, r * 0.65, 0, r * 0.62); g.quadraticCurveTo(r * 0.5, r * 0.65, r * 0.6, r * 0.15); g.lineWidth = 1.6; g.stroke();
    }
    return cv.toDataURL();
  }

  function osmUrl(o) {
    if (!o) return null;
    const t = o[0], n = Number(o.slice(1)); if (!isFinite(n)) return null;
    if (t === 'w') return 'https://www.openstreetmap.org/way/' + n;
    if (t === 'n') return 'https://www.openstreetmap.org/node/' + n;
    if (t === 'r') return 'https://www.openstreetmap.org/relation/' + n;
    if (t === 'a') return n % 2 === 0 ? 'https://www.openstreetmap.org/way/' + (n / 2) : 'https://www.openstreetmap.org/relation/' + ((n - 1) / 2);
    return null;
  }

  // km from point to a list of [lon,lat] lines (local equirectangular; fine for 10 km tests)
  function distKm(lon, lat, lines) {
    const kx = 111.32 * Math.cos(lat * Math.PI / 180), ky = 110.57;
    let best = Infinity;
    for (const L of lines) {
      if (L.length === 1) { const dx = (L[0][0] - lon) * kx, dy = (L[0][1] - lat) * ky; best = Math.min(best, Math.hypot(dx, dy)); continue; }
      for (let i = 0; i < L.length - 1; i++) {
        const ax = (L[i][0] - lon) * kx, ay = (L[i][1] - lat) * ky, bx = (L[i + 1][0] - lon) * kx, by = (L[i + 1][1] - lat) * ky;
        const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
        let t = l2 ? -(ax * vx + ay * vy) / l2 : 0; t = Math.max(0, Math.min(1, t));
        best = Math.min(best, Math.hypot(ax + t * vx, ay + t * vy));
      }
    }
    return best;
  }
  function bboxOf(lines) {
    let w = 180, s = 90, e = -180, n = -90;
    lines.forEach((L) => L.forEach((c) => { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); }));
    return [w, s, e, n];
  }

  function init(viewer, hooks) {
    const scene = viewer.scene;
    const st = { on: {}, data: {}, loading: {}, prims: {}, feats: {}, selected: null, selPrim: null, credit: false, t0: {} };
    const bills = new C.BillboardCollection({ scene: scene });
    scene.primitives.add(bills);
    const billRecs = [];
    const icons = {
      bridge1: icon('bridge', STYLE.bridge.color, true), bridge2: icon('bridge', STYLE.bridge.color, false),
      air_civil1: icon('air', AIR.civil, true), air_civil2: icon('air', AIR.civil, false),
      air_military1: icon('air', AIR.military, true), air_military2: icon('air', AIR.military, false),
      air_joint1: icon('air', AIR.joint, true), air_joint2: icon('air', AIR.joint, false),
      port1: icon('port', PORT, true), port2: icon('port', PORT, false)
    };
    const H = () => viewer.camera.positionCartographic.height;
    let resolveReady; const ready = new Promise((r) => { resolveReady = r; });

    function addCredit() {
      if (st.credit) return; st.credit = true;
      try { const cd = viewer.creditDisplay; (cd.addStaticCredit || cd.addDefaultCredit).call(cd, new C.Credit(OSM_CREDIT, true)); } catch (e) { /* ignore */ }
    }

    // Lines are drawn into imagery tiles (js/linetiles.js): they drape on terrain at any exaggeration, never drop out while terrain
    // tiles stream, and are hidden on the far side by the globe. Imagery is not pickable, so clicks use pickAt() below.
    const css = (c, a) => C.Color.fromCssColorString(c).withAlpha(a).toCssColorString();
    function lset(id, parts, sty, minLevel) {
      const dash = sty.dash || null;
      const s = WL.makeSet({ id: id, minLevel: minLevel, dash: dash, style: function () {
        const o = { color: css(sty.color, sty.alpha), width: sty.width, dash: dash };
        if (sty.gap) o.casing = { color: css(sty.gap, sty.alpha), extra: 0 };
        return o;
      } });
      s.setParts(parts.map((p) => ({ c: p.coords, t: 1, id: p.id })));
      return s;
    }
    function lineLayer(sets, credit) {
      const r = WL.addLayer(viewer, sets, { maxLevel: 15, tileSize: 512 });
      return r.layer;
    }
    function linePrim(parts, sty, dash, z, minLevel) {
      const sets = [lset('x' + Math.random(), parts, Object.assign({}, sty, { dash: dash ? [10, 7] : null }), minLevel || 0)];
      const layer = lineLayer(sets);
      layer.show = false;
      return { layer: layer, sets: sets };
    }

    function buildLines(layer, gj) {
      const t1 = [], t2 = [];
      gj.features.forEach((f) => {
        const p = f.properties; p._layer = layer;
        const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
        p._lines = lines; st.feats[p.id] = p;
        lines.forEach((c) => (p.t === 1 ? t1 : t2).push({ id: 'loc:' + p.id, coords: c }));
      });
      if (layer === 'rail') st.prims.rail = [{ prim: linePrim(t1, STYLE.rail1, true, 4, LV.t1), maxH: H_TIER1_LINES }, { prim: linePrim(t2, STYLE.rail2, true, 3, LV.t2), maxH: H_TIER2_LINES }];
      else st.prims.roads = [{ prim: linePrim(t1, STYLE.road1, false, 2, LV.t1), maxH: H_TIER1_LINES }, { prim: linePrim(t2, STYLE.road2, false, 1, LV.t2), maxH: H_TIER2_LINES }];
    }
    function buildPoints(layer, gj) {
      const segs1 = [], segs2 = [];
      gj.features.forEach((f) => {
        const p = f.properties, c = f.geometry.coordinates; p._layer = layer; p._pt = c;
        p._lines = layer === 'bridges' && p.seg ? p.seg : [[c]];
        st.feats[p.id] = p;
        const key = layer === 'bridges' ? 'bridge' + p.t : layer === 'ports' ? 'port' + p.t : 'air_' + (p.status || 'civil') + p.t;
        const lim = DDC[layer][p.t === 1 ? 1 : 0];
        const b = bills.add({ position: C.Cartesian3.fromDegrees(c[0], c[1], 0), image: icons[key], width: p.t === 1 ? 22 : 17, height: p.t === 1 ? 22 : 17,
          heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY, verticalOrigin: C.VerticalOrigin.CENTER,
          distanceDisplayCondition: new C.DistanceDisplayCondition(0, lim), show: false, id: 'loc:' + p.id });
        billRecs.push({ b: b, layer: layer });
        if (layer === 'bridges' && p.seg) p.seg.forEach((s) => (p.t === 1 ? segs1 : segs2).push({ id: 'loc:' + p.id, coords: s }));
      });
      if (layer === 'bridges') st.prims.bridges = [{ prim: linePrim(segs1, STYLE.bridge, false, 6, 6), maxH: 1200000 }, { prim: linePrim(segs2, STYLE.bridge, false, 6, 8), maxH: 350000 }];
    }

    async function load(layer) {
      if (st.data[layer]) return st.data[layer];
      if (st.loading[layer]) return st.loading[layer];
      const t0 = performance.now();
      st.loading[layer] = fetch(BASE + LAYERS[layer].file).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((gj) => {
        if (layer === 'rail' || layer === 'roads') buildLines(layer, gj); else buildPoints(layer, gj);
        st.data[layer] = gj; st.t0[layer] = Math.round(performance.now() - t0); addCredit(); apply();
        return gj;
      }).catch((e) => { st.loading[layer] = null; console.warn('LOC layer failed', layer, e); if (hooks && hooks.toast) hooks.toast(LAYERS[layer].label + ' layer failed to load.'); throw e; });
      return st.loading[layer];
    }

    function apply() {
      const h = H();
      Object.keys(st.prims).forEach((layer) => (st.prims[layer] || []).forEach((x) => { if (x.prim) x.prim.layer.show = !!st.on[layer]; }));
    }
    // per-frame: tier switching for lines + far-side cull for the billboards (same EllipsoidalOccluder test the other layers use)
    const occ = new C.EllipsoidalOccluder(C.Ellipsoid.WGS84, C.Cartesian3.ZERO);
    let lastH = -1;
    scene.preRender.addEventListener(function () {
      const h = H();
      if (Math.abs(h - lastH) > 1) { lastH = h; apply(); }
      if (!billRecs.length) return;
      occ.cameraPosition = viewer.camera.positionWC;
      for (let i = 0, n = billRecs.length; i < n; i++) {
        const r = billRecs[i];
        r.b.show = !!st.on[r.layer] && occ.isPointVisible(r.b.position);
      }
    });

    async function set(layer, on) {
      st.on[layer] = !!on;
      const el = $(LAYERS[layer].el); if (el && el.checked !== !!on) el.checked = !!on;
      document.body.classList.toggle('loc-on', Object.keys(LAYERS).some((k) => st.on[k]));
      if (on) await load(layer);
      apply();
      if (!on && st.selected && st.selected._layer === layer) clear();
    }

    function pick(p) {
      if (!p) return null;
      const id = typeof p.id === 'string' ? p.id : (p.id && typeof p.id.id === 'string' ? p.id.id : null);
      if (!id || id.indexOf('loc:') !== 0) return null;
      const f = st.feats[id.slice(4)];
      return f && st.on[f._layer] ? f : null;
    }
    // click-position pick for the imagery-drawn lines: nearest line within ~8 px of the clicked ground point
    function pickAt(pos) {
      try {
        const ray = viewer.camera.getPickRay(pos); if (!ray) return [];
        const cart = scene.globe.pick(ray, scene); if (!cart) return [];
        const mpp = viewer.camera.getPixelSize(new C.BoundingSphere(cart, 1), scene.drawingBufferWidth, scene.drawingBufferHeight);
        const cg = C.Cartographic.fromCartesian(cart), X = WL.mx(cg.longitude / D2R_), Y = WL.my(cg.latitude / D2R_);
        const tol = Math.max(30, mpp * 8) / Math.max(0.05, Math.cos(cg.latitude));    // mercator meters
        const out = [];
        ['bridges', 'rail', 'roads'].forEach((layer) => {
          if (!st.on[layer] || !st.prims[layer]) return;
          let best = null;
          st.prims[layer].forEach((x) => { if (!x.prim || !x.prim.layer.show) return; const r = x.prim.sets[0].pickNear(X, Y, tol); if (r && (!best || r.d < best.d)) best = r; });
          if (best) { const f = st.feats[String(best.id).slice(4)]; if (f) out.push(f); }
        });
        return out;
      } catch (e) { return []; }
    }
    const isBackground = (f) => f._layer === 'rail' || f._layer === 'roads';
    const hitKey = (f) => 'loc:' + f.id;
    function title(f) {
      if (f._layer === 'rail') return 'Railway ' + (f.usage === 'main' ? 'main line' : 'branch line') + (f.op ? ' (' + f.op + ')' : '');
      if (f._layer === 'roads') return (f.ref ? f.ref + ' ' : '') + (f.eref ? '(' + f.eref + ') ' : '') + ({ motorway: 'motorway', trunk: 'trunk road', primary: 'primary road' }[f.cls] || 'road') + (f.name && !f.ref ? ' \u2013 ' + f.name : '');
      if (f._layer === 'airports') return f.name_en || f.name || (f.icao || 'Airfield');
      return f.name || 'Bridge';
    }
    function hitLabel(f) { return LAYERS[f._layer].label.replace(/s$/, '') + ': ' + title(f); }

    function nearEvents(f) {
      const evs = (hooks && hooks.events) ? hooks.events() : [];
      const cur = hooks && hooks.curDate ? hooks.curDate() : null;
      const lo = cur ? new Date(Date.parse(cur + 'T00:00:00Z') - 30 * 864e5).toISOString().slice(0, 10) : '0000';
      const bb = bboxOf(f._lines), pad = 0.16;
      const out = [];
      evs.forEach((e) => {
        if (!isFinite(e.lon) || !isFinite(e.lat)) return;
        if (cur && (e.date > cur || e.date < lo)) return;
        if (e.lon < bb[0] - pad * 1.6 || e.lon > bb[2] + pad * 1.6 || e.lat < bb[1] - pad || e.lat > bb[3] + pad) return;
        if (['country', 'sea_area', 'region'].indexOf(e.location_precision) >= 0) return;   // placeholders are not "near" anything
        const d = distKm(e.lon, e.lat, f._lines);
        if (d <= 10) out.push({ e: e, d: d });
      });
      out.sort((a, b) => (b.e.date > a.e.date ? 1 : b.e.date < a.e.date ? -1 : a.d - b.d));
      return out;
    }

    function row(k, v) { return v == null || v === '' ? '' : '<tr><th>' + esc(k) + '</th><td>' + v + '</td></tr>'; }
    function open(f, fly) {
      clear(true);
      st.selected = f;
      const lines = f._lines;
      if (f._layer !== 'airports' && f._layer !== 'ports') {
        const parts = lines.filter((c) => c.length > 1).map((c) => ({ id: 'locsel:' + f.id, coords: c }));
        st.selPrim = linePrim(parts, STYLE.sel, false, 30, 0); if (st.selPrim) st.selPrim.layer.show = true;
      }
      let rows = '';
      let kind = '';
      if (f._layer === 'rail') {
        kind = 'Railway';
        rows = row('Line', f.usage === 'main' ? 'Main line' : 'Branch line') + row('Operator', esc(f.op)) + row('Electrified', esc(f.el)) + row('Gauge', f.gauge ? esc(f.gauge) + ' mm' : null) + row('This section', esc(f.km) + ' km');
      } else if (f._layer === 'roads') {
        kind = { motorway: 'Motorway', trunk: 'Trunk road', primary: 'Primary road' }[f.cls] || 'Road';
        rows = row('Class', esc(kind)) + row('National ref', esc(f.ref)) + row('E-route / int. ref', esc(f.eref)) + row('Name', esc(f.name)) + row('This section', esc(f.km) + ' km');
      } else if (f._layer === 'bridges') {
        kind = 'Bridge';
        rows = row('Carries', esc(f.carries)) + row('Crosses', f.crosses ? esc(f.crosses.join(', ')) : 'road / rail / valley (no mapped river)') + row('Length', '&asymp; ' + Number(f.len_m).toLocaleString('en-US') + ' m (span of mapped bridge ways)');
      } else if (f._layer === 'airports') {
        kind = { civil: 'Airfield (civil)', military: 'Airfield (military)', joint: 'Airfield (joint civil/military)' }[f.status] || 'Airfield';
        rows = row('Local name', f.name_en && f.name ? esc(f.name) : null) + row('IATA / ICAO', [f.iata, f.icao].filter(Boolean).map(esc).join(' / ') || null) + row('Use', esc(f.status)) +
          row('Longest runway', f.rwy_m ? Number(f.rwy_m).toLocaleString('en-US') + ' m' : null) + row('Surface', esc(f.surface)) + row('Operator', esc(f.op));
      } else {
        kind = 'Seaport';
        rows = row('Waters', esc(f.water)) + row('Town', esc(f.town)) + row('Mapped port area', f.area_km2 ? esc(f.area_km2) + ' km&sup2;' : null) + row('Terminals / harbours (OSM names)', f.terminals ? esc(f.terminals.join('; ')) : null);
      }
      const near = nearEvents(f);
      const evHtml = near.length
        ? '<ul class="locev">' + near.slice(0, 12).map((x) => '<li><button type="button" class="locevbtn" data-ev="' + esc(x.e.id) + '">' + esc(x.e.date) + ' &middot; ' + esc(x.e.place || x.e.id) + '</button> <span class="kicker">' + x.d.toFixed(1) + ' km</span></li>').join('') + '</ul>' + (near.length > 12 ? '<div class="kicker">+' + (near.length - 12) + ' more</div>' : '')
        : '<p class="kicker">None in the loaded daily files.</p>';
      const ou = osmUrl(f.osm);
      const card = $('card');
      card.innerHTML = '<button class="x" aria-label="Close card" type="button">&times;</button>' +
        '<h2>' + esc(title(f)) + '</h2>' +
        '<div class="meta"><span class="pill loc-pill loc-' + f._layer + '">' + esc(kind) + '</span><span>Lines of communication</span></div>' +
        '<table class="loctab">' + rows + '</table>' +
        '<h3 class="loch">Logged events within 10 km <span class="kicker">(last 30 days)</span></h3>' + evHtml +
        '<div class="cardfoot">' + (ou ? '<a class="srcbtn" href="' + esc(ou) + '" target="_blank" rel="noopener noreferrer">OpenStreetMap &#8599;</a>' : '') +
        '<button type="button" class="copylink" data-ev="loc:' + esc(f.id) + '">Copy link</button></div>' +
        '<div class="kicker">&copy; OpenStreetMap contributors (ODbL). Public open data, simplified (~60&ndash;90&nbsp;m); not a targeting product. ID ' + esc(f.id) + '</div>';
      card.hidden = false; card.scrollTop = 0;
      card.querySelector('.x').onclick = function () { card.hidden = true; clear(); if (hooks && hooks.onClose) hooks.onClose(); };
      card.querySelectorAll('.locevbtn').forEach((b) => { b.onclick = () => { if (hooks && hooks.openEvent) hooks.openEvent(b.dataset.ev); }; });
      if (fly) flyTo(f);
      if (hooks && hooks.onOpen) hooks.onOpen(f);
    }
    function flyTo(f) {
      const bb = bboxOf(f._lines);
      const lon = (bb[0] + bb[2]) / 2, lat = (bb[1] + bb[3]) / 2;
      const ext = Math.max((bb[2] - bb[0]) * 111000 * Math.cos(lat * Math.PI / 180), (bb[3] - bb[1]) * 111000);
      const bs = new C.BoundingSphere(C.Cartesian3.fromDegrees(lon, lat, 0), 1);
      viewer.camera.flyToBoundingSphere(bs, { offset: new C.HeadingPitchRange(0, C.Math.toRadians(-55), Math.min(900000, Math.max(25000, ext * 1.8))), duration: 1.6 });
    }
    function clear(keepCard) {
      st.selected = null;
      if (st.selPrim) { viewer.imageryLayers.remove(st.selPrim.layer, true); st.selPrim = null; }
    }
    async function openById(id, fly) {
      const layer = PREFIX[String(id).split('-')[0]]; if (!layer) return false;
      try { await set(layer, true); } catch (e) { return false; }
      const f = st.feats[id]; if (!f) { if (hooks && hooks.toast) hooks.toast('That map feature is no longer in the layer.'); return false; }
      open(f, fly !== false); return true;
    }

    // toggles
    Object.keys(LAYERS).forEach((k) => { const el = $(LAYERS[k].el); if (el) el.onchange = () => set(k, el.checked); });
    const defaults = Object.keys(LAYERS).filter((k) => { const el = $(LAYERS[k].el); return el && el.checked; });
    Promise.all(defaults.map((k) => set(k, true))).catch(() => {}).then(() => resolveReady());

    return {
      set: set, selectedId: () => (st.selected ? st.selected.id : null), pick: pick, pickAt: pickAt, open: open, openById: openById, clear: clear, isBackground: isBackground, hitKey: hitKey, hitLabel: hitLabel, ready: ready,
      debug: function () {
        const prims = {};
        Object.keys(st.prims).forEach((k) => { prims[k] = st.prims[k].map((x) => x.prim ? { show: x.prim.layer.show, ready: !!x.prim.sets[0].chunks, parts: x.prim.sets[0].chunks ? x.prim.sets[0].chunks.length : 0 } : null); });
        let shownBills = 0; billRecs.forEach((r) => { if (r.b.show) shownBills++; });
        const counts = {}; Object.keys(st.data).forEach((k) => { counts[k] = st.data[k].features.length; });
        return { on: Object.assign({}, st.on), counts: counts, prims: prims, bills: billRecs.length, shownBills: shownBills, loadMs: st.t0, selected: st.selected && st.selected.id };
      }
    };
  }

  global.WarLOC = { init: init, LAYERS: LAYERS };
})(window);
