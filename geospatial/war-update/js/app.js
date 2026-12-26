/* GeoKnight GIS - Daily War Update (prototype). CesiumJS 1.147.0, no Cesium ion, no API keys. */
(function () {
  'use strict';
  const C = Cesium;
  C.Ion.defaultAccessToken = '';   // never use Cesium ion

  const GIBS_URL = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg';
  const GIBS_FALLBACK_URL = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg';
  const GIBS_CREDIT = 'NASA GIBS / Blue Marble: shaded relief and bathymetry. We acknowledge the use of imagery provided by services from NASA\'s Global Imagery Browse Services (GIBS), part of NASA\'s Earth Science Data and Information System (ESDIS).';
  const GIBS_FALLBACK_CREDIT = 'NASA GIBS / Blue Marble Next Generation. We acknowledge the use of imagery provided by services from NASA\'s Global Imagery Browse Services (GIBS), part of NASA\'s Earth Science Data and Information System (ESDIS).';
  const TERRAIN_CREDIT = 'Terrain: AWS Terrain Tiles (Mapzen/Tilezen; SRTM, GMTED2010, ETOPO1 and others), resampled';

  const CATS = {
    ground:      { label: 'Ground fighting / front change', short: 'Ground', color: '#ff7a1a', shape: 'diamond' },
    strike:      { label: 'Missile / drone strike',        short: 'Strike', color: '#e5383b', shape: 'circle' },
    air_defense: { label: 'Air defense',                    short: 'Air defense', color: '#3fa7ff', shape: 'triangle' },
    naval:       { label: 'Naval / maritime',               short: 'Naval', color: '#2ec4b6', shape: 'hex' },
    diplomatic:  { label: 'Diplomatic / political',         short: 'Diplomatic', color: '#c9a227', shape: 'square' }
  };
  const THEATERS = {
    ukraine:     { label: 'Ukraine', center: [32.6, 48.2], range: 1550000, pitch: -62, heading: 0 },
    middle_east: { label: 'Israel / Iran / Middle East', center: [43.5, 25.0], range: 3300000, pitch: -72, heading: 0 },
    europe:      { label: 'Europe / NATO', center: [19.0, 50.0], range: 2700000, pitch: -70, heading: 0 }
  };
  const CLAIM = {
    belligerent_claim:       { cls: 'claim',  title: 'CLAIM', text: 'Statement by a party to the conflict. Not independently verified.' },
    independent_assessment:  { cls: 'assess', title: 'Independent assessment', text: 'Analyst assessment based on cited open-source evidence.' },
    media_report:            { cls: 'media',  title: 'Media report', text: 'Reported by news media, often citing officials named below.' },
    official_statement:      { cls: 'official', title: 'Official statement', text: 'Statement from an official body that is not a belligerent.' }
  };
  const PREC = { exact: 'exact site', neighborhood: 'neighbourhood (approx.)', town: 'town (approx.)', city: 'city centre (approx.)', region: 'region (marker at regional capital)', country: 'country-wide (marker is a placeholder)', sea_area: 'sea area (marker is a placeholder)' };
  const PREC_RADIUS = { exact: 800, neighborhood: 2500, town: 5000, city: 9000, region: 40000, country: 160000, sea_area: 90000 };

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => /^https?:\/\//i.test(u) ? u : '#';
  const toast = (m) => { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => t.hidden = true, 7000); };

  const state = { dates: [], idx: 0, theater: 'ukraine', cats: new Set(Object.keys(CATS)), days: {}, selected: null, prevDays: true, tab: 'brief', briefOpen: false, onlyMedia: false, groups: null };
  let warLayers = null, warFront = null, warSat = null, warLoc = null, warPipelines = null, warSectors = null, warOrbatMap = null;
  // ---------- "Claimed by" source groups (js/sourcegroups.js) ----------
  const SG = window.WarSG, SG_KEY = 'wu.claimedBy';
  function loadGroups() {
    let v = null; try { v = JSON.parse(localStorage.getItem(SG_KEY) || 'null'); } catch (e) { v = null; }
    return new Set(Array.isArray(v) ? v.filter((g) => SG.BY[g]) : SG.ids);
  }
  function saveGroups() { try { if (allGroupsOn()) localStorage.removeItem(SG_KEY); else localStorage.setItem(SG_KEY, JSON.stringify([...state.groups])); } catch (e) { /* private mode */ } }
  state.groups = loadGroups();
  const allGroupsOn = () => SG.ids.every((g) => state.groups.has(g));
  const evGroups = (ev) => (ev.source_groups && ev.source_groups.length ? ev.source_groups : ['independent']);
  const groupOk = (ev) => evGroups(ev).some((g) => state.groups.has(g));
  const passes = (ev) => state.cats.has(ev.category) && (!state.onlyMedia || hasMedia(ev)) && groupOk(ev);

  // ---------- viewer ----------
  const viewer = new C.Viewer('globe', {
    baseLayer: false, baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false,
    navigationHelpButton: false, animation: false, timeline: false, fullscreenButton: false,
    infoBox: false, selectionIndicator: false, terrainProvider: new C.EllipsoidTerrainProvider(),
    requestRenderMode: true, maximumRenderTimeChange: Infinity, skyBox: false, skyAtmosphere: new C.SkyAtmosphere()
  });
  const scene = viewer.scene;
  // Render on demand, not 60 times a second. Cesium requests a frame itself for camera moves, tile loads and entity
  // changes; on top of that we keep drawing every frame for 2 s after any input/DOM change (covers fly-to, panels,
  // toggles and the hand-managed cull listeners) and tick a 2 Hz heartbeat so nothing can stay stale for long.
  (function renderGovernor() {
    let until = 0, raf = 0;
    function pump() { raf = 0; scene.requestRender(); if (performance.now() < until) raf = requestAnimationFrame(pump); }
    function boost(ms) { until = Math.max(until, performance.now() + (ms || 2000)); if (!raf) raf = requestAnimationFrame(pump); }
    ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'touchstart', 'touchmove', 'click', 'input', 'change', 'resize', 'hashchange', 'visibilitychange'].forEach((ev) => window.addEventListener(ev, (e) => {
      if (ev === 'pointermove' && !(e.buttons || e.pressure)) return;   // plain hover moves nothing on screen: no frames
      boost(ev === 'pointermove' ? 600 : ev === 'click' ? 900 : 2000);
    }, { passive: true, capture: true }));
    viewer.camera.moveStart.addEventListener(() => boost(1500));
    viewer.camera.changed.addEventListener(() => boost(400));
    setInterval(() => scene.requestRender(), 500);
    window.__boostRender = boost; boost(4000);
  })();
  scene.backgroundColor = C.Color.fromCssColorString('#06101f');
  scene.globe.baseColor = C.Color.fromCssColorString('#0b1f3a');
  scene.globe.enableLighting = true;
  // Cesium's camera controller reads the depth buffer back from the GPU (readPixels, a full pipeline sync) on every mouse-down and
  // every wheel tick to find the point under the cursor. That stalls the main thread, and far worse when the GPU is shared or busy.
  // The globe has no 3D models or buildings, so the CPU terrain ray test (globe.pick) gives the same anchor without the stall.
  try { Object.defineProperty(scene, 'pickPositionSupported', { get: () => false, configurable: true }); } catch (e) { /* keep default */ }
  // Drawing-buffer size: render at CSS-pixel resolution (never devicePixelRatio x), so a 150 % / 4K display does not draw a 3840x2160 MSAA buffer.
  viewer.useBrowserRecommendedResolution = true; viewer.resolutionScale = 1;
  // Phones and low-core machines: 2x MSAA and a slightly coarser terrain/imagery level of detail.
  if (window.matchMedia('(max-width: 760px), (pointer: coarse)').matches || (navigator.hardwareConcurrency || 8) <= 4) { scene.msaaSamples = 2; scene.globe.maximumScreenSpaceError = 3; }
  scene.globe.depthTestAgainstTerrain = false;
  scene.verticalExaggeration = 3;
  scene.screenSpaceCameraController.minimumZoomDistance = 1500;
  scene.screenSpaceCameraController.maximumZoomDistance = 14000000;
  viewer.clock.currentTime = C.JulianDate.fromIso8601('2026-12-03T10:30:00Z');   // fixed sun for relief shading
  viewer.clock.shouldAnimate = false;
  scene.light = new C.SunLight();
  scene.fog.enabled = true;
  viewer.canvas.setAttribute('aria-label', '3D globe of conflict events');

  // ---------- basemap: NASA GIBS Blue Marble, fallback Blue Marble Next Generation ----------
  let baseLayer = null, usingFallback = false, gibsErrors = 0;
  function setFallback(reason) {
    if (usingFallback) return; usingFallback = true;
    if (baseLayer) viewer.imageryLayers.remove(baseLayer, true);
    baseLayer = viewer.imageryLayers.addImageryProvider(new C.UrlTemplateImageryProvider({
      url: GIBS_FALLBACK_URL, maximumLevel: 8, tileWidth: 256, tileHeight: 256, credit: new C.Credit(GIBS_FALLBACK_CREDIT, true) }), 0);
    toast('Primary satellite basemap unavailable (' + reason + '); using NASA Blue Marble Next Generation.');
  }
  function setGIBS() {
    const p = new C.UrlTemplateImageryProvider({ url: GIBS_URL, maximumLevel: 8, tileWidth: 256, tileHeight: 256, credit: new C.Credit(GIBS_CREDIT, true) });
    p.errorEvent.addEventListener(() => { if (++gibsErrors > 12) setFallback('tile errors'); });
    baseLayer = viewer.imageryLayers.addImageryProvider(p, 0);
  }
  (function preflight() {
    const img = new Image(); let done = false;
    const to = setTimeout(() => { if (!done) { done = true; setFallback('timeout'); } }, 9000);
    img.onload = () => { if (!done) { done = true; clearTimeout(to); setGIBS(); } };
    img.onerror = () => { if (!done) { done = true; clearTimeout(to); setFallback('unreachable'); } };
    img.crossOrigin = 'anonymous';
    img.src = GIBS_URL.replace('{z}', 3).replace('{y}', 2).replace('{x}', 4);
  })();

  // ---------- terrain: baked same-origin rasters (no CORS / key needed), via CustomHeightmapTerrainProvider ----------
  const REG_ORDER = ['ukraine', 'middle_east', 'europe'];
  const rasters = {};
  async function loadRaster(name, m) {
    const img = new Image();
    img.src = 'terrain/' + name + (isMobile() ? '_sm.png' : '.png');
    try { await img.decode(); } catch (e) {
      if (!isMobile()) throw e;
      img.src = 'terrain/' + name + '.png';
      await img.decode();
    }
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    const h = new Float32Array(img.width * img.height);
    for (let i = 0, j = 0; i < h.length; i++, j += 4) h[i] = (d[j] * 256 + d[j + 1]) / 10;
    const step = m.step * (m.width - 1) / (img.width - 1);
    rasters[name] = Object.assign({}, m, { h, width: img.width, height: img.height, step });
  }
  function sample(lonD, latD) {
    let out = 0, rem = 1;
    for (const k of REG_ORDER) {
      const r = rasters[k]; if (!r) continue;
      const fade = 0.6;
      const wx = Math.min(lonD - r.west, r.east - lonD) / fade, wy = Math.min(latD - r.south, r.north - latD) / fade;
      const w = Math.max(0, Math.min(1, Math.min(wx, wy)));
      if (w <= 0) continue;
      const fx = (lonD - r.west) / r.step, fy = (r.north - latD) / r.step;
      const x0 = Math.max(0, Math.min(r.width - 2, Math.floor(fx))), y0 = Math.max(0, Math.min(r.height - 2, Math.floor(fy)));
      const tx = Math.min(1, fx - x0), ty = Math.min(1, fy - y0), W = r.width;
      const a = r.h[y0 * W + x0], b = r.h[y0 * W + x0 + 1], c = r.h[(y0 + 1) * W + x0], d = r.h[(y0 + 1) * W + x0 + 1];
      const hv = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
      out += rem * w * hv; rem *= (1 - w);
    }
    return out;
  }
  let terrainProvider = null, terrainReady = false;
  const tscheme = new C.GeographicTilingScheme();
  const HM = 33;
  function heightmap(x, y, level) {
    const rect = tscheme.tileXYToRectangle(x, y, level);
    const west = C.Math.toDegrees(rect.west), east = C.Math.toDegrees(rect.east), north = C.Math.toDegrees(rect.north), south = C.Math.toDegrees(rect.south);
    const out = new Float32Array(HM * HM);
    for (let r = 0; r < HM; r++) { const lat = north - (north - south) * r / (HM - 1);
      for (let c = 0; c < HM; c++) out[r * HM + c] = sample(west + (east - west) * c / (HM - 1), lat); }
    return out;
  }
  async function initTerrain() {
    try {
      const meta = await (await fetch('terrain/terrain.json')).json();
      await Promise.all(Object.keys(meta).map((k) => loadRaster(k, meta[k])));
      terrainProvider = new C.CustomHeightmapTerrainProvider({ width: HM, height: HM, tilingScheme: tscheme,
        callback: (x, y, l) => Promise.resolve(heightmap(x, y, l)), credit: new C.Credit(TERRAIN_CREDIT, false) });
      terrainReady = true;
    } catch (e) { terrainReady = false; $('terrainOn').checked = false; $('terrainOn').disabled = true; toast('3D terrain unavailable: ' + e.message); }
    applyTerrain();
  }
  function applyTerrain() {
    const on = terrainReady && $('terrainOn').checked;
    viewer.terrainProvider = on ? terrainProvider : new C.EllipsoidTerrainProvider();
    const hr = on ? C.HeightReference.CLAMP_TO_GROUND : C.HeightReference.NONE;
    markers.entities.values.forEach((e) => { e.billboard.heightReference = hr; });
    scene.verticalExaggeration = on ? Number($('exag').value) : 1;
  }
  $('terrainOn').onchange = applyTerrain;
  $('exag').oninput = () => { $('exagVal').textContent = $('exag').value + '\u00d7'; if ($('terrainOn').checked) scene.verticalExaggeration = Number($('exag').value); };

  // ---------- markers ----------
  const markers = new C.CustomDataSource('events'); viewer.dataSources.add(markers);
  // Screen-space clustering when zoomed out; clusters split automatically as you zoom in.
  markers.clustering.enabled = true; markers.clustering.pixelRange = 30; markers.clustering.minimumClusterSize = 3;
  const clusterIcons = {};
  function clusterIcon(n) {
    if (clusterIcons[n]) return clusterIcons[n];
    const S = 48, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
    g.beginPath(); g.arc(S / 2, S / 2, 19, 0, Math.PI * 2); g.fillStyle = 'rgba(11,31,58,.92)'; g.fill();
    g.lineWidth = 3; g.strokeStyle = '#c9a227'; g.stroke();
    g.fillStyle = '#fff'; g.font = '700 ' + (n > 99 ? 14 : 17) + 'px Inter, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), S / 2, S / 2 + 1);
    return (clusterIcons[n] = cv.toDataURL());
  }
  markers.clustering.clusterEvent.addEventListener((ents, cluster) => {
    cluster.label.show = false; cluster.point.show = false;
    const b = cluster.billboard; b.show = true; b.id = cluster.label.id; b.image = clusterIcon(ents.length);
    b.width = b.height = 40; b.verticalOrigin = C.VerticalOrigin.CENTER; b.disableDepthTestDistance = Number.POSITIVE_INFINITY;
  });
  const ring = viewer.entities.add({ show: false, position: C.Cartesian3.fromDegrees(32, 48),
    ellipse: { semiMajorAxis: 1000, semiMinorAxis: 1000, material: C.Color.fromCssColorString('#c9a227').withAlpha(0.14),
      outline: true, outlineColor: C.Color.fromCssColorString('#c9a227'), outlineWidth: 2, height: 0 } });
  // Marker icons: inline SVG data URIs (CSP img-src allows data:). One glyph per event kind;
  // belligerent claims are hollow with a dashed ring, reported/assessed events are solid.
  const GLYPH = {
    strike: '<path d="M16 6l3 3-1.2 6.2 3.4 3.4-2 2-3.4-3.4L9.6 18.4l-1.9-1.9L9.9 10z" fill="FG"/><path d="M8.2 21.6l2.3-.6-1.7-1.7z" fill="FG"/>',
    drone: '<path d="M16 9l7.5 7.5-2.2.6L16 14l-5.3 3.1-2.2-.6z" fill="FG"/><path d="M14.6 14.2h2.8l.7 7.3-2.1-1.4-2.1 1.4z" fill="FG"/>',
    ground: '<path d="M9 9l14 14M23 9L9 23" stroke="FG" stroke-width="2.6" stroke-linecap="round"/><path d="M8 20.5l3.5 3.5M24 20.5L20.5 24" stroke="FG" stroke-width="2.6" stroke-linecap="round"/>',
    naval: '<circle cx="16" cy="9.6" r="1.9" fill="none" stroke="FG" stroke-width="1.8"/><path d="M16 11.5v11.3M11.8 14h8.4M9.5 18.5c.6 3 3.4 4.6 6.5 4.6s5.9-1.6 6.5-4.6" fill="none" stroke="FG" stroke-width="2" stroke-linecap="round"/>',
    air_defense: '<path d="M16 7.5l7 2.6v5.1c0 4.4-3 7.6-7 9.3-4-1.7-7-4.9-7-9.3v-5.1z" fill="none" stroke="FG" stroke-width="2"/><path d="M16 11.5v7.5M12.8 15.6L16 11.5l3.2 4.1" fill="none" stroke="FG" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
    diplomatic: '<path d="M10 8v16" stroke="FG" stroke-width="2" stroke-linecap="round"/><path d="M11 9h11l-2.5 3.6L22 16H11z" fill="FG"/>'
  };
  const KIND_COLOR = { strike: '#e5383b', drone: '#ff5d8f', ground: '#ff7a1a', naval: '#2ec4b6', air_defense: '#3fa7ff', diplomatic: '#c9a227' };
  const KIND_LABEL = { strike: 'Missile / air strike', drone: 'Drone strike', ground: 'Ground fighting', naval: 'Naval', air_defense: 'Air defense', diplomatic: 'Diplomatic' };
  function kindOf(ev) {
    if (ev.category !== 'strike') return ev.category in GLYPH ? ev.category : 'ground';
    const t = (ev.summary || '') + ' ' + (ev.place || '');
    return /drone|uav|shahed|geran|loitering/i.test(t) && !/missile|ballistic|cruise|iskander|kinzhal|kalibr|air strike|airstrike|bomb/i.test(t) ? 'drone' : 'strike';
  }
  const isClaim = (ev) => ev.claim_type === 'belligerent_claim';
  const icons = {};
  function iconFor(kind, claim, sel) {
    const key = kind + (claim ? 'c' : '') + (sel ? 's' : '');
    if (icons[key]) return icons[key];
    const col = KIND_COLOR[kind];
    const ring = claim
      ? '<circle cx="16" cy="16" r="13.2" fill="#07152a" fill-opacity=".82"/><circle cx="16" cy="16" r="13.2" fill="' + col + '" fill-opacity=".22" stroke="' + col + '" stroke-width="2.6" stroke-dasharray="4.2 2.6"/>'
      : '<circle cx="16" cy="16" r="13.6" fill="' + col + '" stroke="#07152a" stroke-width="2"/><circle cx="16" cy="16" r="14.6" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="1"/>';
    const selRing = sel ? '<circle cx="16" cy="16" r="15.2" fill="none" stroke="#fff" stroke-width="1.6"/>' : '';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32">' + ring + selRing + GLYPH[kind].replace(/FG/g, claim ? col : '#fff') + '</svg>';
    return (icons[key] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  }
  const icon = (ev, sel) => iconFor(kindOf(ev), isClaim(ev), sel);
  const AGE_ALPHA = [1, 0.72, 0.52, 0.38];
  function ageDays(ev) { return Math.round((Date.parse(state.dates[state.idx] + 'T00:00:00Z') - Date.parse(ev.date + 'T00:00:00Z')) / 864e5); }
  const ageAlpha = (ev) => { const a = ageDays(ev); return a <= 0 ? 1 : (AGE_ALPHA[a] || 0.25); };
  function rebuildMarkers() {
    markers.entities.removeAll();
    const hr = terrainReady && $('terrainOn').checked ? C.HeightReference.CLAMP_TO_GROUND : C.HeightReference.NONE;
    const cur = state.dates[state.idx];
    for (const d of state.dates) {
      if (d > cur || (d !== cur && !state.prevDays)) continue;
      const day = state.days[d]; if (!day) continue;
      for (const ev of day.events) {
        if (!passes(ev)) continue;
        markers.entities.add({ id: ev.id, position: C.Cartesian3.fromDegrees(ev.lon, ev.lat),
          billboard: { image: icon(ev, false), width: 30, height: 30, heightReference: hr, color: C.Color.WHITE.withAlpha(ageAlpha(ev)),
            disableDepthTestDistance: Number.POSITIVE_INFINITY, verticalOrigin: C.VerticalOrigin.CENTER },
          properties: { ev: ev } });
      }
    }
    if (state.selected) refreshSelectedIcon();
  }
  function refreshSelectedIcon() {
    markers.entities.values.forEach((e) => { const ev = e.properties.ev.getValue();
      const sel = !!(state.selected && state.selected.id === ev.id);
      e.billboard.image = icon(ev, sel); e.billboard.color = C.Color.WHITE.withAlpha(sel ? 1 : ageAlpha(ev));
      e.billboard.width = e.billboard.height = (state.selected && state.selected.id === ev.id) ? 40 : 30; });
  }
  // Horizon cull. Billboards use disableDepthTestDistance Infinity so nearby
  // terrain does not clip them; without a cull they also draw through the globe.
  const eventOccluder = new C.EllipsoidalOccluder(C.Ellipsoid.WGS84, C.Cartesian3.ZERO);
  function updateEventHorizon() {
    eventOccluder.cameraPosition = viewer.camera.positionWC;
    const time = viewer.clock.currentTime;
    const ents = markers.entities.values;
    for (let i = 0, n = ents.length; i < n; i++) {
      const e = ents[i];
      const pos = e.position && e.position.getValue(time);
      e.show = !!(pos && eventOccluder.isPointVisible(pos));
    }
  }
  scene.preRender.addEventListener(updateEventHorizon);
  const allEvents = () => Object.values(state.days).flatMap((d) => d.events);

  // ---------- camera ----------
  function flyTheater(key, instant) {
    const t = THEATERS[key];
    const bs = new C.BoundingSphere(C.Cartesian3.fromDegrees(t.center[0], t.center[1], 0), 1);
    const off = new C.HeadingPitchRange(C.Math.toRadians(t.heading), C.Math.toRadians(t.pitch), t.range);
    if (instant) viewer.camera.lookAt(bs.center, off), viewer.camera.lookAtTransform(C.Matrix4.IDENTITY);
    else viewer.camera.flyToBoundingSphere(bs, { offset: off, duration: 2.0 });
  }
  function flyEvent(ev) {
    const big = ev.location_precision === 'country' || ev.location_precision === 'sea_area' || ev.location_precision === 'region';
    const bs = new C.BoundingSphere(C.Cartesian3.fromDegrees(ev.lon, ev.lat, 0), 1);
    viewer.camera.flyToBoundingSphere(bs, { offset: new C.HeadingPitchRange(0, C.Math.toRadians(-38), big ? 700000 : 70000), duration: 1.6 });
  }

  // ---------- UI: theaters, dates, filters ----------
  document.querySelectorAll('.tbtn').forEach((b) => b.onclick = () => setTheater(b.dataset.theater, true));
  function setTheater(k, fly) {
    state.theater = k;
    document.querySelectorAll('.tbtn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.theater === k)));
    renderPanel(); if (fly) flyTheater(k);
  }
  function buildFilters() {
    const box = $('filters'); box.innerHTML = '';
    Object.entries(CATS).forEach(([k, c]) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.setAttribute('aria-pressed', 'true'); b.dataset.cat = k;
      const kinds = k === 'strike' ? ['strike', 'drone'] : [k];
      b.innerHTML = kinds.map((kk) => '<img alt="" src="' + iconFor(kk, false, false) + '">').join('') + esc(c.short);
      b.title = c.label;
      b.onclick = () => { if (state.cats.has(k)) state.cats.delete(k); else state.cats.add(k); b.setAttribute('aria-pressed', String(state.cats.has(k))); applyFilters(); };
      box.appendChild(b);
    });
    const mc = document.createElement('button'); mc.type = 'button'; mc.className = 'chip mediachip'; mc.setAttribute('aria-pressed', 'false'); mc.title = 'Only events with linked source photos or videos';
    mc.innerHTML = '<span aria-hidden="true">\ud83d\udcf7</span>Has media';
    mc.onclick = () => { state.onlyMedia = !state.onlyMedia; mc.setAttribute('aria-pressed', String(state.onlyMedia)); applyFilters(); };
    box.appendChild(mc);
    // "Claimed by" multi-select
    const sb = document.createElement('button'); sb.type = 'button'; sb.id = 'sgBtn'; sb.className = 'chip sgchip'; sb.setAttribute('aria-expanded', 'false'); sb.setAttribute('aria-controls', 'sgPanel');
    sb.title = 'Filter by who makes the claim'; box.insertBefore(sb, box.firstChild);
    const pn = document.createElement('div'); pn.id = 'sgPanel'; pn.className = 'sgpanel'; pn.hidden = true; pn.setAttribute('role', 'group'); pn.setAttribute('aria-label', 'Claimed by');
    let h = '<div class="sgp-h"><b>Claimed by</b><span class="sgp-q"><button type="button" data-sg="all">All</button><button type="button" data-sg="none">None</button></span><button type="button" class="sgp-x" aria-label="Close">&times;</button></div>' +
      '<p class="kicker">Who makes the claim (not the outlet that relays it). Pick one, several, or all. Numbers: events that day claimed by each group.</p>';
    let sect = '';
    SG.GROUPS.forEach((g) => {
      if (g.sect !== sect) { sect = g.sect; h += '<div class="sgp-s">' + esc(sect) + '</div>'; }
      h += '<div class="sgp-r"><label><input type="checkbox" value="' + g.id + '"><i style="background:' + g.color + '"></i>' + esc(g.label) + ' <span class="sgp-n" data-n="' + g.id + '"></span></label><button type="button" class="sgp-only" data-only="' + g.id + '" aria-label="Only ' + esc(g.label) + '">only</button></div>';
    });
    pn.innerHTML = h; box.appendChild(pn);
    sb.onclick = (e) => { e.stopPropagation(); setSgPanel(pn.hidden); };
    pn.querySelector('.sgp-x').onclick = () => setSgPanel(false);
    pn.addEventListener('change', (e) => { const i = e.target; if (!i.value) return; if (i.checked) state.groups.add(i.value); else state.groups.delete(i.value); applyFilters(); });
    pn.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.sg === 'all') state.groups = new Set(SG.ids); else if (b.dataset.sg === 'none') state.groups = new Set();
      else if (b.dataset.only) state.groups = new Set([b.dataset.only]); else return;
      applyFilters();
    });
    document.addEventListener('click', (e) => { if (!pn.hidden && !e.target.closest('#sgPanel') && !e.target.closest('#sgBtn')) setSgPanel(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pn.hidden) { setSgPanel(false); sb.focus(); } });
    syncSgUi();
  }
  function setSgPanel(open) { const pn = $('sgPanel'), sb = $('sgBtn'); if (!pn) return; pn.hidden = !open; $('filters').classList.toggle('sg-open', !!open); sb.setAttribute('aria-expanded', String(!!open)); if (open) { syncSgUi(); const f = pn.querySelector('input'); if (f) f.focus(); } }
  function syncSgUi() {
    const sb = $('sgBtn'), pn = $('sgPanel'); if (!sb || !pn) return;
    const n = state.groups.size, all = allGroupsOn();
    sb.setAttribute('aria-pressed', String(!all));
    sb.innerHTML = '<span class="sgdots" aria-hidden="true">' + SG.GROUPS.filter((g) => state.groups.has(g.id)).slice(0, 4).map((g) => '<i style="background:' + g.color + '"></i>').join('') + '</span>Claimed by: ' +
      (all ? 'all' : n === 0 ? 'none' : n === 1 ? esc(SG.BY[[...state.groups][0]].short) : n + ' groups') + ' <span aria-hidden="true">&#9662;</span>';
    pn.querySelectorAll('input[type=checkbox]').forEach((i) => { i.checked = state.groups.has(i.value); });
    // counts for the current day (all theaters), ignoring the group filter itself
    const day = state.days[state.dates[state.idx]], cnt = {};
    if (day) day.events.forEach((e) => { if (state.cats.has(e.category) && (!state.onlyMedia || hasMedia(e))) evGroups(e).forEach((g) => { cnt[g] = (cnt[g] || 0) + 1; }); });
    pn.querySelectorAll('.sgp-n').forEach((s) => { s.textContent = cnt[s.dataset.n] ? '(' + cnt[s.dataset.n] + ')' : '(0)'; });
  }
  function applyFilters() {
    saveGroups(); syncSgUi(); rebuildMarkers(); renderPanel(); renderChanges();
    if (state.briefOpen && !isMobile()) renderBriefModal();
    if (state.selected && !passes(state.selected)) closeCard();
    writeHashSoon();
  }
  const fmtDate = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  function longDate(d) {
    const t = Date.parse(d + 'T12:00:00Z'); if (!isFinite(t)) return '';
    return new Date(t).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  }
  const dayLoads = {};
  function ensureDay(d) {
    if (!d || state.days[d]) return Promise.resolve(state.days[d] || null);
    if (!dayLoads[d]) {
      dayLoads[d] = fetch('data/' + d + '.json', { cache: 'no-cache' })
        .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then((j) => { state.days[d] = j; return j; })
        .catch((e) => { delete dayLoads[d]; throw e; });
    }
    return dayLoads[d];
  }
  function ensureDays(list) {
    const uniq = [...new Set((list || []).filter((d) => d && !state.days[d]))];
    return uniq.length ? Promise.all(uniq.map((d) => ensureDay(d).catch(() => null))) : Promise.resolve([]);
  }
  function setDate(i) {
    state.idx = Math.max(0, Math.min(state.dates.length - 1, i));
    const cur = state.dates[state.idx], prev = state.dates[state.idx - 1];
    const ds = $('dayStamp'); if (ds) ds.textContent = longDate(cur);
    if (live && live.pending && cur === live.pending) hideNewDayChip();
    $('slider').value = state.idx; $('dateSel').value = cur;
    $('prev').disabled = state.idx === 0; $('next').disabled = state.idx === state.dates.length - 1;
    const paintDay = () => {
      rebuildMarkers(); renderPanel(); renderChanges(); syncSgUi();
      if (state.briefOpen && !isMobile()) renderBriefModal();
    };
    closeCard();
    if (state.days[cur] && (!prev || state.days[prev])) {
      paintDay();
    } else {
      if (state.days[cur]) paintDay();
      ensureDays([cur, prev]).then(() => { if (state.dates[state.idx] === cur) paintDay(); });
    }
    writeHashSoon();
  }
  // ---------- "What changed since yesterday" strip (client-side from the daily files) ----------
  const RANK_CONF = { high: 3, medium: 2, low: 1 };
  const RANK_PREC = { exact: 3, neighborhood: 3, town: 3, city: 2, region: 1, country: 0, sea_area: 0 };
  function topEvents(evs, n) {
    return evs.slice().sort((a, b) => ((RANK_CONF[b.confidence] || 0) * 2 + (b.claim_type === 'belligerent_claim' ? 0 : 1) + (RANK_PREC[b.location_precision] || 0)) -
      ((RANK_CONF[a.confidence] || 0) * 2 + (a.claim_type === 'belligerent_claim' ? 0 : 1) + (RANK_PREC[a.location_precision] || 0))).slice(0, n);
  }
  const shortPlace = (t) => { t = String(t || '').replace(/\s*\([^)]*\)/g, ''); return t.length > 46 ? t.slice(0, 44) + '\u2026' : t; };
  function renderChanges() {
    const box = $('changes'); if (!box || box.dataset.closed === '1') return;
    const cur = state.dates[state.idx], prev = state.dates[state.idx - 1];
    const today = (state.days[cur] || {}).events || [], yday = prev ? ((state.days[prev] || {}).events || []) : null;
    const per = Object.keys(THEATERS).map((k) => {
      const a = today.filter((e) => e.theater === k && passes(e)).length, b = yday ? yday.filter((e) => e.theater === k && passes(e)).length : null;
      const d = b == null ? '' : a - b > 0 ? '<i class="up">+' + (a - b) + '</i>' : a - b < 0 ? '<i class="dn">&minus;' + (b - a) + '</i>' : '<i>=</i>';
      return '<button type="button" class="chg-t" data-theater="' + k + '">' + esc(k === 'middle_east' ? 'Middle East' : k === 'europe' ? 'Europe' : THEATERS[k].label) + ' <b>' + a + '</b>' + d + '</button>';
    }).join('');
    const top = Object.keys(THEATERS).map((k) => topEvents(today.filter((e) => e.theater === k && passes(e)), 1)[0]).filter(Boolean).map((e) => '<li><button type="button" class="chg-ev" data-id="' + esc(e.id) + '"><img class="evi" alt="" src="' + icon(e, false) + '">' +
      esc(shortPlace(e.place)) + (e.claim_type === 'belligerent_claim' ? ' <span class="clm">claim</span>' : '') + '</button></li>').join('');
    box.innerHTML = '<div class="chg-h"><b>' + (prev ? 'Since yesterday' : 'Today') + '</b><span class="kicker">' + esc(fmtDate(cur)) + (prev ? ' vs ' + esc(fmtDate(prev).replace(/, \d{4}$/, '')) : '') + '</span>' +
      '<button type="button" class="chg-x" aria-label="Hide summary">&times;</button></div><div class="chg-row">' + per + '</div>' + (top ? '<ol class="chg-top">' + top + '</ol>' : '');
    box.hidden = false;
    box.querySelector('.chg-x').onclick = () => { box.hidden = true; box.dataset.closed = '1'; };
    box.querySelectorAll('.chg-t').forEach((b) => b.onclick = () => setTheater(b.dataset.theater, true));
    box.querySelectorAll('.chg-ev').forEach((b) => b.onclick = () => selectEvent(allEvents().find((x) => x.id === b.dataset.id), true));
  }
  $('slider').oninput = (e) => { setPlaying(false); setDate(Number(e.target.value)); };
  $('dateSel').onchange = (e) => { setPlaying(false); setDate(state.dates.indexOf(e.target.value)); };
  $('prev').onclick = () => { setPlaying(false); setDate(state.idx - 1); };
  $('next').onclick = () => { setPlaying(false); setDate(state.idx + 1); };
  // Timeline playback: steps through index.json's days on the existing slider, ~1.5 s per day.
  let playT = null;
  function setPlaying(on) {
    clearInterval(playT); playT = null;
    if (on && state.dates.length > 1) {
      ensureDays(state.dates);
      if (state.idx >= state.dates.length - 1) setDate(0);
      playT = setInterval(() => { if (state.idx >= state.dates.length - 1) { setPlaying(false); return; } setDate(state.idx + 1); }, 1500);
    }
    const b = $('play'); b.setAttribute('aria-pressed', String(!!playT)); b.setAttribute('aria-label', playT ? 'Pause timeline' : 'Play timeline');
  }
  $('play').onclick = () => setPlaying(!playT);
  $('prevDays').onchange = (e) => { state.prevDays = e.target.checked; rebuildMarkers(); renderPanel(); };
  document.querySelectorAll('.tabs button').forEach((b) => b.onclick = () => {
    setTab(b.dataset.tab);
    // Phone: the brief sheet starts as a 128 px peek that only shows the tab row. Tapping Brief / Events / About
    // opens the sheet to half height so the bottom panel actually pops up.
    if (isMobile() && b.closest('#panel') && (Number($('panel').dataset.h) || 128) < sheetStops()[1] - 4) setSheet($('panel'), sheetStops()[1]);
  });
  function setTab(t) {
    if (t === 'events' && state.prevDays && state.dates.length) {
      const cur = state.dates[state.idx];
      const missing = state.dates.slice(0, state.idx + 1).filter((d) => !state.days[d]);
      if (missing.length) ensureDays(missing).then(() => { if (state.dates[state.idx] === cur) { rebuildMarkers(); renderPanel(); } });
    }
    state.tab = t;
    document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
    ['brief', 'events', 'about'].forEach((k) => $('pane-' + k).hidden = k !== t);
  }

  // ---------- source media: links out to the ORIGINAL posts (never rehosted; no embed scripts, CSP unchanged) ----------
  const MEDIA_URL = { x: /^https:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/[A-Za-z0-9_]{1,15}\/status\/\d+/i, telegram: /^https:\/\/t\.me\/(?:s\/)?[A-Za-z][A-Za-z0-9_]{3,31}\/\d+/i, web: /^https:\/\/[^\s]+$/i };
  const MEDIA_PF = { x: 'X', telegram: 'Telegram', web: 'the web' };
  const IMG_LOCAL = /^media\/[A-Za-z0-9][A-Za-z0-9._-]{0,100}\.(?:jpe?g|png|webp|gif)$/i, IMG_COMMONS = /^https:\/\/upload\.wikimedia\.org\/[^\s]+\.(?:jpe?g|png|webp|gif)$/i;
  function mediaItems(ev) {
    return (Array.isArray(ev && ev.media) ? ev.media : []).filter((m) => {
      if (!m) return false;
      if (m.platform === 'image') return typeof m.src === 'string' && (IMG_LOCAL.test(m.src) || IMG_COMMONS.test(m.src)) && m.license && m.credit && /^https:\/\//.test(m.source_url || '');
      return MEDIA_URL[m.platform] && typeof m.url === 'string' && MEDIA_URL[m.platform].test(m.url) && (m.kind === 'photo' || m.kind === 'video');
    }).slice(0, 4);
  }
  const hasMedia = (ev) => mediaItems(ev).length > 0;
  // Free-licence images: shown inline with credit + licence. Local files are same-origin; Commons uploads load only when the card/brief is opened.
  const TAKEDOWN_MAIL = 'info@geoknightgis.com';
  function takedownLink(ev, m, i) {
    const what = m.platform === 'image' ? m.src : m.url;
    const subj = 'Takedown request: ' + ev.id, body = 'Event: ' + ev.id + ' (' + (ev.date || '') + ')\nItem: ' + what + '\nRights holder name:\nDescription of the work:\nYour contact info:\n';
    return '<a class="takedown" href="mailto:' + TAKEDOWN_MAIL + '?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(body) + '" title="Email a takedown or report request about this item">Report / takedown</a>';
  }
  function imageHtml(m, ev) {
    return '<figure class="mediaimg"><img src="' + esc(m.src) + '" alt="' + esc(m.label || m.credit) + '" loading="lazy" decoding="async" referrerpolicy="no-referrer">' +
      '<figcaption>' + (m.label ? esc(m.label) + '. ' : '') + 'Credit: ' + esc(m.credit) + '. License: ' + esc(m.license) + '. <a href="' + esc(m.source_url) + '" target="_blank" rel="noopener noreferrer nofollow">Source &#8599;</a> &middot; ' + takedownLink(ev, m) + '</figcaption></figure>';
  }
  function mediaHtml(ev) {
    const items = mediaItems(ev); if (!items.length) return '';
    const imgs = items.filter((m) => m.platform === 'image'), posts = items.filter((m) => m.platform !== 'image');
    let h = '<div class="mediabox">' + imgs.map((m) => imageHtml(m, ev)).join('');
    h += posts.map((m) => {
      const i = items.indexOf(m), kindTxt = m.kind === 'video' ? 'video' : 'photo', icon = m.kind === 'video' ? '\ud83c\udfa5' : '\ud83d\udcf7', pf = MEDIA_PF[m.platform];
      const link = '<a class="mediabtn" href="' + esc(m.url) + '" target="_blank" rel="noopener noreferrer nofollow">' + icon + ' View ' + kindTxt + ' on ' + esc(pf) + ' &#8599;</a>';
      const embed = (m.platform === 'x' || m.platform === 'telegram')
        ? '<button type="button" class="embedbtn" data-act="embed" data-ev="' + esc(ev.id) + '" data-i="' + i + '" title="Loads the official ' + esc(pf) + ' widget from ' + (m.platform === 'x' ? 'platform.twitter.com' : 'telegram.org') + ' only after you click">Show ' + kindTxt + ' from ' + esc(pf) + '</button>' : '';
      return '<div class="mediaitem">' + embed + link + (m.label ? '<span class="medialabel">' + esc(m.label) + '</span>' : '') + takedownLink(ev, m) + '<div class="embedslot" hidden></div></div>';
    }).join('');
    if (posts.length) h += '<p class="kicker medianote">Media hosted by the original poster; not verified by GeoKnight GIS unless noted. &ldquo;Show&rdquo; loads the official X or Telegram widget (their servers see your visit); nothing from them loads until you click. <a href="methodology.html#takedown">Copyright &amp; takedown</a></p>';
    else h += '<p class="kicker medianote">Free-to-use image shown with its credit and licence; not verified by GeoKnight GIS unless noted. <a href="methodology.html#takedown">Copyright &amp; takedown</a></p>';
    return h + '</div>';
  }
  // Click-to-load official embeds. Nothing third-party is requested before the click. The link button stays as the fallback.
  const embedScripts = {};
  function loadScript(src) {
    if (embedScripts[src]) return embedScripts[src];
    return (embedScripts[src] = new Promise((res, rej) => { const el = document.createElement('script'); el.src = src; el.async = true; el.onload = res; el.onerror = () => { delete embedScripts[src]; rej(new Error('blocked or offline')); }; document.head.appendChild(el); }));
  }
  function embedFail(slot, btn, why) { slot.innerHTML = '<p class="kicker">The embed did not load (' + esc(why) + '). Use the link button to open the original post.</p>'; slot.hidden = false; if (btn) { btn.disabled = false; btn.textContent = 'Try again'; } }
  async function openEmbed(btn) {
    const ev = allEvents().find((x) => x.id === btn.dataset.ev); if (!ev) return;
    const m = mediaItems(ev)[Number(btn.dataset.i)]; if (!m) return;
    const slot = btn.parentElement.querySelector('.embedslot'); if (!slot) return;
    btn.disabled = true; btn.textContent = 'Loading\u2026'; slot.hidden = false; slot.innerHTML = '';
    let settled = false; const check = () => slot.querySelector('iframe');
    const done = () => { settled = true; btn.hidden = true; };
    try {
      if (m.platform === 'x') {
        const bq = document.createElement('blockquote'); bq.className = 'twitter-tweet'; bq.setAttribute('data-dnt', 'true'); bq.setAttribute('data-theme', 'dark'); bq.setAttribute('data-conversation', 'none');
        const a = document.createElement('a'); a.href = m.url.replace(/^https:\/\/(www\.|mobile\.)?x\.com\//i, 'https://twitter.com/'); a.textContent = m.label || 'Post on X'; bq.appendChild(a); slot.appendChild(bq);
        await loadScript('https://platform.twitter.com/widgets.js');
        if (window.twttr && window.twttr.widgets) await window.twttr.widgets.load(slot); else throw new Error('widget unavailable');
      } else {
        const mm = m.url.match(/^https:\/\/t\.me\/(?:s\/)?([A-Za-z][A-Za-z0-9_]{3,31})\/(\d+)/i); if (!mm) throw new Error('bad link');
        const sc = document.createElement('script'); sc.async = true; sc.src = 'https://telegram.org/js/telegram-widget.js?22';
        sc.setAttribute('data-telegram-post', mm[1] + '/' + mm[2]); sc.setAttribute('data-width', '100%'); sc.setAttribute('data-dark', '1');
        const failed = new Promise((_, rej) => { sc.onerror = () => rej(new Error('blocked or offline')); });
        slot.appendChild(sc); await Promise.race([failed, new Promise((r) => setTimeout(r, 400))]);
      }
      // wait up to 9 s for the widget iframe; otherwise fall back to the link
      for (let t = 0; t < 30 && !check(); t++) await new Promise((r) => setTimeout(r, 300));
      if (check()) done(); else embedFail(slot, btn, 'timed out');
    } catch (err) { if (!settled) embedFail(slot, btn, err.message || 'error'); }
  }
  // Brief: short summary by default, "Read full brief" expands (desktop: wide overlay; mobile: bottom sheet at full height).
  function shortText(br) {
    const t = (br.text && br.text[0]) || ''; if (t.length <= 300) return t;
    const cut = t.slice(0, 300), i = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('; '));
    return (i > 120 ? cut.slice(0, i + 1) : cut.replace(/\s+\S*$/, '') + '\u2026');
  }
  // ISW-look: bold the first sentence of each brief paragraph (presentation only; text nodes are only re-parented, never changed).
  const LEAD_ABBR = new Set(('mr mrs ms dr prof gen lt col sgt capt maj adm gov sen rep st mt ft jr sr no nos vs etc inc ltd co corp dept approx est ' +
    'jan feb mar apr jun jul aug sep sept oct nov dec u s a k e g i c b n r p v x al ave blvd rd').split(' '));
  function leadEnd(t) {   // index just after the first sentence-ending punctuation, or -1
    const re = /([.;!?])(\s+)(?=["“'(\[]?[A-Z\u00C0-\u024F\u0400-\u04FF0-9])/g; let m;
    while ((m = re.exec(t))) {
      const i = m.index;
      if (m[1] === '.') {
        const w = (t.slice(0, i).match(/([A-Za-z\u00C0-\u024F]+)$/) || [])[1] || '';
        if (w.length === 1 && /[A-Z\u00C0-\u024F]/.test(w) && /(?:^|[\s("“'\[])[A-Z\u00C0-\u024F]$/.test(t.slice(0, i)) && /^\.\s+[A-Z\u00C0-\u024F][a-z\u00E0-\u024F]/.test(t.slice(i))) continue;   // initials: "J. Smith"
        if (LEAD_ABBR.has(w.toLowerCase())) continue;               // Gen., Lt., Col., No., St., Jan.-Dec. ...
      }
      return i + 1;
    }
    return -1;
  }
  function markLeads(root) {
    if (!root) return;
    root.querySelectorAll('.bsec > p, #pane-brief > p:not(.kicker)').forEach((p) => {
      if (p.classList.contains('kicker') || p.closest('.bev-item') || p.querySelector('.lead')) return;
      const t = p.textContent; if (t.length < 60) return;
      const end = leadEnd(t); if (end < 0 || end >= t.replace(/\s+$/, '').length) return;   // no boundary, or the paragraph is a single sentence
      if (end < 25) return;
      const lead = document.createElement('strong'); lead.className = 'lead';
      // move the leading characters into <strong> by splitting text nodes; nothing else in the paragraph is touched
      let left = end;
      while (left > 0 && p.firstChild) {
        const n = p.firstChild;
        if (n.nodeType !== 3) { lead.appendChild(n); continue; }
        if (n.data.length <= left) { left -= n.data.length; lead.appendChild(n); }
        else { lead.appendChild(document.createTextNode(n.data.slice(0, left))); n.data = n.data.slice(left); left = 0; }
      }
      p.insertBefore(lead, p.firstChild);
    });
  }
  function fullBriefHtml(day, cur) {
    let h = '<p class="kicker">' + esc(fmtDate(cur)) + ' &middot; all theaters</p>';
    Object.keys(THEATERS).forEach((k) => {
      const br = day.briefs && day.briefs[k], all = day.events.filter((e) => e.theater === k), evs = all.filter(groupOk);
      h += '<section class="bsec" id="bsec-' + k + '"><h3 class="bth">' + esc(THEATERS[k].label) + '</h3>';
      if (br) h += '<h4>' + esc(br.headline) + '</h4>' + br.text.map((p) => '<p>' + esc(p) + '</p>').join('') + '<div class="kicker">Brief sources</div>' + srcLinks(br.sources);
      else h += '<div class="quiet">No brief recorded for this theater on this day.</div>';
      h += '<div class="kicker bev">Events logged (' + (evs.length === all.length ? evs.length : evs.length + ' of ' + all.length + ', &ldquo;Claimed by&rdquo; filter on') + ')</div>';
      if (!evs.length) h += '<div class="quiet">No sourced events logged for this theater on this day. That means none were found in the sources checked &mdash; not that nothing happened.</div>';
      h += evs.map((e) => '<div class="bev-item"><div class="bev-h"><img class="evi" alt="" src="' + icon(e, false) + '"><b>' + esc(shortPlace(e.place)) + '</b>' +
        (e.claim_type === 'belligerent_claim' ? ' <span class="clm">claim</span>' : '') + SG.tags(evGroups(e)) + '<span class="kicker"> ' + esc(e.confidence) + ' confidence</span></div><p>' + esc(e.summary) + '</p>' +
        '<div class="bev-l"><a href="' + esc(safeUrl(e.source_url)) + '" target="_blank" rel="noopener noreferrer">Source: ' + esc(e.source_name) + ' &#8599;</a>' +
        (e.extra_sources || []).map((x) => ' &middot; <a href="' + esc(safeUrl(x.url)) + '" target="_blank" rel="noopener noreferrer">' + esc(x.name) + '</a>').join('') +
        ' &middot; <button type="button" class="linkbtn" data-act="showev" data-id="' + esc(e.id) + '">Show on globe</button></div>' + mediaHtml(e) + '</div>').join('');
      h += '</section>';
    });
    return h;
  }
  function setBrief(open) {
    open = !!open; if (state.briefOpen === open) { renderPanel(); return; }
    state.briefOpen = open;
    if (isMobile()) { renderPanel(); setSheet($('panel'), open ? sheetStops()[2] : sheetStops()[1]); setTab('brief'); $('pane-brief').scrollTop = 0; }
    else renderBriefModal();
    writeHash();
  }
  let briefFocus = null;
  function renderBriefModal() {
    const m = $('briefFull'); if (!m) return;
    const cur = state.dates[state.idx], day = state.days[cur];
    if (!state.briefOpen || !day || isMobile()) { if (!m.hidden) { m.hidden = true; document.body.classList.remove('bm-open'); if (briefFocus && briefFocus.focus) briefFocus.focus(); } renderPanel(); return; }
    const wasHidden = m.hidden; if (wasHidden) briefFocus = document.activeElement;
    m.querySelector('.bm-title').textContent = 'Full daily brief';
    m.querySelector('.bm-body').innerHTML = fullBriefHtml(day, cur); markLeads(m.querySelector('.bm-body'));
    m.hidden = false; document.body.classList.add('bm-open'); renderPanel();
    if (wasHidden) { m.querySelector('.bm-body').scrollTop = 0; m.querySelector('.bm-x').focus(); }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act;
    if (act === 'briefopen') setBrief(true);
    else if (act === 'briefclose') setBrief(false);
    else if (act === 'embed') openEmbed(b);
    else if (act === 'sgall') { state.groups = new Set(SG.ids); applyFilters(); }
    else if (act === 'showev') { const ev = allEvents().find((x) => x.id === b.dataset.id); if (!ev) return;
      if (isMobile()) setSheet($('panel'), sheetStops()[0]); else { state.briefOpen = false; renderBriefModal(); writeHash(); }
      selectEvent(ev, true); }
  });
  $('briefFull').addEventListener('click', (e) => { if (e.target === $('briefFull')) setBrief(false); });
  $('briefFull').addEventListener('keydown', (e) => {   // keep Tab inside the dialog
    if (e.key !== 'Tab') return; const f = [...$('briefFull').querySelectorAll('a[href],button')].filter((x) => x.offsetParent); if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  // ---------- panel ----------
  function srcLinks(arr) { return '<ul class="src-list">' + (arr || []).map((s) => '<li><a href="' + esc(safeUrl(s.url)) + '" target="_blank" rel="noopener noreferrer">' + esc(s.name) + '</a></li>').join('') + '</ul>'; }
  function renderPanel() {
    const cur = state.dates[state.idx], day = state.days[cur]; if (!day) return;
    const T = THEATERS[state.theater];
    const br = day.briefs && day.briefs[state.theater];
    let h = '<p class="kicker">' + esc(fmtDate(cur)) + ' &middot; ' + esc(T.label) + '</p>';
    if (state.briefOpen && isMobile()) {   // mobile: the full brief fills the sheet
      $('pane-brief').innerHTML = '<div class="bm-bar"><button type="button" class="briefbtn" data-act="briefclose">&#9650; Collapse brief</button></div>' + fullBriefHtml(day, cur); markLeads($('pane-brief'));
      renderEventsList(cur); return;
    }
    if (br) {
      h += '<h2>' + esc(br.headline) + '</h2><p>' + esc(shortText(br)) + '</p>' +
        '<button type="button" class="briefbtn" data-act="briefopen" aria-haspopup="dialog">&#9660; Read full brief</button> <span class="kicker">all theaters, every event and its sources</span>';
      h += '<h3>Brief sources</h3>' + srcLinks(br.sources);
    } else h += '<div class="quiet">No brief recorded for this theater on this day.</div>';
    const evs = day.events.filter((e) => e.theater === state.theater);
    if (!evs.length) h += '<div class="quiet">No sourced events logged for this theater on this day. That means none were found in the sources checked &mdash; not that nothing happened.</div>';
    if (state.theater === 'ukraine' && day.external_links && day.external_links.ukraine) {
      h += '<h3>Front line</h3><p class="kicker">GeoKnight&rsquo;s own sourced front line now covers the whole front, from the Kinburn spit and the Dnipro to the Sumy border (toggle &ldquo;Front line (GeoKnight)&rdquo;). Most of it is coarse; faded stretches are interpolated. Third-party daily front-line maps are not openly licensed for commercial reuse, so to compare, open them at the source:</p>' + srcLinks(day.external_links.ukraine);
    }
    h += '<h3>How to read this</h3><p class="kicker">Each marker is one reported event with its own source link. <b style="color:#c9a227">CLAIM</b> = a statement by a party to the conflict (Ukraine, Russia, IDF, IRGC, Houthis, etc.), not independently verified. Markers with coarse locations are placeholders, shown with an uncertainty ring when selected. Use <b>Claimed by</b> on the map to show one side, several, or all; where both sides report the same strike or town, the card links the other claims.</p>';
    $('pane-brief').innerHTML = h; markLeads($('pane-brief'));
    renderEventsList(cur);
  }
  function renderEventsList(cur) {
    let eh = '', n = 0;
    const days = state.dates.filter((d) => d === cur || (state.prevDays && d < cur)).sort().reverse();
    for (const d of days) {
      const list = (state.days[d] ? state.days[d].events : []).filter((e) => e.theater === state.theater && passes(e)); if (!list.length) continue;
      eh += '<div class="dayhead">' + esc(fmtDate(d)) + '</div>';
      for (const e of list) { n++;
        eh += '<button type="button" class="ev' + (state.selected && state.selected.id === e.id ? ' sel' : '') + '" data-id="' + esc(e.id) + '"><span class="dot" style="background:' + CATS[e.category].color + '"></span><span><b>' + esc(e.place) + '</b><small>' + esc(CATS[e.category].short) + (e.claim_type === 'belligerent_claim' ? ' &middot; <span class="claim-tag">CLAIM</span>' : '') + ' &middot; ' + esc(e.source_name.replace(/ – .*$/, '')) + (hasMedia(e) ? ' &middot; <span class="media-tag" title="Linked source photo/video">\ud83d\udcf7 media</span>' : '') + '<span class="sgrow">' + SG.tags(evGroups(e)) + '</span></small></span></button>'; }
    }
    $('pane-events').innerHTML = (allGroupsOn() ? '' : '<div class="sgnote">Claimed by: ' + SG.tags([...state.groups]) + ' <button type="button" class="linkbtn" data-act="sgall">show all</button></div>') + (eh || '<div class="quiet">No events match the current filters.</div>');
    $('evCount').textContent = n;
    $('pane-events').querySelectorAll('.ev').forEach((b) => b.onclick = () => selectEvent(allEvents().find((x) => x.id === b.dataset.id), true));
  }
  function renderAbout() {
    $('pane-about').innerHTML = '<h2>About this tool</h2>' +
      '<p class="tagline"><b>Every side&rsquo;s claims, on one map &mdash; sourced, labeled, and comparable.</b></p>' +
      '<p><b>Purpose.</b> A daily, source-transparent analysis of the war: a map-based record of what each side and independent observers report, for Ukraine, the Middle East and Europe/NATO. Updated twice a day. Every marker is one reported event and links to the report it came from.</p>' +
      '<h3>How we show balance</h3><ul class="aboutlist">' +
      '<li>Every event is tagged with <b>who makes the claim</b> (not the outlet that repeats it), using 11 claimant groups: Ukrainian and Russian officials, Ukrainian and Russian milbloggers, Israel, Iran, the Houthis, other armed groups, US/NATO/Europe, other governments, and independent media and analysts.</li>' +
      '<li>The <b>Claimed by</b> button on the map shows one group, several, or all. Its numbers show how many of the day&rsquo;s events each group claims.</li>' +
      '<li>When both sides report the same strike or town, the cards link to each other under <b>&ldquo;Other claims about this&rdquo;</b>.</li>' +
      '<li>Statements by parties to the conflict are marked <b style="color:#c9a227">CLAIM</b>; each card also gives a <b>confidence grade</b> (high / medium / low).</li>' +
      '<li>The <b>front line</b> is our own, built from dated claims about who controls each settlement plus the Ukrainian government&rsquo;s official list of territories, with A&ndash;D grades and source links.</li>' +
      '</ul><p><a class="srcbtn" href="methodology.html#balance">How we source, grades and corrections log &rarr;</a></p>' +
      '<h3>What this is not</h3><p class="kicker">Not an endorsement of any side&rsquo;s claims. Not real-time targeting information. Not an official assessment.</p>' +
      '<h3>Known limits</h3><p class="kicker">We can reach sources unevenly: Russian official reporting is often state-controlled, and Ukrainian sources work under wartime restrictions on military information. Independent verification lags behind events, and claims on Telegram and other social media are unverified until other sources back them. If no event is logged for a theater on a day, none was found in the sources we checked, not that nothing happened. No ACLED or other non-commercial datasets are used.</p>' +
      '<h3>Report an error</h3><p class="kicker">Email <a href="mailto:info@geoknightgis.com">info@geoknightgis.com</a> with a link to the event card (use &ldquo;Copy link&rdquo; on the card). Corrections are listed in the <a href="methodology.html#corrections">corrections log</a>.</p>' +
      '<h3>Labels</h3><p class="kicker"><b style="color:#c9a227">CLAIM</b> statement by a party to the conflict, unverified &middot; <b>Independent assessment</b> analyst finding &middot; <b>Media report</b> &middot; <b>Official statement</b> from a non-belligerent body. Confidence (high / medium / low) reflects source quality and corroboration.</p>' +
      '<h3>Labels</h3><p class="kicker"><b style="color:#c9a227">CLAIM</b> statement by a party to the conflict, unverified &middot; <b>Independent assessment</b> analyst finding &middot; <b>Media report</b> &middot; <b>Official statement</b> from a non-belligerent body. Confidence (high / medium / low) reflects source quality and corroboration.</p>' +
      '<h3>Boundaries and labels</h3><p class="kicker">Country borders and province lines come from <a href="https://www.geoboundaries.org/" target="_blank" rel="noopener">geoBoundaries</a> (William &amp; Mary geoLab): the <b>CGAZ ADM0</b> composite for countries, which follows the U.S. State Department&rsquo;s treatment of disputed areas (Crimea, Donetsk and Luhansk are inside Ukraine), and <b>gbOpen ADM1</b> for provinces. Only <b>shared edges</b> between neighbouring polygons are drawn, so coasts are left to the imagery. A coarse set serves the whole globe; a finely detailed set loads as you zoom into Ukraine and the Middle East. Lines are drawn into the imagery, so they follow the terrain at any relief setting. <b>Dashed gold lines</b> are Natural Earth boundaries classed as disputed, breakaway or indefinite (Crimea, Golan Heights, West Bank and Gaza, Kosovo, Northern Cyprus, Abkhazia, South Ossetia, Transnistria); Crimea keeps its &ldquo;(disputed)&rdquo; label. This is not a legal recognition map and not a front line. Province data is under mixed open licences (ODbL, CC BY, CC0, public domain) listed in <code>layers/borders/meta.json</code>. Labels are collision-aware and thin out at globe scale. See <code>layers/borders/README.md</code>.</p>' +
      '<h3>Major sites</h3><p class="kicker">Capitals and major cities are Natural Earth populated places. Nuclear plants, ports, chokepoints and named air bases are pinned from <b>Wikidata coordinates (CC0)</b>, each with a source link. Cape Chauda is the cape, not a sourced airfield point. No coordinates were invented.</p>' +
      '<h3>Limits</h3><p class="kicker">Not for operational use. Locations are geocoded to the named place; precision is shown on each card. Casualty figures are as reported and change. Terrain is a coarse (2&ndash;4&nbsp;km) elevation model with adjustable vertical exaggeration, for context only. The front line is coarse outside the detailed sectors (key settlements every 5&ndash;15&nbsp;km); faded stretches are interpolated.</p>' +
      '<h3>Front line (GeoKnight)</h3><p class="kicker">GeoKnight GIS draws its own contact line for the whole front from dated, sourced claims about individual settlements (settlement points from OpenStreetMap, ODbL). The base layer is the Ukrainian government&rsquo;s official List of territories (Order 2291); newer General Staff, ISW text and news claims override it, and the Dnipro river is the line in Kherson. Each settlement and line segment carries an A&ndash;D confidence grade and its source links; infiltration never counts as control. No geometry from DeepState, ISW/CTP maps, Military Summary or ACLED is used. Method: <code>layers/frontline/METHODOLOGY.md</code>. &copy; GeoKnight GIS 2026.</p>' +
      '<h3>Weapons &amp; Capabilities library</h3><p class="kicker">Weapon names in the briefs and event cards (for example Shahed, Iskander-M, Patriot) are underlined and link to a <a href="weapons/">library brief</a> with <b>reported</b> specs: each value shows who claims it, the source and our confidence, and values from different sides are shown side by side. Photos are openly licensed and credited. <a href="methodology.html#weapons">How it&rsquo;s built</a></p>' +
      '<h3>Military sectors (GeoKnight, approximate)</h3><p class="kicker">The &ldquo;Sectors&rdquo; chip shows each side&rsquo;s own way of dividing the front: Russia&rsquo;s six Groups of Forces (Sever, Zapad, Yug, Tsentr, Vostok, Dnepr) as named in every Russian MoD briefing, and the Ukrainian General Staff&rsquo;s named directions with the force grouping and corps reported in each. Zones are drawn by GeoKnight as bands behind our own front line, split where text sources place the seams; each carries a B&ndash;D grade, its claimants and source links. They are approximations, not official boundaries, and nothing is traced from ISW, DeepState or any other map. Method: <a href="methodology.html#sectors">methodology</a>.</p>' +
      '<h3>Task organization (pilot)</h3><p class="kicker">The Pokrovsk and Huliaipole sector cards have a &ldquo;Task organization&rdquo; tab, and the <a href="orbat/">Task org</a> page lists the brigades and regiments each side is <b>reported</b> to have there, with claimant, grade and last-reported date. Sector-level only (never plotted at a place), brigade/regiment minimum, and nothing newer than 72 hours. Method: <a href="methodology.html#orbat">methodology</a>.</p>' +
      '<h3>Satellite evidence (pilot sector)</h3><p class="kicker">Under &ldquo;Satellite evidence&rdquo;: Sentinel-1 radar change (both polarisations, &ge;3&nbsp;dB local change), a Sentinel-2 before/after image with a swipe, a Sentinel-2 burn signal (dNBR) and NASA FIRMS fire hotspots from the last 7 days. An &ldquo;S&rdquo; on a settlement or segment means one of these lies within 1.5&nbsp;km. It is supporting context only, never proof of control: 10&ndash;20&nbsp;m pixels show no troops or vehicles, and rain, frost and farm work also change the signal. Contains modified Copernicus Sentinel data 2026. We acknowledge the use of data from NASA FIRMS, part of NASA ESDIS.</p>' +
      '<h3>Data licences &amp; credits</h3><p class="kicker">Imagery: NASA GIBS Blue Marble (shaded relief and bathymetry). Fallback: NASA GIBS Blue Marble Next Generation. We acknowledge the use of imagery provided by services from NASA\'s Global Imagery Browse Services (GIBS), part of NASA\'s Earth Science Data and Information System (ESDIS). Terrain: AWS Terrain Tiles. Boundaries and place names: Made with Natural Earth (public domain). Site coordinates: Wikidata (CC0). Globe engine: CesiumJS (Apache 2.0). Prototype by GeoKnight GIS.</p>';
  }

  // ---------- event card ----------
  function closeCard() { $('card').hidden = true; state.selected = null; ring.show = false; refreshSelectedIcon(); document.querySelectorAll('.ev.sel').forEach((b) => b.classList.remove('sel')); if (warLayers) warLayers.clearSite(); if (warLoc) warLoc.clear(); if (warPipelines) warPipelines.clear(); writeHashSoon(); }
  function selectEvent(ev, fly) {
    if (!ev) return;
    if (warLayers) warLayers.clearSite();
    if (warLoc) warLoc.clear();
    if (warPipelines) warPipelines.clear();
    state.selected = ev;
    if (ev.theater !== state.theater) { state.theater = ev.theater; document.querySelectorAll('.tbtn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.theater === ev.theater))); }
    const ct = CLAIM[ev.claim_type] || CLAIM.media_report, cat = CATS[ev.category] || CATS.ground;
    const txtColor = '#0b1f3a';
    let h = '<button class="x" aria-label="Close card" type="button">&times;</button><h2>' + esc(ev.place) + '</h2>' +
      '<div class="meta"><span class="pill" style="background:' + KIND_COLOR[kindOf(ev)] + ';color:' + txtColor + '">' + esc(ev.category === 'strike' ? KIND_LABEL[kindOf(ev)] : cat.label) + '</span><span>' + esc(fmtDate(ev.date)) + '</span><span>' + esc(THEATERS[ev.theater].label) + '</span></div>' +
      '<p>' + esc(ev.summary) + '</p>' +
      '<span class="badge ' + ct.cls + '"><b>' + esc(ct.title) + '</b> &mdash; ' + esc(ct.text) + '<br><b>Claimed / reported by:</b> ' + esc((ev.claimed_by || []).join('; ')) + '</span>' + '<div class="sgrow sgcard">' + SG.tags(evGroups(ev), true) + '</div>' +
      '<div class="meta"><span>Location: ' + esc(PREC[ev.location_precision] || ev.location_precision) + '</span><span>Confidence: <b>' + esc(ev.confidence) + '</b></span></div>';
    if (ev.terrain_note || ev.elev_m != null) {
      h += '<div class="terr"><b>Why this place matters / terrain</b>' + (ev.terrain_note ? esc(ev.terrain_note) : '') +
        (ev.elev_m != null ? '<br><span class="kicker">Approx. ground elevation at marker: ' + esc(ev.elev_m) + ' m (coarse DEM).</span>' : '') + '</div>';
    }
    h += '<a class="srcbtn" href="' + esc(safeUrl(ev.source_url)) + '" target="_blank" rel="noopener noreferrer">Source: ' + esc(ev.source_name) + ' &#8599;</a>';
    h += mediaHtml(ev);
    if (ev.extra_sources && ev.extra_sources.length) h += '<div class="kicker" style="margin-top:.4rem">Also: ' + ev.extra_sources.map((s) => '<a href="' + esc(safeUrl(s.url)) + '" target="_blank" rel="noopener noreferrer">' + esc(s.name) + '</a>').join(' &middot; ') + '</div>';
    const rel = (ev.related || []).map((id) => allEvents().find((x) => x.id === id)).filter(Boolean);
    if (rel.length) h += '<div class="relbox"><b>Other claims about this</b>' + rel.map((r) => '<button type="button" class="relbtn" data-act="showev" data-id="' + esc(r.id) + '">' + SG.tags(evGroups(r)) + '<span>' + esc(shortPlace(r.place)) + '</span>' + (passes(r) ? '' : '<span class="kicker"> (hidden by filter)</span>') + '</button>').join('') + '</div>';
    h += '<div class="cardfoot"><button type="button" class="copylink" data-ev="' + esc(ev.id) + '">Copy link</button><span class="kicker">ID ' + esc(ev.id) + '</span></div>';
    const card = $('card'); card.innerHTML = h; card.hidden = false; card.querySelector('.x').onclick = closeCard; card.scrollTop = 0;
    const r = PREC_RADIUS[ev.location_precision] || 5000;
    ring.position = C.Cartesian3.fromDegrees(ev.lon, ev.lat); ring.ellipse.semiMajorAxis = r; ring.ellipse.semiMinorAxis = r;
    ring.show = ev.location_precision !== 'exact';
    refreshSelectedIcon(); renderPanel();
    if (fly) flyEvent(ev);
    writeHashSoon();
  }
  function pickId(p) {
    if (!C.defined(p)) return null;
    if (Array.isArray(p.id)) { const evs = p.id.filter((e) => e && e.properties && e.properties.ev); if (evs.length) return { type: 'cluster', ents: evs }; }
    const oh = warOrbatMap && warOrbatMap.pick(p);
    if (oh) return { type: 'orbat', hit: oh };
    const fh = warFront && warFront.pick(p);
    if (fh) return { type: 'front', hit: fh };
    const sh = warSat && warSat.pick(p);
    if (sh) return { type: 'sat', hit: sh };
    if (p.__loc) return { type: 'loc', hit: p.__loc };
    if (p.__pipe) return { type: 'pipe', hit: p.__pipe };
    if (p.__sec) return { type: 'sector', hit: p.__sec };
    const lh = warLoc && warLoc.pick(p);
    if (lh) return { type: 'loc', hit: lh };
    if (p.id && p.id.properties && p.id.properties.ev) return { type: 'event', ev: p.id.properties.ev.getValue() };
    const raw = (p.id && p.id._id) || p.id || (p.primitive && p.id);
    const sid = warLayers && warLayers.pickSite(typeof raw === 'string' ? raw : (raw && raw.id));
    // BillboardCollection pick: p.id may be the string we set, or the billboard
    if (sid) return { type: 'site', site: sid };
    if (typeof p.id === 'string' && warLayers) {
      const s = warLayers.pickSite(p.id); if (s) return { type: 'site', site: s };
    }
    return null;
  }
  const handler = new C.ScreenSpaceEventHandler(viewer.canvas);
  // Click: drill-pick so a settlement dot or satellite polygon under an event marker stays reachable.
  // Several distinct things under the cursor -> a small chooser.
  function openHit(hit) {
    hideChooser();
    if (warLoc && hit.type !== 'loc' && hit.type !== 'cluster') warLoc.clear();
    if (warPipelines && hit.type !== 'pipe') warPipelines.clear();
    if (hit.type === 'pipe') { state.selected = null; ring.show = false; refreshSelectedIcon(); if (warLayers) warLayers.clearSite(); if (warLoc) warLoc.clear(); warPipelines.open(hit.hit); return; }
    if (hit.type === 'cluster') { openCluster(hit); return; }
    if (hit.type === 'loc') { state.selected = null; ring.show = false; refreshSelectedIcon(); if (warLayers) warLayers.clearSite(); warLoc.open(hit.hit); return; }
    if (hit.type === 'event') { if (warLayers) warLayers.clearSite(); selectEvent(hit.ev, false); }
    else if (hit.type === 'front') { state.selected = null; ring.show = false; refreshSelectedIcon(); if (warLayers) warLayers.clearSite(); warFront.open(hit.hit); }
    else if (hit.type === 'site') { state.selected = null; ring.show = false; refreshSelectedIcon(); warLayers.openSite(hit.site); }
    else if (hit.type === 'sector') { warSectors.open(hit.hit); }
    else if (hit.type === 'orbat') { state.selected = null; ring.show = false; refreshSelectedIcon(); if (warLayers) warLayers.clearSite(); warOrbatMap.open(hit.hit); }
    else if (hit.type === 'sat') { state.selected = null; ring.show = false; refreshSelectedIcon(); if (warLayers) warLayers.clearSite(); warSat.open(hit.hit); }
  }
  function openCluster(hit) {
    const t = viewer.clock.currentTime, pts = hit.ents.map((e) => e.position.getValue(t)).filter(Boolean);
    const bs = C.BoundingSphere.fromPoints(pts);
    const camH = scene.globe.ellipsoid.cartesianToCartographic(viewer.camera.positionWC).height;
    if (bs.radius < 3000 || camH < 120000) {   // stacked on one spot: list them instead of zooming forever
      const hits = hit.ents.slice(0, 12).map((e) => ({ type: 'event', ev: e.properties.ev.getValue() }));
      const w = C.SceneTransforms.worldToWindowCoordinates(scene, bs.center) || new C.Cartesian2(80, 80);
      showChooser(hits, w); return;
    }
    viewer.camera.flyToBoundingSphere(bs, { offset: new C.HeadingPitchRange(0, C.Math.toRadians(-60), Math.max(bs.radius * 3.2, 60000)), duration: 1.2 });
  }
  function hitKey(h) {
    if (h.type === 'cluster') return 'cl:' + h.ents.map((e) => e.id).join(',');
    if (h.type === 'event') return 'ev:' + h.ev.id;
    if (h.type === 'site') return 'site:' + h.site.id;
    if (h.type === 'sat') return warSat.hitKey(h.hit);
    if (h.type === 'loc') return warLoc.hitKey(h.hit);
    if (h.type === 'pipe') return warPipelines.hitKey(h.hit);
    if (h.type === 'sector') return warSectors.hitKey(h.hit);
    if (h.type === 'orbat') return warOrbatMap.hitKey(h.hit);
    return 'fr:' + (warFront ? warFront.hitKey(h.hit) : '');
  }
  function hitLabel(h) {
    if (h.type === 'cluster') return h.ents.length + ' events here (zoom in)';
    if (h.type === 'event') return 'Event: ' + h.ev.place;
    if (h.type === 'site') return 'Site: ' + h.site.name;
    if (h.type === 'sat') return warSat.hitLabel(h.hit);
    if (h.type === 'loc') return warLoc.hitLabel(h.hit);
    if (h.type === 'pipe') return warPipelines.hitLabel(h.hit);
    if (h.type === 'sector') return warSectors.hitLabel(h.hit);
    if (h.type === 'orbat') return warOrbatMap.hitLabel(h.hit);
    return warFront ? warFront.hitLabel(h.hit) : 'Front line';
  }
  function hideChooser() { const m = $('pickMenu'); if (m) m.hidden = true; }
  function showChooser(hits, pos) {
    let m = $('pickMenu');
    if (!m) { m = document.createElement('div'); m.id = 'pickMenu'; m.setAttribute('role', 'menu'); $('mapwrap').appendChild(m); }
    m.innerHTML = '<div class="kicker">Several items here:</div>' + hits.map((h, i) => '<button type="button" role="menuitem" data-i="' + i + '">' + esc(hitLabel(h)) + '</button>').join('');
    m.querySelectorAll('button').forEach((b) => { b.onclick = () => openHit(hits[+b.dataset.i]); });
    const cw = viewer.canvas.clientWidth, ch = viewer.canvas.clientHeight;
    m.style.left = Math.min(pos.x + 8, cw - 240) + 'px'; m.style.top = Math.min(pos.y + 8, ch - 40 - 34 * hits.length) + 'px';
    m.hidden = false;
  }
  handler.setInputAction((click) => {
    const picks = scene.drillPick(click.position, 6, 6, 6);
    const all = [], seen = new Set();
    if (warLoc && warLoc.pickAt) warLoc.pickAt(click.position).forEach((f) => picks.push({ __loc: f }));
    if (warPipelines && warPipelines.pickAt) warPipelines.pickAt(click.position).forEach((h) => picks.push({ __pipe: h }));
    if (warFront && warFront.pickAt) warFront.pickAt(click.position).forEach((h) => picks.push({ __front: h }));
    if (warSectors && warSectors.pickAt) warSectors.pickAt(click.position).forEach((h) => picks.push({ __sec: h }));
    picks.forEach((p) => { const h = pickId(p); if (!h) return; const k = hitKey(h); if (seen.has(k)) return; seen.add(k); all.push(h); });
    const isBg = (h) => h.type === 'sector' || (h.type === 'front' && warFront && warFront.isBackground(h.hit)) || (h.type === 'sat' && warSat && warSat.isBackground(h.hit)) || (h.type === 'loc' && warLoc && warLoc.isBackground(h.hit));
    const isGray = (h) => h.type === 'sector' || (h.type === 'front' && warFront && warFront.isBackground(h.hit));
    // Points, segments, events and sites first; satellite polygons next; the gray zone only if nothing else is there.
    let hits = all.filter((h) => !isBg(h));
    if (!hits.length) hits = all.filter((h) => isBg(h) && !isGray(h));
    if (!hits.length) hits = all.filter(isGray).slice(0, 3);   // gray zone and/or sector zones
    if (!hits.length) { hideChooser(); scene.requestRender(); return; }
    if (hits.length === 1) openHit(hits[0]); else showChooser(hits, click.position);
    if (window.__boostRender) window.__boostRender(1200); else scene.requestRender();   // selection/highlight changes must paint now
  }, C.ScreenSpaceEventType.LEFT_CLICK);
  // Hover cursor: scene.pick() renders a pick pass and reads pixels back from the GPU (a pipeline stall), so it must not
  // run on every mouse-move event. Wait until the pointer pauses (110 ms), and never while a button is down or the camera flies.
  let hoverTimer = 0, hoverPos = null, hoverDown = false;
  handler.setInputAction(() => { hoverDown = true; clearTimeout(hoverTimer); }, C.ScreenSpaceEventType.LEFT_DOWN);
  handler.setInputAction(() => { hoverDown = false; }, C.ScreenSpaceEventType.LEFT_UP);
  handler.setInputAction(() => { clearTimeout(hoverTimer); }, C.ScreenSpaceEventType.WHEEL);
  handler.setInputAction((m) => {
    hoverPos = m.endPosition; if (hoverDown) return;
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => {
      if (hoverDown || !hoverPos) return;
      const hit = pickId(scene.pick(hoverPos));
      viewer.canvas.style.cursor = hit ? 'pointer' : 'default';
    }, 110);
  }, C.ScreenSpaceEventType.MOUSE_MOVE);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (state.briefOpen && !isMobile()) { setBrief(false); return; } closeCard(); hideChooser(); } });

  // ---------- share links: #date=YYYY-MM-DD&event=ID&view=lon,lat,height[,heading,pitch] ----------
  let hashReady = false;
  function parseHash() {
    const q = new URLSearchParams(location.hash.replace(/^#/, '')), o = {};
    const d = q.get('date'); if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) o.date = d;
    const e = q.get('event'); if (e && e.length < 120) o.event = e;
    const v = (q.get('view') || '').split(',').map(Number);
    if (v.length >= 3 && v.slice(0, 3).every(isFinite) && Math.abs(v[0]) <= 180 && Math.abs(v[1]) <= 90 && v[2] > 0) o.view = v;
    const t = q.get('theater'); if (t && THEATERS[t]) o.theater = t;
    if (q.get('brief') === 'open') o.brief = true;
    const by = q.get('by'); if (by != null) o.by = by === 'none' ? [] : by.split(',').filter((g) => SG.BY[g]);
    return o;
  }
  function viewParam() {
    const c = scene.globe.ellipsoid.cartesianToCartographic(viewer.camera.positionWC); if (!c) return null;
    const f = (x, n) => Number(x.toFixed(n));
    return [f(C.Math.toDegrees(c.longitude), 4), f(C.Math.toDegrees(c.latitude), 4), Math.round(c.height), (Math.round(C.Math.toDegrees(viewer.camera.heading) * 10) / 10) % 360, f(C.Math.toDegrees(viewer.camera.pitch), 1)].join(',');
  }
  function buildHash(extra) {
    const q = new URLSearchParams();
    q.set('date', state.dates[state.idx]);
    const ev = extra && 'event' in extra ? extra.event : ((state.selected && state.selected.id) || (warLoc && warLoc.selectedId() ? 'loc:' + warLoc.selectedId() : null));
    if (ev) q.set('event', ev);
    if (state.briefOpen) q.set('brief', 'open');
    if (!allGroupsOn()) q.set('by', state.groups.size ? [...state.groups].join(',') : 'none');
    const v = viewParam(); if (v) q.set('view', v);
    return '#' + q.toString().replace(/%2C/g, ',').replace(/%3A/g, ':');
  }
  function writeHash() { if (!hashReady) return; const h = buildHash(); if (h !== location.hash) history.replaceState(null, '', h); }
  let hashT = null; const writeHashSoon = () => { clearTimeout(hashT); hashT = setTimeout(writeHash, 350); };
  viewer.camera.moveEnd.addEventListener(writeHashSoon);
  function applyView(v) {
    viewer.camera.setView({ destination: C.Cartesian3.fromDegrees(v[0], v[1], v[2]),
      orientation: { heading: C.Math.toRadians(isFinite(v[3]) ? v[3] : 0), pitch: C.Math.toRadians(isFinite(v[4]) ? v[4] : -90), roll: 0 } });
  }
  async function applyHash(o) {
    if (o.by) { const ns = new Set(o.by); if ([...ns].join() !== [...state.groups].join()) { state.groups = ns; saveGroups(); syncSgUi(); rebuildMarkers(); renderPanel(); renderChanges(); } }
    if (o.theater) setTheater(o.theater, false);
    if (!!o.brief !== state.briefOpen) setBrief(!!o.brief);
    let ev = null;
    if (o.date && state.dates.includes(o.date)) await ensureDays([o.date, state.dates[state.dates.indexOf(o.date) - 1]]);
    if (o.event && !o.event.startsWith('fl:') && !o.event.startsWith('loc:') && !o.event.startsWith('sec:')) {
      ev = allEvents().find((x) => x.id === o.event) || null;
      if (!ev) { await ensureDays(state.dates); ev = allEvents().find((x) => x.id === o.event) || null; }
    }
    const d = o.date && state.dates.includes(o.date) ? o.date : (ev ? ev.date : null);
    if (d && d !== state.dates[state.idx]) setDate(state.dates.indexOf(d));
    if (o.view) applyView(o.view);
    if (ev) selectEvent(ev, !o.view);
    else if (o.event && o.event.startsWith('fl:') && warFront) { await warFront.ready; warFront.openById(o.event.slice(3)); }
    else if (o.event && o.event.startsWith('sec:') && warSectors) { await warSectors.openById(o.event.slice(4)); }
    else if (o.event && o.event.startsWith('loc:') && warLoc) { await warLoc.openById(o.event.slice(4), !o.view); }
    else if (!o.view && o.theater) flyTheater(o.theater, true);
  }
  window.addEventListener('hashchange', () => { if (location.hash !== buildHash()) applyHash(parseHash()); });
  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (e) {
      const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { ok = false; } ta.remove(); return ok;
    }
  }
  $('card').addEventListener('click', async (e) => {
    const b = e.target.closest('.copylink'); if (!b) return;
    const url = location.href.split('#')[0] + buildHash({ event: b.dataset.ev });
    const ok = await copyText(url);
    b.textContent = ok ? 'Link copied' : 'Copy failed'; b.dataset.url = url; setTimeout(() => { b.textContent = 'Copy link'; }, 2200);
    if (!ok) toast(url);
  });

  // ---------- mobile (<700px): draggable bottom sheets for the panel and cards; lighter rendering ----------
  const mobileMQ = window.matchMedia('(max-width:700px)');
  const isMobile = () => mobileMQ.matches;
  function sheetStops() { const H = window.innerHeight; return [128, Math.round(H * 0.5), Math.round(H * 0.88)]; }
  function setSheet(el, h) { el.style.setProperty('--sheet-h', h + 'px'); el.dataset.h = h; }
  function makeSheet(el, startIdx) {
    let y0 = 0, h0 = 0, drag = false, moved = false;
    el.addEventListener('pointerdown', (e) => {
      if (!isMobile()) return;
      const r = el.getBoundingClientRect(); if (e.clientY - r.top > 30) return;   // only the handle strip drags
      drag = true; moved = false; y0 = e.clientY; h0 = Number(el.dataset.h) || sheetStops()[startIdx]; el.classList.add('dragging'); el.setPointerCapture(e.pointerId); e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => { if (!drag) return; const dy = y0 - e.clientY; if (Math.abs(dy) > 4) moved = true;
      setSheet(el, Math.max(70, Math.min(sheetStops()[2], h0 + dy))); });
    const end = () => { if (!drag) return; drag = false; el.classList.remove('dragging');
      const st = sheetStops(), cur = Number(el.dataset.h);
      if (!moved) { setSheet(el, cur < st[1] ? st[1] : st[0]); return; }   // tap on the handle toggles peek / half
      if (el.id === 'card' && cur < 100) { closeCard(); return; }
      setSheet(el, st.reduce((a, b) => Math.abs(b - cur) < Math.abs(a - cur) ? b : a)); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    setSheet(el, sheetStops()[startIdx]);
  }
  makeSheet($('panel'), 0); makeSheet($('card'), 1);
  $('voToggle').onclick = () => { const on = !document.body.classList.contains('vo-open'); document.body.classList.toggle('vo-open', on); $('voToggle').setAttribute('aria-expanded', String(on)); };
  new MutationObserver(() => { if (isMobile() && !$('card').hidden) setSheet($('card'), sheetStops()[1]); }).observe($('card'), { attributes: true, attributeFilter: ['hidden'] });
  if (isMobile()) {
    scene.globe.maximumScreenSpaceError = 4;          // coarser terrain/imagery tiles
    viewer.useBrowserRecommendedResolution = true;    // render at CSS pixels, not device pixels
    viewer.resolutionScale = window.devicePixelRatio >= 2 ? 0.9 : 1;
    scene.fog.density = 3.0e-4;
    markers.clustering.pixelRange = 40;
    const sv = $('sitesOn'); if (sv) sv.checked = false;   // fewer labels by default
    ['locRail', 'locPorts'].forEach((id) => { const e = $(id); if (e) e.checked = false; });   // LOC layers off on phones (lighter load)
  }

  // ---------- "Updated X hours ago" badge from index.json ----------
  function renderUpdated() {
    const el = $('updated'), t = Date.parse(state.updated || ''); if (!el || !isFinite(t)) return;
    const m = Math.max(0, Math.round((Date.now() - t) / 60000));
    const txt = m < 2 ? 'just now' : m < 60 ? m + ' min ago' : m < 48 * 60 ? Math.round(m / 60) + (Math.round(m / 60) === 1 ? ' hour ago' : ' hours ago') : Math.round(m / 1440) + ' days ago';
    el.textContent = 'Updated ' + txt; el.title = 'Data last published ' + new Date(t).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/New_York' }) + ' ET';
    el.classList.toggle('stale', m > 18 * 60); el.hidden = false;
  }

  // ---------- live refresh: poll data/index.json (tiny, cache-busted) every 10 min and on tab focus ----------
  const live = { last: 0, busy: false, pending: null };
  const flash = (el) => { if (!el) return; el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 2800); };
  function showNewDayChip(d) {
    const b = $('newDay'); if (!b) return;
    live.pending = d; b.textContent = 'New day available \u2192 jump'; b.title = 'Jump to ' + longDate(d); b.hidden = false;
  }
  function hideNewDayChip() { const b = $('newDay'); if (b) b.hidden = true; live.pending = null; }
  async function checkForUpdate(force) {
    if (live.busy || !state.dates.length) return;
    if (!force && document.visibilityState === 'hidden') return;
    if (!force && Date.now() - live.last < 55000) return;      // focus/visibility bursts: at most one check a minute
    live.busy = true; live.last = Date.now();
    try {
      const r = await fetch('data/index.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return;
      const idx = await r.json();
      const dates = (idx.dates || []).slice().sort(); if (!dates.length) return;
      const oldLast = state.dates[state.dates.length - 1], newLast = dates[dates.length - 1];
      const changed = idx.updated !== state.updated || dates.length !== state.dates.length;
      if (!changed) { renderUpdated(); return; }
      const onLatest = state.idx === state.dates.length - 1 && !playT;
      const curDate = state.dates[state.idx];
      // fetch new days, and re-fetch the newest known day (it is edited through the day)
      const need = dates.filter((d) => d === newLast || (state.days[d] && d === oldLast));
      await Promise.all(need.map(async (d) => { const rr = await fetch('data/' + d + '.json?t=' + Date.now(), { cache: 'no-store' }); if (rr.ok) state.days[d] = await rr.json(); }));
      const sel = $('dateSel');
      dates.forEach((d) => { if (!state.dates.includes(d)) { state.dates.push(d); } });
      state.dates.sort();
      sel.innerHTML = ''; state.dates.forEach((d) => sel.add(new Option(fmtDate(d), d)));
      $('slider').max = state.dates.length - 1;
      state.updated = idx.updated; renderUpdated(); flash($('updated'));
      const newDay = newLast > oldLast;
      if (newDay && onLatest) {
        hideNewDayChip(); setDate(state.dates.indexOf(newLast)); flash($('dayStamp'));
      } else if (newDay) {
        state.idx = state.dates.indexOf(curDate); $('slider').value = state.idx; sel.value = curDate;
        $('prev').disabled = state.idx === 0; $('next').disabled = state.idx === state.dates.length - 1;
        showNewDayChip(newLast);
      } else {
        state.idx = state.dates.indexOf(curDate);
        if (curDate === newLast && $('card').hidden) setDate(state.idx);      // same day, fresher events: refresh quietly unless a card is open
      }
    } catch (e) { /* offline or transient: try again next tick */ }
    finally { live.busy = false; }
  }
  $('newDay').onclick = () => { const d = live.pending; hideNewDayChip(); if (d) { setPlaying(false); setDate(state.dates.indexOf(d)); } };
  setInterval(() => checkForUpdate(false), 10 * 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { renderUpdated(); checkForUpdate(false); } });
  window.addEventListener('focus', () => { renderUpdated(); checkForUpdate(false); });

  // ---------- data ----------
  async function load() {
    buildFilters(); renderAbout(); flyTheater('ukraine', true);
    const hs = parseHash();
    const qd = new URLSearchParams(location.search).get('date');
    let startIdx = 0;
    try {
      const idx = await (await fetch('data/index.json', { cache: 'no-cache' })).json();
      state.dates = idx.dates.slice().sort();
      state.updated = idx.updated; renderUpdated(); setInterval(renderUpdated, 60000);
      const want = (qd && state.dates.includes(qd)) ? qd : (hs.date && state.dates.includes(hs.date) ? hs.date : state.dates[state.dates.length - 1]);
      startIdx = state.dates.indexOf(want);
      await ensureDays([state.dates[startIdx], state.dates[startIdx - 1]]);
    } catch (e) { toast('Could not load data: ' + e.message); return; }
    const sel = $('dateSel'); state.dates.forEach((d) => sel.add(new Option(fmtDate(d), d)));
    $('slider').max = state.dates.length - 1;
    setDate(startIdx);
    const qt = new URLSearchParams(location.search).get('theater');
    if (qt && THEATERS[qt]) { setTheater(qt, false); flyTheater(qt, true); }
    if (window.WarLayers) {
      warLayers = window.WarLayers.init(viewer, { toast: toast, onSiteOpen: function () { /* event card replaced */ } });
      if (isMobile()) warLayers.setSites(false);
    }
    if (window.WarFront) {
      warFront = window.WarFront.init(viewer, { toast: toast, sectorHtml: (lon, lat) => (warSectors ? warSectors.lineHtml(lon, lat) : '') });
    }
    if (window.WarSectors) {
      warSectors = window.WarSectors.init(viewer, { toast: toast, frontReady: () => (warFront ? warFront.ready : null), frontLayer: () => (warFront && warFront.layer ? warFront.layer() : null),
        onOpen: () => { state.selected = null; ring.show = false; refreshSelectedIcon(); if (warLayers) warLayers.clearSite(); if (warLoc) warLoc.clear(); writeHashSoon(); } });
    }
    if (window.WarSat) {
      warSat = window.WarSat.init(viewer, { toast: toast });
    }
    if (window.WarOrbatMap) {
      warOrbatMap = window.WarOrbatMap.init(viewer, { toast: toast, onOpen: () => { if (warLoc) warLoc.clear(); writeHashSoon(); } });
    }
    if (window.WarPipelines) {
      warPipelines = window.WarPipelines.init(viewer, { toast: toast,
        onOpen: () => { state.selected = null; ring.show = false; refreshSelectedIcon(); if (warLayers) warLayers.clearSite(); writeHashSoon(); } });
    }
    if (window.WarLOC) {
      warLoc = window.WarLOC.init(viewer, { toast: toast, events: allEvents, curDate: () => state.dates[state.idx],
        openEvent: (id) => { const ev = allEvents().find((x) => x.id === id); if (ev) selectEvent(ev, true); },
        onOpen: () => { state.selected = null; ring.show = false; refreshSelectedIcon(); if (warLayers) warLayers.clearSite(); writeHashSoon(); },
        onClose: () => writeHashSoon() });
    }
    if (hs.date || hs.event || hs.view || hs.theater || hs.brief) await applyHash(hs);
    hashReady = true; writeHash();
    window.__ready = true;
    requestAnimationFrame(() => setTimeout(initTerrain, 0));
  }
  window.__app = { checkForUpdate, setBrief, setPlaying, isPlaying: () => !!playT, buildHash, parseHash, openHit, hideChooser, viewer, state, selectEvent, setDate, setTheater, flyTheater, setTab, allEvents, layers: function () { return warLayers; }, front: function () { return warFront; }, sat: function () { return warSat; }, loc: function () { return warLoc; }, sectors: function () { return warSectors; }, orbatMap: function () { return warOrbatMap; } };
  load();
})();
