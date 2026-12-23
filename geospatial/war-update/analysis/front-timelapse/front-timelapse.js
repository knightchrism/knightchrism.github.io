/* Front-line time-lapse (Daily War Update analysis). CesiumJS from the site's own vendor folder; no keys.
   Data is rebuilt by scripts/timelapse/build_timelapse.py after each evening front-line run. */
(function () {
  'use strict';
  const C = window.Cesium;
  const $ = (id) => document.getElementById(id);
  const STATUS = { 'UA-held': '#3f8cff', 'RU-held': '#e5383b', 'contested': '#ff9f1c', 'infiltrated': '#b07cff' };
  const LABEL = { 'UA-held': 'UA-held', 'RU-held': 'RU-held', 'contested': 'contested', 'infiltrated': 'infiltrated', 'not mapped': 'not mapped' };
  const CATS = {
    ru_gain: ['#e5383b', 'Russian side gained (UA side \u2192 RU side)'],
    ua_gain: ['#3f8cff', 'Ukrainian side gained (RU side \u2192 UA side)'],
    grey_gain_from_ua: ['#ff9f1c', 'Newly gray zone (was UA side)'],
    grey_gain_from_ru: ['#b07cff', 'Newly gray zone (was RU side)'],
    grey_to_ua: ['#9fd0ff', 'Gray zone \u2192 UA side'],
    grey_to_ru: ['#ffb3b5', 'Gray zone \u2192 RU side'] };
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const fmt = (d) => { const [y, m, dd] = d.split('-'); return `${MON[+m - 1]} ${+dd}, ${y}`; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cache = {};
  const get = (u) => (cache[u] || (cache[u] = fetch(u).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); })));

  let viewer, CH, dates = [], day = 0, playing = null;
  let dayDS, chgDS, ghostDS;

  function initViewer() {
    viewer = new C.Viewer('globe', { baseLayer: false, baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false,
      navigationHelpButton: false, animation: false, timeline: false, fullscreenButton: false, infoBox: false, selectionIndicator: false,
      terrainProvider: new C.EllipsoidTerrainProvider() });
    const gibs = new C.UrlTemplateImageryProvider({ url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg', maximumLevel: 8,
      credit: 'NASA GIBS / Blue Marble: shaded relief and bathymetry. We acknowledge the use of imagery provided by services from NASA\'s Global Imagery Browse Services (GIBS), part of NASA\'s Earth Science Data and Information System (ESDIS).' });
    viewer.imageryLayers.addImageryProvider(gibs);
    dayDS = new C.CustomDataSource('day'); viewer.dataSources.add(dayDS);
    chgDS = new C.CustomDataSource('chg'); viewer.dataSources.add(chgDS);
    ghostDS = new C.CustomDataSource('ghost'); viewer.dataSources.add(ghostDS);
  }
  function polysOf(geom) { return geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : []; }
  function addPoly(ds, rs, color, alpha) {
    ds.entities.add({ polygon: { hierarchy: new C.PolygonHierarchy(C.Cartesian3.fromDegreesArray(rs[0].flat()),
      rs.slice(1).map((h) => new C.PolygonHierarchy(C.Cartesian3.fromDegreesArray(h.flat())))),
      material: C.Color.fromCssColorString(color).withAlpha(alpha), outline: false } });
  }

  async function showDay(i) {
    day = Math.max(0, Math.min(dates.length - 1, i));
    const d = dates[day]; $('slider').value = day;
    const s = CH.snapshots[day];
    $('dayLab').textContent = `${fmt(d)} \u00b7 evening rebuild ${s.run_time_et}`;
    const [L, G, P] = await Promise.all([get(`data/line_${d}.geojson`), get(`data/gray_${d}.geojson`), get(`data/settlements_${d}.geojson`)]);
    if (dates[day] !== d) return;
    dayDS.entities.removeAll();
    if ($('grayOn').checked) for (const f of G.features) for (const rs of polysOf(f.geometry)) addPoly(dayDS, rs, '#c9ced6', 0.38);
    if ($('lineOn').checked) for (const f of L.features) {
      const st = f.properties.style;
      const mat = st === 'solid' ? C.Color.fromCssColorString('#ffd23f')
        : new C.PolylineDashMaterialProperty({ color: C.Color.fromCssColorString('#ffd23f').withAlpha(st === 'faint' ? 0.5 : 1), dashLength: st === 'faint' ? 8 : 16 });
      dayDS.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(f.geometry.coordinates.flat()), width: st === 'solid' ? 4 : 3, material: mat, clampToGround: true } });
    }
    if ($('ptsOn').checked) for (const f of P.features) {
      const p = f.properties; const small = p.basis === 'official_list';
      dayDS.entities.add({ position: C.Cartesian3.fromDegrees(f.geometry.coordinates[0], f.geometry.coordinates[1]),
        point: { pixelSize: small ? 5 : 8, color: C.Color.fromCssColorString(STATUS[p.status] || '#9aa4b2'), outlineColor: C.Color.fromCssColorString('#07152a'), outlineWidth: 1,
          scaleByDistance: new C.NearFarScalar(2e5, 1.2, 3e6, 0.6) } });
    }
    await drawGhost();
  }
  async function drawGhost() {
    ghostDS.entities.removeAll();
    if (!$('ghostOn').checked) return;
    const L = await get(`data/line_${$('startSel').value}.geojson`);
    for (const f of L.features) ghostDS.entities.add({ polyline: { positions: C.Cartesian3.fromDegreesArray(f.geometry.coordinates.flat()), width: 1.6, material: C.Color.WHITE.withAlpha(0.85), clampToGround: true } });
  }
  function sectorTable(obj, scheme) {
    const meta = Object.fromEntries(CH.sectors.map((s) => [s.id, s]));
    const ids = CH.sectors.filter((s) => s.side === scheme).map((s) => s.id);
    let h = `<table><thead><tr><th>${scheme === 'RU' ? 'Russian grouping' : 'Ukrainian direction'}</th><th>RU side gained</th><th>UA side gained</th><th>New gray</th><th>Gray cleared</th></tr></thead><tbody>`;
    for (const id of ids) {
      const v = obj[id] || {};
      const ng = (v.grey_gain_from_ua || 0) + (v.grey_gain_from_ru || 0), gc = (v.grey_to_ua || 0) + (v.grey_to_ru || 0);
      h += `<tr><td>${esc(meta[id].short)}</td><td>${(v.ru_gain || 0).toFixed(2)}</td><td>${(v.ua_gain || 0).toFixed(2)}</td><td>${ng.toFixed(2)}</td><td>${gc.toFixed(2)}</td></tr>`;
    }
    return h + '</tbody></table>';
  }
  function storedPairs() { return new Set(Object.keys(CH.changes)); }
  function refreshEndOptions() {
    const a = $('startSel').value; const ok = storedPairs();
    let any = false;
    for (const o of $('endSel').options) { o.disabled = !(o.value > a && ok.has(`${a}_${o.value}`)); if (!o.disabled) any = true; }
    const cur = $('endSel').selectedOptions[0];
    if (!cur || cur.disabled) { const opts = [...$('endSel').options].filter((o) => !o.disabled); if (opts.length) $('endSel').value = opts[opts.length - 1].value; }
    $('pairNote').textContent = any ? 'Stored comparisons: consecutive days, the 7-day window ending on each day, and the first day to each later day.' : 'No stored comparison starts on this day.';
  }
  async function showChange() {
    const on = $('chgOn').checked; $('chg').hidden = !on; $('chgLeg').hidden = !on;
    chgDS.entities.removeAll();
    refreshEndOptions();
    const a = $('startSel').value, b = $('endSel').value;
    await drawGhost();
    if (!on) return;
    const key = `${a}_${b}`; const c = CH.changes[key];
    if (!c) { $('chg').innerHTML = '<p>This comparison is not stored. Pick one of the available end dates.</p>'; return; }
    const Gc = await get(`data/change_${a}_${b}.geojson`);
    for (const f of Gc.features) for (const rs of polysOf(f.geometry)) addPoly(chgDS, rs, CATS[f.properties.cat][0], 0.75);
    for (const s of c.settlements_changed) chgDS.entities.add({ position: C.Cartesian3.fromDegrees(s.lon, s.lat),
      point: { pixelSize: 13, color: C.Color.fromCssColorString(STATUS[s.to_status] || '#9aa4b2').withAlpha(0.25), outlineColor: C.Color.WHITE, outlineWidth: 2.5 } });
    const t = c.totals_km2;
    let h = `<h2>Gained / lost: ${fmt(a)} &rarr; ${fmt(b)}</h2><div class="grid"><div><table><thead><tr><th>Change</th><th>km&sup2;</th></tr></thead><tbody>`;
    for (const k in CATS) h += `<tr><td><span class="sw" style="background:${CATS[k][0]}"></span>${CATS[k][1]}</td><td>${t[k].toFixed(2)}</td></tr>`;
    h += '</tbody></table>';
    const bb = c.side_change_by_line_basis;
    if (bb) h += `<p class="small muted">Of the side-to-side change, the Russian side gained ${bb.ru_gain.near_interpolated.toFixed(2)} km&sup2; along the faded, interpolated join across the former Kakhovka reservoir bed (low confidence), ${bb.ru_gain.near_river.toFixed(2)} km&sup2; along the Dnipro river line, and ${bb.ru_gain.elsewhere.toFixed(2)} km&sup2; elsewhere. The Ukrainian side gained ${bb.ua_gain.total.toFixed(2)} km&sup2;.</p>`;
    if (c.grey_method_changed) h += `<div class="warn"><b>Gray-zone drawing changed on Dec 17.</b> Between these dates the gray zone was redrawn as one continuous area with slim corridors to some held settlements. Most of the "newly gray zone" area here comes from that drawing change, not from fighting. The side-to-side gains use the contact line, which that change did not move.</div>`;
    h += `</div><div><h3>Settlements that changed status (${c.settlements_changed.length})</h3>`;
    h += c.settlements_changed.length ? '<ul class="sl">' + c.settlements_changed.map((s) => `<li>${esc(s.name)}: ${esc(LABEL[s.from_status] || s.from_status)} &rarr; ${esc(LABEL[s.to_status] || s.to_status)} <span class="muted">(${esc(s.confidence)})</span></li>`).join('') + '</ul>' : '<p class="small muted">None.</p>';
    if (c.coverage_changes.length) h += `<details><summary class="small muted">Added to or removed from the mapped set, not a status change (${c.coverage_changes.length})</summary><ul class="sl">` + c.coverage_changes.map((s) => `<li>${esc(s.name)}: ${esc(LABEL[s.from_status] || s.from_status)} &rarr; ${esc(LABEL[s.to_status] || s.to_status)}</li>`).join('') + '</ul></details>';
    h += '</div></div>';
    h += `<h3>By sector, km&sup2;</h3><p class="small muted">Change beyond a sector&rsquo;s 28 km band is assigned to the nearest sector of that side&rsquo;s scheme.</p><div class="grid"><div>${sectorTable(c.sectors_ua_scheme_nearest, 'UA')}</div><div>${sectorTable(c.sectors_ru_scheme_nearest, 'RU')}</div></div>`;
    $('chg').innerHTML = h;
  }
  function setPlay(p) {
    if (playing) { clearInterval(playing); playing = null; }
    if (p) { if (day === dates.length - 1) showDay(0); playing = setInterval(() => { if (day >= dates.length - 1) { setPlay(false); return; } showDay(day + 1); }, 1200); }
    $('play').innerHTML = playing ? '&#10074;&#10074; Pause' : '&#9654; Play';
  }
  function fly(v) {
    const views = { front: [36.0, 49.3, 900000], east: [37.3, 48.5, 260000], south: [36.0, 47.6, 260000], kupiansk: [37.7, 49.6, 220000] };
    const [lon, lat, hgt] = views[v] || views.front;
    viewer.camera.setView({ destination: C.Cartesian3.fromDegrees(lon, lat, hgt) });
  }
  async function init() {
    try {
      initViewer();
      CH = await get('data/changes.json'); dates = CH.snapshots.map((s) => s.date);
    } catch (e) { $('loaderr').hidden = false; console.error(e); return; }
    $('tlRange').textContent = `${fmt(dates[0])} to ${fmt(dates[dates.length - 1])} (${dates.length} days)`;
    $('slider').max = dates.length - 1;
    for (const id of ['startSel', 'endSel']) $(id).innerHTML = dates.map((d) => `<option value="${d}">${fmt(d)}</option>`).join('');
    const q = new URLSearchParams(location.search);
    $('startSel').value = dates.includes(q.get('start')) ? q.get('start') : (CH.default_start || dates[0]);
    $('endSel').value = dates.includes(q.get('end')) ? q.get('end') : (CH.default_end || dates[dates.length - 1]);
    if (q.get('change') === '1') $('chgOn').checked = true;
    if (q.get('ghost') === '1') $('ghostOn').checked = true;
    day = q.get('day') && dates.includes(q.get('day')) ? dates.indexOf(q.get('day')) : dates.length - 1;
    $('slider').oninput = (e) => showDay(+e.target.value);
    $('prev').onclick = () => showDay(day - 1); $('next').onclick = () => showDay(day + 1);
    $('play').onclick = () => setPlay(!playing);
    for (const id of ['lineOn', 'grayOn', 'ptsOn']) $(id).onchange = () => showDay(day);
    $('ghostOn').onchange = drawGhost;
    $('chgOn').onchange = showChange; $('startSel').onchange = showChange; $('endSel').onchange = showChange;
    document.querySelectorAll('.views button').forEach((b) => { b.onclick = () => fly(b.dataset.view); });
    fly(q.get('view') || 'front');
    await showDay(day); await showChange();
    window.__timelapseReady = true;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
