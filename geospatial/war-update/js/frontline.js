/* GeoKnight GIS front-line layer (PILOT): Pokrovsk-Myrnohrad sector.
   Our own line, generated from sourced settlement claims. Same-origin data only; no new CSP hosts. */
(function (global) {
  'use strict';
  const C = Cesium;
  const DATA_LINE = 'layers/frontline/pokrovsk_2026-12-04.geojson';
  const DATA_PTS = 'layers/frontline/settlements_pokrovsk.geojson';
  const STATUS = {
    'UA-held':     { label: 'Ukrainian-held', color: '#3f8cff' },
    'RU-held':     { label: 'Russian-held',   color: '#e5383b' },
    'contested':   { label: 'Contested',      color: '#ff9f1c' },
    'infiltrated': { label: 'Infiltrated (holder keeps control)', color: '#b07cff' },
    'unknown':     { label: 'Unknown',        color: '#9aa4b2' }
  };
  const CONF = {
    A: 'A - geolocated footage verified by a named geolocator',
    B: 'B - both sides agree, an independent outlet confirms, or the opposing side concedes',
    C: 'C - a single official claim',
    D: 'D - a single unverified report'
  };
  const LINE_COLOR = '#ffd23f';
  const CHG_ICON = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30"><path d="M15 3l12.5 22h-25z" fill="#ffd23f" stroke="#07152a" stroke-width="2.5" stroke-linejoin="round"/><path d="M15 10.5l5.2 9.5H9.8z" fill="#07152a"/></svg>');
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => /^https?:\/\//i.test(u) ? u : '#';

  function init(viewer, hooks) {
    const scene = viewer.scene;
    const ds = new C.CustomDataSource('frontline');
    viewer.dataSources.add(ds);
    const st = { lineParts: [], on: true, ready: false, sources: {}, segs: {}, pts: {}, selected: null, meta: null };
    const dots = [];   // entities with a point, culled per frame
    const occ = new C.EllipsoidalOccluder(C.Ellipsoid.WGS84, C.Cartesian3.ZERO);

    function dashMat(color) { return new C.PolylineDashMaterialProperty({ color: color, gapColor: C.Color.TRANSPARENT, dashLength: 16 }); }

    // Chaikin corner-cutting (2 passes, endpoints fixed). On the 2026-12-04 line it moves vertices at most ~14 m (checked offline; limit 300 m).
    function chaikin(c, n) {
      for (let k = 0; k < (n || 2); k++) {
        if (c.length < 3) return c;
        const o = [c[0]];
        for (let i = 0; i < c.length - 1; i++) { const a = c[i], b = c[i + 1];
          o.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]); }
        o.push(c[c.length - 1]); c = o;
      }
      return c;
    }
    function addLine(f) {
      const p = f.properties, g = f.geometry;
      const parts = (g.type === 'LineString' ? [g.coordinates] : g.coordinates).map((c) => chaikin(c, 2));
      st.lineParts.push({ id: p.id, coords: parts[0], names: p.driving_names || [] });
      st.segs[p.id] = p;
      parts.forEach((coords, j) => {
        const pos = C.Cartesian3.fromDegreesArray([].concat(...coords.map((c) => [c[0], c[1]])));
        const solid = p.style === 'solid';
        // dark casing, then the line itself
        ds.entities.add({ id: 'fl:segc:' + p.id + ':' + j, polyline: { positions: pos, width: solid ? 8 : 6, clampToGround: true,
          material: C.Color.fromCssColorString('#07152a').withAlpha(0.75), classificationType: C.ClassificationType.TERRAIN, zIndex: 20 } });
        ds.entities.add({ id: 'fl:seg:' + p.id + ':' + j, polyline: { positions: pos, width: solid ? 4.5 : 3.5, clampToGround: true,
          material: solid ? C.Color.fromCssColorString(LINE_COLOR) : dashMat(C.Color.fromCssColorString(LINE_COLOR)),
          classificationType: C.ClassificationType.TERRAIN, zIndex: 21 } });
      });
    }
    function ringToPos(r) { return C.Cartesian3.fromDegreesArray([].concat(...r.map((c) => [c[0], c[1]]))); }
    function addPoly(f, id, color, alpha, z) {
      const g = f.geometry; const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      polys.forEach((rings, i) => {
        ds.entities.add({ id: id + ':' + i, polygon: {
          hierarchy: new C.PolygonHierarchy(ringToPos(rings[0]), rings.slice(1).map((h) => new C.PolygonHierarchy(ringToPos(h)))),
          material: C.Color.fromCssColorString(color).withAlpha(alpha), classificationType: C.ClassificationType.TERRAIN, zIndex: z } });
      });
    }
    function addPoint(f) {
      const p = f.properties, c = f.geometry.coordinates;
      st.pts[p.id] = p;
      const sourced = p.basis === 'sourced';
      let col = STATUS[p.status] ? STATUS[p.status].color : STATUS.unknown.color, alpha = 1, size = 11;
      if (!sourced) { size = 4; alpha = 0.5; if (p.inferred_side === 'UA') col = STATUS['UA-held'].color; else if (p.inferred_side === 'RU') col = STATUS['RU-held'].color; }
      const strong = sourced && (p.confidence === 'A' || p.confidence === 'B');
      const e = ds.entities.add({
        id: 'fl:pt:' + p.id,
        position: C.Cartesian3.fromDegrees(c[0], c[1]),
        point: { pixelSize: size, color: C.Color.fromCssColorString(col).withAlpha(alpha),
          outlineColor: C.Color.fromCssColorString(strong ? '#ffffff' : '#07152a'), outlineWidth: sourced ? 2 : 1,
          heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
          distanceDisplayCondition: new C.DistanceDisplayCondition(0, sourced ? 900000 : 130000) },
        label: sourced ? { text: (p.name_en || p.name_uk) + (p.confidence ? ' \u00b7 ' + p.confidence : '') + (p.satellite ? ' \u00b7 S' : ''), font: '600 11px Inter, sans-serif',
          fillColor: C.Color.fromCssColorString('#f4f1e8'), outlineColor: C.Color.fromCssColorString('#07152a'), outlineWidth: 3,
          style: C.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new C.Cartesian2(9, -9), horizontalOrigin: C.HorizontalOrigin.LEFT,
          heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
          distanceDisplayCondition: new C.DistanceDisplayCondition(0, 70000) } : undefined
      });
      e._flSourced = sourced;
      dots.push(e);
      if (sourced && p.last_change && Date.parse(p.last_change + 'T00:00:00Z') >= Date.now() - 7 * 864e5) {
        p._recent = true;
        dots.push(ds.entities.add({ id: 'fl:chg:' + p.id, position: C.Cartesian3.fromDegrees(c[0], c[1]),
          billboard: { image: CHG_ICON, width: 15, height: 15, pixelOffset: new C.Cartesian2(-10, -10), heightReference: C.HeightReference.CLAMP_TO_GROUND,
            disableDepthTestDistance: Number.POSITIVE_INFINITY, distanceDisplayCondition: new C.DistanceDisplayCondition(0, 400000) } }));
      }
    }

    // Sector labels: the line is split into ~4 runs of segments, each named after the settlements that drive it most often.
    function addSectorLabels() {
      const parts = st.lineParts; if (parts.length < 4) return;
      const groups = 4, per = Math.ceil(parts.length / groups);
      for (let gI = 0; gI < groups; gI++) {
        const run = parts.slice(gI * per, (gI + 1) * per); if (!run.length) continue;
        const cnt = {}; run.forEach((r) => r.names.slice(0, 2).forEach((n, i) => { cnt[n] = (cnt[n] || 0) + (2 - i); }));
        const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]).slice(0, 2);
        const mid = run[Math.floor(run.length / 2)].coords, c = mid[Math.floor(mid.length / 2)];
        const e = ds.entities.add({ id: 'fl:lab:' + gI, position: C.Cartesian3.fromDegrees(c[0], c[1]),
          label: { text: top.join('\u2013') + ' sector', font: 'italic 700 12px Inter, sans-serif', fillColor: C.Color.fromCssColorString('#ffd23f'),
            outlineColor: C.Color.fromCssColorString('#07152a'), outlineWidth: 4, style: C.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new C.Cartesian2(0, 22),
            heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
            distanceDisplayCondition: new C.DistanceDisplayCondition(25000, 260000) } });
        dots.push(e);
      }
    }

    // per-frame horizon cull, like the event and site layers
    function cull() {
      if (!st.ready) return;
      occ.cameraPosition = viewer.camera.positionWC;
      const t = viewer.clock.currentTime;
      for (let i = 0; i < dots.length; i++) {
        const e = dots[i], pos = e.position.getValue(t);
        e.show = st.on && !!pos && occ.isPointVisible(pos);
      }
    }
    scene.preRender.addEventListener(cull);

    function setOn(on) { st.on = on; ds.show = on; if (!on) dots.forEach((d) => { d.show = false; }); const lg = $('flLegend'); if (lg) lg.hidden = !on; if (!on) close(); }

    function srcList(ids) {
      return '<ol class="flsrc">' + ids.map((id) => {
        const s = typeof id === 'string' ? Object.assign({ id: id }, st.sources[id] || {}) : id;
        return '<li><a href="' + esc(safeUrl(s.url)) + '" target="_blank" rel="noopener noreferrer">' + esc(s.publisher || s.id) + '</a>' +
          ' <span class="kicker">' + esc(s.date || '') + ' &middot; ' + esc(s.title || '') + '</span>' +
          (s.claimant ? '<div class="kicker">Claimant: ' + esc(s.claimant) + '</div>' : '') + '</li>';
      }).join('') + '</ol>';
    }
    function showCard(html) {
      const card = $('card'); card.innerHTML = '<button class="x" aria-label="Close card" type="button">&times;</button>' + html;
      card.hidden = false; card.scrollTop = 0; card.querySelector('.x').onclick = close;
      if (hooks && hooks.onOpen) hooks.onOpen();
    }
    function close() { $('card').hidden = true; st.selected = null; }

    function satBlock(sat) {
      if (!sat || !sat.notes || !sat.notes.length) return '';
      return '<h3><span class="pill sbadge">S</span> Satellite-supported context <span class="kicker">(within 1.5 km, as of ' + esc(sat.as_of) + ')</span></h3>' +
        '<ul class="satnotes">' + sat.notes.map((n) => '<li>' + esc(n.text) + '</li>').join('') + '</ul>' +
        (sat.n > sat.notes.length ? '<p class="kicker">+' + (sat.n - sat.notes.length) + ' more</p>' : '') +
        '<p class="kicker">' + esc(sat.caveat) + ' Contains modified Copernicus Sentinel data 2026' + (sat.notes.some((n) => n.type === 'firms') ? '; NASA FIRMS' : '') + '.</p>';
    }
    function openPoint(p) {
      st.selected = p.id;
      const s = STATUS[p.status] || STATUS.unknown;
      let h = '<div class="kicker">GeoKnight front line &middot; pilot &middot; as of ' + esc(st.meta ? st.meta.as_of : '') + '</div>' +
        '<h2>' + esc(p.name_en || p.name_uk) + (p.name_uk && p.name_en ? ' <span class="kicker">' + esc(p.name_uk) + '</span>' : '') + '</h2>' +
        '<div class="meta"><span class="pill" style="background:' + s.color + '">' + esc(s.label) + '</span>';
      if (p.status === 'infiltrated' && p.holder) h += '<span>Held by ' + (p.holder === 'UA' ? 'Ukraine' : 'Russia') + '</span>';
      if (p.confidence) h += '<span>Confidence <b>' + esc(p.confidence) + '</b></span>';
      if (p.last_change) h += '<span>Last change ' + esc(p.last_change) + (p._recent ? ' <b class="flchg">&#9650; last 7 days</b>' : '') + '</span>';
      h += '</div>';
      if (p.confidence) h += '<p class="kicker">' + esc(CONF[p.confidence]) + '</p>';
      h += '<p>' + esc(p.note) + '</p>';
      h += satBlock(p.satellite);
      if (p.sources && p.sources.length) h += '<h3>Sources</h3>' + srcList(p.sources);
      h += '<button type="button" class="copylink" data-ev="fl:' + esc(p.id) + '">Copy link</button>';
      h += '<div class="kicker">' + esc(p.id) + ' &middot; point &copy; OpenStreetMap contributors (ODbL)</div>';
      showCard(h);
    }
    function openSeg(p) {
      st.selected = p.id;
      const names = (p.driving_names || []).map(esc).join(', ');
      let h = '<div class="kicker">GeoKnight front line &middot; pilot &middot; as of ' + esc(p.as_of) + '</div>' +
        '<h2>Contact line ' + esc(p.id) + '</h2>' +
        '<div class="meta"><span class="pill" style="background:' + LINE_COLOR + '">' + (p.style === 'solid' ? 'Solid: A/B evidence' : 'Dashed: C/D evidence') + '</span>' +
        '<span>Confidence <b>' + esc(p.confidence) + '</b></span><span>Nearest evidence ' + esc(p.nearest_evidence_km) + ' km</span></div>' +
        '<p class="kicker">' + esc(CONF[p.confidence]) + '. A segment takes the weakest confidence among the nearest Ukrainian-held, Russian-held and contested settlements that drive it.</p>' +
        '<p><b>Driven by:</b> ' + names + '</p>' + satBlock(p.satellite) +
        '<h3>Sources</h3>' + srcList(p.sources || []) + '<button type="button" class="copylink" data-ev="fl:' + esc(p.id) + '">Copy link</button>';
      showCard(h);
    }
    function openGray() {
      showCard('<div class="kicker">GeoKnight front line &middot; pilot</div><h2>Gray zone</h2>' +
        '<p>Band where neither side&rsquo;s sourced evidence dominates, plus a buffer around contested and infiltrated settlements. Small groups move through it; it is not held by either side.</p>');
    }

    function pick(p) {
      if (!st.on || !C.defined(p)) return null;
      const id = p.id && (p.id.id || p.id);
      if (typeof id !== 'string' || id.indexOf('fl:') !== 0) return null;
      const parts = id.split(':');
      if (parts[1] === 'pt' || parts[1] === 'chg') return { kind: 'pt', data: st.pts[parts.slice(2).join(':')] };
      if (parts[1] === 'seg' || parts[1] === 'segc') return { kind: 'seg', data: st.segs[parts[2]] };
      if (parts[1] === 'gray') return { kind: 'gray' };
      return null;
    }
    function open(hit) { if (!hit) return; if (hit.kind === 'pt' && hit.data) openPoint(hit.data); else if (hit.kind === 'seg' && hit.data) openSeg(hit.data); else if (hit.kind === 'gray') openGray(); }

    function flyTo(range, opts) {
      const o = opts || {};
      const bs = new C.BoundingSphere(C.Cartesian3.fromDegrees(o.lon || 37.13, o.lat || 48.36, 0), 1);
      viewer.camera.flyToBoundingSphere(bs, { offset: new C.HeadingPitchRange(C.Math.toRadians(o.heading || 0), C.Math.toRadians(o.pitch || -58), range || 95000), duration: o.duration == null ? 1.6 : o.duration });
    }

    // UI: toggle + methodology popover
    const tog = $('frontOn'), info = $('frontInfo'), pop = $('frontPop');
    if (tog) tog.onchange = () => setOn(tog.checked);
    if (info && pop) {
      info.onclick = (e) => { e.preventDefault(); pop.hidden = !pop.hidden; info.setAttribute('aria-expanded', String(!pop.hidden)); };
      const xb = pop.querySelector('.x'); if (xb) xb.onclick = () => { pop.hidden = true; info.setAttribute('aria-expanded', 'false'); };
      const fb = pop.querySelector('.flfly'); if (fb) fb.onclick = () => { pop.hidden = true; flyTo(); };
    }

    async function load() {
      const [L, P] = await Promise.all([fetch(DATA_LINE).then((r) => r.json()), fetch(DATA_PTS).then((r) => r.json())]);
      st.sources = Object.assign({}, L.sources || {}, P.sources || {}); st.meta = L.metadata;
      L.features.forEach((f) => {
        const k = f.properties.kind;
        if (k === 'gray_zone') addPoly(f, 'fl:gray', '#c9ced6', 0.34, 10);
        else if (k === 'contact_line') addLine(f);
      });
      P.features.forEach(addPoint);
      addSectorLabels();
      st.ready = true;
      setOn(tog ? tog.checked : true);
    }
    const ready = load().catch((e) => { console.warn('front line failed', e); if (hooks && hooks.toast) hooks.toast('Front-line pilot failed to load.'); });

    function hitKey(h) { return h.kind + ':' + (h.data ? h.data.id : (h.id || '')); }
    function hitLabel(h) {
      if (h.kind === 'pt') return 'Settlement: ' + (h.data.name_en || h.data.name_uk) + (h.data.confidence ? ' (' + h.data.confidence + ')' : '');
      if (h.kind === 'seg') return 'Contact line ' + h.data.id;
      if (h.kind === 'gray') return 'Gray zone';
      return 'Front line';
    }
    function isBackground(h) { return h.kind === 'gray'; }
    return { pick: pick, open: open, hitKey: hitKey, hitLabel: hitLabel, isBackground: isBackground, close: close, setOn: setOn, flyTo: flyTo, ready: ready,
      debug: () => ({ ready: st.ready, on: st.on, segs: Object.keys(st.segs).length, pts: Object.keys(st.pts).length, shownDots: dots.filter((d) => d.show).length }),
      openById: (id) => { if (st.pts[id]) openPoint(st.pts[id]); else if (st.segs[id]) openSeg(st.segs[id]); } };
  }
  global.WarFront = { init: init };
})(window);
