import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const FT_TO_KM = 0.0003048;

const state = {
  meta: null,
  boreholes: [],
  horizons: null,
  nx: 80,
  ny: 80,
  widthKm: 14.0,
  heightKm: 14.0,
  cutXIdx: 79,
  cutYIdx: 0,
  vExag: 12,
  explode: 0.0,
  opacity: 1.0,
  surfaceMode: "aerial",
  showWells: true,
  showWire: true,
  unitVisible: [true, true, true, true, true],
  selectedWellId: null,
};

const canvas = document.getElementById("view");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x071528);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 200);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxDistance = 45;
controls.minDistance = 3;
controls.maxPolarAngle = Math.PI * 0.49;

const hemiLight = new THREE.HemisphereLight(0xdcebff, 0x1a283a, 0.88);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff6e5, 1.45);
sunLight.position.set(16, 22, 14);
scene.add(sunLight);

const fillLight = new THREE.DirectionalLight(0x7aa8e8, 0.55);
fillLight.position.set(-15, 8, -12);
scene.add(fillLight);

const strataGroup = new THREE.Group();
scene.add(strataGroup);
const wireGroup = new THREE.Group();
scene.add(wireGroup);
const wellsGroup = new THREE.Group();
scene.add(wellsGroup);
const frameGroup = new THREE.Group();
scene.add(frameGroup);
const probeGroup = new THREE.Group();
scene.add(probeGroup);

let texAerial = null;
let texRelief = null;
let topSurfaceMesh = null;
let wellPickTargets = [];

function hIndex(k, iy, ix) { return (k * state.ny + iy) * state.nx + ix; }
function getElevFt(k, iy, ix) { return state.horizons[hIndex(k, iy, ix)]; }
function gridToWorldX(ix) { return (ix / (state.nx - 1) - 0.5) * state.widthKm; }
function gridToWorldZ(iy) { return (0.5 - iy / (state.ny - 1)) * state.heightKm; }
function elevToWorldY(elevFt, unitIdx) {
  const gapKm = state.explode * 1.45;
  return elevFt * FT_TO_KM * state.vExag - (unitIdx || 0) * gapKm;
}

function buildUnitMeshes(k, unit) {
  const ixMax = state.cutXIdx;
  const iyMin = state.cutYIdx;
  const subNx = ixMax + 1;
  const subNy = state.ny - iyMin;
  const baseColor = new THREE.Color(unit.color);
  const sideColor = baseColor.clone().multiplyScalar(0.92);
  const botColor = baseColor.clone().multiplyScalar(0.75);
  const transparent = state.opacity < 0.99;

  const topPos = new Float32Array(subNx * subNy * 3);
  const topUv = new Float32Array(subNx * subNy * 2);
  let p = 0, u = 0;
  for (let sy = 0; sy < subNy; sy++) {
    const iy = iyMin + sy;
    const wz = gridToWorldZ(iy);
    const vCoord = iy / (state.ny - 1);
    for (let sx = 0; sx < subNx; sx++) {
      const ix = sx;
      topPos[p++] = gridToWorldX(ix);
      topPos[p++] = elevToWorldY(getElevFt(k, iy, ix), k);
      topPos[p++] = wz;
      topUv[u++] = ix / (state.nx - 1);
      topUv[u++] = vCoord;
    }
  }
  const topIdx = [];
  for (let sy = 0; sy < subNy - 1; sy++) {
    for (let sx = 0; sx < subNx - 1; sx++) {
      const a = sy * subNx + sx;
      const b = a + 1;
      const c = a + subNx;
      const d = c + 1;
      topIdx.push(a, b, d, a, d, c);
    }
  }
  const topGeo = new THREE.BufferGeometry();
  topGeo.setAttribute("position", new THREE.BufferAttribute(topPos, 3));
  topGeo.setAttribute("uv", new THREE.BufferAttribute(topUv, 2));
  topGeo.setIndex(topIdx);
  topGeo.computeVertexNormals();

  let topMat;
  if (k === 0 && state.surfaceMode !== "strat") {
    topMat = new THREE.MeshStandardMaterial({
      map: state.surfaceMode === "aerial" ? texAerial : texRelief,
      roughness: 0.85, metalness: 0.04, transparent, opacity: state.opacity, side: THREE.DoubleSide
    });
  } else {
    topMat = new THREE.MeshStandardMaterial({
      color: baseColor, roughness: 0.72, metalness: 0.05, transparent, opacity: state.opacity, side: THREE.DoubleSide
    });
  }
  const topMesh = new THREE.Mesh(topGeo, topMat);
  topMesh.userData = { unitIndex: k, part: "top" };
  if (k === 0) topSurfaceMesh = topMesh;

  const botPos = new Float32Array(subNx * subNy * 3);
  p = 0;
  for (let sy = 0; sy < subNy; sy++) {
    const iy = iyMin + sy;
    const wz = gridToWorldZ(iy);
    for (let sx = 0; sx < subNx; sx++) {
      const ix = sx;
      botPos[p++] = gridToWorldX(ix);
      botPos[p++] = elevToWorldY(getElevFt(k + 1, iy, ix), k);
      botPos[p++] = wz;
    }
  }
  const botIdx = [];
  for (let sy = 0; sy < subNy - 1; sy++) {
    for (let sx = 0; sx < subNx - 1; sx++) {
      const a = sy * subNx + sx;
      const b = a + 1;
      const c = a + subNx;
      const d = c + 1;
      botIdx.push(a, d, b, a, c, d);
    }
  }
  const botGeo = new THREE.BufferGeometry();
  botGeo.setAttribute("position", new THREE.BufferAttribute(botPos, 3));
  botGeo.setIndex(botIdx);
  botGeo.computeVertexNormals();
  const botMesh = new THREE.Mesh(botGeo, new THREE.MeshStandardMaterial({
    color: botColor, roughness: 0.85, metalness: 0.04, transparent, opacity: state.opacity, side: THREE.DoubleSide
  }));

  const wallVerts = [];
  function pushQuad(x0, y0t, y0b, z0, x1, y1t, y1b, z1) {
    wallVerts.push(x0, y0t, z0, x0, y0b, z0, x1, y1b, z1, x0, y0t, z0, x1, y1b, z1, x1, y1t, z1);
  }
  for (let ix = 0; ix < ixMax; ix++) {
    pushQuad(gridToWorldX(ix), elevToWorldY(getElevFt(k, iyMin, ix), k), elevToWorldY(getElevFt(k + 1, iyMin, ix), k), gridToWorldZ(iyMin),
             gridToWorldX(ix + 1), elevToWorldY(getElevFt(k, iyMin, ix + 1), k), elevToWorldY(getElevFt(k + 1, iyMin, ix + 1), k), gridToWorldZ(iyMin));
  }
  const iyMax = state.ny - 1;
  for (let ix = ixMax; ix > 0; ix--) {
    pushQuad(gridToWorldX(ix), elevToWorldY(getElevFt(k, iyMax, ix), k), elevToWorldY(getElevFt(k + 1, iyMax, ix), k), gridToWorldZ(iyMax),
             gridToWorldX(ix - 1), elevToWorldY(getElevFt(k, iyMax, ix - 1), k), elevToWorldY(getElevFt(k + 1, iyMax, ix - 1), k), gridToWorldZ(iyMax));
  }
  for (let iy = iyMin; iy < iyMax; iy++) {
    pushQuad(gridToWorldX(ixMax), elevToWorldY(getElevFt(k, iy, ixMax), k), elevToWorldY(getElevFt(k + 1, iy, ixMax), k), gridToWorldZ(iy),
             gridToWorldX(ixMax), elevToWorldY(getElevFt(k, iy + 1, ixMax), k), elevToWorldY(getElevFt(k + 1, iy + 1, ixMax), k), gridToWorldZ(iy + 1));
  }
  for (let iy = iyMax; iy > iyMin; iy--) {
    pushQuad(gridToWorldX(0), elevToWorldY(getElevFt(k, iy, 0), k), elevToWorldY(getElevFt(k + 1, iy, 0), k), gridToWorldZ(iy),
             gridToWorldX(0), elevToWorldY(getElevFt(k, iy - 1, 0), k), elevToWorldY(getElevFt(k + 1, iy - 1, 0), k), gridToWorldZ(iy - 1));
  }
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute("position", new THREE.Float32BufferAttribute(wallVerts, 3));
  wallGeo.computeVertexNormals();
  const wallMesh = new THREE.Mesh(wallGeo, new THREE.MeshStandardMaterial({
    color: sideColor, roughness: 0.78, metalness: 0.05, transparent, opacity: state.opacity, side: THREE.DoubleSide
  }));
  wallMesh.userData = { unitIndex: k, part: "wall" };

  const group = new THREE.Group();
  group.add(topMesh, botMesh, wallMesh);
  return group;
}

function buildContactLines() {
  clearGroup(wireGroup);
  if (!state.showWire) return;
  const ixMax = state.cutXIdx;
  const iyMin = state.cutYIdx;
  const iyMax = state.ny - 1;
  const lineMat = new THREE.LineBasicMaterial({ color: 0x0b1729, transparent: true, opacity: 0.75 });

  for (let k = 0; k < 5; k++) {
    if (!state.unitVisible[k]) continue;
    for (const hIdx of [k, k + 1]) {
      const pts = [];
      for (let ix = 0; ix <= ixMax; ix++) pts.push(new THREE.Vector3(gridToWorldX(ix), elevToWorldY(getElevFt(hIdx, iyMin, ix), k) + 0.004, gridToWorldZ(iyMin)));
      for (let iy = iyMin; iy <= iyMax; iy++) pts.push(new THREE.Vector3(gridToWorldX(ixMax), elevToWorldY(getElevFt(hIdx, iy, ixMax), k) + 0.004, gridToWorldZ(iy)));
      for (let ix = ixMax; ix >= 0; ix--) pts.push(new THREE.Vector3(gridToWorldX(ix), elevToWorldY(getElevFt(hIdx, iyMax, ix), k) + 0.004, gridToWorldZ(iyMax)));
      for (let iy = iyMax; iy >= iyMin; iy--) pts.push(new THREE.Vector3(gridToWorldX(0), elevToWorldY(getElevFt(hIdx, iy, 0), k) + 0.004, gridToWorldZ(iy)));
      wireGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
    }
  }
}

function buildReferenceFrame() {
  clearGroup(frameGroup);
  const yTop = elevToWorldY(0, 0);
  const yBot = elevToWorldY(-1000, 4);
  const hw = state.widthKm / 2;
  const hh = state.heightKm / 2;
  const pts = [
    -hw, yBot, -hh, hw, yBot, -hh, hw, yBot, -hh, hw, yBot, hh,
    hw, yBot, hh, -hw, yBot, hh, -hw, yBot, hh, -hw, yBot, -hh,
    -hw, yBot, -hh, -hw, yTop, -hh, hw, yBot, -hh, hw, yTop, -hh,
    hw, yBot, hh, hw, yTop, hh, -hw, yBot, hh, -hw, yTop, hh,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  frameGroup.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xc9a227, transparent: true, opacity: 0.28 })));
}

function buildBoreholes() {
  clearGroup(wellsGroup);
  wellPickTargets = [];
  if (!state.showWells) return;

  const maxXKm = (state.cutXIdx / (state.nx - 1)) * state.widthKm;
  const minYKm = (state.cutYIdx / (state.ny - 1)) * state.heightKm;
  const pinGeo = new THREE.SphereGeometry(0.11, 14, 14);
  const ringGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.05, 16);

  for (const w of state.boreholes) {
    const xKm = w.x_m / 1000.0;
    const yKm = w.y_m / 1000.0;
    if (xKm > maxXKm + 0.05 || yKm < minYKm - 0.05) continue;

    const wx = xKm - state.widthKm / 2;
    const wz = state.heightKm / 2 - yKm;
    const isSelected = w.well_id === state.selectedWellId;
    const tdFt = w.total_depth_ft || 120;
    const gFt = w.ground_ft_navd88;
    const botFt = Math.max(gFt - tdFt, -1000.0);

    const yTop = elevToWorldY(gFt, 0);
    const yBot = elevToWorldY(botFt, 0);
    const shaftLen = Math.max(0.12, yTop - yBot);
    const isDeep = (w.total_depth_ft || 0) >= 250;
    const rad = isSelected ? 0.055 : (isDeep ? 0.038 : 0.026);

    const shaftMat = new THREE.MeshStandardMaterial({
      color: isSelected ? 0x38bdf8 : (isDeep ? 0xc9a227 : 0xe2c978),
      emissive: isSelected ? 0x0ea5e9 : 0x3d2e06,
      emissiveIntensity: isSelected ? 0.5 : 0.25,
      roughness: 0.35, metalness: 0.45,
    });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, shaftLen, 10), shaftMat);
    shaft.position.set(wx, yTop - shaftLen / 2, wz);
    shaft.userData = { borehole: w };
    wellsGroup.add(shaft);
    wellPickTargets.push(shaft);

    const collar = new THREE.Mesh(ringGeo, shaftMat);
    collar.position.set(wx, yTop + 0.03, wz);
    collar.userData = { borehole: w };
    wellsGroup.add(collar);

    const head = new THREE.Mesh(pinGeo, new THREE.MeshStandardMaterial({
      color: isSelected ? 0x38bdf8 : 0xc9a227,
      emissive: isSelected ? 0x38bdf8 : 0x6b4f08,
      emissiveIntensity: isSelected ? 0.7 : 0.35,
      roughness: 0.25, metalness: 0.3,
    }));
    head.position.set(wx, yTop + (isDeep ? 0.26 : 0.18), wz);
    head.scale.setScalar(isSelected ? 1.45 : (isDeep ? 1.15 : 0.8));
    head.userData = { borehole: w };
    wellsGroup.add(head);
    wellPickTargets.push(head);
  }
}

function clearGroup(g) {
  while (g.children.length > 0) {
    const obj = g.children[0];
    g.remove(obj);
    if (obj.traverse) obj.traverse(function(child) {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach(function(m) { m.dispose(); });
        else child.material.dispose();
      }
    });
  }
}

function rebuildModel() {
  clearGroup(strataGroup);
  topSurfaceMesh = null;
  for (let k = 0; k < state.meta.units.length; k++) {
    if (!state.unitVisible[k]) continue;
    strataGroup.add(buildUnitMeshes(k, state.meta.units[k]));
  }
  buildContactLines();
  buildReferenceFrame();
  buildBoreholes();
}

function sampleHorizonsAt(xKm, yKm) {
  const fx = Math.max(0, Math.min(state.nx - 1.0001, (xKm / state.widthKm) * (state.nx - 1)));
  const fy = Math.max(0, Math.min(state.ny - 1.0001, (yKm / state.heightKm) * (state.ny - 1)));
  const ix = Math.floor(fx), iy = Math.floor(fy);
  const dx = fx - ix, dy = fy - iy;
  const vals = [];
  for (let k = 0; k < 6; k++) {
    const v00 = getElevFt(k, iy, ix);
    const v10 = getElevFt(k, iy, ix + 1);
    const v01 = getElevFt(k, iy + 1, ix);
    const v11 = getElevFt(k, iy + 1, ix + 1);
    vals.push(v00*(1-dx)*(1-dy) + v10*dx*(1-dy) + v01*(1-dx)*dy + v11*dx*dy);
  }
  return vals;
}

function showColumnProbe(xKm, yKm, worldPoint) {
  state.selectedWellId = null;
  buildBoreholes();
  clearGroup(probeGroup);
  const pin = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 16, 16),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.7 })
  );
  pin.position.set(worldPoint.x, worldPoint.y + 0.18, worldPoint.z);
  probeGroup.add(pin);

  const zVals = sampleHorizonsAt(xKm, yKm);
  const gFt = zVals[0];
  const b = state.meta.bounds;
  const lon = b.wgs84_sw[1] + (xKm / state.widthKm) * (b.wgs84_ne[1] - b.wgs84_sw[1]);
  const lat = b.wgs84_sw[0] + (yKm / state.heightKm) * (b.wgs84_ne[0] - b.wgs84_sw[0]);

  document.getElementById("probe-title").textContent = "Stratigraphic Column Probe";
  document.getElementById("probe-coords").textContent =
    lat.toFixed(4) + "\u00b0N, " + Math.abs(lon).toFixed(4) + "\u00b0W \u2022 Ground: " + (gFt >= 0 ? "+" : "") + gFt.toFixed(1) + " ft NAVD88";

  const totalSpan = gFt - zVals[5];
  let barHtml = '<div class="col-bar">';
  let rowsHtml = "";
  for (let k = 0; k < 5; k++) {
    const u = state.meta.units[k];
    const top = zVals[k];
    const bot = zVals[k + 1];
    const thk = Math.max(0, top - bot);
    const pct = Math.max(2, (thk / totalSpan) * 100);
    barHtml += '<div style="width:' + pct.toFixed(1) + '%;background:' + u.color + ';" title="' + u.shortName + ': ' + thk.toFixed(0) + ' ft"></div>';
    rowsHtml += '<tr><td><span class="swatch" style="display:inline-block;vertical-align:middle;margin-right:5px;width:9px;height:9px;background:' + u.color + ';"></span>' + u.shortName + '</td>'
      + '<td class="num">' + (top >= 0 ? "+" : "") + top.toFixed(0) + '</td>'
      + '<td class="num">' + thk.toFixed(0) + ' ft</td></tr>';
  }
  barHtml += "</div>";

  document.getElementById("probe-body").innerHTML = barHtml
    + '<table class="probe-table"><thead><tr><th>Hydrogeologic Unit</th><th class="num">Top (ft)</th><th class="num">Thick</th></tr></thead><tbody>'
    + rowsHtml + '</tbody></table>'
    + '<div style="margin-top:6px;font-size:10.5px;color:var(--muted);">Elevations in ft NAVD88 from GemPy 3D implicit scalar field.</div>';
}

function showBoreholeProbe(w) {
  state.selectedWellId = w.well_id;
  clearGroup(probeGroup);
  buildBoreholes();

  document.getElementById("probe-title").textContent = w.well_id + " \u2014 " + w.name;
  document.getElementById("probe-coords").textContent =
    w.lat.toFixed(4) + "\u00b0N, " + Math.abs(w.lon).toFixed(4) + "\u00b0W \u2022 Ground: " + (w.ground_ft_navd88 >= 0 ? "+" : "") + w.ground_ft_navd88.toFixed(1) + " ft NAVD88";

  let rowsHtml = "";
  for (const p of w.modeled_column) {
    rowsHtml += '<tr><td><span class="swatch" style="display:inline-block;vertical-align:middle;margin-right:5px;width:9px;height:9px;background:' + p.color + ';"></span>' + p.unit + '</td>'
      + '<td class="num">' + (p.top_elev_ft >= 0 ? "+" : "") + p.top_elev_ft.toFixed(0) + '</td>'
      + '<td class="num">' + p.depth_from_ft.toFixed(0) + "\u2013" + p.depth_to_ft.toFixed(0) + ' ft</td></tr>';
  }

  let badges = '<span class="well-badge">TD: ' + (w.total_depth_ft ? w.total_depth_ft.toFixed(0) + " ft" : "Unrecorded") + '</span>';
  if (w.drill_year) badges += '<span class="well-badge">Drilled ' + w.drill_year + '</span>';
  if (w.litholog_avail) badges += '<span class="well-badge">FGS Litholog Avail.</span>';
  const metaLine = (w.owner ? "Owner: " + w.owner : "") + (w.usage ? " \u2022 Use: " + w.usage : "");
  const linkHtml = w.report_link ? '<a class="well-link" href="' + w.report_link + '" target="_blank" rel="noopener">Open Official FGS Borehole Summary \u2197</a>' : "";

  document.getElementById("probe-body").innerHTML =
    '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:7px;">' + badges + '</div>'
    + '<div style="font-size:11px;color:var(--muted);margin-bottom:6px;">' + metaLine + '</div>'
    + '<table class="probe-table"><thead><tr><th>Modeled Unit Penetrated</th><th class="num">Top (ft)</th><th class="num">Depth Interval</th></tr></thead><tbody>'
    + rowsHtml + '</tbody></table>' + linkHtml;
}

function applyPreset(name) {
  document.querySelectorAll("[data-preset]").forEach(function(b) { b.classList.toggle("active", b.dataset.preset === name); });
  if (name === "overview") {
    setSliders({ cutX: 100, cutY: 100, vExag: 12, explode: 0 });
    camera.position.set(13.8, 10.6, 15.2);
    controls.target.set(0.0, -1.5, 0.0);
  } else if (name === "cutaway") {
    setSliders({ cutX: 64, cutY: 58, vExag: 15, explode: 0 });
    camera.position.set(11.5, 7.6, 12.6);
    controls.target.set(-1.5, -2.0, -1.6);
  } else if (name === "coastal") {
    setSliders({ cutX: 100, cutY: 100, vExag: 14, explode: 0 });
    camera.position.set(5.2, 5.4, 17.8);
    controls.target.set(1.2, -1.8, 0.5);
  } else if (name === "exploded") {
    setSliders({ cutX: 100, cutY: 100, vExag: 10, explode: 72 });
    camera.position.set(17.5, 9.4, 18.8);
    controls.target.set(0.0, -3.5, 0.0);
  }
  controls.update();
}

function setSliders(opts) {
  if (opts.cutX !== undefined) {
    document.getElementById("sl-cutx").value = opts.cutX;
    state.cutXIdx = Math.max(4, Math.round((opts.cutX / 100) * (state.nx - 1)));
    document.getElementById("val-cutx").textContent = ((state.cutXIdx / (state.nx - 1)) * state.widthKm).toFixed(1) + " km (" + opts.cutX + "%)";
  }
  if (opts.cutY !== undefined) {
    document.getElementById("sl-cuty").value = opts.cutY;
    state.cutYIdx = Math.min(state.ny - 5, Math.round(((100 - opts.cutY) / 100) * (state.ny - 1)));
    const keptKm = ((state.ny - 1 - state.cutYIdx) / (state.ny - 1)) * state.heightKm;
    document.getElementById("val-cuty").textContent = keptKm.toFixed(1) + " km (" + opts.cutY + "%)";
  }
  if (opts.vExag !== undefined) {
    document.getElementById("sl-vexag").value = opts.vExag;
    state.vExag = opts.vExag;
    document.getElementById("val-vexag").textContent = opts.vExag + "\u00d7";
  }
  if (opts.explode !== undefined) {
    document.getElementById("sl-explode").value = opts.explode;
    state.explode = opts.explode / 100;
    document.getElementById("val-explode").textContent = opts.explode + "%";
  }
  rebuildModel();
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downPos = { x: 0, y: 0 };

canvas.addEventListener("pointerdown", function(e) { downPos = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener("pointerup", function(e) {
  if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 5) return;
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  if (state.showWells && wellPickTargets.length > 0) {
    const hits = raycaster.intersectObjects(wellPickTargets, false);
    if (hits.length > 0 && hits[0].object.userData.borehole) {
      showBoreholeProbe(hits[0].object.userData.borehole);
      return;
    }
  }
  const targets = topSurfaceMesh ? [topSurfaceMesh] : strataGroup.children;
  const hits = raycaster.intersectObjects(targets, true);
  if (hits.length > 0) {
    const pt = hits[0].point;
    const xKm = Math.max(0, Math.min(state.widthKm, pt.x + state.widthKm / 2));
    const yKm = Math.max(0, Math.min(state.heightKm, state.heightKm / 2 - pt.z));
    showColumnProbe(xKm, yKm, pt);
  }
});

function setupUI() {
  document.querySelectorAll("[data-preset]").forEach(function(btn) {
    btn.addEventListener("click", function() { applyPreset(btn.dataset.preset); });
  });
  document.getElementById("sl-cutx").addEventListener("input", function(e) { setSliders({ cutX: Number(e.target.value) }); });
  document.getElementById("sl-cuty").addEventListener("input", function(e) { setSliders({ cutY: Number(e.target.value) }); });
  document.getElementById("sl-vexag").addEventListener("input", function(e) { setSliders({ vExag: Number(e.target.value) }); });
  document.getElementById("sl-explode").addEventListener("input", function(e) { setSliders({ explode: Number(e.target.value) }); });
  document.getElementById("sl-opacity").addEventListener("input", function(e) {
    const v = Number(e.target.value);
    state.opacity = v / 100;
    document.getElementById("val-opacity").textContent = v + "%";
    rebuildModel();
  });
  document.querySelectorAll("[data-surface]").forEach(function(btn) {
    btn.addEventListener("click", function() {
      state.surfaceMode = btn.dataset.surface;
      document.querySelectorAll("[data-surface]").forEach(function(b) { b.classList.toggle("active", b === btn); });
      rebuildModel();
    });
  });
  document.getElementById("chk-wells").addEventListener("change", function(e) { state.showWells = e.target.checked; buildBoreholes(); });
  document.getElementById("chk-wire").addEventListener("change", function(e) { state.showWire = e.target.checked; buildContactLines(); });

  const list = document.getElementById("layer-list");
  list.innerHTML = "";
  state.meta.units.forEach(function(u, idx) {
    const row = document.createElement("label");
    row.className = "layer-item";
    row.innerHTML = '<input type="checkbox" checked data-unit="' + idx + '" />'
      + '<span class="swatch" style="background:' + u.color + ';"></span>'
      + '<div class="layer-meta"><div class="layer-name">' + u.shortName + '</div>'
      + '<div class="layer-sub">Mean ' + u.stats.thick_mean_ft.toFixed(0) + ' ft \u2022 ' + u.stats.volume_km3.toFixed(1) + ' km\u00b3</div></div>';
    row.querySelector("input").addEventListener("change", function(e) {
      state.unitVisible[idx] = e.target.checked;
      rebuildModel();
    });
    list.appendChild(row);
  });

  const quickIds = ["W-236", "W-19458", "W-18382", "W-10653"];
  const qWrap = document.getElementById("quick-wells");
  qWrap.innerHTML = "";
  for (const wid of quickIds) {
    const w = state.boreholes.find(function(b) { return b.well_id === wid; });
    if (!w) continue;
    const btn = document.createElement("button");
    btn.className = "btn";
    btn.textContent = w.well_id + " (" + w.total_depth_ft + " ft)";
    btn.title = w.name;
    btn.addEventListener("click", function() { showBoreholeProbe(w); });
    qWrap.appendChild(btn);
  }

  const backdrop = document.getElementById("modal-backdrop");
  document.getElementById("btn-about").addEventListener("click", function() { backdrop.classList.add("open"); });
  document.getElementById("btn-close-modal").addEventListener("click", function() { backdrop.classList.remove("open"); });
  backdrop.addEventListener("click", function(e) { if (e.target === backdrop) backdrop.classList.remove("open"); });

  const m = state.meta;
  const rows = m.units.map(function(u) {
    return '<tr><td><span class="swatch" style="display:inline-block;vertical-align:middle;margin-right:6px;background:' + u.color + ';"></span><strong>' + u.shortName + '</strong></td>'
      + '<td>' + u.age + '</td><td>' + u.stats.top_mean_ft + ' ft</td>'
      + '<td>' + u.stats.thick_mean_ft + ' ft (' + u.stats.thick_min_ft + "\u2013" + u.stats.thick_max_ft + ')</td>'
      + '<td>' + u.stats.volume_km3 + ' km\u00b3</td></tr>';
  }).join("");
  const srcs = m.sources.map(function(s) {
    return '<li><strong>' + s.name + ':</strong> ' + s.role + ' (<a href="' + s.url + '" target="_blank" rel="noopener">' + s.url + '</a>)</li>';
  }).join("");

  document.getElementById("modal-content").innerHTML =
    '<p>This interactive 3D geological block model was computed in <strong>GemPy ' + m.gempy_version + '</strong> (implicit universal co-kriging on CPU) over a <strong>' + m.grid.width_km + " \u00d7 " + m.grid.height_km + " km (" + m.grid.area_km2 + ' km\u00b2)</strong> coastal window centered on St. Augustine, Florida (UTM Zone 17N / EPSG:26917), extending from real USGS 3DEP surface topography down to <strong>\u22121,000 ft NAVD88</strong> on an <strong>' + m.grid.nx + " \u00d7 " + m.grid.ny + " \u00d7 " + m.grid.nz + '</strong> regular 3D grid (' + (m.grid.nx * m.grid.ny * m.grid.nz).toLocaleString() + ' voxels).</p>'
    + '<h3>Modeled Hydrogeologic Units</h3><table><thead><tr><th>Unit</th><th>Age</th><th>Mean Top (NAVD88)</th><th>Mean Thickness (Range)</th><th>Volume</th></tr></thead><tbody>' + rows + '</tbody></table>'
    + '<h3>Vertical Datum &amp; Fit Accuracy</h3><p>All surfaces are standardized to <strong>feet NAVD88</strong>. USGS Data Series 926 structural surfaces (NGVD29) were shifted by <strong>' + m.datum.ngvd29_to_navd88_shift_ft + ' ft (\u00b1' + m.datum.shift_uncertainty_ft + ' ft)</strong> using ' + m.datum.shift_source + '. Regional dip orientations were derived via least-squares plane fits to ' + m.control_points_per_horizon + ' USGS DS-926 control points per horizon. GemPy RMSE vs. control points: Surficial base <strong>' + m.gempy_rmse_ft.Surficial_Aquifer + ' ft</strong>, Hawthorn ICU base / Upper Floridan top <strong>' + m.gempy_rmse_ft.Hawthorn_ICU + ' ft</strong>, Middle Confining top <strong>' + m.gempy_rmse_ft.Upper_Floridan + ' ft</strong>, Lower Floridan top <strong>' + m.gempy_rmse_ft.Middle_Confining + ' ft</strong>.</p>'
    + '<h3>Public Data Sources</h3><ul>' + srcs + '</ul>'
    + '<h3>Geological Caveats</h3><p>Regional-scale hydrostratigraphy interpolated from 1 km USGS Data Series 926 grids and contextualized with ' + m.borehole_count + ' real Florida Geological Survey boreholes. Does <strong>not</strong> map unlogged localized karst cavities, paleosinkholes, or site-specific geotechnical layers. Intended for geospatial visualization and education, not engineering design or permitting.</p>';
}

window.__GEO_VIEWER__ = {
  applyPreset: applyPreset,
  setSliders: setSliders,
  showBoreholeById: function(id) {
    const w = state.boreholes.find(function(b) { return b.well_id === id; });
    if (w) showBoreholeProbe(w);
  },
  probeCenter: function() {
    const zVals = sampleHorizonsAt(7.0, 7.0);
    showColumnProbe(7.0, 7.0, new THREE.Vector3(0, elevToWorldY(zVals[0], 0), 0));
  },
  setSurfaceMode: function(mode) {
    state.surfaceMode = mode;
    document.querySelectorAll("[data-surface]").forEach(function(b) { b.classList.toggle("active", b.dataset.surface === mode); });
    rebuildModel();
  },
  getState: function() {
    return { ready: !!state.horizons, boreholes: state.boreholes.length, units: state.meta ? state.meta.units.length : 0, cutXIdx: state.cutXIdx, cutYIdx: state.cutYIdx };
  },
};

async function init() {
  const res = await Promise.all([
    fetch("./data/metadata.json").then(function(r) { return r.json(); }),
    fetch("./data/boreholes.json").then(function(r) { return r.json(); }),
    fetch("./data/horizons.bin").then(function(r) { return r.arrayBuffer(); }),
  ]);
  state.meta = res[0];
  state.boreholes = res[1];
  state.horizons = new Float32Array(res[2]);
  state.nx = state.meta.grid.nx;
  state.ny = state.meta.grid.ny;
  state.widthKm = state.meta.grid.width_km;
  state.heightKm = state.meta.grid.height_km;

  document.getElementById("badge-grid").textContent = state.meta.grid.width_km + " \u00d7 " + state.meta.grid.height_km + " km \u2022 NAVD88 (ft)";
  document.getElementById("badge-wells").textContent = state.boreholes.length + " FGS Boreholes";
  document.getElementById("st-area").textContent = state.meta.grid.area_km2 + " km\u00b2";
  document.getElementById("st-ufa").textContent = state.meta.units[2].stats.top_mean_ft.toFixed(0) + " ft";

  const loader = new THREE.TextureLoader();
  const tex = await Promise.all([loader.loadAsync("./data/aerial.jpg"), loader.loadAsync("./data/shaded_relief.jpg")]);
  texAerial = tex[0]; texRelief = tex[1];
  texAerial.colorSpace = THREE.SRGBColorSpace;
  texRelief.colorSpace = THREE.SRGBColorSpace;
  texAerial.anisotropy = 8;
  texRelief.anisotropy = 8;

  setupUI();
  applyPreset("overview");

  window.addEventListener("resize", function() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
  }
  animate();
}

init().catch(function(err) { console.error("Viewer init error:", err); });
