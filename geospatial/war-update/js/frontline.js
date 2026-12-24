/* GeoKnight GIS front line: the whole active front (coarse) plus detailed sectors.
   Our own line, generated from dated, sourced settlement claims (see layers/frontline/METHODOLOGY.md).
   The line and gray zone are drawn into canvas imagery tiles (js/linetiles.js) so they stay continuous on exaggerated
   terrain and are hidden on the far side by the globe. Imagery is not pickable, so clicks use pickAt() by position.
   Same-origin data only; no new CSP hosts. */
(function (global) {
  'use strict';
  const C = Cesium, WL = global.WarLines;
  const BASE = 'layers/frontline/';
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
    D: 'D - a single unverified report, or an interpolated stretch with no sourced point on one side within 10 km'
  };
  const BASIS = {
    official_list: 'Ukrainian government List of territories (Order 2291)',
    claim: 'Dated text claim',
    pilot: 'Pokrovsk pilot research'
  };
  const SEGBASIS = {
    settlement_field: 'Computed from the nearest sourced settlements on each side.',
    interpolated: 'Interpolated: one side has no sourced settlement within 10 km here, so the line is a best guess between distant points.',
    river: 'The Dnipro river (OpenStreetMap waterway) and the Dnipro-Bug estuary are the line here: the right bank is Ukrainian-held and the left bank Russian-held (official list; no ground activity reported in the Kherson direction).'
  };
  const LINE_COLOR = '#ffd23f';
  const CHG_ICON = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30"><path d="M15 3l12.5 22h-25z" fill="#ffd23f" stroke="#07152a" stroke-width="2.5" stroke-linejoin="round"/><path d="M15 10.5l5.2 9.5H9.8z" fill="#07152a"/></svg>');
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => /^https?:\/\//i.test(u) ? u : '#';
  const D2R = Math.PI / 180;
  const fmtDate = (d) => { const t = Date.parse(d + 'T00:00:00Z'); return isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : d; };

  function init(viewer, hooks) {
    const scene = viewer.scene;
    const ds = new C.CustomDataSource('frontline');
    viewer.dataSources.add(ds);
    const st = { on: true, gzGeneric: true, gzDetailed: false, gzApproaches: false, ready: false, sources: {}, segs: {}, pts: {}, apps: {}, selected: null, meta: null, layer: null, grayLayer: null, detailedLayer: null, approachesLayer: null, sets: {} };
    const dots = [];   // entities culled per frame
    const occ = new C.EllipsoidalOccluder(C.Ellipsoid.WGS84, C.Cartesian3.ZERO);

    const gold = (a) => 'rgba(255,210,63,' + a + ')', navy = (a) => 'rgba(7,21,42,' + a + ')';
    // screen-pixel widths (linetiles divides by the texel scale); thinner when zoomed far out
    const w = (lvl, near, far) => lvl >= 8 ? near : lvl >= 6 ? (near + far) / 2 : far;
    function buildLayer(lineFeats, grayFeat) {
      const parts = { solid: [], dashed: [], faint: [] };
      lineFeats.forEach((f) => {
        const p = f.properties; const c = f.geometry.coordinates;   // already smoothed (Chaikin, 2 passes) by the build script
        (parts[p.style] || parts.dashed).push({ c: c, id: p.id });
      });
      const polyRings = (gj, prefix) => {
        const out = [];
        (gj.features || []).forEach((f, fi) => {
          const g = f.geometry; if (!g) return;
          const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
          polys.forEach((rs, pi) => rs.forEach((r) => out.push({ c: r, id: prefix + ':' + fi + ':' + pi })));
        });
        return out;
      };
      const gray = WL.makeSet({ id: 'fl-gray', fill: true, style: (l) => ({ fill: 'rgba(201,206,214,' + (l >= 7 ? 0.34 : 0.42) + ')', width: 0 }) });
      const rings = [];
      if (grayFeat) {
        const g = grayFeat.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
        polys.forEach((rs, i) => rs.forEach((r) => rings.push({ c: r, id: 'gray:' + i })));
      }
      gray.setParts(rings);
      const detailed = WL.makeSet({
        id: 'fl-detailed', fill: true, visible: false,
        url: BASE + 'detailed_gray_zone.geojson',
        parse: (gj) => polyRings(gj, 'det'),
        style: (l) => ({ fill: 'rgba(250,204,21,' + (l >= 8 ? 0.44 : 0.52) + ')', color: 'rgba(250,204,21,' + (l >= 8 ? 0.95 : 0.88) + ')', width: l >= 8 ? 1.5 : 1.0 })
      });
      const approaches = WL.makeSet({
        id: 'fl-approaches', dash: true, visible: false,
        url: BASE + 'possible_gray_zone_approaches.geojson',
        parse: (gj) => {
          const out = [];
          (gj.features || []).forEach((f) => {
            const p = f.properties || {}, g = f.geometry; if (!g) return;
            st.apps[p.id] = p;
            const ls = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
            ls.forEach((c) => out.push({ c: c, id: p.id }));
          });
          return out;
        },
        style: (l) => ({ color: 'rgba(249,115,22,0.96)', width: w(l, 3.0, 2.2), dash: [7, 5], casing: { color: navy(0.75), extra: 2.0 } })
      });
      const solid = WL.makeSet({ id: 'fl-solid', style: (l) => ({ color: gold(1), width: w(l, 4.5, 3.4), casing: { color: navy(0.8), extra: 3.5 } }) });
      const dashed = WL.makeSet({ id: 'fl-dash', dash: true, style: (l) => ({ color: gold(1), width: w(l, 3.8, 3), dash: [11, 7], casing: { color: navy(0.8), extra: 3.2 } }) });
      const faint = WL.makeSet({ id: 'fl-faint', dash: true, style: (l) => ({ color: gold(0.5), width: w(l, 3, 2.6), dash: [3, 7], casing: { color: navy(0.35), extra: 2.5 } }) });
      solid.setParts(parts.solid); dashed.setParts(parts.dashed); faint.setParts(parts.faint);
      st.sets = { gray: gray, detailed: detailed, approaches: approaches, solid: solid, dashed: dashed, faint: faint };
      const rGray = WL.addLayer(viewer, [gray], { maxLevel: 16, tileSize: 256 });
      const rLine = WL.addLayer(viewer, [faint, dashed, solid], { maxLevel: 16, tileSize: 256 });
      st.grayLayer = rGray.layer; st.grayProv = rGray.provider;
      st.layer = rLine.layer; st.prov = rLine.provider;
      // Mount the two optional gray-zone layers once, hidden, at startup (below the front line).
      // Adding an ImageryLayer mid-session (on toggle) re-indexes every loaded globe tile while it renders;
      // pre-mounting means a toggle only flips layer.show, which never inserts into the imagery collection.
      const rDet = mountBelowLine(detailed), rApp = mountBelowLine(approaches);
      rDet.layer.show = false; rApp.layer.show = false;
      st.detailedLayer = rDet.layer; st.detailedProv = rDet.provider;
      st.approachesLayer = rApp.layer; st.approachesProv = rApp.provider;
    }
    function addPoint(f) {
      const p = f.properties, c = f.geometry.coordinates;
      st.pts[p.id] = p; p._c = c;
      const researched = p.basis !== 'official_list';
      const col = (STATUS[p.status] || STATUS.unknown).color;
      const strong = p.confidence === 'A' || p.confidence === 'B';
      const e = ds.entities.add({
        id: 'fl:pt:' + p.id,
        position: C.Cartesian3.fromDegrees(c[0], c[1]),
        point: { pixelSize: researched ? 10 : 6, color: C.Color.fromCssColorString(col).withAlpha(researched ? 1 : 0.85),
          outlineColor: C.Color.fromCssColorString(researched && strong ? '#ffffff' : '#07152a'), outlineWidth: researched ? 2 : 1,
          heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
          distanceDisplayCondition: new C.DistanceDisplayCondition(0, researched ? 1200000 : 320000) },
        label: researched ? { text: (p.name_en || p.name_uk) + (p.confidence ? ' \u00b7 ' + p.confidence : '') + (p.satellite ? ' \u00b7 S' : ''), font: '600 11px Inter, sans-serif',
          fillColor: C.Color.fromCssColorString('#f4f1e8'), outlineColor: C.Color.fromCssColorString('#07152a'), outlineWidth: 3,
          style: C.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new C.Cartesian2(9, -9), horizontalOrigin: C.HorizontalOrigin.LEFT,
          heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
          distanceDisplayCondition: new C.DistanceDisplayCondition(0, 70000) } : undefined
      });
      dots.push(e);
      const ref = Date.parse((st.meta && st.meta.as_of || '') + 'T00:00:00Z') || Date.now();
      if (p.last_change && Date.parse(p.last_change + 'T00:00:00Z') >= ref - 7 * 864e5) {
        p._recent = true;
        dots.push(ds.entities.add({ id: 'fl:chg:' + p.id, position: C.Cartesian3.fromDegrees(c[0], c[1]),
          billboard: { image: CHG_ICON, width: 15, height: 15, pixelOffset: new C.Cartesian2(-10, -10), heightReference: C.HeightReference.CLAMP_TO_GROUND,
            disableDepthTestDistance: Number.POSITIVE_INFINITY, distanceDisplayCondition: new C.DistanceDisplayCondition(0, 1200000) } }));
      }
    }

    // Sector labels: one per named sector, placed at the middle of that sector's longest run of line.
    function addSectorLabels(lineFeats) {
      const best = {};
      lineFeats.forEach((f) => { const p = f.properties; if (!p.sector) return; if (!best[p.sector] || p.length_km > best[p.sector].properties.length_km) best[p.sector] = f; });
      Object.keys(best).forEach((name, i) => {
        const cs = best[name].geometry.coordinates, c = cs[Math.floor(cs.length / 2)];
        dots.push(ds.entities.add({ id: 'fl:lab:' + i, position: C.Cartesian3.fromDegrees(c[0], c[1]),
          label: { text: name, font: 'italic 700 12px Inter, sans-serif', fillColor: C.Color.fromCssColorString('#ffd23f'),
            outlineColor: C.Color.fromCssColorString('#07152a'), outlineWidth: 4, style: C.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new C.Cartesian2(0, 22),
            heightReference: C.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
            distanceDisplayCondition: new C.DistanceDisplayCondition(25000, 900000) } }));
      });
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

    // Keep detailed + approaches directly under the front line (above the sector fills), as before.
    // Uses raise/lower (reorder) only, never imageryLayers.add.
    function placeBelowLine() {
      const il = viewer.imageryLayers; if (!st.layer || !il.contains(st.layer)) return;
      const put = (L, gap) => { if (!L || !il.contains(L)) return; let g = 40;
        while (g-- > 0 && il.indexOf(L) < il.indexOf(st.layer) - gap) il.raise(L);
        while (g-- > 0 && il.indexOf(L) > il.indexOf(st.layer) - gap) il.lower(L); };
      put(st.approachesLayer, 1);
      put(st.detailedLayer, (st.approachesLayer && il.contains(st.approachesLayer)) ? 2 : 1);
    }
    function syncGzLayers() {
      placeBelowLine();
      if (st.grayLayer) st.grayLayer.show = st.on && st.gzGeneric;
      if (st.sets.gray) st.sets.gray.visible = st.on && st.gzGeneric;
      if (st.detailedLayer) st.detailedLayer.show = st.on && st.gzDetailed;
      if (st.sets.detailed) st.sets.detailed.visible = st.on && st.gzDetailed;
      if (st.approachesLayer) st.approachesLayer.show = st.on && st.gzApproaches;
      if (st.sets.approaches) st.sets.approaches.visible = st.on && st.gzApproaches;
      scene.requestRender();
    }
    function setOn(on) {
      st.on = on; ds.show = on; if (st.layer) st.layer.show = on;
      syncGzLayers();
      if (!on) dots.forEach((d) => { d.show = false; });
      const lg = $('flLegend'); if (lg) lg.hidden = !on;
      const sub = $('gzSub'); if (sub) sub.style.opacity = on ? '1' : '0.45';
      if (!on) close();
    }
    function setGzGeneric(on) { st.gzGeneric = !!on; syncGzLayers(); }
    function mountBelowLine(setObj) {
      const prov = new WL.Provider({ viewer: viewer, sets: [setObj], maxLevel: 16, tileSize: 256 });
      const layer = new C.ImageryLayer(prov, { alpha: 1 });
      const idx = st.layer ? viewer.imageryLayers.indexOf(st.layer) : -1;
      if (idx >= 0) viewer.imageryLayers.add(layer, idx); else viewer.imageryLayers.add(layer);
      return { layer: layer, provider: prov };
    }
    function setGzDetailed(on) {
      st.gzDetailed = !!on;
      if (st.gzDetailed && st.sets.detailed) {
        st.sets.detailed.visible = true;
        st.sets.detailed.ensure().then(() => {
          syncGzLayers();
        }).catch((e) => console.warn('detailed gz failed', e));
      }
      syncGzLayers();
    }
    function setGzApproaches(on) {
      st.gzApproaches = !!on;
      if (st.gzApproaches && st.sets.approaches) {
        st.sets.approaches.visible = true;
        st.sets.approaches.ensure().then(() => {
          syncGzLayers();
        }).catch((e) => console.warn('approaches failed', e));
      }
      syncGzLayers();
    }

    function srcList(ids) {
      return '<ol class="flsrc">' + ids.map((id) => {
        const s = typeof id === 'string' ? Object.assign({ id: id }, st.sources[id] || {}) : id;
        return '<li><a href="' + esc(safeUrl(s.url)) + '" target="_blank" rel="noopener noreferrer">' + esc(s.publisher || s.id) + '</a>' +
          ' <span class="kicker">' + esc(s.date || '') + ' &middot; ' + esc(s.title || '') + '</span>' +
          (s.claimant ? '<div class="kicker">Claimant: ' + esc(s.claimant) + '</div>' : '') + (s.groups && global.WarSG ? '<div class="sgrow">' + global.WarSG.tags(s.groups) + '</div>' : '') + '</li>';
      }).join('') + '</ol>';
    }
    function sgBlock(g) { return g && g.length && global.WarSG ? '<div class="sgrow sgcard"><span class="kicker">Claimed by:&nbsp;</span>' + global.WarSG.tags(g, true) + '</div>' : ''; }
    function showCard(html) {
      const card = $('card'); card.innerHTML = '<button class="x" aria-label="Close card" type="button">&times;</button>' + html;
      card.hidden = false; card.scrollTop = 0; card.querySelector('.x').onclick = close;
      if (hooks && hooks.onOpen) hooks.onOpen();
    }
    function close() { $('card').hidden = true; st.selected = null; }
    const head = () => '<div class="kicker">GeoKnight front line &middot; as of ' + esc(st.meta ? fmtDate(st.meta.as_of) : '') + '</div>';

    const secLine = (c) => (c && hooks && hooks.sectorHtml ? hooks.sectorHtml(c[0], c[1]) : '');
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
      let h = head() + '<h2>' + esc(p.name_en || p.name_uk) + (p.name_uk && p.name_en ? ' <span class="kicker">' + esc(p.name_uk) + '</span>' : '') + '</h2>' +
        '<div class="meta"><span class="pill" style="background:' + s.color + '">' + esc(s.label) + '</span>';
      if (p.confidence) h += '<span>Confidence <b>' + esc(p.confidence) + '</b></span>';
      if (p.date) h += '<span>Evidence dated ' + esc(p.date) + '</span>';
      if (p.last_change) h += '<span>Last change ' + esc(p.last_change) + (p._recent ? ' <b class="flchg">&#9650; last 7 days</b>' : '') + '</span>';
      h += '</div>';
      if (p.confidence) h += '<p class="kicker">' + esc(CONF[p.confidence]) + '</p>';
      h += sgBlock(p.source_groups);
      h += secLine(p._c);
      h += '<p>' + esc(p.note) + '</p>';
      h += '<p class="kicker">Basis: ' + esc(BASIS[p.basis] || p.basis) + (p.distance_to_line_km != null ? ' &middot; ' + esc(p.distance_to_line_km) + ' km from the line' : '') + '</p>';
      h += satBlock(p.satellite);
      if (p.sources && p.sources.length) h += '<h3>Sources</h3>' + srcList(p.sources);
      h += '<button type="button" class="copylink" data-ev="fl:' + esc(p.id) + '">Copy link</button>';
      h += '<div class="kicker">' + esc(p.id) + ' &middot; point &copy; OpenStreetMap contributors (ODbL)</div>';
      showCard(h);
    }
    function openSeg(p) {
      st.selected = p.id;
      const names = (p.driving_names || []).map(esc).join(', ');
      const lab = p.style === 'solid' ? 'Solid: A/B evidence' : p.style === 'dashed' ? 'Dashed: C evidence' : 'Faded: D / interpolated';
      let h = head() + '<h2>' + esc(p.sector || 'Contact line') + ' <span class="kicker">' + esc(p.id) + '</span></h2>' +
        '<div class="meta"><span class="pill" style="background:' + LINE_COLOR + ';color:#07152a">' + lab + '</span>' +
        '<span>Confidence <b>' + esc(p.confidence) + '</b></span>' + (p.basis !== 'river' ? '<span>Nearest evidence ' + esc(p.nearest_evidence_km) + ' km</span>' : '') +
        '<span>' + esc(p.length_km) + ' km</span></div>' +
        '<p class="kicker">' + esc(CONF[p.confidence]) + '. A segment takes the weaker grade of the nearest Ukrainian-held and Russian-held settlements that drive it.</p>' +
        '<p>' + esc(SEGBASIS[p.basis] || '') + '</p>' +
        (p.detail ? '<p><b>Detailed sector:</b> ' + esc(p.detail) + ' (researched at village level from fresh claims; finer grid)</p>' : '') +
        (names ? '<p><b>Driven by:</b> ' + names + '</p>' : '') + sgBlock(p.source_groups) + secLine(p._mid) +
        '<h3>Sources</h3>' + srcList(p.sources || []) + '<button type="button" class="copylink" data-ev="fl:' + esc(p.id) + '">Copy link</button>';
      showCard(h);
    }
    function openGray() {
      showCard(head() + '<h2>Generic gray zone</h2>' +
        '<p>Broad contact-line band where neither side&rsquo;s sourced evidence dominates, covering all 107 contested and 15 infiltrated settlements.</p>');
    }
    function openDetailedGray() {
      showCard(head() + '<h2>Detailed gray zone (terrain-guided)</h2>' +
        '<p>Terrain-guided gray zone anchored from the contact line along treelines/windbreaks (55 m edge buffer), roads/tracks/rail (60 m major / 45 m minor), built-up cover (40 m), and 2026 Sentinel-2 drained Kakhovka Reservoir willow/reed regrowth. Open fields, active water, and held settlement perimeters (550 m) are excluded.</p>');
    }
    function openApproach(a) {
      st.selected = a.id;
      const kindLabel = a.kind === 'contested_approach' ? 'Contested settlement approach' : a.kind === 'infiltrated_approach' ? 'Infiltrated settlement approach' : 'Forward tactical cover avenue';
      showCard(head() + '<h2>Possible gray zone approach</h2>' +
        '<div class="meta"><span class="pill" style="background:#f97316;color:#07152a">' + esc(kindLabel) + '</span><span>Sector: <b>' + esc(a.sector || '') + '</b></span></div>' +
        '<p><b>Target:</b> ' + esc(a.target || '') + '<br><b>Length:</b> ' + esc(a.length_km) + ' km &middot; <b>Cover/LOC share:</b> ' + esc(a.cover_pct) + '%</p>' +
        '<p class="kicker">Least-cost cover and line-of-communication corridor branching from the contact line while avoiding open fields and held settlement perimeters.</p>');
    }

    // entity picks (settlement dots, change markers)
    function pick(p) {
      if (!st.on || !C.defined(p)) return null;
      if (p.__front) return p.__front;
      const id = p.id && (p.id.id || p.id);
      if (typeof id !== 'string' || id.indexOf('fl:') !== 0) return null;
      const parts = id.split(':');
      if (parts[1] === 'pt' || parts[1] === 'chg') { const d = st.pts[parts.slice(2).join(':')]; return d ? { kind: 'pt', data: d } : null; }
      return null;
    }
    // position picks for the imagery-drawn line and gray zone
    function pickAt(pos) {
      if (!st.on || !st.ready) return [];
      try {
        const ray = viewer.camera.getPickRay(pos); if (!ray) return [];
        const cart = scene.globe.pick(ray, scene); if (!cart) return [];
        const mpp = viewer.camera.getPixelSize(new C.BoundingSphere(cart, 1), scene.drawingBufferWidth, scene.drawingBufferHeight);
        const cg = C.Cartographic.fromCartesian(cart), X = WL.mx(cg.longitude / D2R), Y = WL.my(cg.latitude / D2R);
        const tol = Math.max(40, mpp * 9) / Math.max(0.05, Math.cos(cg.latitude));
        let best = null;
        ['solid', 'dashed', 'faint'].forEach((k) => { const r = st.sets[k].pickNear(X, Y, tol); if (r && (!best || r.d < best.d)) best = r; });
        const out = [];
        if (best && st.segs[best.id]) out.push({ kind: 'seg', data: st.segs[best.id] });
        if (st.gzApproaches && st.sets.approaches && st.sets.approaches.chunks) {
          const ar = st.sets.approaches.pickNear(X, Y, tol);
          if (ar && st.apps[ar.id]) out.push({ kind: 'app', data: st.apps[ar.id] });
        }
        if (st.gzDetailed && st.sets.detailed && st.sets.detailed.chunks && st.sets.detailed.inside(X, Y)) out.push({ kind: 'detailed', id: 'detailed' });
        if (st.gzGeneric && st.sets.gray && st.sets.gray.inside(X, Y)) out.push({ kind: 'gray', id: 'gray' });
        return out;
      } catch (e) { return []; }
    }
    function open(hit) { if (!hit) return; if (hit.kind === 'pt' && hit.data) openPoint(hit.data); else if (hit.kind === 'seg' && hit.data) openSeg(hit.data); else if (hit.kind === 'app' && hit.data) openApproach(hit.data); else if (hit.kind === 'detailed') openDetailedGray(); else if (hit.kind === 'gray') openGray(); }

    function flyTo(range, opts) {
      const o = opts || {};
      const bs = new C.BoundingSphere(C.Cartesian3.fromDegrees(o.lon || 36.4, o.lat || 48.6, 0), 1);
      viewer.camera.flyToBoundingSphere(bs, { offset: new C.HeadingPitchRange(C.Math.toRadians(o.heading || 0), C.Math.toRadians(o.pitch || -70), range || 1250000), duration: o.duration == null ? 1.6 : o.duration });
    }

    // UI: toggle + methodology popover
    const tog = $('frontOn'), info = $('frontInfo'), pop = $('frontPop');
    const togGen = $('gzGenericOn'), togDet = $('gzDetailedOn'), togApp = $('gzApproachesOn');
    if (tog) tog.onchange = () => setOn(tog.checked);
    if (togGen) togGen.onchange = () => setGzGeneric(togGen.checked);
    if (togDet) togDet.onchange = () => setGzDetailed(togDet.checked);
    if (togApp) togApp.onchange = () => setGzApproaches(togApp.checked);
    if (info && pop) {
      info.onclick = (e) => { e.preventDefault(); pop.hidden = !pop.hidden; info.setAttribute('aria-expanded', String(!pop.hidden)); };
      const xb = pop.querySelector('.x'); if (xb) xb.onclick = () => { pop.hidden = true; info.setAttribute('aria-expanded', 'false'); };
      const fb = pop.querySelector('.flfly'); if (fb) fb.onclick = () => { pop.hidden = true; flyTo(); };
    }

    async function load() {
      const idx = await fetch(BASE + 'front_latest.json').then((r) => r.json());
      const [L, P] = await Promise.all([fetch(BASE + idx.line).then((r) => r.json()), fetch(BASE + idx.points).then((r) => r.json())]);
      st.sources = Object.assign({}, L.sources || {}, P.sources || {}); st.meta = L.metadata;
      const lines = L.features.filter((f) => f.properties.kind === 'contact_line');
      lines.forEach((f) => { const cs = f.geometry.coordinates; f.properties._mid = cs[Math.floor(cs.length / 2)]; st.segs[f.properties.id] = f.properties; });
      buildLayer(lines, L.features.find((f) => f.properties.kind === 'gray_zone'));
      P.features.forEach(addPoint);
      addSectorLabels(lines);
      const asof = $('flAsOf'); if (asof) asof.textContent = 'As of ' + fmtDate(st.meta.as_of);
      st.ready = true;
      setOn(tog ? tog.checked : true);
    }
    const ready = load().catch((e) => { console.warn('front line failed', e); if (hooks && hooks.toast) hooks.toast('Front line failed to load.'); });

    function hitKey(h) { return h.kind + ':' + (h.data ? h.data.id : (h.id || '')); }
    function hitLabel(h) {
      if (h.kind === 'pt') return 'Settlement: ' + (h.data.name_en || h.data.name_uk) + (h.data.confidence ? ' (' + h.data.confidence + ')' : '');
      if (h.kind === 'seg') return 'Front line: ' + (h.data.sector || h.data.id) + ' (' + h.data.confidence + ')';
      if (h.kind === 'app') return 'Approach: ' + (h.data.target || h.data.id);
      if (h.kind === 'detailed') return 'Detailed gray zone';
      if (h.kind === 'gray') return 'Generic gray zone';
      return 'Front line';
    }
    function isBackground(h) { return h.kind === 'gray' || h.kind === 'detailed'; }
    return { layer: () => st.layer, pick: pick, pickAt: pickAt, open: open, hitKey: hitKey, hitLabel: hitLabel, isBackground: isBackground, close: close, setOn: setOn, setGzGeneric: setGzGeneric, setGzDetailed: setGzDetailed, setGzApproaches: setGzApproaches, flyTo: flyTo, ready: ready,
      debug: () => ({ ready: st.ready, on: st.on, gzGeneric: st.gzGeneric, gzDetailed: st.gzDetailed, gzApproaches: st.gzApproaches,
        detailedLoaded: !!(st.sets.detailed && st.sets.detailed.chunks), approachesLoaded: !!(st.sets.approaches && st.sets.approaches.chunks),
        segs: Object.keys(st.segs).length, pts: Object.keys(st.pts).length, apps: Object.keys(st.apps).length, shownDots: dots.filter((d) => d.show).length,
        drawn: st.prov ? st.prov.drawn : 0, failed: st.prov ? st.prov.failed : 0, meta: st.meta }),
      openById: (id) => { if (st.pts[id]) openPoint(st.pts[id]); else if (st.segs[id]) openSeg(st.segs[id]); } };
  }
  global.WarFront = { init: init };
})(window);
