/* Boundaries, scale-dependent labels, and major sites. No new network hosts. */
(function (global) {
  'use strict';
  const C = Cesium;

  const NE_CREDIT = 'Made with <a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener">Natural Earth</a> (public domain, 1:10m, de facto view).';
  const GB_CREDIT = 'Boundaries: <a href="https://www.geoboundaries.org/" target="_blank" rel="noopener">geoBoundaries</a>, William &amp; Mary geoLab (CGAZ ADM0, gbOpen ADM1; CC BY / ODbL, &copy; OpenStreetMap contributors for ODbL units).';
  // border tiers: [west, south, east, north]
  const REG_UKR = [20, 41, 48, 57], REG_ME = [33, 24, 63, 41];
  const DETAIL_FROM = 6;
  const WD_CREDIT = 'Site coordinates: <a href="https://www.wikidata.org/" target="_blank" rel="noopener">Wikidata</a> (CC0).';

  const SITE_TYPES = {
    nuclear:    { label: 'Nuclear site',     color: '#c084fc', shape: 'trefoil' },
    port:       { label: 'Port',             color: '#2ec4b6', shape: 'square' },
    chokepoint: { label: 'Chokepoint',       color: '#c9a227', shape: 'pinch' },
    airbase:    { label: 'Air base / airfield', color: '#7aa2ff', shape: 'runway' }
  };

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => /^https?:\/\//i.test(u) ? u : '#';

  function heightM(viewer) {
    return viewer.camera.positionCartographic.height;
  }

  function icon(type, selected) {
    const d = SITE_TYPES[type] || SITE_TYPES.port;
    const S = 40, m = S / 2, r = selected ? 13 : 10;
    const cv = document.createElement('canvas'); cv.width = cv.height = S;
    const g = cv.getContext('2d');
    g.translate(m, m);
    g.strokeStyle = selected ? '#ffffff' : '#07152a';
    g.fillStyle = d.color;
    g.lineWidth = selected ? 3 : 2;
    g.beginPath();
    if (d.shape === 'square') g.rect(-r * 0.8, -r * 0.8, r * 1.6, r * 1.6);
    else if (d.shape === 'runway') { g.moveTo(0, -r * 1.15); g.lineTo(r * 0.9, r * 0.85); g.lineTo(-r * 0.9, r * 0.85); g.closePath(); }
    else if (d.shape === 'pinch') {
      g.moveTo(0, -r); g.lineTo(r * 0.7, -r * 0.15); g.lineTo(r * 0.7, r); g.lineTo(0, r * 0.15); g.lineTo(-r * 0.7, r); g.lineTo(-r * 0.7, -r * 0.15); g.closePath();
    } else { // trefoil-ish: three overlapping circles + stem
      const a = r * 0.55;
      g.arc(0, -a * 0.7, a * 0.7, 0, Math.PI * 2);
      g.moveTo(a * 0.7, a * 0.45); g.arc(-a * 0.62, a * 0.4, a * 0.7, 0, Math.PI * 2);
      g.moveTo(a, a * 0.4); g.arc(a * 0.62, a * 0.4, a * 0.7, 0, Math.PI * 2);
    }
    g.fill(); g.stroke();
    return cv.toDataURL();
  }

  function init(viewer, hooks) {
    const state = { boundaries: true, sites: true, selected: null, ready: false, data: {} };
    const scene = viewer.scene;
    const siteIcons = {};
    Object.keys(SITE_TYPES).forEach((t) => { siteIcons[t] = icon(t, false); siteIcons[t + 's'] = icon(t, true); });

    const labels = new C.LabelCollection({ scene: scene });
    scene.primitives.add(labels);
    const bills = new C.BillboardCollection({ scene: scene });
    scene.primitives.add(bills);

    const records = []; // {kind, data, label?, bill?}

    function fontFor(kind) {
      if (kind === 'country') return '700 13px "Space Grotesk", Inter, sans-serif';
      if (kind === 'admin1') return '600 11px Inter, sans-serif';
      return '600 10px Inter, sans-serif';
    }
    function tidyName(name) {
      return String(name || '')
        .replace(/^Autonomous Republic of Crimea/, 'Crimea')
        .replace(/^City of Sevastopol/, 'Sevastopol');
    }
    function makeLabel(text, lon, lat, kind, rank, meta) {
      const rec = {
        kind: kind, rank: rank || 6, lon: lon, lat: lat, text: text,
        type: meta && meta.type, adm0: meta && (meta.adm0_a3 || meta.adm0),
        label: labels.add({
          position: C.Cartesian3.fromDegrees(lon, lat, 0),
          text: text,
          font: fontFor(kind),
          fillColor: C.Color.fromCssColorString(kind === 'country' ? '#f4f1e8' : '#e8edf5'),
          outlineColor: C.Color.fromCssColorString('#0b1f3a'),
          outlineWidth: kind === 'country' ? 4 : 3,
          style: C.LabelStyle.FILL_AND_OUTLINE,
          pixelOffset: new C.Cartesian2(0, kind === 'site' ? 16 : 0),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
          heightReference: C.HeightReference.CLAMP_TO_GROUND,
          show: false
        })
      };
      records.push(rec);
      return rec;
    }

    const siteRecs = [];
    function addSite(s) {
      const bill = bills.add({
        position: C.Cartesian3.fromDegrees(s.lon, s.lat, 0),
        image: siteIcons[s.type] || siteIcons.port,
        width: 22, height: 22,
        heightReference: C.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        verticalOrigin: C.VerticalOrigin.CENTER,
        show: false,
        id: 'site:' + s.id
      });
      const rec = { kind: 'site', site: s, bill: bill, lon: s.lon, lat: s.lat, text: s.name, rank: 4 };
      rec.labelRec = makeLabel(s.name, s.lon, s.lat, 'site', 4);
      siteRecs.push(rec);
    }

    let bordersLayer = null, borderSets = [];

    // Borders are drawn into one canvas-tile imagery layer (js/linetiles.js): continuous at every zoom, draped on terrain, no clamped geometry.
    function buildBorders(disputed) {
      const WL = window.WarLines; if (!WL) { console.warn('WarLines missing'); return; }
      const style = (color, w, minL, dash) => (level) => level < minL ? null : { color: color, width: w, dash: dash };
      const both = [REG_UKR, REG_ME];
      const mk = (id, url, minLevel, maxLevel, clip, st, dash) => WL.makeSet({ id: id, url: url, minLevel: minLevel, maxLevel: maxLevel, clip: clip, style: st, dash: dash });
      const dispSet = WL.makeSet({ id: 'ne-disputed', minLevel: 0, dash: true, style: (level) => ({ color: '#c9a227', width: 2.6, dash: [14, 9] }) });
      dispSet.setParts(WL.lonLatParts(disputed));
      borderSets = [
        mk('adm1-coarse-far', 'layers/borders/admin1_coarse.geojson', 5, DETAIL_FROM - 1, null, style('rgba(232,237,245,0.50)', 1.2, 5)),
        mk('adm1-coarse-out', 'layers/borders/admin1_coarse.geojson', DETAIL_FROM, 99, { outside: both }, style('rgba(232,237,245,0.50)', 1.2, 5)),
        mk('adm1-ukraine', 'layers/borders/admin1_ukraine.geojson', DETAIL_FROM, 99, { inside: [REG_UKR] }, style('rgba(232,237,245,0.50)', 1.2, 5)),
        mk('adm1-mideast', 'layers/borders/admin1_mideast.geojson', DETAIL_FROM, 99, { inside: [REG_ME] }, style('rgba(232,237,245,0.50)', 1.2, 5)),
        mk('ctry-coarse-far', 'layers/borders/countries_coarse_slim.geojson', 0, DETAIL_FROM - 1, null, style('rgba(244,241,232,0.95)', 1.9, 0)),
        mk('ctry-coarse-out', 'layers/borders/countries_coarse_slim.geojson', DETAIL_FROM, 99, { outside: both }, style('rgba(244,241,232,0.95)', 2.0, 0)),
        mk('ctry-ukraine', 'layers/borders/countries_ukraine.geojson', DETAIL_FROM, 99, { inside: [REG_UKR] }, style('rgba(244,241,232,0.95)', 2.0, 0)),
        mk('ctry-mideast', 'layers/borders/countries_mideast.geojson', DETAIL_FROM, 99, { inside: [REG_ME] }, style('rgba(244,241,232,0.95)', 2.0, 0)),
        dispSet
      ];
      const r = WL.addLayer(viewer, borderSets, { maxLevel: 15, tileSize: 512 });
      bordersLayer = r.layer; bordersLayer.show = state.boundaries;
      state.bordersProvider = r.provider;
      // keep the line layers above the Sentinel-2 swipe imagery that satellite.js adds later
      viewer.imageryLayers.layerAdded.addEventListener(function () {
        if (state.locLayerRaise) state.locLayerRaise();
        viewer.imageryLayers.raiseToTop(bordersLayer);
      });
    }

    async function load() {
      const [disputed, lab, sites] = await Promise.all([
        fetch('layers/disputed.geojson').then((r) => r.json()),
        fetch('layers/labels.json').then((r) => r.json()),
        fetch('layers/sites.json').then((r) => r.json())
      ]);
      state.data = { lab: lab, sites: sites };
      buildBorders(disputed);

      try {
        const cd = viewer.creditDisplay;
        const add = cd.addStaticCredit ? cd.addStaticCredit.bind(cd) : (cd.addDefaultCredit ? cd.addDefaultCredit.bind(cd) : null);
        if (add) { add(new C.Credit(GB_CREDIT, true)); add(new C.Credit(NE_CREDIT, true)); add(new C.Credit(WD_CREDIT, true)); }
      } catch (e) { console.warn('boundary credits', e); }

      (lab.countries || []).forEach((c) => makeLabel(tidyName(c.name), c.lon, c.lat, 'country', c.rank || 5, c));
      (lab.admin1 || []).forEach((c) => makeLabel(tidyName(c.name), c.lon, c.lat, 'admin1', c.rank || 7, c));
      (lab.cities || []).forEach((c) => makeLabel(c.name, c.lon, c.lat, c.kind === 'capital' ? 'capital' : 'city', c.rank || 6, c));
      (sites.sites || []).forEach(addSite);

      try { await document.fonts.ready; } catch (e) { /* use fallback */ }
      state.ready = true;
      applyVisibility();
      layoutLabels();
    }

    function applyVisibility() {
      const onB = state.boundaries, onS = state.sites;
      const h = heightM(viewer);
      if (bordersLayer) bordersLayer.show = onB;
      const occluder = new C.EllipsoidalOccluder(C.Ellipsoid.WGS84, viewer.camera.positionWC);
      siteRecs.forEach((r) => {
        const pos = r.bill.position;
        r.bill.show = onS && h < 6500000 && (!pos || occluder.isPointVisible(pos));
      });
    }

    function boxOf(rec, pos) {
      const t = rec.text || '';
      const fs = rec.kind === 'country' ? 13 : rec.kind === 'admin1' ? 11 : 10;
      const w = Math.min(200, Math.max(24, t.length * fs * 0.55));
      const h = fs + 6;
      const dy = rec.kind === 'site' ? 16 : 0;
      return { x: pos.x - w / 2, y: pos.y + dy - h / 2, w: w, h: h };
    }
    function overlap(a, b) {
      return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    }

    function visibleFor(rec, h, mobile) {
      if (rec.kind === 'country') {
        if (rec.type === 'Dependency') return false;
        if (rec.type === 'Indeterminate' && rec.adm0 !== 'PSX') return false;
        if (h < 700000) return false;
        if (h > 9000000) return rec.rank <= 3;
        if (h > 5000000) return rec.rank <= 4;
        if (h > 2500000) return rec.rank <= 5;
        return rec.rank <= 7 && h < 14000000;
      }
      if (rec.kind === 'admin1') return h < 2200000 && h > 25000;
      if (rec.kind === 'capital') {
        if (h > 5500000) return rec.rank <= 2;
        if (h > 2500000) return rec.rank <= 4;
        return h < 7000000;
      }
      if (rec.kind === 'city') {
        if (h > 2200000) return rec.rank <= 2;
        if (h > 1200000) return rec.rank <= 3;
        if (h > 600000) return rec.rank <= 4;
        return rec.rank <= 6 && h < 2500000;
      }
      if (rec.kind === 'site') return state.sites && h < 2800000 && h > 20000;
      return false;
    }

    let laying = false;
    function layoutLabels() {
      if (!state.ready || laying) return;
      laying = true;
      const h = heightM(viewer);
      const mobile = window.matchMedia('(max-width:860px)').matches;
      const w = scene.canvas.clientWidth, ht = scene.canvas.clientHeight;
      const onB = state.boundaries;
      const occluder = new C.EllipsoidalOccluder(C.Ellipsoid.WGS84, viewer.camera.positionWC);
      // priority: country (low rank first), capital, admin1, city, site
      const order = { country: 0, capital: 1, admin1: 2, city: 3, site: 4 };
      const cands = [];
      for (let i = 0; i < records.length; i++) {
        const rec = records[i];
        const want = (rec.kind === 'site' ? state.sites : onB) && visibleFor(rec, h, mobile);
        if (!want) { rec.label.show = false; continue; }
        const cartesian = rec.label.position;
        if (!occluder.isPointVisible(cartesian)) { rec.label.show = false; continue; }
        let pos = C.SceneTransforms.worldToWindowCoordinates(scene, cartesian);
        if (!pos && scene.cartesianToCanvasCoordinates) pos = scene.cartesianToCanvasCoordinates(cartesian);
        if (!pos || pos.x < 4 || pos.y < 4 || pos.x > w - 4 || pos.y > ht - 4) { rec.label.show = false; continue; }
        cands.push({ rec: rec, pos: pos, pri: (order[rec.kind] || 9) * 20 + (rec.rank || 5) });
      }
      cands.sort((a, b) => a.pri - b.pri);
      const used = [];
      const nameUsed = new Set();
      // leave a little room at the top (chips) and bottom (credits / viewopts)
      used.push({ x: 0, y: 0, w: w, h: 52 });
      used.push({ x: 0, y: ht - 70, w: 280, h: 70 });
      const maxLabels = mobile ? 24 : 48;
      let n = 0;
      for (const c of cands) {
        const b = boxOf(c.rec, c.pos);
        const key = (c.rec.text || '').toLowerCase();
        if (n >= maxLabels || used.some((u) => overlap(u, b)) || (key && nameUsed.has(key))) { c.rec.label.show = false; continue; }
        c.rec.label.show = true;
        used.push(b);
        if (key) nameUsed.add(key);
        n++;
      }
      laying = false;
    }

    let tMove = null;
    function onCam() {
      applyVisibility();
      clearTimeout(tMove);
      tMove = setTimeout(layoutLabels, 80);
    }
    scene.camera.changed.addEventListener(onCam);
    if (scene.camera.moveEnd && scene.camera.moveEnd.addEventListener) scene.camera.moveEnd.addEventListener(function () { clearTimeout(tMove); layoutLabels(); });
    scene.postRender.addEventListener((function () {
      let once = false;
      return function () { if (!once && state.ready) { once = true; layoutLabels(); } };
    })());
    // Per-frame horizon cull for site billboards and any label still marked shown
    // after a camera move (layout is debounced). Cheap: 20 sites + shown labels.
    const horizonOccluder = new C.EllipsoidalOccluder(C.Ellipsoid.WGS84, C.Cartesian3.ZERO);
    function hideOccluded() {
      if (!state.ready) return;
      horizonOccluder.cameraPosition = viewer.camera.positionWC;
      const onS = state.sites;
      const h = heightM(viewer);
      for (let i = 0, n = siteRecs.length; i < n; i++) {
        const r = siteRecs[i];
        const pos = r.bill.position;
        r.bill.show = onS && h < 6500000 && !!pos && horizonOccluder.isPointVisible(pos);
      }
      for (let i = 0, n = records.length; i < n; i++) {
        const rec = records[i];
        if (!rec.label.show) continue;
        const pos = rec.label.position;
        if (!pos || !horizonOccluder.isPointVisible(pos)) rec.label.show = false;
      }
    }
    scene.preRender.addEventListener(hideOccluded);

    function setBoundaries(on) { state.boundaries = on; applyVisibility(); layoutLabels(); }
    function setSites(on) { state.sites = on; applyVisibility(); layoutLabels(); if (!on) clearSite(); }

    function clearSite() {
      state.selected = null;
      siteRecs.forEach((r) => { r.bill.image = siteIcons[r.site.type] || siteIcons.port; r.bill.width = r.bill.height = 22; });
    }
    function openSite(site) {
      state.selected = site;
      siteRecs.forEach((r) => {
        const sel = r.site.id === site.id;
        r.bill.image = sel ? siteIcons[r.site.type + 's'] : (siteIcons[r.site.type] || siteIcons.port);
        r.bill.width = r.bill.height = sel ? 28 : 22;
      });
      const typ = SITE_TYPES[site.type] || SITE_TYPES.port;
      const card = $('card');
      card.innerHTML = '<button class="x" aria-label="Close card" type="button">&times;</button>' +
        '<h2>' + esc(site.name) + '</h2>' +
        '<div class="meta"><span class="pill" style="background:' + typ.color + ';color:#0b1f3a">' + esc(typ.label) + '</span>' +
        '<span>Major site</span></div>' +
        (site.note ? '<p>' + esc(site.note) + '</p>' : '') +
        '<div class="kicker">Coordinate from Wikidata ' + esc(site.qid) + ' (CC0). Not from a daily event file.</div>' +
        '<a class="srcbtn" href="' + esc(safeUrl(site.source_url)) + '" target="_blank" rel="noopener noreferrer">Source &#8599;</a>' +
        (site.wikidata_url ? '<a class="srcbtn" href="' + esc(safeUrl(site.wikidata_url)) + '" target="_blank" rel="noopener noreferrer" style="background:transparent;color:#c9a227;border:1px solid #c9a227">Wikidata ' + esc(site.qid) + '</a>' : '');
      card.hidden = false;
      card.querySelector('.x').onclick = function () { card.hidden = true; clearSite(); };
      card.scrollTop = 0;
      if (hooks && hooks.onSiteOpen) hooks.onSiteOpen(site);
    }

    function pickSite(id) {
      if (!id || String(id).indexOf('site:') !== 0) return null;
      const sid = String(id).slice(5);
      const rec = siteRecs.find((r) => r.site.id === sid);
      return rec ? rec.site : null;
    }

    // toggles
    const bEl = $('boundariesOn'), sEl = $('sitesOn');
    if (bEl) bEl.onchange = () => setBoundaries(bEl.checked);
    if (sEl) sEl.onchange = () => setSites(sEl.checked);

    load().catch((e) => { console.warn('basemap layers failed', e); if (hooks && hooks.toast) hooks.toast('Boundary layers failed to load.'); });

    return {
      setBoundaries: setBoundaries,
      setSites: setSites,
      pickSite: pickSite,
      openSite: openSite,
      clearSite: clearSite,
      layoutLabels: layoutLabels,
      flyTo: function (lon, lat, range) {
        const bs = new C.BoundingSphere(C.Cartesian3.fromDegrees(lon, lat, 0), 1);
        viewer.camera.flyToBoundingSphere(bs, { offset: new C.HeadingPitchRange(0, C.Math.toRadians(-45), range || 280000), duration: 1.8 });
      },
      debug: function () {
        let shown = 0;
        const crimea = [];
        for (let i = 0; i < labels.length; i++) {
          const L = labels.get(i);
          if (L.show) shown++;
          const t = L.text || '';
          if (/Crimea|Sevastopol/.test(t)) crimea.push({ text: t, show: !!L.show });
        }
        const ds = borderSets.find((x) => x.id === 'ne-disputed');
        const disputed = { found: !!ds, entities: ds && ds.chunks ? ds.chunks.length : 0, dashed: !!(ds && ds.dash), show: !!(bordersLayer && bordersLayer.show) };
        const bp = state.bordersProvider;
        return { ready: state.ready, nLabels: labels.length, nRecords: records.length, nSites: siteRecs.length, shown: shown, h: heightM(viewer), bounds: state.boundaries, sitesOn: state.sites, crimea: crimea, disputed: disputed, borderTiles: bp ? { drawn: bp.drawn, failed: bp.failed } : null, borderSets: borderSets.map((x) => ({ id: x.id, loaded: !!x.chunks, n: x.chunks ? x.chunks.length : 0 })) };
      }
    };
  }

  global.WarLayers = { init: init, SITE_TYPES: SITE_TYPES };
})(window);
